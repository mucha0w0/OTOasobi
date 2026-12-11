using System.Globalization;
using System.Text;

namespace OTOcetera;

// フォルダの oto.ini を読み、1 ファイル分の OtoMark にする。書き戻しは 1 行ずつ。
// 更新時刻と長さが同じあいだは、読み直さない。
static class OtoIniFile
{
    static readonly object CacheGate = new();
    static string? CachedPath;
    static long CachedTicks;
    static long CachedLength;
    static List<string>? CachedLines;
    public readonly record struct FileStamp(bool Exists, long Ticks, long Length);

    public static bool Exists(string? folder) =>
        !string.IsNullOrEmpty(folder) && File.Exists(Path.Combine(folder, "oto.ini"));

    public static void CreateEmpty(string folder)
    {
        var path = Path.Combine(folder, "oto.ini");
        if (File.Exists(path))
            return;
        lock (CacheGate)
        {
            File.WriteAllBytes(path, []);
            ClearCache();
        }
    }

    // 中身は読まない。更新時刻と長さが同じなら、行は変わっていない。
    public static FileStamp Probe(string? folder)
    {
        if (string.IsNullOrEmpty(folder))
            return default;
        var path = Path.Combine(folder, "oto.ini");
        lock (CacheGate)
        {
            if (!File.Exists(path))
                return default;
            var info = new FileInfo(path);
            return new FileStamp(true, info.LastWriteTimeUtc.Ticks, info.Length);
        }
    }

    public static List<OtoMark> MarksForFile(string? folder, string fileName)
    {
        var marks = new List<OtoMark>();
        if (string.IsNullOrEmpty(folder))
            return marks;
        foreach (var line in ReadLines(folder))
        {
            if (!TryParseLine(line, out var wav, out var alias, out var mark))
                continue;
            if (!wav.Equals(fileName, StringComparison.OrdinalIgnoreCase))
                continue;
            marks.Add(mark with { Alias = alias });
        }

        return marks;
    }

    public static bool TryPatchLine(string? folder, string fileName, int index, OtoMark placed, string expectedAlias, string? nextAlias = null)
    {
        if (string.IsNullOrEmpty(folder))
            return false;
        var path = Path.Combine(folder, "oto.ini");
        if (!File.Exists(path))
            return false;
        var lines = ReadLines(folder);
        var fileLines = new List<int>();
        for (var i = 0; i < lines.Count; i++)
        {
            if (TryParseLine(lines[i], out var wav, out _, out _) && wav.Equals(fileName, StringComparison.OrdinalIgnoreCase))
                fileLines.Add(i);
        }

        if (index < 0 || index >= fileLines.Count)
            return false;
        var at = fileLines[index];
        if (!TryParseLine(lines[at], out var filename, out var alias, out _))
            return false;
        if (!SameAlias(alias, expectedAlias))
            return false;
        var written = string.IsNullOrEmpty(nextAlias) ? alias.TrimEnd('*').Trim() : nextAlias;
        lines[at] = RenderLine(filename, written, placed);
        try
        {
            WriteLines(path, lines);
            return true;
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            return false;
        }
    }

    public static List<string> ReadLines(string folder)
    {
        var path = Path.Combine(folder, "oto.ini");
        lock (CacheGate)
        {
            if (!File.Exists(path))
            {
                if (CachedPath == path)
                    ClearCache();
                return [];
            }

            var info = new FileInfo(path);
            if (CachedLines != null && CachedPath == path && CachedTicks == info.LastWriteTimeUtc.Ticks && CachedLength == info.Length)
                return [.. CachedLines];
            var lines = LoadLines(path);
            info.Refresh();
            CachedPath = path;
            CachedTicks = info.LastWriteTimeUtc.Ticks;
            CachedLength = info.Length;
            CachedLines = lines;
            return [.. lines];
        }
    }

    static List<string> LoadLines(string path)
    {
        var bytes = File.ReadAllBytes(path);
        var text = VoicebankText.Decode(bytes);
        return text.Split('\n').Select(raw => raw.TrimEnd('\r').Trim()).Where(line => line.Length > 0).ToList();
    }

    static void ClearCache()
    {
        CachedPath = null;
        CachedLines = null;
        CachedTicks = 0;
        CachedLength = 0;
    }

    static void WriteLines(string path, IReadOnlyList<string> lines)
    {
        lock (CacheGate)
        {
            var bytes = File.Exists(path) ? File.ReadAllBytes(path) : [];
            var text = lines.Count == 0 ? "" : string.Join("\r\n", lines) + "\r\n";
            var utf8 = bytes.Length == 0 || VoicebankText.Classify(bytes) == VoicebankText.Utf8Name;
            if (utf8)
                File.WriteAllText(path, text, new UTF8Encoding(encoderShouldEmitUTF8Identifier: false));
            else
            {
                Encoding.RegisterProvider(CodePagesEncodingProvider.Instance);
                File.WriteAllText(path, text, Encoding.GetEncoding(932));
            }

            var info = new FileInfo(path);
            info.Refresh();
            CachedPath = path;
            CachedTicks = info.LastWriteTimeUtc.Ticks;
            CachedLength = info.Length;
            CachedLines = lines.ToList();
        }
    }

    public static bool TryParseLine(string line, out string filename, out string alias, out OtoMark mark)
    {
        filename = "";
        alias = "";
        mark = default;
        var eq = line.IndexOf('=');
        if (eq < 0)
            return false;
        filename = line[..eq];
        var body = line[(eq + 1)..];
        var comma = body.IndexOf(',');
        if (comma < 0)
            return false;
        alias = body[..comma];
        var tail = body[comma..].Split(',');
        if (tail.Length != 6)
            return false;
        if (!OtoIni.TryParse(tail[1], out var offsetMs))
            return false;
        if (!OtoIni.TryParse(tail[2], out var consonantMs))
            return false;
        if (!OtoIni.TryParse(tail[3], out var blankMs))
            return false;
        if (!OtoIni.TryParse(tail[4], out var preutterMs))
            return false;
        if (!OtoIni.TryParse(tail[5], out var overlapMs))
            return false;
        var basis = new OtoMark(alias, 0, 0, 0, 0, 0);
        mark = OtoIni.FromFields(basis, offsetMs, overlapMs, preutterMs, consonantMs, blankMs);
        return true;
    }

    public readonly record struct LineRef(string File, int Index, string Alias);

    // index は、その WAV の行番号。after のときはその行の直後。index がそのファイルの行数と同じときは末尾。
    public static bool TryInsertLine(string? folder, string fileName, int index, bool after, string? expectedAlias, string alias, OtoMark placed)
    {
        if (string.IsNullOrEmpty(folder) || string.IsNullOrEmpty(fileName) || index < 0)
            return false;
        var path = Path.Combine(folder, "oto.ini");
        if (!File.Exists(path))
            return false;
        var lines = ReadLines(folder);
        var seen = 0;
        var at = -1;
        string? writtenName = null;
        for (var i = 0; i < lines.Count; i++)
        {
            if (!TryParseLine(lines[i], out var wav, out var found, out _) || !wav.Equals(fileName, StringComparison.OrdinalIgnoreCase))
                continue;
            if (seen == index)
            {
                if (expectedAlias != null && !SameAlias(found, expectedAlias))
                    return false;
                writtenName = wav;
                at = after ? i + 1 : i;
                break;
            }

            seen++;
        }

        if (at < 0)
        {
            if (after || seen != index)
                return false;
            if (seen == 0)
            {
                writtenName = fileName;
                at = lines.Count;
            }
            else
            {
                for (var i = lines.Count - 1; i >= 0; i--)
                {
                    if (!TryParseLine(lines[i], out var wav, out _, out _) || !wav.Equals(fileName, StringComparison.OrdinalIgnoreCase))
                        continue;
                    writtenName = wav;
                    at = i + 1;
                    break;
                }
            }
        }

        if (at < 0 || writtenName == null)
            return false;
        lines.Insert(at, RenderLine(writtenName, alias, placed));
        try
        {
            WriteLines(path, lines);
            return true;
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            return false;
        }
    }

    public readonly record struct LinePatch(string File, int Index, string ExpectedAlias, OtoMark Placed, string? NextAlias);

    public static bool TryPatchLines(string? folder, IReadOnlyList<LinePatch> patches)
    {
        if (patches.Count == 0)
            return true;
        if (string.IsNullOrEmpty(folder))
            return false;
        var path = Path.Combine(folder, "oto.ini");
        if (!File.Exists(path))
            return false;
        var lines = ReadLines(folder);
        var located = new Dictionary<string, List<int>>(StringComparer.OrdinalIgnoreCase);
        for (var i = 0; i < lines.Count; i++)
        {
            if (!TryParseLine(lines[i], out var wav, out _, out _))
                continue;
            if (!located.TryGetValue(wav, out var bucket))
            {
                bucket = [];
                located[wav] = bucket;
            }

            bucket.Add(i);
        }

        var slots = new List<(int At, string Filename, string Alias, LinePatch Patch)>();
        foreach (var patch in patches)
        {
            if (!located.TryGetValue(patch.File, out var bucket) || patch.Index < 0 || patch.Index >= bucket.Count)
                return false;
            var at = bucket[patch.Index];
            if (!TryParseLine(lines[at], out var filename, out var alias, out _) || !SameAlias(alias, patch.ExpectedAlias))
                return false;
            slots.Add((at, filename, alias, patch));
        }

        foreach (var slot in slots)
        {
            var written = string.IsNullOrEmpty(slot.Patch.NextAlias) ? slot.Alias.TrimEnd('*').Trim() : slot.Patch.NextAlias;
            lines[slot.At] = RenderLine(slot.Filename, written, slot.Patch.Placed);
        }

        try
        {
            WriteLines(path, lines);
            return true;
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            return false;
        }
    }

    public static bool TryDeleteLines(string? folder, IReadOnlyList<LineRef> rows)
    {
        if (string.IsNullOrEmpty(folder) || rows.Count == 0)
            return false;
        var path = Path.Combine(folder, "oto.ini");
        if (!File.Exists(path))
            return false;
        var lines = ReadLines(folder);
        var targets = new List<int>();
        foreach (var row in rows)
        {
            if (!TryFindLine(lines, row.File, row.Index, row.Alias, out var at))
                return false;
            targets.Add(at);
        }

        if (targets.Distinct().Count() != targets.Count)
            return false;
        foreach (var at in targets.OrderByDescending(item => item))
            lines.RemoveAt(at);
        try
        {
            WriteLines(path, lines);
            return true;
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            return false;
        }
    }

    static bool TryFindLine(List<string> lines, string file, int index, string alias, out int at)
    {
        at = -1;
        if (index < 0)
            return false;
        var seen = 0;
        for (var i = 0; i < lines.Count; i++)
        {
            if (!TryParseLine(lines[i], out var wav, out var found, out _) || !wav.Equals(file, StringComparison.OrdinalIgnoreCase))
                continue;
            if (seen == index)
            {
                if (!SameAlias(found, alias))
                    return false;
                at = i;
                return true;
            }

            seen++;
        }

        return false;
    }

    static bool SameAlias(string stored, string expected)
    {
        var left = CleanAlias(stored);
        var right = CleanAlias(expected);
        if (left.Length == 0)
            left = stored.Trim();
        return left.Equals(right, StringComparison.Ordinal);
    }

    public static string RenderLine(string filename, string alias, OtoMark mark)
    {
        var off = OtoIni.Field(mark, 0);
        var overlap = OtoIni.Field(mark, 1);
        var preutter = OtoIni.Field(mark, 2);
        var consonant = OtoIni.Field(mark, 3);
        var blank = OtoIni.Field(mark, 4);
        return FormattableString.Invariant(
            $"{filename}={alias},{OtoIni.Format(off)},{OtoIni.Format(consonant)},{OtoIni.Format(blank)},{OtoIni.Format(preutter)},{OtoIni.Format(overlap)}");
    }

    static string CleanAlias(string text) => text.Replace("*", "").Trim();
}
