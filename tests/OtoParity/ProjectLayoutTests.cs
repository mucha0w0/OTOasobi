using OTOcetera;

namespace OtoParity;

public class ProjectLayoutTests
{
    [Fact]
    public void RemembersEachProjectFile()
    {
        var directory = Path.Combine(Path.GetTempPath(), "oto-project-layout-" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(directory);
        try
        {
            var path = Path.Combine(directory, "project-layouts.json");
            var first = Path.Combine(directory, "one.otcpj");
            var second = Path.Combine(directory, "two.otcpj");
            var wave = new LayoutNode { Id = "wave" };
            ProjectLayoutStore.Save(path, first, wave, keepRatios: true);
            ProjectLayoutStore.Save(path, second, null, keepRatios: false);

            Assert.True(ProjectLayoutStore.TryLoad(path, first.ToUpperInvariant(), out var root, out var keep));
            Assert.True(keep);
            Assert.Equal("wave", root?.Id);
            Assert.True(ProjectLayoutStore.TryLoad(path, second, out root, out keep));
            Assert.Null(root);
            Assert.False(keep);
            Assert.False(ProjectLayoutStore.TryLoad(path, Path.Combine(directory, "missing.otcpj"), out _, out _));

            ProjectLayoutStore.Save(path, first, new LayoutNode { Id = "nope" }, false);
            Assert.False(ProjectLayoutStore.TryLoad(path, first, out _, out _));
        }
        finally
        {
            Directory.Delete(directory, recursive: true);
        }
    }

    [Fact]
    public void RetargetMovesTheSavedLayoutToTheNewPath()
    {
        var directory = Path.Combine(Path.GetTempPath(), "oto-project-layout-" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(directory);
        try
        {
            var path = Path.Combine(directory, "project-layouts.json");
            var previous = Path.Combine(directory, "one.otocetera");
            var current = Path.Combine(directory, "one.otcpj");
            ProjectLayoutStore.Save(path, previous, new LayoutNode { Id = "wave" }, keepRatios: true);
            ProjectLayoutStore.Retarget(path, previous, current);
            Assert.True(ProjectLayoutStore.TryLoad(path, current, out var root, out var keep));
            Assert.Equal("wave", root?.Id);
            Assert.True(keep);
            Assert.False(ProjectLayoutStore.TryLoad(path, previous, out _, out _));
        }
        finally
        {
            Directory.Delete(directory, recursive: true);
        }
    }
}
