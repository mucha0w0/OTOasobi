namespace OTOcetera;

static class AppPaths
{
    public const string PackId = "OTOcetera";
    public const string ManifestName = "engine.json";

    public static string DataRoot { get; } = Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
        PackId);

    public static string EngineDirectory => Path.Combine(DataRoot, "engine");

    public static string EnginePython => Path.Combine(EngineDirectory, "python.exe");

    public static string ModelsRoot => Path.Combine(DataRoot, "models");

    // torchaudio が TORCH_HOME/hub/checkpoints/model.pt を探す。
    public static string ModelFile => Path.Combine(ModelsRoot, "hub", "checkpoints", "model.pt");

    public static string EngineStateFile => Path.Combine(DataRoot, "engine-state.json");

    public static string AppearanceFile => Path.Combine(DataRoot, "appearance.json");
}
