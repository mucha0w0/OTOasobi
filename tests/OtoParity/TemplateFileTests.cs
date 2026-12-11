using OTOcetera;

namespace OtoParity;

public class TemplateFileTests
{
    [Fact]
    public void OneFileKeepsEveryKindThatWasWritten()
    {
        var changed = EditorLayout.CreateDefault();
        changed.Ratio = 0.4;
        var document = new TemplateFile.Document
        {
            Layout =
            [
                new LayoutTemplate { Name = "推定", Root = changed, KeepRatios = true },
                LayoutTemplateStore.Factory(LayoutTemplate.BuiltInName),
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
            Root = EditorLayout.CreateRecording(),
            KeepRatios = true,
        };
        var stored = new List<LayoutTemplate> { custom };
        var order = new List<string> { "録音", "推定" };
        var replaced = new LayoutTemplate
        {
            Name = "推定",
            Root = EditorLayout.CreateDefault(),
            KeepRatios = false,
        };
        var overridden = LayoutTemplateStore.Factory(LayoutTemplate.BuiltInName);
        overridden.KeepRatios = true;

        TemplateFile.MergeLayout(stored, order, [replaced, overridden, LayoutTemplateStore.Factory(LayoutTemplate.RecordingName)]);

        Assert.Equal(["推定", "初期配置"], stored.Select(template => template.Name));
        Assert.False(stored[0].KeepRatios);
        Assert.True(stored[1].KeepRatios);
        Assert.Equal(["録音", "推定", "初期配置"], order);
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
        Assert.Equal("マイ配置", TemplateFile.FileName("マイ配置.oct", "oto"));
        Assert.Equal("マイ配置", TemplateFile.FileName("  マイ配置.OCT  ", "oto"));
        var illegal = Path.GetInvalidFileNameChars().First(ch => !char.IsWhiteSpace(ch) && ch != '.');
        Assert.Equal("ab", TemplateFile.FileName($"a{illegal}b", "layout"));
        Assert.Equal("単独音", TemplateFile.FileName(".oct", "oto"));
        Assert.Equal("テンプレート", TemplateFile.FileName("...", "other"));
    }

    [Fact]
    public void CopyKeepsRecordingListsAsTxtAndGuidesAsWav()
    {
        var root = Path.Combine(Path.GetTempPath(), "oto-export-" + Guid.NewGuid().ToString("N"));
        var left = Path.Combine(root, "a");
        var right = Path.Combine(root, "b");
        Directory.CreateDirectory(left);
        Directory.CreateDirectory(right);
        File.WriteAllText(Path.Combine(left, "台本.txt"), "あ");
        File.WriteAllText(Path.Combine(right, "台本.txt"), "い");
        var lists = Path.Combine(root, "lists");
        Assert.Null(RecFileExport.Copy("recLists", lists, [Path.Combine(left, "台本.txt"), Path.Combine(right, "台本.txt"), Path.Combine(left, "skip.wav")]));
        Assert.Equal("あ", File.ReadAllText(Path.Combine(lists, "台本.txt")));
        Assert.Equal("い", File.ReadAllText(Path.Combine(lists, "台本 (b).txt")));
        Assert.False(File.Exists(Path.Combine(lists, "skip.wav")));

        var guides = Path.Combine(root, "guides");
        Directory.CreateDirectory(guides);
        var wav = Path.Combine(guides, "click.wav");
        File.WriteAllBytes(wav, [1, 2, 3]);
        File.WriteAllText(RecFolderStore.GuideTextPath(wav), "録音開始");
        var copied = Path.Combine(root, "copied");
        Assert.Null(RecFileExport.Copy("guides", copied, [wav, Path.Combine(guides, "note.txt")]));
        Assert.Equal(new byte[] { 1, 2, 3 }, File.ReadAllBytes(Path.Combine(copied, "click.wav")));
        Assert.Equal("録音開始", File.ReadAllText(Path.Combine(copied, "click.txt")));
        Assert.False(File.Exists(Path.Combine(copied, "note.txt")));
        Assert.Equal("保存するファイルがありません。", RecFileExport.Copy("guides", Path.Combine(root, "empty"), []));
        Directory.Delete(root, true);
    }
}
