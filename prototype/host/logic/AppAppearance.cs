using System.Globalization;
using System.Text.Json;

namespace OTOcetera;

enum AppThemeChoice
{
    System,
    Light,
    Dark,
}

readonly record struct RgbColor(byte R, byte G, byte B)
{
    public static bool TryParse(string? text, out RgbColor color)
    {
        color = default;
        if (string.IsNullOrWhiteSpace(text))
            return false;
        var hex = text.Trim();
        if (hex.StartsWith('#'))
            hex = hex[1..];
        if (hex.Length != 6)
            return false;
        if (!byte.TryParse(hex[..2], NumberStyles.HexNumber, CultureInfo.InvariantCulture, out var r)
            || !byte.TryParse(hex[2..4], NumberStyles.HexNumber, CultureInfo.InvariantCulture, out var g)
            || !byte.TryParse(hex[4..], NumberStyles.HexNumber, CultureInfo.InvariantCulture, out var b))
            return false;
        color = new RgbColor(r, g, b);
        return true;
    }

    public string ToHex() => FormattableString.Invariant($"#{R:X2}{G:X2}{B:X2}");
}

// プロジェクトを開いたときに出すパネル。既定は何も開かない。
enum PanelStartup
{
    None,
    Restore,
    Template,
}

static class PanelStartupText
{
    public static PanelStartup Parse(string? text) => text?.Trim().ToLowerInvariant() switch
    {
        "restore" => PanelStartup.Restore,
        "template" => PanelStartup.Template,
        _ => PanelStartup.None,
    };

    public static string FileName(PanelStartup mode) => mode switch
    {
        PanelStartup.Restore => "restore",
        PanelStartup.Template => "template",
        _ => "none",
    };
}

// エクスプローラーに出す拡張子。未設定は wav だけ。空の配列は何も出さない。
static class ExplorerFileSet
{
    public static readonly string[] Kinds = ["wav", "frq", "ini", "txt", "yaml", "map", "bmp"];

    public static string[] Normalize(string[]? raw)
    {
        if (raw == null)
            return ["wav"];
        var picked = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach (var item in raw)
        {
            if (string.IsNullOrWhiteSpace(item))
                continue;
            var text = item.Trim();
            if (text.StartsWith('.'))
                text = text[1..];
            if (text.Length > 0)
                picked.Add(text);
        }

        var list = new List<string>();
        foreach (var kind in Kinds)
        {
            if (picked.Contains(kind))
                list.Add(kind);
        }

        return list.ToArray();
    }

    public static bool Listed(string path)
    {
        var ext = Path.GetExtension(path);
        if (ext.Length < 2 || ext[0] != '.')
            return false;
        foreach (var kind in Kinds)
        {
            if (ext[1..].Equals(kind, StringComparison.OrdinalIgnoreCase))
                return true;
        }

        return false;
    }
}

readonly record struct ChromeColorSet(
    string? Bg = null,
    string? Panel = null,
    string? Title = null,
    string? Text = null,
    string? Muted = null,
    string? Line = null,
    string? Hover = null,
    string? Pressed = null,
    string? Danger = null,
    string? Success = null)
{
    public bool IsEmpty => Bg == null && Panel == null && Title == null && Text == null && Muted == null && Line == null && Hover == null && Pressed == null && Danger == null && Success == null;
}

readonly record struct ThemeColors(ChromeColorSet Light, ChromeColorSet Dark)
{
    public static ThemeColors Empty => new(new ChromeColorSet(), new ChromeColorSet());

    public bool IsEmpty => Light.IsEmpty && Dark.IsEmpty;
}

static class ThemeColorText
{
    public static ThemeColors Parse(JsonElement root)
    {
        if (root.ValueKind != JsonValueKind.Object)
            return ThemeColors.Empty;
        return new ThemeColors(ReadSide(root, "light"), ReadSide(root, "dark"));
    }

    public static Dictionary<string, string> Map(ChromeColorSet set)
    {
        var map = new Dictionary<string, string>();
        Add(map, "bg", set.Bg);
        Add(map, "panel", set.Panel);
        Add(map, "title", set.Title);
        Add(map, "text", set.Text);
        Add(map, "muted", set.Muted);
        Add(map, "line", set.Line);
        Add(map, "hover", set.Hover);
        Add(map, "pressed", set.Pressed);
        Add(map, "danger", set.Danger);
        Add(map, "success", set.Success);
        return map;
    }

    static void Add(Dictionary<string, string> map, string key, string? value)
    {
        if (value != null)
            map[key] = value;
    }

    static ChromeColorSet ReadSide(JsonElement root, string name)
    {
        if (!root.TryGetProperty(name, out var side) || side.ValueKind != JsonValueKind.Object)
            return new ChromeColorSet();
        return new ChromeColorSet(
            Hex(side, "bg"),
            Hex(side, "panel"),
            Hex(side, "title"),
            Hex(side, "text"),
            Hex(side, "muted"),
            Hex(side, "line"),
            Hex(side, "hover"),
            Hex(side, "pressed"),
            Hex(side, "danger"),
            Hex(side, "success"));
    }

    static string? Hex(JsonElement side, string name)
    {
        if (!side.TryGetProperty(name, out var value) || value.ValueKind != JsonValueKind.String)
            return null;
        return RgbColor.TryParse(value.GetString(), out var color) ? color.ToHex() : null;
    }
}

readonly record struct AppAppearanceState(
    AppThemeChoice Theme,
    RgbColor? Accent,
    double Scale = 1,
    bool LockPanels = false,
    PanelStartup StartupPanels = PanelStartup.None,
    string StartupTemplate = "",
    bool ShowWav = true,
    string[]? ExplorerFiles = null,
    string SpecPalette = SpecPalettes.Default,
    ThemeColors Colors = default);

// 配布画面の全体倍率。50% から 200% まで、10% 刻み。
static class UiScale
{
    public const double Default = 1;

    public static double Clamp(double scale)
    {
        if (!double.IsFinite(scale))
            return Default;
        var stepped = Math.Round(scale * 10, MidpointRounding.AwayFromZero) / 10;
        if (stepped < 0.5)
            return 0.5;
        if (stepped > 2)
            return 2;
        return stepped;
    }
}

static class SpecPalettes
{
    public const string Default = "flame";

    public static string Parse(string? text)
    {
        var name = text?.Trim().ToLowerInvariant();
        return name is "flame" or "plasma" or "forest" or "sea" or "heat" or "gray" ? name : Default;
    }
}

static class AppThemes
{
    public static AppThemeChoice Parse(string? text) => text?.Trim().ToLowerInvariant() switch
    {
        "light" => AppThemeChoice.Light,
        "dark" => AppThemeChoice.Dark,
        _ => AppThemeChoice.System,
    };

    public static string FileName(AppThemeChoice theme) => theme switch
    {
        AppThemeChoice.Light => "light",
        AppThemeChoice.Dark => "dark",
        _ => "system",
    };
}

// 暗い画面では明るい段階、明るい画面では暗い段階をボタンに使う。
static class AccentPalette
{
    public readonly record struct Shades(
        RgbColor Base,
        RgbColor Light1,
        RgbColor Light2,
        RgbColor Light3,
        RgbColor Dark1,
        RgbColor Dark2,
        RgbColor Dark3);

    public static Shades Create(RgbColor color)
    {
        var (hue, saturation, lightness) = ToHsl(color);
        return new Shades(
            color,
            FromHsl(hue, saturation * 0.92, lightness + 0.12),
            FromHsl(hue, saturation * 0.78, lightness + 0.28),
            FromHsl(hue, saturation * 0.60, lightness + 0.46),
            FromHsl(hue, Math.Min(1, saturation * 1.05), lightness - 0.10),
            FromHsl(hue, Math.Min(1, saturation * 1.08), lightness - 0.22),
            FromHsl(hue, Math.Min(1, saturation * 1.10), lightness - 0.36));
    }

    // この明るさより上なら、アクセントの上の文字は黒の方が読める。
    public static bool PrefersDarkText(RgbColor fill) => Luminance(fill) > 0.179;

    // 明るい面のボタンは白文字が読める濃さ、暗い面のボタンは黒文字が読める明るさにする。
    public readonly record struct SurfacePaint(RgbColor Fill, RgbColor Ink, RgbColor AccentText);

    public static SurfacePaint ForSurface(RgbColor color, bool lightSurface)
    {
        var luminance = Luminance(color);
        if (lightSurface)
        {
            var fill = luminance <= 0.16 ? color : AdjustLuminance(color, 0.16);
            var text = luminance <= 0.20 ? color : AdjustLuminance(color, 0.16);
            return new SurfacePaint(fill, new RgbColor(255, 255, 255), text);
        }

        var lightFill = luminance is >= 0.38 and <= 0.70 ? color : AdjustLuminance(color, luminance > 0.70 ? 0.62 : 0.50);
        var lightText = luminance is >= 0.48 and <= 0.82 ? color : AdjustLuminance(color, luminance > 0.82 ? 0.70 : 0.60);
        return new SurfacePaint(lightFill, new RgbColor(0, 0, 0), lightText);
    }

    static RgbColor AdjustLuminance(RgbColor color, double target)
    {
        var (hue, saturation, _) = ToHsl(color);
        var adjusted = Math.Clamp(saturation * (target < Luminance(color) ? 1.15 : 0.92), 0, 1);
        var lo = 0d;
        var hi = 0.95;
        for (var i = 0; i < 24; i++)
        {
            var mid = (lo + hi) / 2;
            if (Luminance(FromHsl(hue, adjusted, mid)) < target)
                lo = mid;
            else
                hi = mid;
        }

        return FromHsl(hue, adjusted, hi);
    }

    public static double Luminance(RgbColor color)
    {
        static double Channel(byte value)
        {
            var s = value / 255d;
            return s <= 0.04045 ? s / 12.92 : Math.Pow((s + 0.055) / 1.055, 2.4);
        }

        return 0.2126 * Channel(color.R) + 0.7152 * Channel(color.G) + 0.0722 * Channel(color.B);
    }

    static (double H, double S, double L) ToHsl(RgbColor color)
    {
        var r = color.R / 255d;
        var g = color.G / 255d;
        var b = color.B / 255d;
        var max = Math.Max(r, Math.Max(g, b));
        var min = Math.Min(r, Math.Min(g, b));
        var lightness = (max + min) / 2;
        var delta = max - min;
        if (delta < 0.00001)
            return (0, 0, lightness);
        var saturation = lightness > 0.5 ? delta / (2 - max - min) : delta / (max + min);
        double hue;
        if (max == r)
            hue = ((g - b) / delta + (g < b ? 6 : 0)) * 60;
        else if (max == g)
            hue = ((b - r) / delta + 2) * 60;
        else
            hue = ((r - g) / delta + 4) * 60;
        return (hue, saturation, lightness);
    }

    static RgbColor FromHsl(double hue, double saturation, double lightness)
    {
        saturation = Math.Clamp(saturation, 0, 1);
        lightness = Math.Clamp(lightness, 0, 1);
        hue = ((hue % 360) + 360) % 360;
        if (saturation <= 0)
        {
            var gray = ToByte(lightness);
            return new RgbColor(gray, gray, gray);
        }

        var c = (1 - Math.Abs(2 * lightness - 1)) * saturation;
        var x = c * (1 - Math.Abs(hue / 60 % 2 - 1));
        var m = lightness - c / 2;
        var (r, g, b) = hue switch
        {
            < 60 => (c, x, 0d),
            < 120 => (x, c, 0d),
            < 180 => (0d, c, x),
            < 240 => (0d, x, c),
            < 300 => (x, 0d, c),
            _ => (c, 0d, x),
        };
        return new RgbColor(ToByte(r + m), ToByte(g + m), ToByte(b + m));
    }

    static byte ToByte(double channel) => (byte)Math.Clamp((int)Math.Round(channel * 255), 0, 255);
}

static class AppAppearanceStore
{
    public static AppAppearanceState Read(string path)
    {
        var file = JsonFiles.Read<AppAppearanceFile>(path);
        RgbColor? accent = RgbColor.TryParse(file?.Accent, out var color) ? color : null;
        var scale = file?.Scale is double value ? UiScale.Clamp(value) : UiScale.Default;
        return new AppAppearanceState(
            AppThemes.Parse(file?.Theme),
            accent,
            scale,
            file?.LockPanels == true,
            PanelStartupText.Parse(file?.StartupPanels),
            file?.StartupTemplate?.Trim() ?? "",
            file?.ShowWav != false,
            ExplorerFileSet.Normalize(file?.ExplorerFiles),
            SpecPalettes.Parse(file?.SpecPalette),
            ReadColors(file?.Colors));
    }

    static ThemeColors ReadColors(ThemeColorsFile? file)
    {
        if (file == null)
            return ThemeColors.Empty;
        return new ThemeColors(ReadSet(file.Light), ReadSet(file.Dark));
    }

    static ChromeColorSet ReadSet(ChromeColorsFile? file)
    {
        if (file == null)
            return new ChromeColorSet();
        return new ChromeColorSet(
            Hex(file.Bg),
            Hex(file.Panel),
            Hex(file.Title),
            Hex(file.Text),
            Hex(file.Muted),
            Hex(file.Line),
            Hex(file.Hover),
            Hex(file.Pressed),
            Hex(file.Danger),
            Hex(file.Success));
    }

    static string? Hex(string? text) => RgbColor.TryParse(text, out var color) ? color.ToHex() : null;

    public static void Write(string path, AppAppearanceState state)
    {
        JsonFiles.Write(path, new AppAppearanceFile
        {
            Theme = AppThemes.FileName(state.Theme),
            Accent = state.Accent?.ToHex(),
            Scale = UiScale.Clamp(state.Scale),
            LockPanels = state.LockPanels,
            StartupPanels = PanelStartupText.FileName(state.StartupPanels),
            StartupTemplate = state.StartupTemplate,
            ShowWav = state.ShowWav,
            ExplorerFiles = state.ExplorerFiles,
            SpecPalette = state.SpecPalette,
            Colors = state.Colors.IsEmpty ? null : new ThemeColorsFile
            {
                Light = WriteSet(state.Colors.Light),
                Dark = WriteSet(state.Colors.Dark),
            },
        }, JsonFiles.OptionsIgnoringNull);
    }

    static ChromeColorsFile? WriteSet(ChromeColorSet set)
    {
        if (set.IsEmpty)
            return null;
        return new ChromeColorsFile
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

    sealed class AppAppearanceFile
    {
        public string Theme { get; set; } = "system";

        public string? Accent { get; set; }

        public double? Scale { get; set; }

        public bool LockPanels { get; set; }

        public string? StartupPanels { get; set; }

        public string? StartupTemplate { get; set; }

        public bool ShowWav { get; set; } = true;

        public string[]? ExplorerFiles { get; set; }

        public string? SpecPalette { get; set; }

        public ThemeColorsFile? Colors { get; set; }
    }

    sealed class ThemeColorsFile
    {
        public ChromeColorsFile? Light { get; set; }

        public ChromeColorsFile? Dark { get; set; }
    }

    sealed class ChromeColorsFile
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
}

static class AppAppearance
{
    public static AppThemeChoice Theme { get; private set; } = AppThemeChoice.System;

    public static RgbColor? Accent { get; private set; }

    public static double Scale { get; private set; } = UiScale.Default;

    public static bool LockPanels { get; private set; }

    public static PanelStartup StartupPanels { get; private set; } = PanelStartup.None;

    public static string StartupTemplate { get; private set; } = "";

    public static string[] ExplorerFiles { get; private set; } = ["wav"];

    public static string SpecPalette { get; private set; } = SpecPalettes.Default;

    public static ThemeColors Colors { get; private set; } = ThemeColors.Empty;

    public static bool ShowWav { get; private set; } = true;

    public static event Action? Changed;

    public static void Load()
    {
        var state = AppAppearanceStore.Read(AppPaths.AppearanceFile);
        Theme = state.Theme;
        Accent = state.Accent;
        Scale = state.Scale;
        LockPanels = state.LockPanels;
        StartupPanels = state.StartupPanels;
        StartupTemplate = state.StartupTemplate;
        ShowWav = state.ShowWav;
        ExplorerFiles = state.ExplorerFiles ?? ["wav"];
        SpecPalette = state.SpecPalette;
        Colors = state.Colors;
    }

    public static void SaveTheme(AppThemeChoice theme)
    {
        if (Theme == theme)
            return;
        Theme = theme;
        AppAppearanceStore.Write(AppPaths.AppearanceFile, Current());
    }

    public static void SaveAccent(RgbColor? accent)
    {
        if (Accent == accent)
            return;
        Accent = accent;
        AppAppearanceStore.Write(AppPaths.AppearanceFile, Current());
    }

    public static void SaveScale(double scale)
    {
        scale = UiScale.Clamp(scale);
        if (Scale == scale)
            return;
        Scale = scale;
        AppAppearanceStore.Write(AppPaths.AppearanceFile, Current());
    }

    public static void SaveLockPanels(bool locked)
    {
        if (LockPanels == locked)
            return;
        LockPanels = locked;
        AppAppearanceStore.Write(AppPaths.AppearanceFile, Current());
    }

    public static void SaveStartup(PanelStartup panels, string? template)
    {
        template = (template ?? "").Trim();
        if (StartupPanels == panels && StartupTemplate == template)
            return;
        StartupPanels = panels;
        StartupTemplate = template;
        AppAppearanceStore.Write(AppPaths.AppearanceFile, Current());
    }

    public static void SaveShowWav(bool show)
    {
        if (ShowWav == show)
            return;
        ShowWav = show;
        AppAppearanceStore.Write(AppPaths.AppearanceFile, Current());
    }

    public static void SaveExplorerFiles(string[] files)
    {
        files = ExplorerFileSet.Normalize(files);
        if (SameFiles(ExplorerFiles, files))
            return;
        ExplorerFiles = files;
        AppAppearanceStore.Write(AppPaths.AppearanceFile, Current());
    }

    public static void SaveColors(ThemeColors colors)
    {
        if (Colors == colors)
            return;
        Colors = colors;
        AppAppearanceStore.Write(AppPaths.AppearanceFile, Current());
    }

    public static void SaveSpecPalette(string? palette)
    {
        palette = SpecPalettes.Parse(palette);
        if (SpecPalette == palette)
            return;
        SpecPalette = palette;
        AppAppearanceStore.Write(AppPaths.AppearanceFile, Current());
    }

    static bool SameFiles(string[] left, string[] right)
    {
        if (left.Length != right.Length)
            return false;
        for (var i = 0; i < left.Length; i++)
        {
            if (!string.Equals(left[i], right[i], StringComparison.Ordinal))
                return false;
        }

        return true;
    }

    static AppAppearanceState Current() => new(Theme, Accent, Scale, LockPanels, StartupPanels, StartupTemplate, ShowWav, ExplorerFiles, SpecPalette, Colors);

    public static void RaiseChanged() => Changed?.Invoke();
}
