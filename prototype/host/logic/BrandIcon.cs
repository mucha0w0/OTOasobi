namespace OTOcetera;

// 印と書類の割り当て。絵の原本は packaging/brand。ico は make_icon.py が作る。
static class BrandIcon
{
    public readonly record struct Kind(string Extension, string ProgId, string Title, string FileName);

    public static readonly Kind[] Files =
    [
        new(FolderState.Extension, "OTOcetera.otcpj", "オトセトラプロジェクト", "file-otcpj.ico"),
        new(TemplateFile.Extension, "OTOcetera.otctp", TemplateFile.FilterLabel, "file-otctp.ico"),
        new(ThemeFile.Extension, "OTOcetera.otctm", ThemeFile.FilterLabel, "file-otctm.ico"),
        new(PluginPackage.Extension, "OTOcetera.otcex", "オトセトラ拡張機能", "file-otcex.ico"),
    ];

    // 空か、すでに自分の拡張子のときだけ割り当てる。別のアプリが持っているときは変えない。
    public static bool ShouldClaim(string? current, string progId) =>
        string.IsNullOrEmpty(current) || current.Equals(progId, StringComparison.OrdinalIgnoreCase);

    public static string IconValue(string path) => $"\"{path}\",0";
}
