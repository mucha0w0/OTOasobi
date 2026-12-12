using System.Text.Json.Nodes;
using OTOcetera;

namespace OtoParity;

[CollectionDefinition("FolderState", DisableParallelization = true)]
public class FolderStateCollection;

[Collection("FolderState")]
public class VoiceFolderTests : IDisposable
{
    readonly string _root = Path.Combine(Path.GetTempPath(), "oto-voice-" + Guid.NewGuid().ToString("N"));

    public VoiceFolderTests()
    {
        Directory.CreateDirectory(_root);
    }

    public void Dispose()
    {
        FolderState.Bind(null);
        if (Directory.Exists(_root))
            Directory.Delete(_root, true);
    }

    [Fact]
    public void Lists_pitch_folders_and_skips_original()
    {
        Directory.CreateDirectory(Path.Combine(_root, "G3"));
        Directory.CreateDirectory(Path.Combine(_root, "original"));
        Directory.CreateDirectory(Path.Combine(_root, "D4"));
        Assert.Equal(["D4", "G3"], VoiceFolder.Names(_root));
        Assert.True(VoiceFolder.TryResolve(_root, "G3", out var full));
        Assert.Equal(Path.GetFullPath(Path.Combine(_root, "G3")), full);
        Assert.Equal("この名前は使えません。", VoiceFolder.Create(_root, "original", out _));
        Assert.Null(VoiceFolder.Create(_root, "A4", out var created));
        Assert.Equal("A4", created);
        Assert.True(Directory.Exists(Path.Combine(_root, "A4")));
    }

    [Fact]
    public void Tree_lists_wavs_in_the_root_and_each_pitch_folder()
    {
        File.WriteAllBytes(Path.Combine(_root, "あ.wav"), []);
        File.WriteAllBytes(Path.Combine(_root, "あ.frq"), []);
        File.WriteAllText(Path.Combine(_root, "readme.txt"), "");
        File.WriteAllText(Path.Combine(_root, "oto.ini"), "");
        File.WriteAllText(Path.Combine(_root, "notes.md"), "");
        Directory.CreateDirectory(Path.Combine(_root, "original"));
        File.WriteAllBytes(Path.Combine(_root, "original", "控え.wav"), []);
        Directory.CreateDirectory(Path.Combine(_root, "G3"));
        File.WriteAllBytes(Path.Combine(_root, "G3", "い.wav"), []);
        File.WriteAllText(Path.Combine(_root, "G3", "character.yaml"), "");
        var tree = VoiceFolder.Tree(_root);
        Assert.Equal(["", "G3"], tree.Select(row => row.Name));
        Assert.Equal(["oto.ini", "readme.txt", "あ.frq", "あ.wav"], tree[0].Files);
        Assert.Equal(["character.yaml", "い.wav"], tree[1].Files);
    }

    [Fact]
    public void Keeps_pitch_session_apart_and_shares_the_recording_list()
    {
        var project = Path.Combine(_root, "音.otcpj");
        File.WriteAllText(project, "");
        var pitch = Path.Combine(_root, "G3");
        Directory.CreateDirectory(pitch);
        FolderState.Bind(project);
        FolderState.WriteSection(_root, "session", JsonValue.Create("root"));
        FolderState.WriteSection(pitch, "session", JsonValue.Create("g3"));
        FolderState.WriteSection(pitch, "recording", JsonValue.Create("list"));
        FolderState.WriteSection(pitch, "cache", JsonValue.Create("pitch"));
        FolderState.ClearCache(pitch);
        Assert.Equal("root", Text(FolderState.Section(_root, "session")));
        Assert.Equal("g3", Text(FolderState.Section(pitch, "session")));
        Assert.Equal("list", Text(FolderState.Section(_root, "recording")));
        Assert.Equal("list", Text(FolderState.Section(pitch, "recording")));
        Assert.Null(FolderState.Section(pitch, "cache"));
        Assert.Equal("", VoiceFolder.Remembered(_root));
        VoiceFolder.Remember(_root, "G3");
        Assert.Equal("G3", VoiceFolder.Remembered(_root));
    }

    [Fact]
    public void Reads_and_writes_prefix_map_rows()
    {
        var text = "C4\tA4\\\t\r\nD4\t\tD4\r\nD4\t\t上\r\nnot a row\r\n";
        File.WriteAllBytes(Path.Combine(_root, "prefix.map"), VoicebankText.EncodeText(text, VoicebankText.ShiftJis));
        var rows = PrefixMap.Read(_root);
        Assert.Equal(84, rows.Length);
        Assert.Equal("C1", rows[0].Note);
        Assert.Equal("B7", rows[^1].Note);
        var c4 = rows.Single(row => row.Note == "C4");
        Assert.Equal(@"A4\", c4.Prefix);
        Assert.Equal("", c4.Suffix);
        Assert.Equal("上", rows.Single(row => row.Note == "D4").Suffix);
        Assert.Null(PrefixMap.Write(_root, "F4", "強", "↓"));
        var again = PrefixMap.Read(_root);
        Assert.Equal("強", again.Single(row => row.Note == "F4").Prefix);
        Assert.Equal("↓", again.Single(row => row.Note == "F4").Suffix);
        Assert.Equal(@"A4\", again.Single(row => row.Note == "C4").Prefix);
        Assert.Equal("音名が違います。", PrefixMap.Write(_root, "H4", "", ""));
    }

    [Fact]
    public void CreatesAnEmptyPrefixMapWithoutReplacingOne()
    {
        Assert.Null(PrefixMap.CreateEmpty(_root));
        var path = Path.Combine(_root, PrefixMap.FileName);
        Assert.Empty(File.ReadAllBytes(path));
        File.WriteAllBytes(path, VoicebankText.EncodeText("C4\t\tあ\r\n", VoicebankText.ShiftJis));
        Assert.Null(PrefixMap.CreateEmpty(_root));
        Assert.Equal("あ", PrefixMap.Read(_root).Single(row => row.Note == "C4").Suffix);
    }

    static string? Text(JsonNode? node) =>
        node is JsonValue value && value.TryGetValue<string>(out var text) ? text : null;
}
