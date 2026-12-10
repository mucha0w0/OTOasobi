using System.IO.Compression;

namespace OTOcetera;

// 開いている音源フォルダ全体を、フォルダ名を先頭にした zip にする。
static class VoicePack
{
    public static void WriteZip(string sourceDirectory, string destinationFile)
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

        var tempRoot = Path.Combine(Path.GetTempPath(), "OTOcetera");
        Directory.CreateDirectory(tempRoot);
        var temp = Path.Combine(tempRoot, Guid.NewGuid().ToString("N") + ".zip");
        try
        {
            ZipFile.CreateFromDirectory(source, temp, CompressionLevel.Optimal, includeBaseDirectory: true);
            File.Move(temp, destination, overwrite: true);
        }
        finally
        {
            if (File.Exists(temp))
                File.Delete(temp);
        }
    }
}
