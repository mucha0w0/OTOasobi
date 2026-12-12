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
    public void OmitsCheckedJunkWithoutDeletingTheFolder()
    {
        var root = TempRoot();
        var source = Path.Combine(root, "bank");
        Directory.CreateDirectory(Path.Combine(source, "sub"));
        Directory.CreateDirectory(Path.Combine(source, "$read"));
        Directory.CreateDirectory(Path.Combine(source, "あ.lbp.caches"));
        Directory.CreateDirectory(Path.Combine(source, "__MACOSX"));
        File.WriteAllText(Path.Combine(source, "keep.txt"), "keep", Encoding.UTF8);
        File.WriteAllText(Path.Combine(source, "voice.otcpj"), "ocp", Encoding.UTF8);
        File.WriteAllText(Path.Combine(source, "voice.ocp"), "old", Encoding.UTF8);
        File.WriteAllText(Path.Combine(source, "sub", "$read"), "read", Encoding.UTF8);
        File.WriteAllText(Path.Combine(source, "$read", "inside.txt"), "inside", Encoding.UTF8);
        File.WriteAllText(Path.Combine(source, "a.uspec"), "uspec", Encoding.UTF8);
        File.WriteAllText(Path.Combine(source, "oto.setParam-Scache"), "cache", Encoding.UTF8);
        File.WriteAllText(Path.Combine(source, "あ.lbp.caches", "data.bin"), "lbp", Encoding.UTF8);
        File.WriteAllText(Path.Combine(source, ".DS_Store"), "ds", Encoding.UTF8);
        File.WriteAllText(Path.Combine(source, "__MACOSX", "._keep.txt"), "apple", Encoding.UTF8);
        File.WriteAllText(Path.Combine(source, "note.uspec.txt"), "stay", Encoding.UTF8);
        var destination = Path.Combine(root, "out.zip");
        var omit = new PackOmit(Ocp: true, Read: true, Uspec: true, SetParam: true, Lbp: true, Mac: true);
        try
        {
            VoicePack.WriteZip(source, destination, omit);
            using var zip = ZipFile.OpenRead(destination);
            Assert.Equal("keep", ReadText(zip, "bank/keep.txt"));
            Assert.Equal("stay", ReadText(zip, "bank/note.uspec.txt"));
            Assert.DoesNotContain(zip.Entries, entry => entry.FullName.Contains(".otcpj", StringComparison.OrdinalIgnoreCase) || entry.FullName.Contains(".ocp", StringComparison.OrdinalIgnoreCase));
            Assert.DoesNotContain(zip.Entries, entry => entry.FullName.Contains("$read", StringComparison.OrdinalIgnoreCase));
            Assert.DoesNotContain(zip.Entries, entry => entry.FullName.Contains(".uspec", StringComparison.OrdinalIgnoreCase) && !entry.FullName.EndsWith("note.uspec.txt", StringComparison.Ordinal));
            Assert.DoesNotContain(zip.Entries, entry => entry.FullName.Contains("setParam-Scache", StringComparison.OrdinalIgnoreCase));
            Assert.DoesNotContain(zip.Entries, entry => entry.FullName.Contains("lbp.caches", StringComparison.OrdinalIgnoreCase));
            Assert.DoesNotContain(zip.Entries, entry => entry.FullName.Contains("__MACOSX", StringComparison.OrdinalIgnoreCase));
            Assert.DoesNotContain(zip.Entries, entry => entry.FullName.Contains(".DS_Store", StringComparison.OrdinalIgnoreCase));
            Assert.True(File.Exists(Path.Combine(source, "voice.otcpj")));
            Assert.True(File.Exists(Path.Combine(source, "voice.ocp")));
            Assert.True(File.Exists(Path.Combine(source, "sub", "$read")));
            Assert.True(File.Exists(Path.Combine(source, "$read", "inside.txt")));
            Assert.True(File.Exists(Path.Combine(source, "a.uspec")));
            Assert.True(File.Exists(Path.Combine(source, "oto.setParam-Scache")));
            Assert.True(File.Exists(Path.Combine(source, "あ.lbp.caches", "data.bin")));
            Assert.True(File.Exists(Path.Combine(source, ".DS_Store")));
            Assert.True(File.Exists(Path.Combine(source, "__MACOSX", "._keep.txt")));
        }
        finally
        {
            Directory.Delete(root, true);
        }
    }

    [Fact]
    public void OmitsFrequencyTablesWithoutTakingFrqForVs4u()
    {
        var root = TempRoot();
        var source = Path.Combine(root, "bank");
        Directory.CreateDirectory(Path.Combine(source, "sub"));
        File.WriteAllText(Path.Combine(source, "あ.frq"), "frq", Encoding.UTF8);
        File.WriteAllText(Path.Combine(source, "sub", "い.vs4ufrq"), "vs", Encoding.UTF8);
        File.WriteAllText(Path.Combine(source, "a.pmk"), "pmk", Encoding.UTF8);
        File.WriteAllText(Path.Combine(source, "a.frc"), "frc", Encoding.UTF8);
        File.WriteAllText(Path.Combine(source, "a.dio"), "dio", Encoding.UTF8);
        File.WriteAllText(Path.Combine(source, "a.stac"), "stac", Encoding.UTF8);
        File.WriteAllText(Path.Combine(source, "a.platinum"), "platinum", Encoding.UTF8);
        File.WriteAllText(Path.Combine(source, "a.llsm"), "llsm", Encoding.UTF8);
        File.WriteAllText(Path.Combine(source, "a.mrq"), "mrq", Encoding.UTF8);
        var destination = Path.Combine(root, "out.zip");
        var omit = new PackOmit(Pmk: true, Frc: true, Vs4u: true, W4u: true, Llsm: true, Mrq: true);
        try
        {
            VoicePack.WriteZip(source, destination, omit);
            using var zip = ZipFile.OpenRead(destination);
            Assert.Equal("frq", ReadText(zip, "bank/あ.frq"));
            Assert.Null(zip.GetEntry("bank/sub/い.vs4ufrq"));
            Assert.Null(zip.GetEntry("bank/a.pmk"));
            Assert.Null(zip.GetEntry("bank/a.frc"));
            Assert.Null(zip.GetEntry("bank/a.dio"));
            Assert.Null(zip.GetEntry("bank/a.stac"));
            Assert.Null(zip.GetEntry("bank/a.platinum"));
            Assert.Null(zip.GetEntry("bank/a.llsm"));
            Assert.Null(zip.GetEntry("bank/a.mrq"));
            Assert.True(File.Exists(Path.Combine(source, "sub", "い.vs4ufrq")));
            Assert.True(File.Exists(Path.Combine(source, "a.dio")));
            Assert.True(File.Exists(Path.Combine(source, "a.llsm")));
        }
        finally
        {
            Directory.Delete(root, true);
        }
    }

    [Fact]
    public void FrqCheckLeavesVs4uFiles()
    {
        var root = TempRoot();
        var source = Path.Combine(root, "bank");
        Directory.CreateDirectory(source);
        File.WriteAllText(Path.Combine(source, "あ.frq"), "frq", Encoding.UTF8);
        File.WriteAllText(Path.Combine(source, "い.vs4ufrq"), "vs", Encoding.UTF8);
        var destination = Path.Combine(root, "out.zip");
        try
        {
            VoicePack.WriteZip(source, destination, new PackOmit(Frq: true));
            using var zip = ZipFile.OpenRead(destination);
            Assert.Null(zip.GetEntry("bank/あ.frq"));
            Assert.Equal("vs", ReadText(zip, "bank/い.vs4ufrq"));
            Assert.True(File.Exists(Path.Combine(source, "あ.frq")));
        }
        finally
        {
            Directory.Delete(root, true);
        }
    }

    [Fact]
    public void OmitsOriginalFoldersWithoutDeletingThem()
    {
        var root = TempRoot();
        var source = Path.Combine(root, "bank");
        Directory.CreateDirectory(Path.Combine(source, "original"));
        Directory.CreateDirectory(Path.Combine(source, "sub", "Original"));
        Directory.CreateDirectory(Path.Combine(source, "notes"));
        File.WriteAllText(Path.Combine(source, "keep.wav"), "keep", Encoding.UTF8);
        File.WriteAllText(Path.Combine(source, "original", "あ.wav"), "dry", Encoding.UTF8);
        File.WriteAllText(Path.Combine(source, "sub", "Original", "い.wav"), "dry2", Encoding.UTF8);
        File.WriteAllText(Path.Combine(source, "original.txt"), "txt", Encoding.UTF8);
        File.WriteAllText(Path.Combine(source, "notes", "original"), "file", Encoding.UTF8);
        var destination = Path.Combine(root, "out.zip");
        try
        {
            VoicePack.WriteZip(source, destination, new PackOmit(Original: true));
            using var zip = ZipFile.OpenRead(destination);
            Assert.Equal("keep", ReadText(zip, "bank/keep.wav"));
            Assert.Equal("txt", ReadText(zip, "bank/original.txt"));
            Assert.Equal("file", ReadText(zip, "bank/notes/original"));
            Assert.DoesNotContain(zip.Entries, entry =>
            {
                var parts = entry.FullName.Split('/');
                return parts.Take(parts.Length - 1).Any(part => part.Equals("original", StringComparison.OrdinalIgnoreCase));
            });
            Assert.True(File.Exists(Path.Combine(source, "original", "あ.wav")));
            Assert.True(File.Exists(Path.Combine(source, "sub", "Original", "い.wav")));
        }
        finally
        {
            Directory.Delete(root, true);
        }
    }

    [Fact]
    public void KeepsOriginalFoldersWhenTheCheckIsOff()
    {
        var root = TempRoot();
        var source = Path.Combine(root, "bank");
        Directory.CreateDirectory(Path.Combine(source, "original"));
        File.WriteAllText(Path.Combine(source, "original", "あ.wav"), "dry", Encoding.UTF8);
        var destination = Path.Combine(root, "out.zip");
        try
        {
            VoicePack.WriteZip(source, destination);
            using var zip = ZipFile.OpenRead(destination);
            Assert.Equal("dry", ReadText(zip, "bank/original/あ.wav"));
        }
        finally
        {
            Directory.Delete(root, true);
        }
    }

    [Fact]
    public void KeepsJunkWhenTheChecksAreOff()
    {
        var root = TempRoot();
        var source = Path.Combine(root, "bank");
        Directory.CreateDirectory(source);
        File.WriteAllText(Path.Combine(source, "voice.otcpj"), "ocp", Encoding.UTF8);
        File.WriteAllText(Path.Combine(source, "voice.ocp"), "old", Encoding.UTF8);
        File.WriteAllText(Path.Combine(source, ".DS_Store"), "ds", Encoding.UTF8);
        var destination = Path.Combine(root, "out.zip");
        try
        {
            VoicePack.WriteZip(source, destination);
            using var zip = ZipFile.OpenRead(destination);
            Assert.Equal("ocp", ReadText(zip, "bank/voice.otcpj"));
            Assert.Equal("old", ReadText(zip, "bank/voice.ocp"));
            Assert.Equal("ds", ReadText(zip, "bank/.DS_Store"));
        }
        finally
        {
            Directory.Delete(root, true);
        }
    }

    [Fact]
    public void WritesInstallTxtBesideTheVoiceFolder()
    {
        Encoding.RegisterProvider(CodePagesEncodingProvider.Instance);
        var root = TempRoot();
        var source = Path.Combine(root, "試し");
        Directory.CreateDirectory(source);
        File.WriteAllText(Path.Combine(source, "あ.txt"), "a", Encoding.UTF8);
        var destination = Path.Combine(root, "out.zip");
        try
        {
            VoicePack.WriteZip(source, destination, install: new PackInstall(true, "届く\r\n音源", "説明\nです"));
            using var zip = ZipFile.OpenRead(destination);
            Assert.Equal("a", ReadText(zip, "試し/あ.txt"));
            Assert.Null(zip.GetEntry("試し/install.txt"));
            var entry = zip.GetEntry("install.txt");
            Assert.NotNull(entry);
            using var stream = entry.Open();
            using var memory = new MemoryStream();
            stream.CopyTo(memory);
            var text = Encoding.GetEncoding(932).GetString(memory.ToArray());
            Assert.Equal("type=voiceset\r\nfolder=届く音源\r\ncontentsdir=試し\r\ndescription=説明です\r\n", text);
            Assert.False(File.Exists(Path.Combine(source, "install.txt")));
        }
        finally
        {
            Directory.Delete(root, true);
        }
    }

    [Fact]
    public void SkipsInstallTxtWhenTheCheckIsOff()
    {
        var root = TempRoot();
        var source = Path.Combine(root, "bank");
        Directory.CreateDirectory(source);
        File.WriteAllText(Path.Combine(source, "a.txt"), "a", Encoding.UTF8);
        var destination = Path.Combine(root, "out.zip");
        try
        {
            VoicePack.WriteZip(source, destination, install: new PackInstall(false, "名前", "説明"));
            using var zip = ZipFile.OpenRead(destination);
            Assert.Null(zip.GetEntry("install.txt"));
        }
        finally
        {
            Directory.Delete(root, true);
        }
    }

    [Fact]
    public void InstallTxtRejectsCharactersOutsideAnsi()
    {
        var root = TempRoot();
        var source = Path.Combine(root, "bank");
        Directory.CreateDirectory(source);
        var destination = Path.Combine(root, "out.zip");
        try
        {
            var error = Assert.Throws<IOException>(() => VoicePack.WriteZip(source, destination, install: new PackInstall(true, "a😀", "")));
            Assert.Equal("install.txt に、ANSI（Shift_JIS）で保存できない文字があります。", error.Message);
            Assert.False(File.Exists(destination));
        }
        finally
        {
            Directory.Delete(root, true);
        }
    }

    [Fact]
    public void CompanionNamesTheOtherExtension()
    {
        var zip = Path.Combine("out", "voice.zip");
        var uar = Path.Combine("out", "voice.uar");
        Assert.Equal(uar, VoicePack.Companion(zip, zip: true, uar: true));
        Assert.Equal(zip, VoicePack.Companion(uar, zip: true, uar: true));
        Assert.Equal(zip, VoicePack.Companion(Path.Combine("out", "voice.UAR"), zip: true, uar: true));
        Assert.Null(VoicePack.Companion(zip, zip: true, uar: false));
        Assert.Null(VoicePack.Companion(uar, zip: false, uar: true));
        Assert.Null(VoicePack.Companion(Path.Combine("out", "voice.txt"), zip: true, uar: true));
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
