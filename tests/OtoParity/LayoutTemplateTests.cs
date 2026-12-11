using System.Text.Json;
using OTOcetera;

namespace OtoParity;

public class LayoutTemplateTests
{
    [Fact]
    public void CloneDoesNotShareTheTree()
    {
        var original = EditorLayout.CreateRecording();
        var clone = EditorLayout.Clone(original);
        Assert.NotNull(clone);
        clone.Ratio = 0.9;
        Assert.Equal(0.194140625, original.Ratio, 5);
        Assert.False(EditorLayout.Same(original, false, clone, false));
    }

    [Fact]
    public void SameRequiresTheKeepRatiosFlag()
    {
        var root = EditorLayout.CreateRecording();
        Assert.True(EditorLayout.Same(root, false, EditorLayout.Clone(root), false));
        Assert.False(EditorLayout.Same(root, false, EditorLayout.Clone(root), true));
        Assert.False(EditorLayout.Same(null, false, root, false));
        Assert.True(EditorLayout.Same(null, true, null, true));
    }

    [Fact]
    public void NormalizeKeepsNamedArrangementsAndDropsTheRest()
    {
        var wave = new LayoutNode { Id = "wave" };
        var hidden = new LayoutNode { Id = "source" };
        var list = LayoutTemplateStore.Normalize(
        [
            new LayoutTemplate { Name = "初期配置", Root = wave },
            new LayoutTemplate { Name = "壊れた", Root = new LayoutNode { Id = "nope" } },
            new LayoutTemplate { Name = "  ", Root = wave },
            new LayoutTemplate { Name = " 空 ", Root = null, KeepRatios = true },
            new LayoutTemplate { Name = "空", Root = hidden },
            new LayoutTemplate { Name = "比率", Root = new LayoutNode { Axis = "h", Ratio = 0, First = wave, Second = hidden } },
            new LayoutTemplate { Name = "波形\nだけ", Root = wave },
            new LayoutTemplate { Name = " 波形だけ ", Root = wave, KeepRatios = true },
        ]);

        Assert.Equal(3, list.Count);
        Assert.Equal("初期配置", list[0].Name);
        Assert.False(list[0].BuiltIn);
        Assert.Equal("空", list[1].Name);
        Assert.Null(list[1].Root);
        Assert.True(list[1].KeepRatios);
        Assert.False(list[1].BuiltIn);
        Assert.Equal("波形だけ", list[2].Name);
        Assert.True(list[2].Matches(wave, true));
        list[2].Root!.Id = "oto";
        Assert.Equal("wave", wave.Id);
    }

    [Fact]
    public void BuiltInMatchesTheDefaultArrangement()
    {
        var builtIn = LayoutTemplate.CreateRecording();
        Assert.True(builtIn.BuiltIn);
        Assert.True(builtIn.KeepRatios);
        Assert.True(builtIn.Matches(EditorLayout.CreateRecording(), true));
        Assert.False(builtIn.Matches(new LayoutNode { Id = "frq" }, true));
        Assert.True(EditorLayout.IsValid(EditorLayout.CreateEstimate()));
        Assert.True(EditorLayout.IsValid(EditorLayout.CreateOto()));
        Assert.True(EditorLayout.IsValid(EditorLayout.CreateFrq()));
        Assert.True(EditorLayout.IsValid(EditorLayout.CreateDetail()));
        Assert.Equal(
            ["録音", "原音設定の推定", "原音設定", "frq修正", "詳細設定と出力"],
            LayoutTemplate.BuiltInNames);
    }

    [Fact]
    public void NormalizeRoundTripsThroughJson()
    {
        var stored = LayoutTemplateStore.Normalize(
        [
            new LayoutTemplate
            {
                Name = "原音",
                KeepRatios = true,
                Root = new LayoutNode
                {
                    Axis = "h",
                    Ratio = 0.4,
                    First = new LayoutNode { Id = "file" },
                    Second = new LayoutNode { Id = "oto" },
                },
            },
        ]);
        var json = JsonSerializer.Serialize(stored, JsonFiles.Options);
        var read = JsonSerializer.Deserialize<List<LayoutTemplate>>(json, JsonFiles.Options);
        var again = LayoutTemplateStore.Normalize(read);
        Assert.Single(again);
        Assert.True(again[0].Matches(stored[0].Root, true));
        Assert.False(again[0].BuiltIn);
    }

    [Fact]
    public void ArrangePutsBuiltInsFirstUntilAnOrderExists()
    {
        var list = LayoutTemplateStore.Arrange(null, ["原音", "録音用"]);
        Assert.Equal(["録音", "原音設定の推定", "原音設定", "frq修正", "詳細設定と出力", "原音", "録音用"], list.Select(item => item.Name));
        Assert.False(list[5].BuiltIn);
        Assert.True(list[0].BuiltIn);
    }

    [Fact]
    public void SavedOrderDoesNotRestoreARemovedFactory()
    {
        var list = LayoutTemplateStore.Arrange(["録音", "原音"], ["原音"]);
        Assert.Equal(["録音", "原音"], list.Select(item => item.Name));
        Assert.True(list[0].BuiltIn);
    }

    [Fact]
    public void ArrangeKeepsASavedOrderAndAppendsWhatIsMissing()
    {
        var list = LayoutTemplateStore.Arrange(["録音", "原音", "初期配置"], ["原音", "追加"]);
        Assert.Equal(["録音", "原音", "追加"], list.Select(item => item.Name));
        Assert.True(list[0].BuiltIn);
    }

    [Fact]
    public void RenameDeleteAndMoveKeepTheSavedTemplates()
    {
        var wave = new LayoutNode { Id = "wave" };
        var stored = new List<LayoutTemplate>
        {
            new() { Name = "原音", Root = wave, KeepRatios = true },
            new() { Name = "録音用", Root = new LayoutNode { Id = "file" } },
        };
        var order = LayoutTemplateStore.Arrange(null, stored.Select(template => template.Name))
            .Select(item => item.Name)
            .ToList();

        Assert.Null(LayoutTemplateStore.TryRename(stored, order, "録音", "標準"));
        Assert.Equal("標準", stored[^1].Name);
        Assert.True(stored[^1].Matches(EditorLayout.CreateRecording(), true));
        Assert.Contains("標準", order);
        Assert.DoesNotContain("録音", order);
        Assert.Equal("その名前は既にあります。", LayoutTemplateStore.TryRename(stored, order, "原音", "録音用"));
        Assert.Null(LayoutTemplateStore.TryRename(stored, order, "原音", " 推定 "));
        Assert.Equal("推定", stored[0].Name);
        Assert.True(stored[0].KeepRatios);
        Assert.Contains("推定", order);
        Assert.DoesNotContain("原音", order);

        Assert.Null(LayoutTemplateStore.TryDelete(stored, order, "原音設定の推定"));
        Assert.Null(LayoutTemplateStore.TryDelete(stored, order, "録音用"));
        Assert.Equal(["標準", "原音設定", "frq修正", "詳細設定と出力", "推定"], order);
        Assert.Equal(["推定", "標準"], stored.Select(template => template.Name));

        Assert.Null(LayoutTemplateStore.TryMove(order, "推定", -1));
        Assert.Equal(["標準", "原音設定", "frq修正", "推定", "詳細設定と出力"], order);
        Assert.Equal(["標準", "推定"], LayoutTemplateStore.InOrder(stored, order).Select(template => template.Name));
    }
}
