namespace OTOcetera;

// 環境設定の録音リストとガイド BGM は .oct にまとめない。
// 録音リストは一覧の txt、ガイド BGM は一覧の wav を、選んだフォルダへコピーする。
// ガイドは同じ名前の txt があれば、wav と一緒にコピーする。
static class RecFileExport
{
    public static string? Copy(string group, string folder, IReadOnlyList<string> sources)
    {
        if (group is not ("recLists" or "guides"))
            return "保存に失敗しました。";
        try
        {
            Directory.CreateDirectory(folder);
            var used = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            var wrote = 0;
            foreach (var source in sources)
            {
                if (!Include(group, source) || !File.Exists(source))
                    continue;
                var name = UniqueName(source, Path.GetFileName(source), used);
                wrote += CopyOne(source, Path.Combine(folder, name));
                if (group != "guides")
                    continue;
                var text = RecFolderStore.GuideTextPath(source);
                if (!File.Exists(text))
                    continue;
                var textName = UniqueName(text, Path.ChangeExtension(name, ".txt"), used);
                wrote += CopyOne(text, Path.Combine(folder, textName));
            }

            return wrote == 0 ? "保存するファイルがありません。" : null;
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or ArgumentException or NotSupportedException or PathTooLongException)
        {
            return string.IsNullOrEmpty(ex.Message) ? "保存に失敗しました。" : ex.Message;
        }
    }

    public static bool Include(string group, string path) =>
        group == "guides"
            ? RecFolderStore.IsGuideWav(path)
            : path.EndsWith(".txt", StringComparison.OrdinalIgnoreCase);

    public static string UniqueName(string source, string preferred, HashSet<string> used)
    {
        if (used.Add(preferred))
            return preferred;
        var parent = Path.GetFileName(Path.GetDirectoryName(source) ?? "");
        var stem = Path.GetFileNameWithoutExtension(preferred);
        var ext = Path.GetExtension(preferred);
        var labeled = parent.Length == 0 ? preferred : $"{stem} ({parent}){ext}";
        if (used.Add(labeled))
            return labeled;
        for (var index = 2; ; index++)
        {
            var numbered = parent.Length == 0 ? $"{stem} {index}{ext}" : $"{stem} ({parent}) {index}{ext}";
            if (used.Add(numbered))
                return numbered;
        }
    }

    static int CopyOne(string source, string destination)
    {
        var from = Path.GetFullPath(source);
        var to = Path.GetFullPath(destination);
        if (string.Equals(from, to, StringComparison.OrdinalIgnoreCase))
            return 1;
        File.Copy(from, to, true);
        return 1;
    }
}
