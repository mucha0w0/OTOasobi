using System.Text.Json;

namespace OTOcetera;

// 環境設定の色を 1 つの .otctm に書く。
// アクセントと、ライトとダークの上書きだけ。無い色は規定。
// 明暗、倍率、パネルの固定、起動時の表示は入れない。
static class ThemeFile
{
    public const string Extension = ".otctm";

    public const string PreviousExtension = ".otm";

    public const string FilterLabel = "オトセトラテーマ";

    public const string KindId = "otocetera-theme";

    public const int CurrentVersion = 1;

    public readonly record struct Paint(string? Accent, ThemeColors Colors);

    sealed class Document
    {
        public string Kind { get; set; } = KindId;

        public int Version { get; set; } = CurrentVersion;

        public string? Accent { get; set; }

        public Sides? Colors { get; set; }
    }

    sealed class Sides
    {
        public Side? Light { get; set; }

        public Side? Dark { get; set; }
    }

    sealed class Side
    {
        public string? Bg { get; set; }

        public string? Panel { get; set; }

        public string? Title { get; set; }

        public string? Text { get; set; }

        public string? Muted { get; set; }

        public string? Line { get; set; }

        public string? Hover { get; set; }

        public string? Pressed { get; set; }

        public string? Danger { get; set; }

        public string? Success { get; set; }
    }

    public static Paint Capture(RgbColor? accent, ThemeColors colors) => new(accent?.ToHex(), colors);

    public static string FileName(string? requested)
    {
        var name = (requested ?? "").Trim();
        name = StripExtension(name, Extension);
        name = StripExtension(name, PreviousExtension);
        var cleaned = new string(name.Where(ch => !Path.GetInvalidFileNameChars().Contains(ch)).ToArray()).Trim().TrimEnd('.');
        return cleaned.Length > 0 ? cleaned : "テーマ";
    }

    static string StripExtension(string name, string extension) =>
        name.EndsWith(extension, StringComparison.OrdinalIgnoreCase) ? name[..^extension.Length].Trim() : name;

    public static string ToJson(Paint paint) =>
        JsonSerializer.Serialize(FileOf(paint), JsonFiles.OptionsIgnoringNull);

    public static void Write(string path, Paint paint) =>
        JsonFiles.Write(path, FileOf(paint), JsonFiles.OptionsIgnoringNull);

    public static string? TryRead(string path, out Paint paint)
    {
        paint = default;
        try
        {
            if (!File.Exists(path))
                return "テーマを読めません。";
            return TryParse(File.ReadAllText(path), out paint);
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            return "テーマを読めません。";
        }
    }

    public static string? TryParse(string json, out Paint paint)
    {
        paint = default;
        JsonDocument document;
        try
        {
            document = JsonDocument.Parse(json);
        }
        catch (JsonException)
        {
            return "テーマを読めません。";
        }

        using (document)
        {
            var root = document.RootElement;
            if (root.ValueKind != JsonValueKind.Object)
                return "テーマを読めません。";
            if (!root.TryGetProperty("kind", out var kind) || kind.ValueKind != JsonValueKind.String || kind.GetString() != KindId)
                return "テーマを読めません。";
            if (!root.TryGetProperty("version", out var version) || version.ValueKind != JsonValueKind.Number || !version.TryGetInt32(out var number) || number != CurrentVersion)
                return "テーマを読めません。";
            string? accent = null;
            if (root.TryGetProperty("accent", out var accentValue) && accentValue.ValueKind == JsonValueKind.String)
                accent = RgbColor.TryParse(accentValue.GetString(), out var color) ? color.ToHex() : null;
            var colors = ThemeColors.Empty;
            if (root.TryGetProperty("colors", out var colorsValue) && colorsValue.ValueKind != JsonValueKind.Null)
            {
                if (colorsValue.ValueKind != JsonValueKind.Object)
                    return "テーマを読めません。";
                colors = ThemeColorText.Parse(colorsValue);
            }

            paint = new Paint(accent, colors);
            return null;
        }
    }

    static Document FileOf(Paint paint)
    {
        var light = SideOf(paint.Colors.Light);
        var dark = SideOf(paint.Colors.Dark);
        return new Document
        {
            Accent = paint.Accent,
            Colors = light == null && dark == null ? null : new Sides { Light = light, Dark = dark },
        };
    }

    static Side? SideOf(ChromeColorSet set)
    {
        if (set.IsEmpty)
            return null;
        return new Side
        {
            Bg = set.Bg,
            Panel = set.Panel,
            Title = set.Title,
            Text = set.Text,
            Muted = set.Muted,
            Line = set.Line,
            Hover = set.Hover,
            Pressed = set.Pressed,
            Danger = set.Danger,
            Success = set.Success,
        };
    }
}

// 保存と読み込みで選んだテーマ。音源フォルダではなく、この PC に残す。
// 先頭のライトとダークは付属で、ファイルにはしない。
static class ThemeLibrary
{
    public readonly record struct BuiltInTheme(string Path, string Label, AppThemeChoice Theme, string Accent);

    // 既定アクセントは theme.ts の defaultAccent。ライト #0f766e、ダーク #2bb8a0。
    public static readonly BuiltInTheme[] BuiltIn =
    [
        new("light", "ライト", AppThemeChoice.Light, "#0F766E"),
        new("dark", "ダーク", AppThemeChoice.Dark, "#2BB8A0"),
    ];

    public static string FilePath { get; } = NamedList.DataFile("themes.json");

    public static string CurrentFile { get; } = NamedList.DataFile("theme-current.json");

    public static void SaveCurrent(string? path)
    {
        try
        {
            JsonFiles.Write(CurrentFile, new ThemePickFile { Path = NormalizeCurrent(path) });
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
        }
    }

    public static string LoadCurrent() => NormalizeCurrent(JsonFiles.Read<ThemePickFile>(CurrentFile)?.Path);

    public static string NormalizeCurrent(string? path)
    {
        if (TryBuiltIn(path, out var builtIn))
            return builtIn.Path;
        var saved = Load();
        var index = RecListHistory.IndexOf(saved, path);
        return index < 0 ? "" : saved[index];
    }

    public static bool TryBuiltIn(string? path, out BuiltInTheme theme)
    {
        foreach (var item in BuiltIn)
        {
            if (string.Equals(item.Path, path, StringComparison.Ordinal))
            {
                theme = item;
                return true;
            }
        }

        theme = default;
        return false;
    }

    public static IReadOnlyList<(string Path, string Label)> List(IReadOnlyList<string> saved)
    {
        var items = new List<(string Path, string Label)>();
        foreach (var item in BuiltIn)
            items.Add((item.Path, item.Label));
        foreach (var path in saved)
            items.Add((path, Caption(path, saved)));
        return items;
    }

    public static IReadOnlyList<string> Load()
    {
        var themes = new List<string>();
        foreach (var path in RecListHistory.Merge(null, JsonFiles.Read<List<string>>(FilePath)))
        {
            if (IsTheme(path))
                themes.Add(path);
        }

        return themes;
    }

    public static void Remember(string path)
    {
        if (!IsTheme(path))
            return;
        var next = RecListHistory.Merge(path, Load());
        if (next.Count == 0)
            return;
        RecListHistory.Store(FilePath, next);
    }

    public static string Caption(string path, IReadOnlyList<string> paths)
    {
        var name = ThemeFile.FileName(Path.GetFileName(path));
        var same = 0;
        foreach (var other in paths)
        {
            if (string.Equals(ThemeFile.FileName(Path.GetFileName(other)), name, StringComparison.OrdinalIgnoreCase))
                same++;
        }

        if (same <= 1)
            return name;
        var parent = Path.GetFileName(Path.GetDirectoryName(path) ?? "");
        return parent.Length == 0 ? name : $"{name} ({parent})";
    }

    static bool IsTheme(string path) =>
        path.EndsWith(ThemeFile.Extension, StringComparison.OrdinalIgnoreCase)
        || path.EndsWith(ThemeFile.PreviousExtension, StringComparison.OrdinalIgnoreCase);
}

sealed class ThemePickFile
{
    public string Path { get; set; } = "";
}
