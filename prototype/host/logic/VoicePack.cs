using System.IO.Compression;
using System.Text;

namespace OTOcetera;

readonly record struct PackOmit(bool Ocp = false, bool Read = false, bool Uspec = false, bool SetParam = false, bool Lbp = false, bool Mac = false, bool Frq = false, bool Pmk = false, bool Frc = false, bool Vs4u = false, bool W4u = false, bool Llsm = false, bool Mrq = false, bool Original = false);

// UTAU の install.txt。オンのときだけ zip の直下へ足し、音源フォルダには書かない。
readonly record struct PackInstall(bool Enabled = false, string Folder = "", string Description = "");

// 開いている音源フォルダ全体を、フォルダ名を先頭にした zip にする。
// PackOmit がオンの項目は zip に入れず、音源フォルダのファイルは消さない。
static class VoicePack
{
    public static void WriteZip(string sourceDirectory, string destinationFile, PackOmit omit = default, PackInstall install = default)
    {
        var source = Path.GetFullPath(sourceDirectory);
        var destination = Path.GetFullPath(destinationFile);
        if (!Directory.Exists(source))
            throw new DirectoryNotFoundException("音源フォルダがありません。");
        if (Directory.Exists(destination))
            throw new IOException("出力先がフォルダです。");
        var parent = Path.GetDirectoryName(destination);
        if (string.IsNullOrEmpty(parent))
            throw new IOException("出力先がありません。");
        Directory.CreateDirectory(parent);

        var rootName = Path.GetFileName(source.TrimEnd(Path.DirectorySeparatorChar, Path.AltDirectorySeparatorChar));
        var tempRoot = Path.Combine(Path.GetTempPath(), "OTOcetera");
        Directory.CreateDirectory(tempRoot);
        var temp = Path.Combine(tempRoot, Guid.NewGuid().ToString("N") + ".zip");
        try
        {
            using (var archive = ZipFile.Open(temp, ZipArchiveMode.Create))
            {
                AddTree(archive, source, rootName, "", omit, destination);
                if (install.Enabled)
                    AddInstall(archive, rootName, install);
            }
            File.Move(temp, destination, overwrite: true);
        }
        finally
        {
            if (File.Exists(temp))
                File.Delete(temp);
        }
    }

    // .zip と .uar を両方出すとき、選んだファイルの隣にもう一方の拡張子を返す。中身は同じ。
    public static string? Companion(string destination, bool zip, bool uar)
    {
        if (!zip || !uar)
            return null;
        var extension = Path.GetExtension(destination);
        if (extension.Equals(".zip", StringComparison.OrdinalIgnoreCase))
            return Path.ChangeExtension(destination, ".uar");
        if (extension.Equals(".uar", StringComparison.OrdinalIgnoreCase))
            return Path.ChangeExtension(destination, ".zip");
        return null;
    }

    static void AddTree(ZipArchive archive, string source, string rootName, string relative, PackOmit omit, string destination)
    {
        var directory = relative.Length == 0 ? source : Path.Combine(source, relative);
        foreach (var child in Directory.EnumerateDirectories(directory))
        {
            var name = Path.GetFileName(child);
            if (Omit(name, directory: true, omit))
                continue;
            var next = relative.Length == 0 ? name : Path.Combine(relative, name);
            archive.CreateEntry(EntryPath(rootName, next) + "/");
            AddTree(archive, source, rootName, next, omit, destination);
        }

        foreach (var file in Directory.EnumerateFiles(directory))
        {
            var name = Path.GetFileName(file);
            if (Omit(name, directory: false, omit) || string.Equals(Path.GetFullPath(file), destination, StringComparison.OrdinalIgnoreCase))
                continue;
            var next = relative.Length == 0 ? name : Path.Combine(relative, name);
            archive.CreateEntryFromFile(file, EntryPath(rootName, next), CompressionLevel.Optimal);
        }
    }

    static void AddInstall(ZipArchive archive, string rootName, PackInstall install)
    {
        var text = "type=voiceset\r\n"
            + "folder=" + OneLine(install.Folder) + "\r\n"
            + "contentsdir=" + OneLine(rootName) + "\r\n"
            + "description=" + OneLine(install.Description) + "\r\n";
        var entry = archive.CreateEntry("install.txt", CompressionLevel.Optimal);
        using var stream = entry.Open();
        var bytes = Ansi(text);
        stream.Write(bytes, 0, bytes.Length);
    }

    static string OneLine(string value) => (value ?? "").Replace("\r", "").Replace("\n", "");

    // 日本語 Windows の ANSI。readme.txt と同じ Shift_JIS。
    static byte[] Ansi(string text)
    {
        try
        {
            return VoicebankText.EncodeText(text, VoicebankText.ShiftJis);
        }
        catch (EncoderFallbackException)
        {
            throw new IOException("install.txt に、ANSI（Shift_JIS）で保存できない文字があります。");
        }
    }

    static string EntryPath(string rootName, string relative) => rootName + "/" + relative.Replace('\\', '/');

    static bool Omit(string name, bool directory, PackOmit omit)
    {
        if (omit.Read && name.Equals("$read", StringComparison.OrdinalIgnoreCase))
            return true;
        if (directory)
        {
            if (omit.Original && name.Equals("original", StringComparison.OrdinalIgnoreCase))
                return true;
            if (omit.Lbp && name.EndsWith(".lbp.caches", StringComparison.OrdinalIgnoreCase))
                return true;
            if (omit.Mac && name.Equals("__MACOSX", StringComparison.OrdinalIgnoreCase))
                return true;
            return false;
        }

        if (omit.Ocp && name.EndsWith(".ocp", StringComparison.OrdinalIgnoreCase))
            return true;
        if (omit.Uspec && name.EndsWith(".uspec", StringComparison.OrdinalIgnoreCase))
            return true;
        if (omit.SetParam && name.Equals("oto.setParam-Scache", StringComparison.OrdinalIgnoreCase))
            return true;
        if (omit.Mac && name.Equals(".DS_Store", StringComparison.OrdinalIgnoreCase))
            return true;
        if (omit.Frq && Extension(name, ".frq"))
            return true;
        if (omit.Pmk && Extension(name, ".pmk"))
            return true;
        if (omit.Frc && Extension(name, ".frc"))
            return true;
        if (omit.Vs4u && Extension(name, ".vs4ufrq"))
            return true;
        if (omit.W4u && (Extension(name, ".dio") || Extension(name, ".stac") || Extension(name, ".platinum")))
            return true;
        if (omit.Llsm && Extension(name, ".llsm"))
            return true;
        if (omit.Mrq && Extension(name, ".mrq"))
            return true;
        return false;
    }

    static bool Extension(string name, string extension) =>
        Path.GetExtension(name).Equals(extension, StringComparison.OrdinalIgnoreCase);
}
