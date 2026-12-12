using System.Text.Json;
using System.Text.Json.Serialization;

namespace OTOcetera;

// 葉は Id、枝は Axis（h = 左右、v = 上下）と Ratio（最初の子の割合）。
public sealed class LayoutNode
{
    public string? Id { get; set; }

    public string? Axis { get; set; }

    public double Ratio { get; set; } = 0.5;

    public LayoutNode? First { get; set; }

    public LayoutNode? Second { get; set; }

    [JsonIgnore]
    public bool IsLeaf => !string.IsNullOrEmpty(Id);
}

public sealed class LayoutWindow
{
    public string? Id { get; set; }

    public LayoutNode? Root { get; set; }
}

public sealed class LayoutFile
{
    public LayoutNode? Root { get; set; }

    // true のときは、160px 未満の面を残した比率をレイアウトのたびに広げない。
    public bool KeepRatios { get; set; }

    // サブウィンドウ。無いファイルはメインの木だけ。
    public List<LayoutWindow>? Windows { get; set; }
}

static class EditorLayout
{
    // 既定の下限。パネルごとの値は prototype/ui/src/paneMin.ts。
    public const double MinPane = 160;

    public static readonly string[] PaneIds = ["explorer", "file", "aliasList", "wave", "spec", "loud", "otoBand", "source", "oto", "otoParams", "otoIni", "frq", "frqEdit", "bank", "map", "pack", "analyze", "recList", "recScript", "rec", "guide", "level", "monitor"];

    // 付属の配置。比率は狭い面を残すため、レイアウトのたびに広げない。
    public static LayoutNode CreateRecording() =>
        H(0.194140625,
            V(0.1568926123381569, Leaf("explorer"), Leaf("recList")),
            V(0.6717440974866717,
                H(0.6354823073194377,
                    V(0.5975056689342404,
                        Leaf("recScript"),
                        H(0.04145232646834481, Leaf("level"), Leaf("rec"))),
                    Leaf("guide")),
                Leaf("monitor")));

    public static LayoutNode CreateEstimate() =>
        H(0.300390625,
            H(0.4096228868660598,
                V(0.17136329017517135, Leaf("explorer"), Leaf("file")),
                Leaf("source")),
            H(0.6789503070910106,
                V(0.32292460015232294,
                    Leaf("wave"),
                    V(0.6456692913385826, Leaf("spec"), Leaf("loud"))),
                V(0.7897943640517898,
                    V(0.1880424300867888, Leaf("analyze"), Leaf("oto")),
                    Leaf("otoIni"))));

    public static LayoutNode CreateOto() =>
        H(0.16171875,
            V(0.2162985529322163, Leaf("explorer"), Leaf("aliasList")),
            V(0.555978674790556,
                V(0.5465753424657535, Leaf("otoBand"), Leaf("spec")),
                V(0.3567753001715266, Leaf("loud"), Leaf("otoParams"))));

    public static LayoutNode CreateFrq() =>
        H(0.163671875,
            V(0.20335110434120335, Leaf("explorer"), Leaf("file")),
            H(0.7865483418963102,
                V(0.7098248286367098, Leaf("frqEdit"), Leaf("monitor")),
                Leaf("frq")));

    public static LayoutNode CreateDetail() =>
        H(0.22421875,
            Leaf("explorer"),
            H(0.7004028197381672, Leaf("bank"), Leaf("pack")));

    // 以前のマイクモニターは、レベルメーターと波形モニターに分ける。
    public static LayoutNode? ReplaceRetired(LayoutNode? node)
    {
        if (node == null)
            return null;
        if (node.IsLeaf)
        {
            if (node.Id != "mic")
                return node;
            return H(0.28, Leaf("level"), Leaf("monitor"));
        }

        node.First = ReplaceRetired(node.First);
        node.Second = ReplaceRetired(node.Second);
        return node;
    }

    // フォルダ選択をファイルリストから分けたあと、保存済みの配置にもエクスプローラーをファイルの上へ足す。
    public static LayoutNode? WithExplorer(LayoutNode? node)
    {
        if (node == null || Contains(node, "explorer") || !Contains(node, "file"))
            return node;
        return AttachExplorer(node);
    }

    static LayoutNode AttachExplorer(LayoutNode node)
    {
        if (node.IsLeaf)
            return node.Id == "file" ? V(0.34, Leaf("explorer"), Leaf("file")) : node;
        node.First = AttachExplorer(node.First!);
        node.Second = AttachExplorer(node.Second!);
        return node;
    }

    public static LayoutNode? Clone(LayoutNode? node)
    {
        if (node == null)
            return null;
        if (node.IsLeaf)
            return new LayoutNode { Id = node.Id };
        return new LayoutNode
        {
            Axis = node.Axis,
            Ratio = node.Ratio,
            First = Clone(node.First),
            Second = Clone(node.Second),
        };
    }

    public static bool Same(LayoutNode? left, bool leftKeepRatios, LayoutNode? right, bool rightKeepRatios)
    {
        if (leftKeepRatios != rightKeepRatios)
            return false;
        return SameTree(left, right);
    }

    static bool SameTree(LayoutNode? left, LayoutNode? right)
    {
        if (left == null || right == null)
            return left == null && right == null;
        if (left.IsLeaf || right.IsLeaf)
            return left.IsLeaf && right.IsLeaf && left.Id == right.Id;
        if (left.Axis != right.Axis || Math.Abs(left.Ratio - right.Ratio) > 0.0001)
            return false;
        return SameTree(left.First, right.First) && SameTree(left.Second, right.Second);
    }

    public static bool Contains(LayoutNode? node, string id)
    {
        if (node == null)
            return false;
        if (node.IsLeaf)
            return node.Id == id;
        return Contains(node.First, id) || Contains(node.Second, id);
    }

    public static bool IsValid(LayoutNode? root)
    {
        if (root == null)
            return true;
        var seen = new HashSet<string>(StringComparer.Ordinal);
        return ValidNode(root, seen, 0) && seen.Count > 0;
    }

    // 葉の id は森全体で 1 枚。空のサブウィンドウは root が null。深さは木ごと、48 枚は森全体。
    public static bool IsValidForest(LayoutNode? root, IReadOnlyList<LayoutWindow>? windows)
    {
        var seen = new HashSet<string>(StringComparer.Ordinal);
        if (!ValidTree(root, seen))
            return false;
        if (windows == null)
            return true;
        var ids = new HashSet<string>(StringComparer.Ordinal);
        foreach (var window in windows)
        {
            if (string.IsNullOrEmpty(window.Id) || !IsSubId(window.Id) || !ids.Add(window.Id))
                return false;
            if (!ValidTree(window.Root, seen))
                return false;
        }

        return true;
    }

    public static bool IsSubId(string id)
    {
        if (id.Length < 2 || id[0] != 's' || id[1] == '0')
            return false;
        for (var i = 1; i < id.Length; i++)
        {
            if (id[i] < '0' || id[i] > '9')
                return false;
        }

        return true;
    }

    public static LayoutForestParts NormalizeForest(LayoutNode? root, List<LayoutWindow>? windows)
    {
        var next = new List<LayoutWindow>();
        if (windows != null)
        {
            foreach (var window in windows)
            {
                next.Add(new LayoutWindow
                {
                    Id = window.Id,
                    Root = ReplaceRetired(Clone(window.Root)),
                });
            }
        }

        return EnsureExplorer(ReplaceRetired(Clone(root)), next);
    }

    // ファイルリストだけでエクスプローラーが森のどこにも無いとき、そのファイルの上へ 1 枚足す。
    public static LayoutForestParts EnsureExplorer(LayoutNode? root, List<LayoutWindow> windows)
    {
        if (Contains(root, "explorer") || windows.Exists(window => Contains(window.Root, "explorer")))
            return new LayoutForestParts(root, windows);
        if (Contains(root, "file"))
            return new LayoutForestParts(WithExplorer(Clone(root)), windows);
        var next = new List<LayoutWindow>(windows.Count);
        var added = false;
        foreach (var window in windows)
        {
            if (!added && Contains(window.Root, "file"))
            {
                next.Add(new LayoutWindow { Id = window.Id, Root = WithExplorer(Clone(window.Root)) });
                added = true;
                continue;
            }

            next.Add(window);
        }

        return new LayoutForestParts(root, next);
    }

    public static List<LayoutWindow> CloneWindows(IReadOnlyList<LayoutWindow>? windows)
    {
        var next = new List<LayoutWindow>();
        if (windows == null)
            return next;
        foreach (var window in windows)
        {
            next.Add(new LayoutWindow
            {
                Id = window.Id,
                Root = Clone(window.Root),
            });
        }

        return next;
    }

    public static void CollectIds(LayoutNode? node, ISet<string> ids)
    {
        if (node == null)
            return;
        if (node.IsLeaf)
        {
            if (!string.IsNullOrEmpty(node.Id))
                ids.Add(node.Id);
            return;
        }

        CollectIds(node.First, ids);
        CollectIds(node.Second, ids);
    }

    public static LayoutNode? RemoveIds(LayoutNode? node, ISet<string> ids)
    {
        if (node == null)
            return null;
        if (node.IsLeaf)
            return node.Id != null && ids.Contains(node.Id) ? null : node;
        var first = RemoveIds(node.First, ids);
        var second = RemoveIds(node.Second, ids);
        if (first == null)
            return second;
        if (second == null)
            return first;
        if (ReferenceEquals(first, node.First) && ReferenceEquals(second, node.Second))
            return node;
        return new LayoutNode
        {
            Axis = node.Axis,
            Ratio = node.Ratio,
            First = first,
            Second = second,
        };
    }

    // テンプレートの木を、指定した窓へ置く。入っているパネルはほかの窓から外す。窓の枠は残す。
    public static LayoutForestParts? PlaceInWindow(string windowId, LayoutNode? template, LayoutNode? main, IReadOnlyList<LayoutWindow>? windows)
    {
        var tree = WithExplorer(Clone(template));
        var ids = new HashSet<string>(StringComparer.Ordinal);
        CollectIds(tree, ids);
        var nextWindows = WithoutPanes(windows, ids);
        if (windowId == "main")
            return new LayoutForestParts(tree, nextWindows);
        if (!IsSubId(windowId))
            return null;
        var found = false;
        foreach (var window in nextWindows)
        {
            if (window.Id != windowId)
                continue;
            window.Root = tree;
            found = true;
        }

        if (!found)
            return null;
        return new LayoutForestParts(RemoveIds(Clone(main), ids), nextWindows);
    }

    public static List<LayoutWindow> WithoutPanes(IReadOnlyList<LayoutWindow>? windows, ISet<string> ids)
    {
        var next = new List<LayoutWindow>();
        if (windows == null)
            return next;
        foreach (var window in windows)
        {
            next.Add(new LayoutWindow
            {
                Id = window.Id,
                Root = RemoveIds(window.Root, ids),
            });
        }

        return next;
    }

    static bool ValidTree(LayoutNode? node, HashSet<string> seen)
    {
        if (node == null)
            return true;
        var before = seen.Count;
        return ValidNode(node, seen, 0) && seen.Count > before;
    }

    static bool ValidNode(LayoutNode node, HashSet<string> seen, int depth)
    {
        // 本体のパネルに、外部パネルを足しても保存できる。
        if (depth > 12 || seen.Count > 48)
            return false;
        if (node.IsLeaf)
        {
            if (node.First != null || node.Second != null || node.Axis != null)
                return false;
            return IsPane(node.Id!) && seen.Add(node.Id!);
        }

        if (node.Id != null || node.First == null || node.Second == null)
            return false;
        if (node.Axis is not ("h" or "v"))
            return false;
        if (double.IsNaN(node.Ratio) || node.Ratio <= 0 || node.Ratio >= 1)
            return false;
        return ValidNode(node.First, seen, depth + 1) && ValidNode(node.Second, seen, depth + 1);
    }

    static bool IsPane(string? id)
    {
        if (id == null)
            return false;
        foreach (var pane in PaneIds)
        {
            if (pane == id)
                return true;
        }

        return id.StartsWith("plugin.", StringComparison.Ordinal) && PluginPath.IsId(id["plugin.".Length..]);
    }

    static LayoutNode Leaf(string id) => new() { Id = id };

    static LayoutNode H(double ratio, LayoutNode first, LayoutNode second) =>
        new() { Axis = "h", Ratio = ratio, First = first, Second = second };

    static LayoutNode V(double ratio, LayoutNode first, LayoutNode second) =>
        new() { Axis = "v", Ratio = ratio, First = first, Second = second };
}

readonly record struct LayoutForestParts(LayoutNode? Root, List<LayoutWindow> Windows);

static class EditorLayoutStore
{
    public static string FilePath { get; } = NamedList.DataFile("editor-layout.json");

    public static bool TryLoad(out LayoutNode? root, out bool keepRatios) =>
        TryLoad(out root, out keepRatios, out _);

    public static bool TryLoad(out LayoutNode? root, out bool keepRatios, out List<LayoutWindow> windows)
    {
        root = null;
        keepRatios = false;
        windows = [];
        if (!File.Exists(FilePath))
            return false;
        var file = JsonFiles.Read<LayoutFile>(FilePath);
        if (file == null)
            return false;
        var forest = EditorLayout.NormalizeForest(file.Root, file.Windows);
        if (!EditorLayout.IsValidForest(forest.Root, forest.Windows))
            return false;
        root = forest.Root;
        windows = forest.Windows;
        keepRatios = file.KeepRatios;
        return true;
    }

    public static void Save(LayoutNode? root, bool keepRatios, IReadOnlyList<LayoutWindow>? windows = null)
    {
        try
        {
            JsonFiles.Write(FilePath, new LayoutFile { Root = root, KeepRatios = keepRatios, Windows = windows == null ? null : windows.ToList() });
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
        }
    }
}

// 表示中のパネルと分割位置。付属の 5 配置はコードにあり、それ以外は LocalAppData に残す。
sealed class LayoutTemplate : INamedPreset
{
    public const string RecordingName = "録音";
    public const string EstimateName = "原音設定の推定";
    public const string OtoName = "原音設定";
    public const string FrqName = "frq修正";
    public const string DetailName = "詳細設定と出力";

    public static readonly string[] BuiltInNames = [RecordingName, EstimateName, OtoName, FrqName, DetailName];

    public string Name { get; set; } = "";

    public LayoutNode? Root { get; set; }

    public bool KeepRatios { get; set; }

    [JsonIgnore]
    public bool BuiltIn { get; set; }

    public static LayoutTemplate CreateRecording() => Built(RecordingName, EditorLayout.CreateRecording());

    public static LayoutTemplate CreateEstimate() => Built(EstimateName, EditorLayout.CreateEstimate());

    public static LayoutTemplate CreateOto() => Built(OtoName, EditorLayout.CreateOto());

    public static LayoutTemplate CreateFrq() => Built(FrqName, EditorLayout.CreateFrq());

    public static LayoutTemplate CreateDetail() => Built(DetailName, EditorLayout.CreateDetail());

    static LayoutTemplate Built(string name, LayoutNode root) =>
        new()
        {
            Name = name,
            BuiltIn = true,
            Root = root,
            KeepRatios = true,
        };

    public bool Matches(LayoutNode? root, bool keepRatios) =>
        EditorLayout.Same(Root, KeepRatios, root, keepRatios);
}

static class LayoutTemplateStore
{
    public static string FilePath { get; } = NamedList.DataFile("layout-templates.json");

    public static string OrderPath { get; } = NamedList.DataFile("layout-template-order.json");

    public readonly record struct Listed(string Name, bool BuiltIn);

    public static bool IsBuiltIn(string name)
    {
        foreach (var builtIn in LayoutTemplate.BuiltInNames)
        {
            if (builtIn == name)
                return true;
        }

        return false;
    }

    public static IReadOnlyList<LayoutTemplate> Load() =>
        JsonFiles.ReadList<LayoutTemplate>(FilePath, Normalize);

    public static List<Listed> Catalog()
    {
        var stored = Load();
        return Arrange(ReadOrder(), stored.Select(template => template.Name));
    }

    // 並びが無いときは付属の 5 つ、そのあと保存した順。並びを保存したあとは、そこから外した付属名は戻さない。
    public static List<Listed> Arrange(IEnumerable<string>? order, IEnumerable<string> storedNames)
    {
        var stored = new List<string>();
        var known = new HashSet<string>();
        foreach (var name in storedNames)
        {
            if (string.IsNullOrEmpty(name) || !known.Add(name))
                continue;
            stored.Add(name);
        }

        var result = new List<Listed>();
        var seen = new HashSet<string>();
        if (order != null)
        {
            foreach (var raw in order)
            {
                var name = (raw ?? "").Trim();
                if (name.Length == 0 || name.Length > NamedList.MaxNameLength || name.Any(char.IsControl) || !seen.Add(name))
                    continue;
                if (IsBuiltIn(name))
                    result.Add(new Listed(name, !known.Contains(name)));
                else if (known.Contains(name))
                    result.Add(new Listed(name, false));
            }
        }

        if (order == null)
        {
            foreach (var name in LayoutTemplate.BuiltInNames)
            {
                if (seen.Add(name))
                    result.Add(new Listed(name, true));
            }
        }

        foreach (var name in stored)
        {
            if (seen.Add(name))
                result.Add(new Listed(name, false));
        }

        return result;
    }

    public static string? TryRename(List<LayoutTemplate> stored, List<string> order, string? fromRaw, string? toRaw)
    {
        var from = (fromRaw ?? "").Trim();
        var index = stored.FindIndex(template => template.Name == from);
        if (index < 0 && IsBuiltIn(from) && order.Contains(from))
        {
            stored.Add(Factory(from));
            index = stored.Count - 1;
        }

        if (index < 0)
            return "配置テンプレートがありません。";
        var error = PresetUi.BasicNameError(toRaw ?? "");
        if (error != null)
            return error;
        var to = (toRaw ?? "").Trim();
        if (to == from)
            return null;
        if (stored.Any(template => template.Name == to) || order.Contains(to))
            return "その名前は既にあります。";
        stored[index].Name = to;
        var at = order.IndexOf(from);
        if (at >= 0)
            order[at] = to;
        else
            order.Add(to);
        return null;
    }

    public static string? TryDelete(List<LayoutTemplate> stored, List<string> order, string? raw)
    {
        var name = (raw ?? "").Trim();
        var index = stored.FindIndex(template => template.Name == name);
        if (index < 0 && !order.Contains(name))
            return "配置テンプレートがありません。";
        if (index >= 0)
            stored.RemoveAt(index);
        order.Remove(name);
        return null;
    }

    public static LayoutTemplate Factory(string name)
    {
        var template = name switch
        {
            LayoutTemplate.RecordingName => LayoutTemplate.CreateRecording(),
            LayoutTemplate.EstimateName => LayoutTemplate.CreateEstimate(),
            LayoutTemplate.OtoName => LayoutTemplate.CreateOto(),
            LayoutTemplate.FrqName => LayoutTemplate.CreateFrq(),
            LayoutTemplate.DetailName => LayoutTemplate.CreateDetail(),
            _ => throw new ArgumentOutOfRangeException(nameof(name), name, null),
        };
        template.BuiltIn = false;
        return template;
    }

    public static string? TryMove(IList<string> order, string? raw, int step)
    {
        var name = (raw ?? "").Trim();
        var index = order.IndexOf(name);
        if (index < 0)
            return "配置テンプレートがありません。";
        var next = index + step;
        if (next < 0 || next >= order.Count)
            return null;
        (order[index], order[next]) = (order[next], order[index]);
        return null;
    }

    public static List<LayoutTemplate> InOrder(IEnumerable<LayoutTemplate> stored, IReadOnlyList<string> order)
    {
        var map = stored.Where(template => !template.BuiltIn).ToDictionary(template => template.Name);
        var result = new List<LayoutTemplate>();
        foreach (var name in order)
        {
            if (map.Remove(name, out var template))
                result.Add(template);
        }

        result.AddRange(map.Values);
        return result;
    }

    public static void Persist(IEnumerable<LayoutTemplate> stored, IReadOnlyList<string> order)
    {
        Save(InOrder(stored, order));
        JsonFiles.Write(OrderPath, order);
    }

    static List<string>? ReadOrder()
    {
        try
        {
            if (!File.Exists(OrderPath))
                return null;
            return JsonSerializer.Deserialize<List<string>>(File.ReadAllText(OrderPath), JsonFiles.Options);
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or JsonException)
        {
            return null;
        }
    }

    public static List<LayoutTemplate> Normalize(IEnumerable<LayoutTemplate>? list) =>
        NamedList.Collect(
            list,
            template => template.Name ?? "",
            null,
            (template, name) =>
            {
                template.Root = EditorLayout.ReplaceRetired(template.Root);
                if (!EditorLayout.IsValid(template.Root))
                    return null;
                return new LayoutTemplate
                {
                    Name = name,
                    BuiltIn = false,
                    Root = EditorLayout.Clone(template.Root),
                    KeepRatios = template.KeepRatios,
                };
            },
            skipNull: true,
            rejectControl: true);

    public static void Save(IEnumerable<LayoutTemplate> templates) =>
        JsonFiles.Write(FilePath, templates.Where(template => !template.BuiltIn));
}

// プロジェクトファイルごとの最終パネル配置。パスは .otcpj のフルパス。
static class ProjectLayoutStore
{
    const int MaxProjects = 100;

    public static string FilePath { get; } = NamedList.DataFile("project-layouts.json");

    public static bool TryLoad(string filePath, string projectFile, out LayoutNode? root, out bool keepRatios) =>
        TryLoad(filePath, projectFile, out root, out keepRatios, out _);

    public static bool TryLoad(string filePath, string projectFile, out LayoutNode? root, out bool keepRatios, out List<LayoutWindow> windows)
    {
        root = null;
        keepRatios = false;
        windows = [];
        if (!TryKey(projectFile, out var key))
            return false;
        var file = JsonFiles.Read<ProjectLayoutFile>(filePath);
        var item = file?.Items?.FirstOrDefault(entry => SamePath(entry.Path, key));
        if (item == null)
            return false;
        var forest = EditorLayout.NormalizeForest(item.Root, item.Windows);
        if (!EditorLayout.IsValidForest(forest.Root, forest.Windows))
        {
            root = null;
            return false;
        }

        root = forest.Root;
        windows = forest.Windows;
        keepRatios = item.KeepRatios;
        return true;
    }

    public static void Save(string filePath, string projectFile, LayoutNode? root, bool keepRatios, IReadOnlyList<LayoutWindow>? windows = null)
    {
        if (!TryKey(projectFile, out var key))
            return;
        var file = JsonFiles.Read<ProjectLayoutFile>(filePath) ?? new ProjectLayoutFile();
        file.Items ??= [];
        file.Items.RemoveAll(entry => SamePath(entry.Path, key));
        file.Items.Add(new ProjectLayoutEntry
        {
            Path = key,
            Root = EditorLayout.Clone(root),
            KeepRatios = keepRatios,
            Windows = windows == null ? null : EditorLayout.CloneWindows(windows),
        });
        if (file.Items.Count > MaxProjects)
            file.Items.RemoveRange(0, file.Items.Count - MaxProjects);
        try
        {
            JsonFiles.Write(filePath, file);
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
        }
    }

    public static void Retarget(string filePath, string from, string to)
    {
        if (!TryKey(from, out var oldKey) || !TryKey(to, out var newKey))
            return;
        if (string.Equals(oldKey, newKey, StringComparison.OrdinalIgnoreCase))
            return;
        var file = JsonFiles.Read<ProjectLayoutFile>(filePath);
        if (file?.Items == null)
            return;
        var source = file.Items.FirstOrDefault(entry => SamePath(entry.Path, oldKey));
        if (source == null)
            return;
        file.Items.RemoveAll(entry => SamePath(entry.Path, newKey) || SamePath(entry.Path, oldKey));
        source.Path = newKey;
        file.Items.Add(source);
        try
        {
            JsonFiles.Write(filePath, file);
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
        }
    }

    static bool TryKey(string projectFile, out string key)
    {
        key = "";
        if (string.IsNullOrWhiteSpace(projectFile))
            return false;
        try
        {
            key = Path.GetFullPath(projectFile);
        }
        catch (Exception ex) when (ex is ArgumentException or NotSupportedException or PathTooLongException)
        {
            return false;
        }

        return key.Length > 0;
    }

    static bool SamePath(string? left, string right)
    {
        if (string.IsNullOrWhiteSpace(left))
            return false;
        try
        {
            return string.Equals(Path.GetFullPath(left), right, StringComparison.OrdinalIgnoreCase);
        }
        catch (Exception ex) when (ex is ArgumentException or NotSupportedException or PathTooLongException)
        {
            return false;
        }
    }

    sealed class ProjectLayoutFile
    {
        public List<ProjectLayoutEntry>? Items { get; set; }
    }

    sealed class ProjectLayoutEntry
    {
        public string? Path { get; set; }

        public LayoutNode? Root { get; set; }

        public bool KeepRatios { get; set; }

        public List<LayoutWindow>? Windows { get; set; }
    }
}
