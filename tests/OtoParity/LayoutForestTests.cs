using OTOcetera;

namespace OtoParity;

public class LayoutForestTests
{
    [Fact]
    public void AddsExplorerOnceWhenNoWindowHasIt()
    {
        var fileOnly = EditorLayout.NormalizeForest(new LayoutNode { Id = "file" }, []);
        Assert.True(EditorLayout.Contains(fileOnly.Root, "explorer"));
        Assert.True(EditorLayout.Contains(fileOnly.Root, "file"));

        var windows = new List<LayoutWindow> { new() { Id = "s1", Root = new LayoutNode { Id = "explorer" } } };
        var kept = EditorLayout.NormalizeForest(new LayoutNode { Id = "file" }, windows);
        Assert.Equal("file", kept.Root?.Id);
        Assert.Equal("explorer", kept.Windows[0].Root?.Id);
    }

    [Fact]
    public void AllowsAnEmptySubwindow()
    {
        var windows = new List<LayoutWindow> { new() { Id = "s1", Root = null } };
        Assert.True(EditorLayout.IsValidForest(new LayoutNode { Id = "file" }, windows));
        Assert.True(EditorLayout.IsValidForest(null, windows));
    }

    [Fact]
    public void RejectsTheSamePaneInTwoWindows()
    {
        var windows = new List<LayoutWindow> { new() { Id = "s1", Root = new LayoutNode { Id = "file" } } };
        Assert.False(EditorLayout.IsValidForest(new LayoutNode { Id = "file" }, windows));
        Assert.False(EditorLayout.IsSubId("s0"));
        Assert.False(EditorLayout.IsSubId("main"));
        Assert.True(EditorLayout.IsSubId("s12"));
    }

    [Fact]
    public void ReadsALayoutFileThatHasNoWindows()
    {
        var directory = Path.Combine(Path.GetTempPath(), "oto-forest-" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(directory);
        try
        {
            var path = Path.Combine(directory, "project-layouts.json");
            var project = Path.Combine(directory, "one.otcpj");
            ProjectLayoutStore.Save(path, project, new LayoutNode { Id = "wave" }, keepRatios: true);
            Assert.True(ProjectLayoutStore.TryLoad(path, project, out var root, out var keep, out var windows));
            Assert.Equal("wave", root?.Id);
            Assert.True(keep);
            Assert.Empty(windows);
        }
        finally
        {
            Directory.Delete(directory, recursive: true);
        }
    }

    [Fact]
    public void RoundTripsSubwindows()
    {
        var directory = Path.Combine(Path.GetTempPath(), "oto-forest-" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(directory);
        try
        {
            var path = Path.Combine(directory, "project-layouts.json");
            var project = Path.Combine(directory, "one.otcpj");
            var windows = new List<LayoutWindow> { new() { Id = "s1", Root = new LayoutNode { Id = "spec" } } };
            ProjectLayoutStore.Save(path, project, new LayoutNode { Id = "wave" }, keepRatios: false, windows);
            Assert.True(ProjectLayoutStore.TryLoad(path, project, out var root, out _, out var loaded));
            Assert.Equal("wave", root?.Id);
            Assert.Equal("s1", loaded[0].Id);
            Assert.Equal("spec", loaded[0].Root?.Id);

            var duplicate = new List<LayoutWindow> { new() { Id = "s1", Root = new LayoutNode { Id = "file" } } };
            ProjectLayoutStore.Save(path, project, new LayoutNode { Id = "file" }, false, duplicate);
            Assert.False(ProjectLayoutStore.TryLoad(path, project, out _, out _, out _));
        }
        finally
        {
            Directory.Delete(directory, recursive: true);
        }
    }

    [Fact]
    public void TemplateOpensInTheWindowThatAsked()
    {
        var windows = new List<LayoutWindow>
        {
            new() { Id = "s1", Root = new LayoutNode { Id = "wave" } },
            new() { Id = "s2", Root = new LayoutNode { Id = "loud" } },
        };
        var placed = EditorLayout.PlaceInWindow("s1", new LayoutNode { Id = "spec" }, new LayoutNode { Id = "file" }, windows);
        Assert.NotNull(placed);
        Assert.Equal("file", placed.Value.Root?.Id);
        Assert.Equal("spec", placed.Value.Windows[0].Root?.Id);
        Assert.Equal("loud", placed.Value.Windows[1].Root?.Id);
        Assert.Equal("wave", windows[0].Root?.Id);

        var taken = EditorLayout.PlaceInWindow("s2", new LayoutNode { Id = "file" }, new LayoutNode { Id = "spec" }, windows);
        Assert.NotNull(taken);
        Assert.Equal("spec", taken.Value.Root?.Id);
        Assert.True(EditorLayout.Contains(taken.Value.Windows[1].Root, "file"));
        Assert.True(EditorLayout.Contains(taken.Value.Windows[1].Root, "explorer"));
        Assert.False(EditorLayout.Contains(taken.Value.Windows[0].Root, "file"));

        var subs = new List<LayoutWindow> { new() { Id = "s1", Root = new LayoutNode { Id = "spec" } } };
        var main = EditorLayout.PlaceInWindow("main", new LayoutNode { Id = "spec" }, new LayoutNode { Id = "wave" }, subs);
        Assert.NotNull(main);
        Assert.Equal("spec", main.Value.Root?.Id);
        Assert.Null(main.Value.Windows[0].Root);
        Assert.Null(EditorLayout.PlaceInWindow("s9", new LayoutNode { Id = "spec" }, new LayoutNode { Id = "wave" }, windows));
    }

    [Fact]
    public void TemplatePanesLeaveTheSubwindow()
    {
        var windows = new List<LayoutWindow>
        {
            new()
            {
                Id = "s1",
                Root = new LayoutNode
                {
                    Axis = "h",
                    Ratio = 0.5,
                    First = new LayoutNode { Id = "file" },
                    Second = new LayoutNode { Id = "wave" },
                },
            },
        };
        var ids = new HashSet<string>(StringComparer.Ordinal) { "file" };
        var stripped = EditorLayout.WithoutPanes(windows, ids);
        Assert.Equal("wave", stripped[0].Root?.Id);
        Assert.Equal("s1", stripped[0].Id);
    }
}
