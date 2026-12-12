using OTOcetera;

namespace OtoParity;

public class TemplateFileTests
{
    [Fact]
    public void OneFileKeepsEveryKindThatWasWritten()
    {
        var changed = EditorLayout.CreateRecording();
        changed.Ratio = 0.4;
        var document = new TemplateFile.Document
        {
            Layout =
            [
                new LayoutTemplate { Name = "推定", Root = changed, KeepRatios = true },
                LayoutTemplateStore.Factory(LayoutTemplate.RecordingName),
            ],
            Cvvc = [new CvvcPreset { Name = "やわらか", Consonant = 0.4, VcOverlap = 40 }],
            Oto = [new OtoPreset { Name = "やわらか", Offset = 0.04 }],
        };

        Assert.Null(TemplateFile.TryParse(TemplateFile.ToJson(document), out var parsed));
        Assert.NotNull(parsed);
        Assert.Equal(TemplateFile.KindId, parsed.Kind);
        Assert.Null(parsed.Effects);
        Assert.NotNull(parsed.Layout);
        Assert.NotNull(parsed.Cvvc);
        Assert.NotNull(parsed.Oto);
        Assert.Equal(2, parsed.Layout.Count);
        Assert.Single(parsed.Cvvc);
        Assert.Equal(0.04, parsed.Oto[0].Offset);
    }

    [Fact]
    public void RejectsAFileThatIsNotATemplate()
    {
        Assert.Equal("テンプレートを読めません。", TemplateFile.TryParse("{", out _));
        Assert.Equal("テンプレートを読めません。", TemplateFile.TryParse("""{"kind":"other","version":1,"layout":[]}""", out _));
        Assert.Equal("テンプレートを読めません。", TemplateFile.TryParse("""{"kind":"otocetera-template","version":2,"layout":[]}""", out _));
        Assert.Equal("テンプレートがありません。", TemplateFile.TryParse("""{"kind":"otocetera-template","version":1}""", out _));
    }

    [Fact]
    public void MergeLayoutAddsReplacesAndRestoresFactoryNames()
    {
        var custom = new LayoutTemplate
        {
            Name = "推定",
            Root = EditorLayout.CreateOto(),
            KeepRatios = true,
        };
        var stored = new List<LayoutTemplate> { custom };
        var order = new List<string> { "録音", "推定" };
        var replaced = new LayoutTemplate
        {
            Name = "推定",
            Root = EditorLayout.CreateFrq(),
            KeepRatios = false,
        };
        var overridden = LayoutTemplateStore.Factory(LayoutTemplate.RecordingName);
        overridden.KeepRatios = false;

        TemplateFile.MergeLayout(stored, order, [replaced, overridden, LayoutTemplateStore.Factory(LayoutTemplate.EstimateName)]);

        Assert.Equal(["推定", "録音"], stored.Select(template => template.Name));
        Assert.False(stored[0].KeepRatios);
        Assert.False(stored[1].KeepRatios);
        Assert.Equal(["録音", "推定", "原音設定の推定"], order);
    }

    [Fact]
    public void MergePresetsReplacesTheSameNameAndSkipsTheFactoryCopy()
    {
        var stored = new List<OtoPreset> { new() { Name = "やわらか", Offset = 0.01 } };
        var order = new List<string> { "初期値", "やわらか" };
        TemplateFile.MergeOto(stored, order,
        [
            OtoPresetStore.Factory(),
            new OtoPreset { Name = "やわらか", Offset = 0.04, Overlap = new Dictionary<string, double> { ["k"] = 40 } },
            new OtoPreset { Name = "かため", Consonant = 0.4 },
        ]);

        Assert.Equal(["やわらか", "かため"], stored.Select(preset => preset.Name));
        Assert.Equal(0.04, stored[0].Offset);
        Assert.Equal(40, stored[0].Overlap["k"]);
        Assert.Equal(["初期値", "やわらか", "かため"], order);

        var effects = new List<EffectRackPreset>();
        var effectOrder = new List<string>();
        var room = EffectRackPreset.BuiltIns[0].CloneAsUser("部屋");
        room.Effects[0].Enabled = !room.Effects[0].Enabled;
        TemplateFile.MergeEffects(effects, effectOrder, [EffectRackPreset.BuiltIns[0].CloneAsUser(EffectRackPreset.BuiltIns[0].Name), room]);
        Assert.Equal(["部屋"], effects.Select(preset => preset.Name));
        Assert.Equal(["標準", "部屋"], effectOrder);
    }

    [Fact]
    public void SaveKeepsOnlyTheCheckedNames()
    {
        Assert.Equal(["録音"], TemplateFile.Selected(["初期配置", "録音", "推定"], ["無い", "録音"], name => name));
        Assert.Empty(TemplateFile.Selected(["初期配置"], ["無い"], name => name));
    }

    [Fact]
    public void SaveNameDropsTheExtensionAndInvalidCharacters()
    {
        Assert.Equal("配置", TemplateFile.FileName(null, "layout"));
        Assert.Equal("配置", TemplateFile.FileName("  ", "layout"));
        Assert.Equal("マイ配置", TemplateFile.FileName("マイ配置.otctp", "oto"));
        Assert.Equal("マイ配置", TemplateFile.FileName("マイ配置.oct", "oto"));
        Assert.Equal("マイ配置", TemplateFile.FileName("  マイ配置.OCT  ", "oto"));
        var illegal = Path.GetInvalidFileNameChars().First(ch => !char.IsWhiteSpace(ch) && ch != '.');
        Assert.Equal("ab", TemplateFile.FileName($"a{illegal}b", "layout"));
        Assert.Equal("単独音", TemplateFile.FileName(".otctp", "oto"));
        Assert.Equal("テンプレート", TemplateFile.FileName("...", "other"));
    }

    [Fact]
    public void KeptFilesAcceptTxtListsAndWavGuides()
    {
        Assert.True(RecFileExport.Include("recLists", "台本.txt"));
        Assert.False(RecFileExport.Include("recLists", "skip.wav"));
        Assert.True(RecFileExport.Include("guides", "click.wav"));
        Assert.False(RecFileExport.Include("guides", "note.txt"));
    }
}
