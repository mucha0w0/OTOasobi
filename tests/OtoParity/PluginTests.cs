using System.IO.Compression;
using OTOcetera;

namespace OtoParity;

public class PluginTests
{
    [Fact]
    public void ResolveStaysInsideTheProject()
    {
        var root = Directory.CreateTempSubdirectory("oto-plugin-path");
        try
        {
            var file = PluginPath.Resolve(root.FullName, "sub/a.txt", allowRoot: false);
            Assert.Equal(Path.GetFullPath(Path.Combine(root.FullName, "sub", "a.txt")), file);
            Assert.Equal(Path.TrimEndingDirectorySeparator(root.FullName), PluginPath.Resolve(root.FullName, "", true));
            Assert.Null(PluginPath.Resolve(root.FullName, "", false));
            Assert.Null(PluginPath.Resolve(root.FullName, "..", false));
            Assert.Null(PluginPath.Resolve(root.FullName, "sub/../../outside.txt", false));
            Assert.Null(PluginPath.Resolve(root.FullName, @"C:\Windows\notepad.exe", false));
            Assert.Null(PluginPath.Resolve(root.FullName, "/etc/passwd", false));
            Assert.Null(PluginPath.Resolve("", "a.txt", false));
        }
        finally
        {
            root.Delete(true);
        }
    }

    [Fact]
    public void IdsAndLayoutLeaves()
    {
        Assert.True(PluginPath.IsId("sample"));
        Assert.True(PluginPath.IsId("sample.checker"));
        Assert.False(PluginPath.IsId("Sample"));
        Assert.False(PluginPath.IsId(".sample"));
        Assert.False(PluginPath.IsId("sample."));
        Assert.Equal("sample-checker.plugins.otocetera.assets", PluginPath.Host("sample.checker"));
        Assert.True(EditorLayout.IsValid(new LayoutNode { Id = "plugin.sample" }));
        Assert.True(EditorLayout.IsValid(new LayoutNode { Id = "plugin.sample.checker" }));
        Assert.False(EditorLayout.IsValid(new LayoutNode { Id = "plugin.Sample" }));
        Assert.False(EditorLayout.IsValid(new LayoutNode { Id = "missing" }));
    }

    [Fact]
    public void LoadSkipsManifestsThatLeaveTheFolder()
    {
        var root = Directory.CreateTempSubdirectory("oto-plugins");
        try
        {
            var good = Directory.CreateDirectory(Path.Combine(root.FullName, "sample"));
            File.WriteAllText(Path.Combine(good.FullName, "manifest.json"), """{"title":"見本","entry":"index.html"}""");
            File.WriteAllText(Path.Combine(good.FullName, "index.html"), "<!DOCTYPE html>");
            var mismatch = Directory.CreateDirectory(Path.Combine(root.FullName, "other"));
            File.WriteAllText(Path.Combine(mismatch.FullName, "manifest.json"), """{"id":"nope","title":"外","entry":"index.html"}""");
            File.WriteAllText(Path.Combine(mismatch.FullName, "index.html"), "<!DOCTYPE html>");
            var outside = Directory.CreateDirectory(Path.Combine(root.FullName, "escape"));
            File.WriteAllText(Path.Combine(outside.FullName, "manifest.json"), """{"title":"外","entry":"../index.html"}""");
            var catalog = PluginCatalog.Load(root.FullName);
            Assert.Equal("sample", Assert.Single(catalog.Items).Id);
            Assert.Equal("https://sample.plugins.otocetera.assets", catalog.Items[0].Origin);
            Assert.Equal(["escape", "other"], catalog.Errors.OrderBy(name => name, StringComparer.Ordinal).ToArray());
        }
        finally
        {
            root.Delete(true);
        }
    }

    [Fact]
    public void FolderPackageInstallsAndReplacesThatId()
    {
        var root = Directory.CreateTempSubdirectory("oto-plugin-ote");
        try
        {
            var plugins = Path.Combine(root.FullName, "plugins");
            var other = Directory.CreateDirectory(Path.Combine(plugins, "other"));
            File.WriteAllText(Path.Combine(other.FullName, "manifest.json"), """{"title":"別","entry":"index.html"}""");
            File.WriteAllText(Path.Combine(other.FullName, "index.html"), "keep");
            var first = ZipFolder(root.FullName, "sample", """{"title":"見本","entry":"index.html"}""", "one");
            var staged = Path.Combine(root.FullName, "plugin-staging-first");
            var package = PluginPackage.Open(first, staged);
            Assert.Equal("sample", package.Id);
            Assert.Equal("見本", package.Title);
            Assert.False(package.InstalledAt(plugins));
            package.Commit(plugins);
            package.Dispose();
            Assert.Equal("one", File.ReadAllText(Path.Combine(plugins, "sample", "index.html")));
            Assert.Equal("keep", File.ReadAllText(Path.Combine(plugins, "other", "index.html")));
            Assert.False(Directory.Exists(staged));

            var second = ZipFolder(root.FullName, "sample", """{"title":"見本2","entry":"index.html"}""", "two");
            var again = PluginPackage.Open(second, Path.Combine(root.FullName, "plugin-staging-second"));
            Assert.True(again.InstalledAt(plugins));
            again.Dispose();
            Assert.Equal("one", File.ReadAllText(Path.Combine(plugins, "sample", "index.html")));
            var replaced = PluginPackage.Open(second, Path.Combine(root.FullName, "plugin-staging-third"));
            replaced.Commit(plugins);
            replaced.Dispose();
            Assert.Equal("two", File.ReadAllText(Path.Combine(plugins, "sample", "index.html")));
            Assert.Equal("見本2", PluginCatalog.Load(plugins).Items.Single(item => item.Id == "sample").Title);
            Assert.Equal("keep", File.ReadAllText(Path.Combine(plugins, "other", "index.html")));
        }
        finally
        {
            root.Delete(true);
        }
    }

    [Fact]
    public void FlatPackageUsesManifestId()
    {
        var root = Directory.CreateTempSubdirectory("oto-plugin-flat");
        try
        {
            var zip = Path.Combine(root.FullName, "flat.otcex");
            using (var archive = ZipFile.Open(zip, ZipArchiveMode.Create))
            {
                WriteEntry(archive, "manifest.json", """{"id":"sample.checker","title":"検査","entry":"index.html"}""");
                WriteEntry(archive, "index.html", "flat");
                WriteEntry(archive, "__MACOSX/manifest.json", "junk");
                WriteEntry(archive, ".DS_Store", "junk");
            }

            var plugins = Path.Combine(root.FullName, "plugins");
            var package = PluginPackage.Open(zip, Path.Combine(root.FullName, "plugin-staging-flat"));
            Assert.Equal("sample.checker", package.Id);
            package.Commit(plugins);
            package.Dispose();
            Assert.Equal("flat", File.ReadAllText(Path.Combine(plugins, "sample.checker", "index.html")));
            Assert.False(Directory.Exists(Path.Combine(plugins, "__MACOSX")));
        }
        finally
        {
            root.Delete(true);
        }
    }

    [Theory]
    [InlineData("flat-id")]
    [InlineData("mismatch")]
    [InlineData("two")]
    [InlineData("slip")]
    [InlineData("missing")]
    [InlineData("outside")]
    [InlineData("many")]
    public void PackageRejects(string kind)
    {
        var root = Directory.CreateTempSubdirectory("oto-plugin-bad");
        try
        {
            var zip = Path.Combine(root.FullName, kind + ".otcex");
            using (var archive = ZipFile.Open(zip, ZipArchiveMode.Create))
            {
                switch (kind)
                {
                    case "flat-id":
                        WriteEntry(archive, "manifest.json", """{"title":"見本","entry":"index.html"}""");
                        WriteEntry(archive, "index.html", "x");
                        break;
                    case "mismatch":
                        WriteEntry(archive, "sample/manifest.json", """{"id":"other","title":"見本","entry":"index.html"}""");
                        WriteEntry(archive, "sample/index.html", "x");
                        break;
                    case "two":
                        WriteEntry(archive, "sample/manifest.json", """{"title":"見本","entry":"index.html"}""");
                        WriteEntry(archive, "sample/index.html", "x");
                        WriteEntry(archive, "other/manifest.json", """{"title":"別","entry":"index.html"}""");
                        WriteEntry(archive, "other/index.html", "y");
                        break;
                    case "slip":
                        WriteEntry(archive, "sample/manifest.json", """{"title":"見本","entry":"index.html"}""");
                        WriteEntry(archive, "sample/index.html", "x");
                        WriteEntry(archive, "sample/../../outside.txt", "no");
                        break;
                    case "missing":
                        WriteEntry(archive, "sample/index.html", "x");
                        break;
                    case "outside":
                        WriteEntry(archive, "sample/manifest.json", """{"title":"見本","entry":"index.html"}""");
                        WriteEntry(archive, "sample/index.html", "x");
                        WriteEntry(archive, "readme.txt", "no");
                        break;
                    case "many":
                        WriteEntry(archive, "sample/manifest.json", """{"title":"見本","entry":"index.html"}""");
                        WriteEntry(archive, "sample/index.html", "x");
                        for (var i = 0; i < PluginPackage.MaxEntries; i++)
                            archive.CreateEntry($"sample/f{i}.txt");
                        break;
                }
            }

            var error = Assert.ThrowsAny<Exception>(() => PluginPackage.Open(zip, Path.Combine(root.FullName, "plugin-staging-" + kind)));
            var expected = kind switch
            {
                "flat-id" => "id がありません。",
                "mismatch" => "id が違います。",
                "two" => "プラグインが2件あります。",
                "missing" => "manifest.json がありません。",
                _ => "読めませんでした。",
            };
            Assert.Equal(expected, error.Message);
            Assert.False(Directory.Exists(Path.Combine(root.FullName, "plugin-staging-" + kind)));
            Assert.False(File.Exists(Path.Combine(root.FullName, "outside.txt")));
        }
        finally
        {
            root.Delete(true);
        }
    }

    static string ZipFolder(string root, string id, string manifest, string body)
    {
        var parent = Path.Combine(root, id + "-src");
        var folder = Directory.CreateDirectory(Path.Combine(parent, id));
        File.WriteAllText(Path.Combine(folder.FullName, "manifest.json"), manifest);
        File.WriteAllText(Path.Combine(folder.FullName, "index.html"), body);
        var zip = Path.Combine(root, id + ".otcex");
        if (File.Exists(zip))
            File.Delete(zip);
        ZipFile.CreateFromDirectory(parent, zip);
        return zip;
    }

    static void WriteEntry(ZipArchive archive, string name, string body)
    {
        var entry = archive.CreateEntry(name);
        using var writer = new StreamWriter(entry.Open());
        writer.Write(body);
    }
}
