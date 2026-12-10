using System.IO.Compression;
using System.Text;
using OTOcetera;

namespace OtoParity;

public class VoicePackTests
{
    [Fact]
    public void WritesTheFolderNameAtTheRoot()
    {
        var root = TempRoot();
        var source = Path.Combine(root, "試し");
        Directory.CreateDirectory(Path.Combine(source, "sub"));
        File.WriteAllText(Path.Combine(source, "あ.txt"), "a", Encoding.UTF8);
        File.WriteAllText(Path.Combine(source, "sub", "b.txt"), "b", Encoding.UTF8);
        var destination = Path.Combine(root, "out.zip");
        try
        {
            VoicePack.WriteZip(source, destination);
            using var zip = ZipFile.OpenRead(destination);
            Assert.Equal("a", ReadText(zip, "試し/あ.txt"));
            Assert.Equal("b", ReadText(zip, "試し/sub/b.txt"));
        }
        finally
        {
            Directory.Delete(root, true);
        }
    }

    [Fact]
    public void OmitsTheArchiveWhenTheDestinationIsInsideTheFolder()
    {
        var root = TempRoot();
        var source = Path.Combine(root, "bank");
        Directory.CreateDirectory(source);
        File.WriteAllText(Path.Combine(source, "a.txt"), "a", Encoding.UTF8);
        var inside = Path.Combine(source, "out.zip");
        try
        {
            VoicePack.WriteZip(source, inside);
            using var zip = ZipFile.OpenRead(inside);
            Assert.Equal("a", ReadText(zip, "bank/a.txt"));
            Assert.DoesNotContain(zip.Entries, entry => entry.Name.Equals("out.zip", StringComparison.OrdinalIgnoreCase));
        }
        finally
        {
            Directory.Delete(root, true);
        }
    }

    [Fact]
    public void MissingFolderFails()
    {
        var destination = Path.Combine(Path.GetTempPath(), Guid.NewGuid().ToString("N") + ".zip");
        var error = Assert.Throws<DirectoryNotFoundException>(() => VoicePack.WriteZip(Path.Combine(Path.GetTempPath(), Guid.NewGuid().ToString("N")), destination));
        Assert.Equal("音源フォルダがありません。", error.Message);
        Assert.False(File.Exists(destination));
    }

    static string TempRoot() => Directory.CreateDirectory(Path.Combine(Path.GetTempPath(), "otocetera-pack-" + Guid.NewGuid().ToString("N"))).FullName;

    static string ReadText(ZipArchive zip, string name)
    {
        var entry = zip.GetEntry(name);
        Assert.NotNull(entry);
        using var reader = new StreamReader(entry.Open(), Encoding.UTF8);
        return reader.ReadToEnd();
    }
}
