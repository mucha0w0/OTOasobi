namespace OTOcetera;

sealed class EngineManifest
{
    public string Version { get; set; } = "";

    public string Python { get; set; } = "";

    public string PythonSha256 { get; set; } = "";

    public long PythonSize { get; set; }

    public string Model { get; set; } = "";

    public string ModelSha256 { get; set; } = "";

    public long ModelSize { get; set; }

    public void EnsureValid()
    {
        if (string.IsNullOrWhiteSpace(Python)
            || string.IsNullOrWhiteSpace(PythonSha256)
            || string.IsNullOrWhiteSpace(Model)
            || string.IsNullOrWhiteSpace(ModelSha256))
            throw new InvalidDataException("engine.json の検証情報がありません。");
    }
}

sealed class EngineState
{
    public string PythonSha256 { get; set; } = "";

    public string ModelSha256 { get; set; } = "";
}

static class ReleaseTrack
{
    // アセンブリの情報版から、+ より前を版として出す。
    public static string ProductVersion(string? informationalVersion)
    {
        if (string.IsNullOrWhiteSpace(informationalVersion))
            return "";
        return informationalVersion.Split('+')[0].Trim();
    }
}
