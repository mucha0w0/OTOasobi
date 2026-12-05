using Otoasobi;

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
        }
        finally
        {
            Directory.Delete(folder, true);
        }
    }
}
