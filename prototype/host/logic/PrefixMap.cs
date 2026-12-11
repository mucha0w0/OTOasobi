namespace OTOcetera;

// UTAU の prefix.map。1 行が C1 から B7 までの 1 音で、列は音名、前、後。
static class PrefixMap
{
    public const string FileName = "prefix.map";

    static readonly string[] Steps = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];

    public static readonly string[] Notes = BuildNotes();

    public static PrefixRow[] Read(string folder)
    {
        var rows = Blank();
        var path = Path.Combine(folder, FileName);
        if (!File.Exists(path))
            return rows;
        var text = VoicebankText.Decode(File.ReadAllBytes(path));
        var index = NoteIndex();
        var normalized = text.Replace("\r\n", "\n", StringComparison.Ordinal).Replace('\r', '\n');
        foreach (var raw in normalized.Split('\n'))
        {
            if (raw.Length == 0)
                continue;
            var parts = raw.Split('\t');
            if (parts.Length < 3 || !index.TryGetValue(parts[0], out var at))
                continue;
            rows[at] = new PrefixRow(Notes[at], parts[1], parts[2]);
        }

        return rows;
    }

    public static bool TryNote(string? note, out int index) => NoteIndex().TryGetValue(note ?? "", out index);

    public static string? Write(string folder, string? note, string? prefix, string? suffix)
    {
        if (!TryNote(note, out var at))
            return "音名が違います。";
        var rows = Read(folder);
        rows[at] = new PrefixRow(Notes[at], Clean(prefix), Clean(suffix));
        return WriteAll(folder, rows);
    }

    public static string? CreateEmpty(string folder)
    {
        var path = Path.Combine(folder, FileName);
        if (File.Exists(path))
            return null;
        File.WriteAllBytes(path, []);
        return null;
    }

    public static string? WriteAll(string folder, IReadOnlyList<PrefixRow> rows)
    {
        var text = Format(rows);
        var encoding = VoicebankText.Resolve(VoicebankText.CollectVotes(folder), text);
        if (!VoicebankText.CanEncode(text, encoding))
            return "prefix.map に、Shift_JIS で保存できない文字があります。";
        File.WriteAllBytes(Path.Combine(folder, FileName), VoicebankText.EncodeText(text, encoding));
        return null;
    }

    public static string Format(IReadOnlyList<PrefixRow> rows)
    {
        var byNote = new Dictionary<string, PrefixRow>(StringComparer.OrdinalIgnoreCase);
        foreach (var row in rows)
            byNote[row.Note] = row;
        var lines = new string[Notes.Length];
        for (var i = 0; i < Notes.Length; i++)
        {
            byNote.TryGetValue(Notes[i], out var row);
            lines[i] = Notes[i] + "\t" + (row?.Prefix ?? "") + "\t" + (row?.Suffix ?? "");
        }

        return string.Join("\r\n", lines) + "\r\n";
    }

    static PrefixRow[] Blank()
    {
        var rows = new PrefixRow[Notes.Length];
        for (var i = 0; i < Notes.Length; i++)
            rows[i] = new PrefixRow(Notes[i], "", "");
        return rows;
    }

    static Dictionary<string, int> NoteIndex()
    {
        var index = new Dictionary<string, int>(StringComparer.OrdinalIgnoreCase);
        for (var i = 0; i < Notes.Length; i++)
            index[Notes[i]] = i;
        return index;
    }

    static string[] BuildNotes()
    {
        var notes = new string[Steps.Length * 7];
        var at = 0;
        for (var octave = 1; octave <= 7; octave++)
        {
            foreach (var step in Steps)
                notes[at++] = step + octave.ToString(System.Globalization.CultureInfo.InvariantCulture);
        }

        return notes;
    }

    public static string Clean(string? value)
    {
        if (string.IsNullOrEmpty(value))
            return "";
        return value.Replace("\t", "", StringComparison.Ordinal).Replace("\r", "", StringComparison.Ordinal).Replace("\n", "", StringComparison.Ordinal);
    }
}

sealed record PrefixRow(string Note, string Prefix, string Suffix);
