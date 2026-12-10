using System.Text.Json;
using OTOcetera;

namespace OTOcetera.Host;

sealed class FrqBridge
{
    FrqFile? _file;
    string? _path;
    int _sampleRate;

    public void Clear()
    {
        _file = null;
        _path = null;
        _sampleRate = 0;
    }

    public object View(string? wavPath)
    {
        Clear();
        if (string.IsNullOrEmpty(wavPath) || !File.Exists(wavPath))
            return Empty(Path.GetFileName(wavPath ?? "") ?? "", 0, null);
        var rate = FrqFile.TryWavSampleRate(wavPath) ?? 44100;
        var frqPath = Path.ChangeExtension(wavPath, ".frq");
        if (!File.Exists(frqPath))
            return Empty(Path.GetFileName(wavPath), rate, null);
        try
        {
            _file = FrqFile.Read(frqPath);
            _path = frqPath;
            _sampleRate = rate;
            return Snapshot();
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or InvalidDataException)
        {
            return Empty(Path.GetFileName(wavPath), rate, ex.Message);
        }
    }

    public object? Stroke(JsonElement points)
    {
        if (_file == null || points.ValueKind != JsonValueKind.Array)
            return null;
        (int Frame, double Midi, bool Unvoiced)? previous = null;
        foreach (var item in points.EnumerateArray())
        {
            if (item.ValueKind != JsonValueKind.Object)
                continue;
            if (!item.TryGetProperty("frame", out var frameValue) || !frameValue.TryGetInt32(out var frame) || frame < 0)
                continue;
            var midi = item.TryGetProperty("midi", out var midiValue) && midiValue.TryGetDouble(out var midiParsed) ? midiParsed : 0;
            var unvoiced = item.TryGetProperty("unvoiced", out var unvoicedValue) && unvoicedValue.ValueKind == JsonValueKind.True;
            if (previous == null)
                FrqPitch.Stroke(_file.Frequency, frame, midi, unvoiced, frame, midi, unvoiced);
            else
                FrqPitch.Stroke(_file.Frequency, previous.Value.Frame, previous.Value.Midi, previous.Value.Unvoiced, frame, midi, unvoiced);
            previous = (frame, midi, unvoiced);
        }

        return previous == null ? Snapshot() : Commit();
    }

    public object? WriteSamples(string? wavName, string? folder, string? openWav, JsonElement frames, JsonElement hz, int edit)
    {
        var indices = Frames(frames);
        var values = Doubles(hz);
        if (SameOpen(wavName, openWav))
        {
            if (_file == null)
                return null;
            FrqPitch.WriteSamples(_file.Frequency, indices, values);
            return Commit(edit);
        }

        if (!TryOther(wavName, folder, out var frqPath))
            return new { type = "failed", message = "このファイルの .frq はありません。" };
        try
        {
            var file = FrqFile.Read(frqPath);
            FrqPitch.WriteSamples(file.Frequency, indices, values);
            file.Write(frqPath);
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or InvalidDataException)
        {
            return new { type = "failed", message = ex.Message };
        }

        return _file == null ? Empty(Path.GetFileName(openWav ?? ""), _sampleRate, null) : Snapshot();
    }

    public object? Shift(JsonElement frames, int octaves, int edit)
    {
        if (_file == null)
            return null;
        FrqPitch.ShiftOctaves(_file.Frequency, Frames(frames), octaves);
        return Commit(edit);
    }

    public object? ClearPitch(JsonElement frames, int edit)
    {
        if (_file == null)
            return null;
        FrqPitch.Clear(_file.Frequency, Frames(frames));
        return Commit(edit);
    }

    public static (int Wavs, int Frqs) Count(string folder)
    {
        var wavs = 0;
        var frqs = 0;
        foreach (var path in Directory.EnumerateFiles(folder))
        {
            if (!path.EndsWith(".wav", StringComparison.OrdinalIgnoreCase))
                continue;
            wavs++;
            if (File.Exists(Path.ChangeExtension(path, ".frq")))
                frqs++;
        }

        return (wavs, frqs);
    }

    object Commit(int edit = 0)
    {
        try
        {
            _file!.Write(_path!);
            return Snapshot(edit);
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or InvalidDataException)
        {
            return new { type = "frqView", missing = false, name = Path.GetFileName(_path ?? ""), hop = _file!.Hop, sampleRate = _sampleRate, frequency = _file.Frequency, error = ex.Message, edit };
        }
    }

    object Snapshot(int edit = 0) => new
    {
        type = "frqView",
        missing = false,
        name = Path.GetFileNameWithoutExtension(_path ?? ""),
        hop = _file?.Hop ?? 0,
        sampleRate = _sampleRate,
        frequency = _file?.Frequency ?? [],
        error = (string?)null,
        edit,
    };

    static object Empty(string name, int sampleRate, string? error) => new
    {
        type = "frqView",
        missing = true,
        name,
        hop = 0,
        sampleRate,
        frequency = Array.Empty<double>(),
        error,
        edit = 0,
    };

    static bool SameOpen(string? wavName, string? openWav)
    {
        if (string.IsNullOrEmpty(wavName))
            return true;
        if (string.IsNullOrEmpty(openWav))
            return false;
        return string.Equals(Path.GetFileName(openWav), wavName, StringComparison.OrdinalIgnoreCase);
    }

    static bool TryOther(string? wavName, string? folder, out string frqPath)
    {
        frqPath = "";
        if (string.IsNullOrEmpty(wavName) || string.IsNullOrEmpty(folder))
            return false;
        if (wavName is "." or ".." || wavName.IndexOfAny(['\\', '/', ':']) >= 0)
            return false;
        var root = Path.GetFullPath(folder);
        var wavPath = Path.GetFullPath(Path.Combine(root, wavName));
        var prefix = root.TrimEnd(Path.DirectorySeparatorChar) + Path.DirectorySeparatorChar;
        if (!wavPath.StartsWith(prefix, StringComparison.OrdinalIgnoreCase))
            return false;
        frqPath = Path.ChangeExtension(wavPath, ".frq");
        return File.Exists(frqPath);
    }

    static List<double> Doubles(JsonElement values)
    {
        var list = new List<double>();
        if (values.ValueKind != JsonValueKind.Array)
            return list;
        foreach (var item in values.EnumerateArray())
        {
            if (item.TryGetDouble(out var value))
                list.Add(value);
        }

        return list;
    }

    static List<int> Frames(JsonElement frames)
    {
        var indices = new List<int>();
        if (frames.ValueKind != JsonValueKind.Array)
            return indices;
        foreach (var item in frames.EnumerateArray())
        {
            if (item.TryGetInt32(out var frame))
                indices.Add(frame);
        }

        return indices;
    }
}
