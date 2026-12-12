using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace OTOcetera;

// 音源フォルダの作業状態。作業中の原音設定、録音の選択、解析の区間を 1 ファイルに置く。
// 中身は JSON。拡張子だけ独自。
static class FolderState
{
    public const string FileName = "OTOcetera.otcpj";
    public const string Extension = ".otcpj";
    public const string PreviousFileName = "OTOcetera.ocp";
    public const string PreviousExtension = ".ocp";
    public const string LegacyFileName = "OTOcetera.otocetera";
    public const string LegacyExtension = ".otocetera";
    public const int Version = 1;

    static string? Bound;

    public static void Bind(string? projectFile) =>
        Bound = string.IsNullOrWhiteSpace(projectFile) ? null : Path.GetFullPath(projectFile);

    const string SessionKey = "session";
    const string RecordingKey = "recording";
    const string CacheKey = "cache";

    static readonly (string Key, string[] Names)[] Legacy =
    [
        (SessionKey, ["OTOasobi_作業中.json", "OTOasibi_作業中.json"]),
        (RecordingKey, ["OTOasobi_録音.json", "OTOasibi_録音.json"]),
        (CacheKey, ["OTOasobi_cache.json", "OTOasibi_cache.json"]),
    ];

    public static string PathFor(string folder)
    {
        var root = Path.TrimEndingDirectorySeparator(Path.GetFullPath(folder));
        if (Bound != null && VoiceOf(root) != null)
            return Bound;
        return Path.Combine(root, FileName);
    }

    public static bool IsProjectFile(string? path) =>
        EndsWith(path, Extension) || EndsWith(path, PreviousExtension) || EndsWith(path, LegacyExtension);

    // 以前の .ocp と .otocetera を .otcpj に変える。新しい名前が既にあるときは、開いたファイルのまま返す。
    public static string UseCurrent(string path)
    {
        if (!EndsWith(path, PreviousExtension) && !EndsWith(path, LegacyExtension))
            return path;
        string full;
        try
        {
            full = Path.GetFullPath(path);
        }
        catch (Exception ex) when (ex is ArgumentException or NotSupportedException or PathTooLongException)
        {
            return path;
        }

        var next = Path.ChangeExtension(full, Extension);
        if (!File.Exists(full) || File.Exists(next))
            return path;
        try
        {
            File.Move(full, next);
            return next;
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            return path;
        }
    }

    static bool EndsWith(string? path, string extension) =>
        !string.IsNullOrWhiteSpace(path) && path.EndsWith(extension, StringComparison.OrdinalIgnoreCase);

    public static bool HasSession(string folder)
    {
        try
        {
            return Section(folder, SessionKey) != null;
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or JsonException or InvalidDataException)
        {
            return true;
        }
    }

    public static JsonNode? Section(string folder, string key)
    {
        return WithDocument(folder, document => Bucket(document, folder, key, create: false)?[key]?.DeepClone());
    }

    public static void WriteSection(string folder, string key, JsonNode? value)
    {
        WithDocument(folder, document =>
        {
            var bucket = Bucket(document, folder, key, create: true);
            bucket![key] = value?.DeepClone();
            return true;
        });
    }

    public static void ClearCache(string folder)
    {
        var path = PathFor(folder);
        if (!File.Exists(path))
            return;
        WithDocument(folder, document =>
        {
            var bucket = Bucket(document, folder, CacheKey, create: false);
            if (bucket == null || bucket[CacheKey] == null)
                return false;
            bucket.Remove(CacheKey);
            return true;
        });
    }

    // 直下は従来の session と cache。音階フォルダは voices の中。録音リストと選んでいるフォルダは親で共有する。
    static JsonObject? Bucket(JsonObject document, string folder, string key, bool create)
    {
        var voice = VoiceOf(Path.TrimEndingDirectorySeparator(Path.GetFullPath(folder)));
        if (voice == null || voice.Length == 0 || key is "recording" or "voice")
            return document;
        if (document["voices"] is not JsonObject voices)
        {
            if (!create)
                return null;
            voices = new JsonObject();
            document["voices"] = voices;
        }

        if (voices[voice] is not JsonObject bucket)
        {
            if (!create)
                return null;
            bucket = new JsonObject();
            voices[voice] = bucket;
        }

        return bucket;
    }

    // "" は音源フォルダ自身。名前は直下の音階フォルダ。範囲外は null。
    static string? VoiceOf(string full)
    {
        if (Bound == null)
            return null;
        var boundDir = Path.GetDirectoryName(Bound);
        if (string.IsNullOrEmpty(boundDir))
            return null;
        boundDir = Path.TrimEndingDirectorySeparator(Path.GetFullPath(boundDir));
        if (string.Equals(boundDir, full, StringComparison.OrdinalIgnoreCase))
            return "";
        var parent = Path.GetDirectoryName(full);
        if (string.IsNullOrEmpty(parent))
            return null;
        if (!string.Equals(Path.TrimEndingDirectorySeparator(parent), boundDir, StringComparison.OrdinalIgnoreCase))
            return null;
        var name = Path.GetFileName(full);
        if (name.Length == 0 || name.Equals("original", StringComparison.OrdinalIgnoreCase))
            return null;
        return name;
    }

    static T WithDocument<T>(string folder, Func<JsonObject, T> change)
    {
        Directory.CreateDirectory(folder);
        var path = PathFor(folder);
        for (var attempt = 0; attempt < 50; attempt++)
        {
            try
            {
                using var stream = new FileStream(path, FileMode.OpenOrCreate, FileAccess.ReadWrite, FileShare.None);
                var document = Read(stream);
                var voice = VoiceOf(Path.TrimEndingDirectorySeparator(Path.GetFullPath(folder)));
                var imported = voice is not { Length: > 0 } && ImportLegacy(folder, document);
                var result = change(document);
                if (imported || result is true)
                    Write(stream, document);
                if (imported)
                    DeleteLegacy(folder);
                return result;
            }
            catch (IOException) when (attempt < 49)
            {
                Thread.Sleep(20);
            }
        }

        throw new IOException("作業ファイルを開けませんでした。");
    }

    static JsonObject Read(FileStream stream)
    {
        if (stream.Length == 0)
            return NewDocument();
        using var reader = new StreamReader(stream, Encoding.UTF8, detectEncodingFromByteOrderMarks: true, leaveOpen: true);
        var text = reader.ReadToEnd();
        stream.Seek(0, SeekOrigin.Begin);
        if (string.IsNullOrWhiteSpace(text))
            return NewDocument();
        var node = JsonNode.Parse(text) as JsonObject ?? throw new JsonException("作業ファイルの形式が違います。");
        if (node["version"] is JsonValue version && version.TryGetValue<int>(out var number) && number > Version)
            throw new InvalidDataException("この保存データは、いまの OTOcetera では読めません。");
        node["version"] = Version;
        return node;
    }

    static void Write(FileStream stream, JsonObject document)
    {
        var json = document.ToJsonString(new JsonSerializerOptions
        {
            WriteIndented = true,
            Encoder = System.Text.Encodings.Web.JavaScriptEncoder.UnsafeRelaxedJsonEscaping,
        });
        stream.SetLength(0);
        using var writer = new StreamWriter(stream, new UTF8Encoding(encoderShouldEmitUTF8Identifier: false), leaveOpen: true);
        writer.Write(json);
        writer.Write('\n');
        writer.Flush();
    }

    static bool ImportLegacy(string folder, JsonObject document)
    {
        var imported = false;
        foreach (var (key, names) in Legacy)
        {
            if (document[key] != null)
                continue;
            foreach (var name in names)
            {
                var path = Path.Combine(folder, name);
                if (!File.Exists(path))
                    continue;
                document[key] = JsonNode.Parse(File.ReadAllText(path));
                imported = true;
                break;
            }
        }

        return imported;
    }

    static void DeleteLegacy(string folder)
    {
        foreach (var (_, names) in Legacy)
        {
            foreach (var name in names)
            {
                var path = Path.Combine(folder, name);
                if (File.Exists(path))
                    File.Delete(path);
            }
        }
    }

    static JsonObject NewDocument() => new()
    {
        ["version"] = Version,
    };
}
