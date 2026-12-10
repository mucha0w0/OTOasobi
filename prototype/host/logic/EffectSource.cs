namespace OTOcetera;

// エフェクトの元音声。original にあればそちら、無ければフォルダ直下。
static class EffectSource
{
    public const string FolderName = "original";

    public static string? PathOf(string? folder, string? name)
    {
        if (string.IsNullOrEmpty(folder) || string.IsNullOrEmpty(name))
            return null;
        var file = Path.GetFileName(name);
        if (file.Length == 0 || !string.Equals(file, name, StringComparison.Ordinal))
            return null;
        if (!file.EndsWith(".wav", StringComparison.OrdinalIgnoreCase))
            return null;
        var original = Path.Combine(folder, FolderName, file);
        if (File.Exists(original))
            return original;
        var direct = Path.Combine(folder, file);
        return File.Exists(direct) ? direct : null;
    }
}
