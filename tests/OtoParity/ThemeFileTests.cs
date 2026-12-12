using OTOcetera;

namespace OtoParity;

public class ThemeFileTests
{
    [Fact]
    public void RoundTripKeepsAccentAndBothTones()
    {
        var paint = ThemeFile.Capture(
            new RgbColor(0x11, 0x22, 0x33),
            new ThemeColors(
                new ChromeColorSet(Bg: "#abcdef", Hover: "#010203"),
                new ChromeColorSet(Panel: "222226")));

        Assert.Null(ThemeFile.TryParse(ThemeFile.ToJson(paint), out var loaded));
        Assert.Equal("#112233", loaded.Accent);
        Assert.Equal("#ABCDEF", loaded.Colors.Light.Bg);
        Assert.Equal("#010203", loaded.Colors.Light.Hover);
        Assert.Null(loaded.Colors.Light.Panel);
        Assert.Equal("#222226", loaded.Colors.Dark.Panel);
        Assert.Null(loaded.Colors.Dark.Bg);
        Assert.DoesNotContain("\"scale\"", ThemeFile.ToJson(paint), StringComparison.Ordinal);
        Assert.DoesNotContain("\"theme\"", ThemeFile.ToJson(paint), StringComparison.Ordinal);
    }

    [Fact]
    public void EmptyThemeOmitsAccentAndColors()
    {
        var json = ThemeFile.ToJson(ThemeFile.Capture(null, ThemeColors.Empty));
        Assert.DoesNotContain("accent", json, StringComparison.Ordinal);
        Assert.DoesNotContain("colors", json, StringComparison.Ordinal);
        Assert.Null(ThemeFile.TryParse(json, out var loaded));
        Assert.Null(loaded.Accent);
        Assert.True(loaded.Colors.IsEmpty);
    }

    [Fact]
    public void DropsUnknownAndInvalidColors()
    {
        const string json = """
            {
              "kind": "otocetera-theme",
              "version": 1,
              "accent": "red",
              "colors": { "light": { "bg": "#abcdef", "nope": "#111111", "hover": "red" }, "dark": { "panel": "222226" } }
            }
            """;

        Assert.Null(ThemeFile.TryParse(json, out var loaded));
        Assert.Null(loaded.Accent);
        Assert.Equal("#ABCDEF", loaded.Colors.Light.Bg);
        Assert.Null(loaded.Colors.Light.Hover);
        Assert.Equal("#222226", loaded.Colors.Dark.Panel);
    }

    [Fact]
    public void RejectsAFileThatIsNotATheme()
    {
        Assert.Equal("テーマを読めません。", ThemeFile.TryParse("{", out _));
        Assert.Equal("テーマを読めません。", ThemeFile.TryParse("""{"kind":"otocetera-template","version":1}""", out _));
        Assert.Equal("テーマを読めません。", ThemeFile.TryParse("""{"kind":"otocetera-theme","version":2}""", out _));
        Assert.Equal("テーマを読めません。", ThemeFile.TryParse("""{"kind":"otocetera-theme","version":1,"colors":[]}""", out _));
    }

    [Fact]
    public void FileNameDropsTheExtensionAndInvalidCharacters()
    {
        Assert.Equal("海", ThemeFile.FileName("海.otctm"));
        Assert.Equal("海", ThemeFile.FileName("海.otm"));
        Assert.Equal("海", ThemeFile.FileName("海.OTM"));
        Assert.Equal("テーマ", ThemeFile.FileName(" .otctm "));
        Assert.Equal("ab", ThemeFile.FileName("a:b"));
    }

    [Fact]
    public void CaptionUsesTheFileNameAndTheParentWhenNamesMatch()
    {
        string[] paths = [@"C:\a\海.otctm", @"D:\b\海.otm", @"C:\a\森.otctm"];
        Assert.Equal("海 (a)", ThemeLibrary.Caption(paths[0], paths));
        Assert.Equal("海 (b)", ThemeLibrary.Caption(paths[1], paths));
        Assert.Equal("森", ThemeLibrary.Caption(paths[2], paths));
    }
}
