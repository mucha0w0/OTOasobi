using System.Text.Json;

namespace OTOcetera;

// 配置、プリセット、録音リスト、ガイド BGM を 1 つの .oct に書く。
// 見出しごとに 1 種類を書き、読み込みはファイルに入っている種類をすべて足す。
static class TemplateFile
{
    public const string Extension = ".oct";

    public const string FilterLabel = "オトセトラテンプレート";

    public const string KindId = "otocetera-template";

    public const int CurrentVersion = 1;

    public sealed class Document
    {
        public string Kind { get; set; } = KindId;

        public int Version { get; set; } = CurrentVersion;

        public List<LayoutTemplate>? Layout { get; set; }

        public List<OtoPreset>? Oto { get; set; }

        public List<CvvcPreset>? Cvvc { get; set; }

        public List<EffectRackPreset>? Effects { get; set; }

        public List<string>? RecLists { get; set; }

        public List<string>? Guides { get; set; }
    }

    public static string SuggestedName(string group) => group switch
    {
        "layout" => "配置",
        "oto" => "単独音",
        "cvvc" => "CVVC",
        "effects" => "エフェクター",
        "recLists" => "録音リスト",
        "guides" => "ガイドBGM",
        _ => "テンプレート",
    };

    public static Document Capture(string group)
    {
        var document = new Document();
        switch (group)
        {
            case "layout":
                document.Layout = ExportLayout();
                break;
            case "oto":
                document.Oto = ExportNamed(OtoPresetStore.Load(), OtoPresetStore.Catalog(), OtoPreset.BuiltInName, OtoPresetStore.Factory);
                break;
            case "cvvc":
                document.Cvvc = ExportNamed(CvvcPresetStore.Load(), CvvcPresetStore.Catalog(), CvvcPreset.BuiltInName, CvvcPresetStore.Factory);
                break;
            case "effects":
                document.Effects = ExportEffects();
                break;
            case "recLists":
                document.RecLists = RecListHistory.Load().ToList();
                break;
            case "guides":
                document.Guides = RecGuideHistory.Load().ToList();
                break;
        }

        return document;
    }

    public static string ToJson(Document document) =>
        JsonSerializer.Serialize(document, JsonFiles.OptionsIgnoringNull);

    public static void Write(string path, Document document) =>
        JsonFiles.Write(path, document, JsonFiles.OptionsIgnoringNull);

    public static string? TryRead(string path, out Document? document)
    {
        document = null;
        try
        {
            if (!File.Exists(path))
                return "テンプレートを読めません。";
            return TryParse(File.ReadAllText(path), out document);
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            return "テンプレートを読めません。";
        }
    }

    public static string? TryParse(string json, out Document? document)
    {
        document = null;
        Document? parsed;
        try
        {
            parsed = JsonSerializer.Deserialize<Document>(json, JsonFiles.Options);
        }
        catch (JsonException)
        {
            return "テンプレートを読めません。";
        }

        if (parsed == null || parsed.Kind != KindId || parsed.Version != CurrentVersion)
            return "テンプレートを読めません。";
        if (parsed.Layout == null && parsed.Oto == null && parsed.Cvvc == null && parsed.Effects == null && parsed.RecLists == null && parsed.Guides == null)
            return "テンプレートがありません。";
        document = parsed;
        return null;
    }

    public static string? Apply(Document document)
    {
        if (document.Layout != null)
        {
            var stored = LayoutTemplateStore.Load().ToList();
            var order = LayoutTemplateStore.Catalog().Select(item => item.Name).ToList();
            MergeLayout(stored, order, document.Layout);
            try
            {
                LayoutTemplateStore.Persist(stored, order);
            }
            catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
            {
                return ex.Message;
            }
        }

        var error = ApplyNamed(document.Oto, OtoPresetStore.Commit, MergeOto);
        if (error != null)
            return error;
        error = ApplyNamed(document.Cvvc, CvvcPresetStore.Commit, MergeCvvc);
        if (error != null)
            return error;
        error = ApplyNamed(document.Effects, EffectRackPresetStore.Commit, MergeEffects);
        if (error != null)
            return error;
        if (document.RecLists != null && !RecListHistory.Replace(MergePaths(RecListHistory.Load(), document.RecLists, wavOnly: false)))
            return "保存に失敗しました。";
        if (document.Guides != null && !RecGuideHistory.Replace(MergePaths(RecGuideHistory.Load(), document.Guides, wavOnly: true)))
            return "保存に失敗しました。";
        return null;
    }

    public static void MergeLayout(List<LayoutTemplate> stored, List<string> order, IEnumerable<LayoutTemplate>? incoming)
    {
        if (incoming == null)
            return;
        foreach (var item in LayoutTemplateStore.Normalize(incoming))
            Place(stored, order, item, template => template.Name, IsFactoryLayout);
    }

    public static void MergeOto(List<OtoPreset> stored, List<string> order, IEnumerable<OtoPreset>? incoming)
    {
        if (incoming == null)
            return;
        foreach (var item in OtoPresetStore.Normalize(incoming))
            Place(stored, order, item, preset => preset.Name, IsFactoryOto);
    }

    public static void MergeCvvc(List<CvvcPreset> stored, List<string> order, IEnumerable<CvvcPreset>? incoming)
    {
        if (incoming == null)
            return;
        foreach (var item in CvvcPresetStore.Normalize(incoming))
            Place(stored, order, item, preset => preset.Name, IsFactoryCvvc);
    }

    public static void MergeEffects(List<EffectRackPreset> stored, List<string> order, IEnumerable<EffectRackPreset>? incoming)
    {
        if (incoming == null)
            return;
        foreach (var item in EffectRackPresetStore.Normalize(incoming))
            Place(stored, order, item, preset => preset.Name, IsFactoryEffect);
    }

    public static List<string> MergePaths(IReadOnlyList<string> existing, IEnumerable<string>? incoming, bool wavOnly)
    {
        if (incoming == null)
            return existing.ToList();
        var added = new List<string>();
        foreach (var path in incoming)
        {
            if (wavOnly && !RecFolderStore.IsGuideWav(path))
                continue;
            added.Add(path);
        }

        IReadOnlyList<string> next = existing;
        for (var i = added.Count - 1; i >= 0; i--)
            next = RecListHistory.Merge(added[i], next);
        return next.ToList();
    }

    static List<LayoutTemplate> ExportLayout()
    {
        var stored = LayoutTemplateStore.Load();
        var result = new List<LayoutTemplate>();
        foreach (var item in LayoutTemplateStore.Catalog())
        {
            var found = stored.FirstOrDefault(template => template.Name == item.Name);
            if (found != null)
                result.Add(found);
            else if (LayoutTemplateStore.IsBuiltIn(item.Name))
                result.Add(LayoutTemplateStore.Factory(item.Name));
        }

        return result;
    }

    static List<T> ExportNamed<T>(IReadOnlyList<T> stored, IReadOnlyList<NamedCatalog.Item> catalog, string factoryName, Func<T> factory) where T : INamedPreset
    {
        var result = new List<T>();
        foreach (var item in catalog)
        {
            var found = stored.FirstOrDefault(preset => preset.Name == item.Name);
            if (found != null)
                result.Add(found);
            else if (item.Name == factoryName)
                result.Add(factory());
        }

        return result;
    }

    static List<EffectRackPreset> ExportEffects()
    {
        var stored = EffectRackPresetStore.Load();
        var result = new List<EffectRackPreset>();
        foreach (var item in EffectRackPresetStore.Catalog())
        {
            var found = stored.FirstOrDefault(preset => preset.Name == item.Name);
            if (found != null)
                result.Add(found);
            else
            {
                var factory = EffectRackPreset.BuiltIns.FirstOrDefault(preset => preset.Name == item.Name);
                if (factory != null)
                    result.Add(factory.CloneAsUser(factory.Name));
            }
        }

        return result;
    }

    static string? ApplyNamed<T>(
        IEnumerable<T>? incoming,
        Func<Func<List<T>, List<string>, string?>, string?> commit,
        Action<List<T>, List<string>, IEnumerable<T>?> merge)
    {
        if (incoming == null)
            return null;
        return commit((stored, order) =>
        {
            merge(stored, order, incoming);
            return null;
        });
    }

    static void Place<T>(List<T> stored, List<string> order, T item, Func<T, string> name, Func<T, bool> factory)
    {
        var key = name(item);
        var index = stored.FindIndex(existing => name(existing) == key);
        if (factory(item))
        {
            if (index >= 0)
                stored.RemoveAt(index);
            if (!order.Contains(key))
                order.Add(key);
            return;
        }

        if (index >= 0)
            stored[index] = item;
        else
            stored.Add(item);
        if (!order.Contains(key))
            order.Add(key);
    }

    static bool IsFactoryLayout(LayoutTemplate template)
    {
        if (!LayoutTemplateStore.IsBuiltIn(template.Name))
            return false;
        var factory = LayoutTemplateStore.Factory(template.Name);
        return EditorLayout.Same(factory.Root, factory.KeepRatios, template.Root, template.KeepRatios);
    }

    static bool IsFactoryOto(OtoPreset preset)
    {
        var factory = OtoPresetStore.Normalize([OtoPresetStore.Factory()]);
        return factory.Count == 1 && preset.Name == factory[0].Name && SameOto(preset, factory[0]);
    }

    static bool IsFactoryCvvc(CvvcPreset preset)
    {
        var factory = CvvcPresetStore.Normalize([CvvcPresetStore.Factory()]);
        return factory.Count == 1 && preset.Name == factory[0].Name && SameCvvc(preset, factory[0]);
    }

    static bool IsFactoryEffect(EffectRackPreset preset)
    {
        var factory = EffectRackPreset.BuiltIns.FirstOrDefault(item => item.Name == preset.Name);
        return factory != null && factory.Matches(preset.Effects);
    }

    static bool SameOto(OtoPreset left, OtoPreset right) =>
        left.Offset == right.Offset
        && left.Consonant == right.Consonant
        && left.Blank == right.Blank
        && SameMap(left.Overlap, right.Overlap);

    static bool SameCvvc(CvvcPreset left, CvvcPreset right) =>
        left.Consonant == right.Consonant
        && left.Blank == right.Blank
        && left.VcOffset == right.VcOffset
        && left.VcOverlap == right.VcOverlap
        && SameMap(left.Overlap, right.Overlap)
        && SameMap(left.VcConsonant, right.VcConsonant)
        && SameMap(left.VcBlank, right.VcBlank);

    static bool SameMap(Dictionary<string, double>? left, Dictionary<string, double>? right)
    {
        left ??= [];
        right ??= [];
        if (left.Count != right.Count)
            return false;
        foreach (var (key, value) in left)
        {
            if (!right.TryGetValue(key, out var other) || value != other)
                return false;
        }

        return true;
    }
}
