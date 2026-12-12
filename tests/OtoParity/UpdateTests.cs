using System.IO.Compression;
using System.Security.Cryptography;

namespace OtoParity;

public class UpdateTests
{
    [Fact]
    public void ProductVersionDropsTheInformationalSuffix()
    {
        Assert.Equal("0.1.0-beta.1", OTOcetera.ReleaseTrack.ProductVersion("0.1.0-beta.1+abcdef"));
        Assert.Equal("0.1.0", OTOcetera.ReleaseTrack.ProductVersion("0.1.0"));
        Assert.Equal("", OTOcetera.ReleaseTrack.ProductVersion(null));
    }

    [Fact]
    public async Task InstallZipKeepsPythonAndRejectsABadHash()
    {
        var root = Path.Combine(Path.GetTempPath(), "otocetera-update-test", Guid.NewGuid().ToString("n"));
        Directory.CreateDirectory(root);
        try
        {
            var zip = await ZipWithPython(root, nested: false);
            var sha = await Sha256(zip);
            var engine = Path.Combine(root, "engine");
            await OTOcetera.EngineInstaller.InstallZipAsync(zip, sha, engine, new FileInfo(zip).Length, null);
            Assert.Equal("python", await File.ReadAllTextAsync(Path.Combine(engine, "python.exe")));

            var nestedZip = await ZipWithPython(root, nested: true);
            var nestedSha = await Sha256(nestedZip);
            var nestedEngine = Path.Combine(root, "nested");
            await OTOcetera.EngineInstaller.InstallZipAsync(nestedZip, nestedSha, nestedEngine, 0, null);
            Assert.True(File.Exists(Path.Combine(nestedEngine, "python.exe")));
            Assert.Equal("dll", await File.ReadAllTextAsync(Path.Combine(nestedEngine, "python312.dll")));

            var rejected = Path.Combine(root, "rejected");
            await Assert.ThrowsAsync<InvalidDataException>(() =>
                OTOcetera.EngineInstaller.InstallZipAsync(zip, "deadbeef", rejected, 0, null));
            Assert.False(Directory.Exists(rejected));
        }
        finally
        {
            Directory.Delete(root, true);
        }
    }

    [Fact]
    public void EnginePackExpandsTheManifestFiles()
    {
        var root = Path.Combine(Path.GetTempPath(), "otocetera-engine-pack-" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(root);
        string? expanded = null;
        try
        {
            var source = Path.Combine(root, "src");
            Directory.CreateDirectory(source);
            File.WriteAllText(Path.Combine(source, "engine.json"), """
                {
                  "python": "OTOceteraEngine.zip",
                  "pythonSha256": "abc",
                  "model": "mms-fa-model.pt",
                  "modelSha256": "def"
                }
                """);
            File.WriteAllText(Path.Combine(source, "OTOceteraEngine.zip"), "zip");
            File.WriteAllText(Path.Combine(source, "mms-fa-model.pt"), "model");
            var package = Path.Combine(root, "pack.zip");
            ZipFile.CreateFromDirectory(source, package);

            expanded = OTOcetera.EnginePack.Materialize(package);
            var release = OTOcetera.EngineRelease.ReadFolder(expanded);
            Assert.Equal("zip", File.ReadAllText(release.PythonLocation));
            Assert.Equal("model", File.ReadAllText(release.ModelLocation));
        }
        finally
        {
            if (expanded != null && Directory.Exists(expanded))
                Directory.Delete(expanded, true);
            Directory.Delete(root, true);
        }
    }

    [Fact]
    public void EngineFolderNamesComeFromTheManifest()
    {
        var root = Path.Combine(Path.GetTempPath(), "otocetera-engine-folder-" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(root);
        try
        {
            File.WriteAllText(Path.Combine(root, "engine.json"), """
                {
                  "python": "OTOceteraEngine.zip",
                  "pythonSha256": "abc",
                  "model": "mms-fa-model.pt",
                  "modelSha256": "def"
                }
                """);
            File.WriteAllText(Path.Combine(root, "OTOceteraEngine.zip"), "zip");
            File.WriteAllText(Path.Combine(root, "mms-fa-model.pt"), "model");

            var release = OTOcetera.EngineRelease.ReadFolder(root);
            Assert.Equal(Path.Combine(root, "OTOceteraEngine.zip"), release.PythonLocation);
            Assert.Equal(Path.Combine(root, "mms-fa-model.pt"), release.ModelLocation);

            File.Delete(Path.Combine(root, "mms-fa-model.pt"));
            Assert.Throws<IOException>(() => OTOcetera.EngineRelease.ReadFolder(root));
        }
        finally
        {
            Directory.Delete(root, true);
        }
    }

    static async Task<string> ZipWithPython(string root, bool nested)
    {
        var source = Path.Combine(root, nested ? "nested-src" : "src");
        var folder = nested ? Path.Combine(source, "inner") : source;
        Directory.CreateDirectory(folder);
        await File.WriteAllTextAsync(Path.Combine(folder, "python.exe"), "python");
        if (nested)
            await File.WriteAllTextAsync(Path.Combine(folder, "python312.dll"), "dll");
        var zip = Path.Combine(root, nested ? "nested.zip" : "engine.zip");
        ZipFile.CreateFromDirectory(source, zip);
        return zip;
    }

    static async Task<string> Sha256(string path)
    {
        await using var stream = File.OpenRead(path);
        var hash = await SHA256.HashDataAsync(stream);
        return Convert.ToHexString(hash).ToLowerInvariant();
    }
}
