using OTOcetera;

namespace OtoParity;

public class ProjectFolderTests
{
    [Fact]
    public void CheckNameRejectsEmptyReservedAndIllegalCharacters()
    {
        Assert.Equal("名前を入力してください。", ProjectFolder.CheckName("  ", out _));
        Assert.Equal("この名前は使えません。", ProjectFolder.CheckName("CON", out _));
        Assert.Equal("この名前は使えません。", ProjectFolder.CheckName("..", out _));
        Assert.Equal("フォルダ名に使えない文字があります。", ProjectFolder.CheckName("a/b", out _));
        Assert.Equal("名前の末尾に空白やピリオドは使えません。", ProjectFolder.CheckName("音源.", out _));
        Assert.Null(ProjectFolder.CheckName(" 試し ", out var name));
        Assert.Equal("試し", name);
    }

    [Fact]
    public void CombineStaysInsideTheParent()
    {
        var root = Directory.CreateTempSubdirectory("oto-project-combine");
        try
        {
            var path = ProjectFolder.Combine(root.FullName, "音源");
            Assert.Equal(Path.Combine(root.FullName, "音源"), path);
            Assert.Null(ProjectFolder.Combine(root.FullName, ".."));
        }
        finally
        {
            root.Delete(true);
        }
    }

    [Fact]
    public void WriteStoresTheNameInCharacterFiles()
    {
        var root = Directory.CreateTempSubdirectory("oto-project-write");
        try
        {
            ProjectFolder.Write(root.FullName, "試し");
            var character = VoicebankText.ParseCharacter(VoicebankText.Decode(File.ReadAllBytes(Path.Combine(root.FullName, "character.txt"))));
            var yaml = VoicebankText.ReadYaml(File.ReadAllText(Path.Combine(root.FullName, "character.yaml")));
            Assert.Equal("試し", character.Name);
            Assert.Equal("試し", yaml.Name);
            Assert.Equal(VoicebankText.ShiftJis, yaml.TextFileEncoding);
        }
        finally
        {
            root.Delete(true);
        }
    }

    [Fact]
    public void CheckVoiceNameAllowsCharactersThatCannotBeAFolder()
    {
        Assert.Null(ProjectFolder.CheckVoiceName("音源:1", out var name));
        Assert.Equal("音源:1", name);
        Assert.Equal("フォルダ名に使えない文字があります。", ProjectFolder.CheckName("音源:1", out _));
        Assert.Equal("名前を入力してください。", ProjectFolder.CheckVoiceName("  ", out _));
    }

    [Fact]
    public void ReadNameUsesCharacterTxt()
    {
        var root = Directory.CreateTempSubdirectory("oto-project-read");
        try
        {
            Assert.Equal("", ProjectFolder.ReadName(root.FullName));
            ProjectFolder.Write(root.FullName, "試し");
            Assert.Equal("試し", ProjectFolder.ReadName(root.FullName));
        }
        finally
        {
            root.Delete(true);
        }
    }

    [Fact]
    public void StoreNameKeepsAnUnchangedCharacterFileAndUpdatesADifferentName()
    {
        var root = Directory.CreateTempSubdirectory("oto-project-store");
        try
        {
            ProjectFolder.Write(root.FullName, "試し");
            var characterPath = Path.Combine(root.FullName, "character.txt");
            var before = File.ReadAllBytes(characterPath);
            Assert.Null(ProjectFolder.StoreName(root.FullName, "試し"));
            Assert.Equal(before, File.ReadAllBytes(characterPath));

            File.WriteAllBytes(characterPath, VoicebankText.EncodeText("name=旧名\r\nauthor=作者\r\n", VoicebankText.Utf8Name));
            Assert.Null(ProjectFolder.StoreName(root.FullName, "新名"));
            var character = VoicebankText.ParseCharacter(VoicebankText.Decode(File.ReadAllBytes(characterPath)));
            var yaml = VoicebankText.ReadYaml(File.ReadAllText(Path.Combine(root.FullName, "character.yaml")));
            Assert.Equal("新名", character.Name);
            Assert.Equal("作者", character.Author);
            Assert.Equal("新名", yaml.Name);
            Assert.False(ProjectFolder.HasProject(root.FullName));
            File.WriteAllBytes(Path.Combine(root.FullName, "音源.ocp"), []);
            Assert.True(ProjectFolder.HasProject(root.FullName));
            var stem = Path.GetFileName(root.FullName);
            Assert.Equal(Path.Combine(root.FullName, stem + ".otcpj"), ProjectFolder.ProjectFile(root.FullName));
        }
        finally
        {
            root.Delete(true);
        }
    }

    [Fact]
    public void PreviousExtensionCountsAsAProjectAndRenamesWhenOpened()
    {
        var root = Directory.CreateTempSubdirectory("oto-project-legacy");
        try
        {
            var previous = Path.Combine(root.FullName, "音源.otocetera");
            File.WriteAllText(previous, "{\"version\":1}");
            Assert.True(ProjectFolder.HasProject(root.FullName));
            var opened = FolderState.UseCurrent(previous);
            Assert.Equal(Path.Combine(root.FullName, "音源.otcpj"), opened);
            var older = Path.Combine(root.FullName, "音源.ocp");
            File.WriteAllText(older, "middle");
            Assert.Equal(older, FolderState.UseCurrent(older));
            Assert.Equal("middle", File.ReadAllText(older));
            Assert.False(File.Exists(previous));
            Assert.Equal("{\"version\":1}", File.ReadAllText(opened));

            File.WriteAllText(previous, "older");
            File.WriteAllText(opened, "current");
            Assert.Equal(previous, FolderState.UseCurrent(previous));
            Assert.Equal("current", File.ReadAllText(opened));
            Assert.Equal("older", File.ReadAllText(previous));

            var alone = Directory.CreateDirectory(Path.Combine(root.FullName, "alone"));
            var middle = Path.Combine(alone.FullName, "音源.ocp");
            File.WriteAllText(middle, "only");
            var renamed = FolderState.UseCurrent(middle);
            Assert.Equal(Path.Combine(alone.FullName, "音源.otcpj"), renamed);
            Assert.Equal("only", File.ReadAllText(renamed));
            Assert.False(File.Exists(middle));
        }
        finally
        {
            root.Delete(true);
        }
    }
}
