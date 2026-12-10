namespace OtoParity;

public class PrefixColorTests : IDisposable
{
    readonly string _root = Path.Combine(Path.GetTempPath(), "oto-color-" + Guid.NewGuid().ToString("N"));

    public PrefixColorTests() => Directory.CreateDirectory(_root);

    public void Dispose()
    {
        if (Directory.Exists(_root))
            Directory.Delete(_root, true);
    }

    [Fact]
    public void PlainMapStaysOutOfYaml()
    {
        Assert.Null(OTOcetera.PrefixMap.Write(_root, "D4", "", "D4"));
        Assert.Null(OTOcetera.PrefixColors.SetCell(_root, "", "F4", "", "F4", true));
        Assert.False(File.Exists(Path.Combine(_root, "character.yaml")));
        var book = OTOcetera.PrefixColors.Read(_root);
        Assert.Equal("D4", Shown(book, "", "D4"));
        Assert.Equal("F4", Shown(book, "", "F4"));
        Assert.Equal("音名が違います。", OTOcetera.PrefixColors.SetCell(_root, "", "H4", "", "", true));
    }

    [Fact]
    public void YamlMainWinsAndKeepsOtherKeys()
    {
        File.WriteAllText(Path.Combine(_root, "character.yaml"), """
            default_phonemizer: OpenUtau.Plugin.Builtin.JapaneseVCVPhonemizer
            subbanks:
            - color: ""
              prefix: ""
              suffix: "A3"
              tone_ranges:
              - "C1-C4"
            - color: ""
              prefix: ""
              suffix: "A"
              tone_ranges:
              - "C#4"
            - color: ""
              prefix: ""
              suffix: "LONG"
              tone_ranges:
              - "C#4"
            - color: "Clear"
              prefix: ""
              suffix: "C"
              tone_ranges:
              - "F4-B7"

            """);
        Assert.Null(OTOcetera.PrefixMap.Write(_root, "D4", "", "MAP"));
        var book = OTOcetera.PrefixColors.Read(_root);
        Assert.Equal("A3", Shown(book, "", "C4"));
        Assert.Equal("LONG", Shown(book, "", "C#4"));
        Assert.Equal("", Shown(book, "", "D4"));
        Assert.False(Set(book, "Clear", "C4"));
        Assert.Equal("A3", Shown(book, "Clear", "C4"));
        Assert.True(Set(book, "Clear", "F4"));
        Assert.Equal("C", Shown(book, "Clear", "F4"));

        Assert.Null(OTOcetera.PrefixColors.SetCell(_root, "Clear", "D4", "", "X", true));
        var edited = OTOcetera.PrefixColors.Read(_root);
        Assert.True(Set(edited, "Clear", "D4"));
        Assert.Equal("X", Shown(edited, "Clear", "D4"));
        Assert.False(Set(edited, "Clear", "C4"));
        Assert.Equal("A3", Shown(edited, "Clear", "C4"));
        var yaml = File.ReadAllText(Path.Combine(_root, "character.yaml"));
        Assert.Contains("default_phonemizer: OpenUtau.Plugin.Builtin.JapaneseVCVPhonemizer", yaml, StringComparison.Ordinal);
        Assert.Contains("suffix: \"X\"", yaml, StringComparison.Ordinal);

        Assert.Null(OTOcetera.PrefixColors.SetCell(_root, "", "E4", "", "E", true));
        var map = OTOcetera.PrefixMap.Read(_root);
        Assert.Equal("A3", map.Single(row => row.Note == "C4").Suffix);
        Assert.Equal("", map.Single(row => row.Note == "D4").Suffix);
        Assert.Equal("E", map.Single(row => row.Note == "E4").Suffix);
        Assert.Contains("default_phonemizer", File.ReadAllText(Path.Combine(_root, "character.yaml")), StringComparison.Ordinal);
    }

    [Fact]
    public void AddingAColorCopiesTheMainMapAndDeletingTheLastRemovesSubbanks()
    {
        Assert.Null(OTOcetera.PrefixMap.Write(_root, "C4", "", "A3"));
        File.WriteAllText(Path.Combine(_root, "character.yaml"), "default_phonemizer: keep\n");
        Assert.Null(OTOcetera.PrefixColors.AddColor(_root, "強", null));
        var added = OTOcetera.PrefixColors.Read(_root);
        Assert.Equal("A3", Shown(added, "強", "C4"));
        Assert.True(Set(added, "強", "C4"));
        Assert.Equal("同じ色があります。", OTOcetera.PrefixColors.AddColor(_root, "強", null));
        Assert.Equal("色の名前が空です。", OTOcetera.PrefixColors.AddColor(_root, "  ", null));
        Assert.Null(OTOcetera.PrefixColors.AddColor(_root, "Clear", null));
        Assert.Null(OTOcetera.PrefixColors.DeleteColor(_root, "Clear"));
        Assert.Contains("強", File.ReadAllText(Path.Combine(_root, "character.yaml")), StringComparison.Ordinal);
        Assert.Null(OTOcetera.PrefixColors.DeleteColor(_root, "強"));
        var yaml = File.ReadAllText(Path.Combine(_root, "character.yaml"));
        Assert.DoesNotContain("subbanks", yaml, StringComparison.Ordinal);
        Assert.Contains("default_phonemizer: keep", yaml, StringComparison.Ordinal);
        Assert.Equal("A3", OTOcetera.PrefixMap.Read(_root).Single(row => row.Note == "C4").Suffix);
        Assert.Equal("通常は削除できません。", OTOcetera.PrefixColors.DeleteColor(_root, ""));
    }

    [Fact]
    public void MainRejectsTextThatShiftJisCannotStore()
    {
        File.WriteAllBytes(
            Path.Combine(_root, "prefix.map"),
            OTOcetera.VoicebankText.EncodeText("C4\t\tあ\r\n", OTOcetera.VoicebankText.ShiftJis));
        Assert.Equal(
            "prefix.map に、Shift_JIS で保存できない文字があります。",
            OTOcetera.PrefixColors.SetCell(_root, "", "D4", "", "😀", true));
        Assert.False(File.Exists(Path.Combine(_root, "character.yaml")));
        Assert.Equal("あ", OTOcetera.PrefixMap.Read(_root).Single(row => row.Note == "C4").Suffix);
        Assert.Equal("", OTOcetera.PrefixMap.Read(_root).Single(row => row.Note == "D4").Suffix);
    }

    static string Shown(OTOcetera.VoiceBook book, string color, string note)
    {
        var main = book.Colors[0];
        var found = book.Colors.Single(item => item.Name == color);
        var index = Array.IndexOf(OTOcetera.PrefixMap.Notes, note);
        return OTOcetera.PrefixColors.Shown(found, index, main).Suffix;
    }

    static bool Set(OTOcetera.VoiceBook book, string color, string note)
    {
        var found = book.Colors.Single(item => item.Name == color);
        return found.Set[Array.IndexOf(OTOcetera.PrefixMap.Notes, note)];
    }
}
