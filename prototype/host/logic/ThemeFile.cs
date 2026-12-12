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
