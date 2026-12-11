using OTOcetera;

namespace OtoParity;

public class OtoIniFileTests
{
    [Fact]
    public void ParseAndRenderRoundTrip()
    {
        const string line = "a.wav=あ,10.000,50.000,20.000,40.000,5.000";
        Assert.True(OtoIniFile.TryParseLine(line, out var file, out var alias, out var mark));
        Assert.Equal("a.wav", file);
        Assert.Equal("あ", alias);
        var again = OtoIniFile.RenderLine(file, alias, mark);
        Assert.Equal(line, again);
    }

    [Fact]
    public void MarksForFileFiltersByName()
    {
        var folder = Path.Combine(Path.GetTempPath(), "oto-ini-test-" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(folder);
        try
        {
            var path = Path.Combine(folder, "oto.ini");
            File.WriteAllText(path, "a.wav=あ,0,0,0,0,0\r\nb.wav=い,1,1,1,1,1\r\n", new System.Text.UTF8Encoding(false));
            var marks = OtoIniFile.MarksForFile(folder, "a.wav");
            Assert.Single(marks);
            Assert.Equal("あ", marks[0].Alias);
            var placed = marks[0];
            Assert.True(OtoIniFile.TryPatchLine(folder, "a.wav", 0, placed, "あ", "あ2"));
            var again = OtoIniFile.MarksForFile(folder, "a.wav");
            Assert.Equal("あ2", again[0].Alias);
            Assert.Equal("b.wav=い,1,1,1,1,1", File.ReadAllLines(path)[1].Trim());
            var before = OtoIniFile.Probe(folder);
            Assert.True(before.Exists);
            Assert.Equal(new FileInfo(path).Length, before.Length);
            File.AppendAllText(path, "c.wav=う,0,0,0,0,0\r\n", new System.Text.UTF8Encoding(false));
            var after = OtoIniFile.Probe(folder);
            Assert.True(after.Length > before.Length);
            var blank = OtoIni.FromFields(new OtoMark("新規", 0, 0, 0, 0, 0), 0, 0, 0, 0, 0);
            Assert.False(OtoIniFile.TryInsertLine(folder, "a.wav", 0, false, "違う", "新規", blank));
            Assert.True(OtoIniFile.TryInsertLine(folder, "a.wav", 0, true, "あ2", "新規", blank));
            var lines = File.ReadAllLines(path).Select(line => line.Trim()).Where(line => line.Length > 0).ToArray();
            Assert.Equal(
            [
                "a.wav=あ2,0.000,0.000,0.000,0.000,0.000",
                "a.wav=新規,0.000,0.000,0.000,0.000,0.000",
                "b.wav=い,1,1,1,1,1",
                "c.wav=う,0,0,0,0,0",
            ],
            lines);
            Assert.True(OtoIniFile.TryDeleteLines(folder,
            [
                new OtoIniFile.LineRef("a.wav", 0, "あ2"),
                new OtoIniFile.LineRef("a.wav", 1, "新規"),
            ]));
            Assert.Empty(OtoIniFile.MarksForFile(folder, "a.wav"));
            Assert.Equal("い", OtoIniFile.MarksForFile(folder, "b.wav")[0].Alias);
            Assert.True(OtoIniFile.TryInsertLine(folder, "a.wav", 0, false, null, "あ", blank));
            Assert.Equal("あ", OtoIniFile.MarksForFile(folder, "a.wav")[0].Alias);
            File.Delete(path);
            OtoIniFile.CreateEmpty(folder);
            Assert.Empty(File.ReadAllBytes(path));
            File.WriteAllText(path, "a.wav=あ,0,0,0,0,0\r\n", new System.Text.UTF8Encoding(false));
            OtoIniFile.CreateEmpty(folder);
            Assert.Equal("あ", OtoIniFile.MarksForFile(folder, "a.wav")[0].Alias);
        }
        finally
        {
            Directory.Delete(folder, true);
        }
    }
}
