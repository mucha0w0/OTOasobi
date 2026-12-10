using System.Text.Json.Nodes;

namespace OTOcetera;

// 音源フォルダの直下にある音階フォルダ。original は控えなので候補にしない。
static class VoiceFolder
{
    public const string Original = "original";

    public readonly record struct VoiceFiles(string Name, string[] Files);

    // 直下の WAV と、選べるフォルダそれぞれの直下の WAV。original は含めない。
    public static VoiceFiles[] Tree(string project)
    {
        if (string.IsNullOrEmpty(project) || !Directory.Exists(project))
            return [];
        var tree = new List<VoiceFiles> { new("", WavNames(project)) };
        foreach (var name in Names(project))
        {
            if (TryResolve(project, name, out var full))
                tree.Add(new VoiceFiles(name, WavNames(full)));
        }

        return tree.ToArray();
    }

    public static string[] Names(string project)
    {
        if (string.IsNullOrEmpty(project) || !Directory.Exists(project))
            return [];
        var names = new List<string>();
        foreach (var path in Directory.EnumerateDirectories(project))
        {
            var name = Path.GetFileName(path);
            if (!IsSelectable(name))
                continue;
            if ((File.GetAttributes(path) & FileAttributes.ReparsePoint) != 0)
                continue;
            names.Add(name);
        }

        names.Sort(StringComparer.OrdinalIgnoreCase);
        return names.ToArray();
    }

    public static bool TryResolve(string project, string? name, out string full)
    {
        full = "";
        if (string.IsNullOrEmpty(project))
            return false;
        var root = Path.TrimEndingDirectorySeparator(Path.GetFullPath(project));
        if (!Directory.Exists(root))
            return false;
        if (string.IsNullOrEmpty(name))
        {
            full = root;
            return true;
        }

        if (!IsSelectable(name) || name.IndexOfAny(Path.GetInvalidFileNameChars()) >= 0)
            return false;
        var candidate = Path.GetFullPath(Path.Combine(root, name));
        var parent = Path.GetDirectoryName(candidate);
        if (parent == null || !string.Equals(Path.TrimEndingDirectorySeparator(parent), root, StringComparison.OrdinalIgnoreCase))
            return false;
        if (!Directory.Exists(candidate))
            return false;
        full = candidate;
        return true;
    }

    public static string? Create(string project, string? raw, out string name)
    {
        name = "";
        var error = ProjectFolder.CheckName(raw, out name);
        if (error != null)
            return error;
        if (name.Equals(Original, StringComparison.OrdinalIgnoreCase))
            return "この名前は使えません。";
        if (!TryResolve(project, "", out var root))
            return "フォルダを開いてください。";
        var path = Path.Combine(root, name);
        if (Directory.Exists(path) || File.Exists(path))
            return "同じ名前のフォルダが既にあります。";
        Directory.CreateDirectory(path);
        return null;
    }

    public static string Remembered(string project)
    {
        var node = FolderState.Section(project, "voice");
        return node is JsonValue value && value.TryGetValue<string>(out var name) ? name ?? "" : "";
    }

    public static void Remember(string project, string voice) =>
        FolderState.WriteSection(project, "voice", JsonValue.Create(voice));

    static bool IsSelectable(string name) =>
        name.Length > 0 && name is not "." and not ".." && !name.Equals(Original, StringComparison.OrdinalIgnoreCase);

    static string[] WavNames(string folder)
    {
        try
        {
            var names = new List<string>();
            foreach (var path in Directory.EnumerateFiles(folder))
            {
                if (path.EndsWith(".wav", StringComparison.OrdinalIgnoreCase))
                    names.Add(Path.GetFileName(path));
            }

            names.Sort(StringComparer.OrdinalIgnoreCase);
            return names.ToArray();
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            return [];
        }
    }
}
