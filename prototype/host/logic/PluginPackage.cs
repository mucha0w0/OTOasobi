using System.IO.Compression;
using System.Text.Json;

namespace OTOcetera;

// .otcex はプラグインフォルダの zip。通った id だけを plugins\<id> へ移す。
public sealed class PluginPackage : IDisposable
{
    public const string Extension = ".otcex";

    public const string PreviousExtension = ".ote";

    public const long MaxBytes = 64L * 1024 * 1024;
    public const int MaxEntries = 2000;

    readonly string _stagingRoot;
    readonly string _directory;
    int _disposed;
    bool _committed;

    PluginPackage(string id, string title, string stagingRoot, string directory)
    {
        Id = id;
        Title = title;
        _stagingRoot = stagingRoot;
        _directory = directory;
    }

    public string Id { get; }

    public string Title { get; }

    public static bool IsPackage(string? path) =>
        EndsWith(path, Extension) || EndsWith(path, PreviousExtension);

    static bool EndsWith(string? path, string extension) =>
        !string.IsNullOrWhiteSpace(path) && path.EndsWith(extension, StringComparison.OrdinalIgnoreCase);

    public static PluginPackage Open(string packagePath, string stagingRoot)
    {
        var stagingName = Path.GetFileName(Path.TrimEndingDirectorySeparator(Path.GetFullPath(stagingRoot)));
        if (!stagingName.StartsWith("plugin-staging-", StringComparison.Ordinal))
            throw new InvalidDataException("読めませんでした。");
        if (string.IsNullOrWhiteSpace(packagePath) || !File.Exists(packagePath))
            throw new IOException("読めませんでした。");
        if (Directory.Exists(stagingRoot))
            throw new IOException("読めませんでした。");
        Directory.CreateDirectory(stagingRoot);
        try
        {
            return Read(packagePath, stagingRoot);
        }
        catch (Exception ex) when (ex is IOException or InvalidDataException or UnauthorizedAccessException or JsonException or ArgumentException or NotSupportedException)
        {
            TryDeleteStaging(stagingRoot);
            throw Known(ex);
        }
    }

    public bool InstalledAt(string pluginsRoot) => Destination(pluginsRoot) is string path && Directory.Exists(path);

    public void Commit(string pluginsRoot)
    {
        if (_committed || Volatile.Read(ref _disposed) == 1)
            return;
        var destination = Destination(pluginsRoot) ?? throw new IOException("読めませんでした。");
        Directory.CreateDirectory(pluginsRoot);
        var parent = Path.GetDirectoryName(Path.GetFullPath(pluginsRoot)) ?? throw new IOException("読めませんでした。");
        var backup = Path.Combine(parent, "plugin-old-" + Guid.NewGuid().ToString("N"));
        var had = Directory.Exists(destination);
        if (had)
            Directory.Move(destination, backup);
        try
        {
            MoveDirectory(_directory, destination);
            _committed = true;
        }
        catch
        {
            if (Directory.Exists(destination))
                TryDeleteDirectory(destination);
            if (Directory.Exists(backup))
                Directory.Move(backup, destination);
            throw;
        }

        TryDeleteDirectory(backup);
        try
        {
            File.SetLastWriteTimeUtc(Path.Combine(destination, "manifest.json"), DateTime.UtcNow);
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
        }
    }

    public void Dispose()
    {
        if (Interlocked.Exchange(ref _disposed, 1) == 1)
            return;
        TryDeleteStaging(_stagingRoot);
    }

    static PluginPackage Read(string packagePath, string stagingRoot)
    {
        using var zip = ZipFile.OpenRead(packagePath);
        var pieces = new List<Piece>();
        foreach (var entry in zip.Entries)
        {
            if (!TryRelative(entry.FullName, out var relative))
                throw new InvalidDataException("読めませんでした。");
            if (IsJunk(relative))
                continue;
            pieces.Add(new Piece(entry, relative, entry.FullName.Replace('\\', '/').EndsWith('/')));
            if (pieces.Count > MaxEntries)
                throw new InvalidDataException("読めませんでした。");
        }

        var manifests = new List<Piece>();
        foreach (var piece in pieces)
        {
            if (!piece.Directory && ManifestFolder(piece.Relative, out _))
                manifests.Add(piece);
        }

        if (manifests.Count == 0)
            throw new InvalidDataException("manifest.json がありません。");
        if (manifests.Count > 1)
            throw new InvalidDataException("プラグインが2件あります。");
        ManifestFolder(manifests[0].Relative, out var folder);
        if (folder.Length > 0 && !PluginPath.IsId(folder))
            throw new InvalidDataException("読めませんでした。");
        if (folder.Length > 0)
        {
            foreach (var piece in pieces)
            {
                if (piece.Relative != folder && !piece.Relative.StartsWith(folder + "/", StringComparison.Ordinal))
                    throw new InvalidDataException("読めませんでした。");
            }
        }

        var declared = ReadDeclaredId(manifests[0].Entry);
        string id;
        if (folder.Length == 0)
        {
            if (string.IsNullOrEmpty(declared))
                throw new InvalidDataException("id がありません。");
            if (!PluginPath.IsId(declared))
                throw new InvalidDataException("読めませんでした。");
            id = declared;
        }
        else
        {
            if (!string.IsNullOrEmpty(declared) && !string.Equals(declared, folder, StringComparison.Ordinal))
                throw new InvalidDataException("id が違います。");
            id = folder;
        }

        long announced = 0;
        foreach (var piece in pieces)
        {
            if (piece.Directory)
                continue;
            var length = piece.Entry.Length;
            if (length < 0 || length > MaxBytes || announced > MaxBytes - length)
                throw new InvalidDataException("読めませんでした。");
            announced += length;
        }

        var pluginDir = Path.Combine(stagingRoot, id);
        Directory.CreateDirectory(pluginDir);
        long written = 0;
        foreach (var piece in pieces)
        {
            var inner = folder.Length == 0 ? piece.Relative : piece.Relative.Length == folder.Length ? "" : piece.Relative[(folder.Length + 1)..];
            var full = Inside(pluginDir, inner);
            if (full == null)
                throw new InvalidDataException("読めませんでした。");
            if (piece.Directory || inner.Length == 0)
            {
                Directory.CreateDirectory(full);
                continue;
            }

            var parent = Path.GetDirectoryName(full);
            if (!string.IsNullOrEmpty(parent))
                Directory.CreateDirectory(parent);
            using var input = piece.Entry.Open();
            using var output = File.Create(full);
            var buffer = new byte[81920];
            while (true)
            {
                var read = input.Read(buffer, 0, buffer.Length);
                if (read == 0)
                    break;
                written += read;
                if (written > MaxBytes)
                    throw new InvalidDataException("読めませんでした。");
                output.Write(buffer, 0, read);
            }
        }

        var catalog = PluginCatalog.Load(stagingRoot);
        if (catalog.Errors.Count > 0 || catalog.Items.Count != 1 || catalog.Items[0].Id != id)
            throw new InvalidDataException("読めませんでした。");
        return new PluginPackage(id, catalog.Items[0].Title, stagingRoot, pluginDir);
    }

    static string? ReadDeclaredId(ZipArchiveEntry entry)
    {
        if (entry.Length > 64 * 1024)
            throw new InvalidDataException("読めませんでした。");
        using var input = entry.Open();
        using var copy = new MemoryStream();
        var buffer = new byte[8192];
        while (true)
        {
            var read = input.Read(buffer, 0, buffer.Length);
            if (read == 0)
                break;
            if (copy.Length + read > 64 * 1024)
                throw new InvalidDataException("読めませんでした。");
            copy.Write(buffer, 0, read);
        }

        copy.Position = 0;
        using var doc = JsonDocument.Parse(copy);
        if (doc.RootElement.ValueKind != JsonValueKind.Object)
            throw new InvalidDataException("読めませんでした。");
        if (!doc.RootElement.TryGetProperty("id", out var value) || value.ValueKind != JsonValueKind.String)
            return null;
        var text = value.GetString();
        return string.IsNullOrWhiteSpace(text) ? null : text.Trim();
    }

    static bool ManifestFolder(string relative, out string folder)
    {
        folder = "";
        if (relative == "manifest.json")
            return true;
        var slash = relative.IndexOf('/');
        if (slash > 0 && relative[(slash + 1)..] == "manifest.json")
        {
            folder = relative[..slash];
            return true;
        }

        return false;
    }

    static bool IsJunk(string relative)
    {
        var parts = relative.Split('/');
        foreach (var part in parts)
        {
            if (part.Equals("__MACOSX", StringComparison.OrdinalIgnoreCase))
                return true;
        }

        return parts[^1].Equals(".DS_Store", StringComparison.OrdinalIgnoreCase);
    }

    static bool TryRelative(string name, out string relative)
    {
        relative = "";
        var text = name.Replace('\\', '/');
        if (text.Contains(':') || text.StartsWith('/'))
            return false;
        var parts = text.Split('/', StringSplitOptions.RemoveEmptyEntries);
        if (parts.Length == 0)
            return false;
        foreach (var part in parts)
        {
            if (part is "." or "..")
                return false;
        }

        relative = string.Join('/', parts);
        return true;
    }

    static string? Inside(string pluginDir, string inner)
    {
        var root = Path.TrimEndingDirectorySeparator(Path.GetFullPath(pluginDir));
        if (inner.Length == 0)
            return root;
        string full;
        try
        {
            full = Path.GetFullPath(Path.Combine(root, inner.Replace('/', Path.DirectorySeparatorChar)));
        }
        catch (Exception ex) when (ex is ArgumentException or NotSupportedException or PathTooLongException)
        {
            return null;
        }

        if (!full.StartsWith(root + Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase))
            return null;
        return full;
    }

    string? Destination(string pluginsRoot)
    {
        if (string.IsNullOrWhiteSpace(pluginsRoot))
            return null;
        string root;
        string full;
        try
        {
            root = Path.TrimEndingDirectorySeparator(Path.GetFullPath(pluginsRoot));
            full = Path.GetFullPath(Path.Combine(root, Id));
        }
        catch (Exception ex) when (ex is ArgumentException or NotSupportedException or PathTooLongException)
        {
            return null;
        }

        if (!full.StartsWith(root + Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase))
            return null;
        return full;
    }

    static void MoveDirectory(string source, string destination)
    {
        try
        {
            Directory.Move(source, destination);
        }
        catch (IOException)
        {
            CopyTree(source, destination);
            Directory.Delete(source, true);
        }
    }

    static void CopyTree(string source, string destination)
    {
        Directory.CreateDirectory(destination);
        foreach (var file in Directory.EnumerateFiles(source))
            File.Copy(file, Path.Combine(destination, Path.GetFileName(file)));
        foreach (var dir in Directory.EnumerateDirectories(source))
            CopyTree(dir, Path.Combine(destination, Path.GetFileName(dir)));
    }

    static Exception Known(Exception ex)
    {
        if (ex.Message is "読めませんでした。" or "manifest.json がありません。" or "プラグインが2件あります。" or "id がありません。" or "id が違います。")
            return ex;
        return new InvalidDataException("読めませんでした。");
    }

    static void TryDeleteStaging(string path)
    {
        var name = Path.GetFileName(Path.TrimEndingDirectorySeparator(path));
        if (!name.StartsWith("plugin-staging-", StringComparison.Ordinal))
            return;
        TryDeleteDirectory(path);
    }

    static void TryDeleteDirectory(string path)
    {
        try
        {
            if (Directory.Exists(path))
                Directory.Delete(path, true);
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
        }
    }

    sealed record Piece(ZipArchiveEntry Entry, string Relative, bool Directory);
}
