namespace OTOcetera;

// 環境設定の録音リストとガイド BGM は .otctp にまとめない。
// 読み込みで足すのは、録音リストの txt と、ガイド BGM の wav だけ。
static class RecFileExport
{
    public static bool Include(string group, string path) =>
        group == "guides"
            ? RecFolderStore.IsGuideWav(path)
            : path.EndsWith(".txt", StringComparison.OrdinalIgnoreCase);
}
