using System.Text;

namespace OTOcetera;

// 色なしの本体は prefix.map。色は character.yaml の subbanks。
// 本体の subbanks があるときは、そちらを表の正にして prefix.map を編集時に揃える。
static class PrefixColors
{
    public const string YamlName = "character.yaml";
    public const string MainName = "";

    public static VoiceBook Read(string folder)
    {
        var yaml = ReadYaml(folder);
        var entries = Parse(yaml);
        var hasMain = entries.Any(entry => entry.Color.Length == 0 && entry.Ranges.Count > 0);
        var main = hasMain ? Blank("") : FromMap(folder);
        var named = new List<VoiceColor>();
        var byName = new Dictionary<string, VoiceColor>(StringComparer.Ordinal);
        foreach (var entry in entries)
        {
            if (entry.Color.Length == 0)
            {
                if (hasMain)
                    Cover(main, entry);
                continue;
            }

            if (!byName.TryGetValue(entry.Color, out var color))
            {
                color = Blank(entry.Color);
                byName[entry.Color] = color;
                named.Add(color);
            }

            Cover(color, entry);
        }

        return new VoiceBook([main, .. named], hasMain);
    }

    public static string? SetCell(string folder, string? color, string? note, string? prefix, string? suffix, bool set)
    {
        if (!PrefixMap.TryNote(note, out var at))
            return "音名が違います。";
        var book = Read(folder);
        var name = color ?? MainName;
        var target = book.Colors.FirstOrDefault(item => item.Name == name);
        if (target == null)
            return "その色はありません。";
        if (name == MainName || set)
        {
            target.Prefix[at] = PrefixMap.Clean(prefix);
            target.Suffix[at] = PrefixMap.Clean(suffix);
            target.Set[at] = true;
        }
        else
            target.Set[at] = false;

        if (name == MainName)
        {
            var error = PrefixMap.WriteAll(folder, MapRows(target));
            if (error != null)
                return error;
            if (book.YamlMain || book.Colors.Count > 1)
                WriteColors(folder, book);
            return null;
        }

        WriteColors(folder, book);
        return null;
    }

    public static string? AddColor(string folder, string? name, IReadOnlyList<PrefixRow>? rows)
    {
        var color = (name ?? "").Trim();
        if (color.Length == 0)
            return "色の名前が空です。";
        if (color.Length > 80 || color.Any(char.IsControl))
            return "色の名前に使えない文字があります。";
        var book = Read(folder);
        if (book.Colors.Any(item => item.Name == color))
            return "同じ色があります。";
        var main = book.Colors[0];
        var error = PrefixMap.WriteAll(folder, MapRows(main));
        if (error != null)
            return error;
        var added = Blank(color);
        if (rows == null)
        {
            for (var i = 0; i < PrefixMap.Notes.Length; i++)
            {
                added.Prefix[i] = Shown(main, i, main).Prefix;
                added.Suffix[i] = Shown(main, i, main).Suffix;
                added.Set[i] = true;
            }
        }
        else
        {
            foreach (var row in rows)
            {
                if (!PrefixMap.TryNote(row.Note, out var at))
                    continue;
                added.Prefix[at] = PrefixMap.Clean(row.Prefix);
                added.Suffix[at] = PrefixMap.Clean(row.Suffix);
                added.Set[at] = true;
            }
        }

        book.Colors.Add(added);
        WriteColors(folder, book);
        return null;
    }

    public static string? DeleteColor(string folder, string? name)
    {
        var color = name ?? "";
        if (color.Length == 0)
            return "通常は削除できません。";
        var book = Read(folder);
        var target = book.Colors.FirstOrDefault(item => item.Name == color);
        if (target == null)
            return "その色はありません。";
        book.Colors.Remove(target);
        if (book.Colors.Count == 1)
        {
            var error = PrefixMap.WriteAll(folder, MapRows(book.Colors[0]));
            if (error != null)
                return error;
            WriteYaml(folder, VoicebankText.ReplaceTopBlock(ReadYaml(folder), "subbanks", null));
            return null;
        }

        WriteColors(folder, book);
        return null;
    }

    public static PrefixRow Shown(VoiceColor color, int index, VoiceColor main)
    {
        if (color.Set[index] || color.Name.Length == 0)
            return new PrefixRow(PrefixMap.Notes[index], color.Prefix[index], color.Suffix[index]);
        var prefix = main.Set[index] ? main.Prefix[index] : "";
        var suffix = main.Set[index] ? main.Suffix[index] : "";
        return new PrefixRow(PrefixMap.Notes[index], prefix, suffix);
    }

    static PrefixRow[] MapRows(VoiceColor main)
    {
        var rows = new PrefixRow[PrefixMap.Notes.Length];
        for (var i = 0; i < rows.Length; i++)
        {
            var prefix = main.Set[i] ? main.Prefix[i] : "";
            var suffix = main.Set[i] ? main.Suffix[i] : "";
            rows[i] = new PrefixRow(PrefixMap.Notes[i], prefix, suffix);
        }

        return rows;
    }

    static void WriteColors(string folder, VoiceBook book)
    {
        var block = Format(book);
        var yaml = VoicebankText.ReplaceTopBlock(ReadYaml(folder), "subbanks", block.Length == 0 ? null : block);
        WriteYaml(folder, yaml);
    }

    static void WriteYaml(string folder, string yaml)
    {
        var path = Path.Combine(folder, YamlName);
        if (yaml.Length == 0)
        {
            if (File.Exists(path))
                File.Delete(path);
            return;
        }

        File.WriteAllText(path, yaml, new UTF8Encoding(encoderShouldEmitUTF8Identifier: false));
    }

    static string ReadYaml(string folder)
    {
        var path = Path.Combine(folder, YamlName);
        if (!File.Exists(path))
            return "";
        return File.ReadAllText(path, Encoding.UTF8).TrimStart('\uFEFF');
    }

    static VoiceColor FromMap(string folder)
    {
        var color = Blank("");
        var rows = PrefixMap.Read(folder);
        for (var i = 0; i < rows.Length && i < color.Prefix.Length; i++)
        {
            color.Prefix[i] = rows[i].Prefix;
            color.Suffix[i] = rows[i].Suffix;
            color.Set[i] = true;
        }

        return color;
    }

    static VoiceColor Blank(string name)
    {
        var count = PrefixMap.Notes.Length;
        var prefix = new string[count];
        var suffix = new string[count];
        Array.Fill(prefix, "");
        Array.Fill(suffix, "");
        return new VoiceColor(name, prefix, suffix, new bool[count]);
    }

    static void Cover(VoiceColor color, SubbankEntry entry)
    {
        var length = entry.Prefix.Length + entry.Suffix.Length;
        foreach (var range in entry.Ranges)
        {
            foreach (var at in Expand(range))
            {
                var old = color.Set[at] ? color.Prefix[at].Length + color.Suffix[at].Length : -1;
                if (length <= old)
                    continue;
                color.Prefix[at] = entry.Prefix;
                color.Suffix[at] = entry.Suffix;
                color.Set[at] = true;
            }
        }
    }

    static IEnumerable<int> Expand(string range)
    {
        var parts = range.Split('-');
        if (parts.Length == 1)
        {
            if (PrefixMap.TryNote(parts[0].Trim(), out var one))
                yield return one;
            yield break;
        }

        if (parts.Length != 2)
            yield break;
        if (!PrefixMap.TryNote(parts[0].Trim(), out var start) || !PrefixMap.TryNote(parts[1].Trim(), out var end) || start > end)
            yield break;
        for (var i = start; i <= end; i++)
            yield return i;
    }

    static string Format(VoiceBook book)
    {
        var sb = new StringBuilder();
        sb.Append("subbanks:\n");
        var any = false;
        foreach (var color in book.Colors)
        {
            var omitEmpty = color.Name.Length == 0;
            var groups = new List<(string Prefix, string Suffix, List<int> Notes)>();
            for (var i = 0; i < PrefixMap.Notes.Length; i++)
            {
                if (!color.Set[i])
                    continue;
                if (omitEmpty && color.Prefix[i].Length == 0 && color.Suffix[i].Length == 0)
                    continue;
                var last = groups.Count > 0 ? groups[^1] : default;
                if (groups.Count > 0 && last.Prefix == color.Prefix[i] && last.Suffix == color.Suffix[i])
                    last.Notes.Add(i);
                else
                    groups.Add((color.Prefix[i], color.Suffix[i], [i]));
            }

            foreach (var group in groups)
            {
                any = true;
                sb.Append("- color: ").Append(VoicebankText.QuoteYaml(color.Name)).Append('\n');
                sb.Append("  prefix: ").Append(VoicebankText.QuoteYaml(group.Prefix)).Append('\n');
                sb.Append("  suffix: ").Append(VoicebankText.QuoteYaml(group.Suffix)).Append('\n');
                sb.Append("  tone_ranges:\n");
                foreach (var range in Ranges(group.Notes))
                    sb.Append("  - ").Append(VoicebankText.QuoteYaml(range)).Append('\n');
            }
        }

        return any ? sb.ToString() : "";
    }

    static List<string> Ranges(List<int> notes)
    {
        var ranges = new List<string>();
        var start = notes[0];
        var previous = start;
        for (var i = 1; i < notes.Count; i++)
        {
            if (notes[i] == previous + 1)
            {
                previous = notes[i];
                continue;
            }

            ranges.Add(Range(start, previous));
            start = previous = notes[i];
        }

        ranges.Add(Range(start, previous));
        return ranges;
    }

    static string Range(int start, int end) =>
        start == end ? PrefixMap.Notes[start] : PrefixMap.Notes[start] + "-" + PrefixMap.Notes[end];

    static List<SubbankEntry> Parse(string yaml)
    {
        var lines = yaml.Replace("\r\n", "\n", StringComparison.Ordinal).Replace('\r', '\n').Split('\n');
        var start = -1;
        for (var i = 0; i < lines.Length; i++)
        {
            if (lines[i].StartsWith("subbanks:", StringComparison.Ordinal))
            {
                start = i + 1;
                break;
            }
        }

        var entries = new List<SubbankEntry>();
        if (start < 0)
            return entries;
        SubbankEntry? current = null;
        var inRanges = false;
        for (var i = start; i < lines.Length; i++)
        {
            var line = lines[i];
            if (line.Length == 0)
                continue;
            if (line[0] is not (' ' or '\t' or '-' or '#'))
                break;
            var trimmed = line.Trim();
            if (trimmed.Length == 0 || trimmed.StartsWith('#'))
                continue;
            if (trimmed.StartsWith("- ", StringComparison.Ordinal))
            {
                var body = trimmed[2..].Trim();
                if (inRanges && current != null && !body.Contains(':'))
                {
                    current.Ranges.Add(Unquote(body));
                    continue;
                }

                current = new SubbankEntry();
                entries.Add(current);
                inRanges = false;
                ReadField(current, body, ref inRanges);
                continue;
            }

            if (current == null)
                continue;
            ReadField(current, trimmed, ref inRanges);
        }

        return entries;
    }

    static void ReadField(SubbankEntry entry, string body, ref bool inRanges)
    {
        var colon = body.IndexOf(':');
        if (colon <= 0)
        {
            if (inRanges)
                entry.Ranges.Add(Unquote(body));
            return;
        }

        var key = body[..colon].Trim();
        var value = body[(colon + 1)..].Trim();
        switch (key)
        {
            case "color":
                entry.Color = Unquote(value);
                inRanges = false;
                break;
            case "prefix":
                entry.Prefix = Unquote(value);
                inRanges = false;
                break;
            case "suffix":
                entry.Suffix = Unquote(value);
                inRanges = false;
                break;
            case "tone_ranges":
                inRanges = true;
                if (value.Length >= 2 && value[0] == '[' && value[^1] == ']')
                {
                    foreach (var part in value[1..^1].Split(','))
                    {
                        var item = part.Trim();
                        if (item.Length > 0)
                            entry.Ranges.Add(Unquote(item));
                    }

                    inRanges = false;
                }

                break;
        }
    }

    static string Unquote(string value)
    {
        if (value.Length >= 2 && value[0] == '"' && value[^1] == '"')
            return Unescape(value[1..^1]);
        if (value.Length >= 2 && value[0] == '\'' && value[^1] == '\'')
            return value[1..^1].Replace("''", "'", StringComparison.Ordinal);
        return value;
    }

    static string Unescape(string value)
    {
        var sb = new StringBuilder(value.Length);
        for (var i = 0; i < value.Length; i++)
        {
            if (value[i] != '\\' || i + 1 >= value.Length)
            {
                sb.Append(value[i]);
                continue;
            }

            i++;
            sb.Append(value[i] switch
            {
                'n' => '\n',
                'r' => '\r',
                't' => '\t',
                _ => value[i],
            });
        }

        return sb.ToString();
    }

    sealed class SubbankEntry
    {
        public string Color = "";
        public string Prefix = "";
        public string Suffix = "";
        public List<string> Ranges = [];
    }
}

sealed class VoiceBook
{
    public VoiceBook(List<VoiceColor> colors, bool yamlMain)
    {
        Colors = colors;
        YamlMain = yamlMain;
    }

    public List<VoiceColor> Colors { get; }
    public bool YamlMain { get; }
}

sealed class VoiceColor
{
    public VoiceColor(string name, string[] prefix, string[] suffix, bool[] set)
    {
        Name = name;
        Prefix = prefix;
        Suffix = suffix;
        Set = set;
    }

    public string Name { get; }
    public string[] Prefix { get; }
    public string[] Suffix { get; }
    public bool[] Set { get; }
}
