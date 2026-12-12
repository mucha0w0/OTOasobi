using System.Text;

namespace OTOcetera;

// トップ画面の「新しいプロジェクト」。
// 録音から開始は、空の音源フォルダと、その名前の character.txt / character.yaml。
// 既存フォルダから開始は、選んだフォルダへプロジェクトを置き、character.txt の名前を読む。
static class ProjectFolder
{
    public const string AlreadyExists = "このフォルダには既にプロジェクトがあります。";
    public const string EncodeError = "character.txt に、Shift_JIS で保存できない文字があります。oto.ini か prefix.map が Shift_JIS なので、文字コードは変えられません。";

    public static string? CheckName(string? raw, out string name)
    {
        name = (raw ?? "").Trim();
        var error = CheckVoiceName(name);
        if (error != null)
            return error;
        if (name is "." or "..")
            return "この名前は使えません。";
        if (name.EndsWith(' ') || name.EndsWith('.'))
            return "名前の末尾に空白やピリオドは使えません。";
        foreach (var c in name)
        {
            if ("<>:\"/\\|?*".Contains(c))
                return "フォルダ名に使えない文字があります。";
        }

        if (IsReserved(name))
            return "この名前は使えません。";
        return null;
    }

    public static string? CheckVoiceName(string? raw, out string name)
    {
        name = (raw ?? "").Trim();
        return CheckVoiceName(name);
    }

    static string? CheckVoiceName(string name)
    {
        if (name.Length == 0)
            return "名前を入力してください。";
        if (name.Length > 80)
            return "名前が長すぎます。";
        foreach (var c in name)
        {
            if (c < 32)
                return "この名前は使えません。";
        }

        return null;
    }

    public static string? Combine(string parent, string name)
    {
        var root = Path.TrimEndingDirectorySeparator(Path.GetFullPath(parent));
        var path = Path.GetFullPath(Path.Combine(root, name));
        var container = Path.GetDirectoryName(path);
        if (container == null)
            return null;
        if (!string.Equals(Path.TrimEndingDirectorySeparator(container), root, StringComparison.OrdinalIgnoreCase))
            return null;
        return path;
    }

    public static void Write(string folder, string name)
    {
        var character = new CharacterFile { Name = name, HasName = true };
        var body = VoicebankText.FormatCharacter(character);
        var encoding = VoicebankText.Resolve([], body);
        File.WriteAllBytes(Path.Combine(folder, "character.txt"), VoicebankText.EncodeCharacter(character, encoding));
        var yaml = new VoicebankYaml
        {
            Name = name,
            HasName = true,
            TextFileEncoding = encoding,
        };
        File.WriteAllText(Path.Combine(folder, "character.yaml"), VoicebankText.ApplyYaml(null, yaml), new UTF8Encoding(encoderShouldEmitUTF8Identifier: false));
    }

    public static string ReadName(string folder)
    {
        try
        {
            var path = Path.Combine(folder, "character.txt");
            if (!File.Exists(path))
                return "";
            var character = VoicebankText.ParseCharacter(VoicebankText.Decode(File.ReadAllBytes(path)));
            return character.HasName ? character.Name.Trim() : "";
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            return "";
        }
    }

    public static bool HasProject(string folder)
    {
        return Directory.GetFiles(folder, "*" + FolderState.Extension).Length > 0
            || Directory.GetFiles(folder, "*" + FolderState.PreviousExtension).Length > 0
            || Directory.GetFiles(folder, "*" + FolderState.LegacyExtension).Length > 0;
    }

    public static string? ProjectFile(string folder)
    {
        var root = Path.TrimEndingDirectorySeparator(Path.GetFullPath(folder));
        var stem = Path.GetFileName(root);
        if (stem.Length == 0)
            return null;
        return Path.Combine(root, stem + FolderState.Extension);
    }

    // 名前が同じ character.txt があるときは書き換えない。無いときと、名前が違うときだけ書く。
    public static string? StoreName(string folder, string name)
    {
        var characterPath = Path.Combine(folder, "character.txt");
        var yamlPath = Path.Combine(folder, "character.yaml");
        var hasCharacter = File.Exists(characterPath);
        var hasYaml = File.Exists(yamlPath);
        if (!hasCharacter && !hasYaml)
        {
            Write(folder, name);
            return null;
        }

        var character = hasCharacter
            ? VoicebankText.ParseCharacter(VoicebankText.Decode(File.ReadAllBytes(characterPath)))
            : new CharacterFile();
        var same = hasCharacter && character.HasName && character.Name.Trim() == name;
        if (same && hasYaml)
            return null;

        character.Name = name;
        character.HasName = true;
        var body = VoicebankText.FormatCharacter(character);
        var encoding = VoicebankText.Resolve(VoicebankText.CollectVotes(folder), body);
        if (!VoicebankText.CanEncode(body, encoding))
            return EncodeError;

        if (!same)
            File.WriteAllBytes(characterPath, VoicebankText.EncodeCharacter(character, encoding));

        string? existing = null;
        var yaml = new VoicebankYaml();
        if (hasYaml)
        {
            var utf8 = new UTF8Encoding(encoderShouldEmitUTF8Identifier: false, throwOnInvalidBytes: true);
            existing = utf8.GetString(File.ReadAllBytes(yamlPath));
            yaml = VoicebankText.ReadYaml(existing);
        }

        yaml.Name = name;
        yaml.HasName = true;
        yaml.TextFileEncoding = encoding;
        File.WriteAllText(yamlPath, VoicebankText.ApplyYaml(existing, yaml), new UTF8Encoding(encoderShouldEmitUTF8Identifier: false));
        return null;
    }

    static bool IsReserved(string name)
    {
        var stem = name;
        var dot = name.IndexOf('.');
        if (dot >= 0)
            stem = name[..dot];
        if (stem.Equals("CON", StringComparison.OrdinalIgnoreCase)
            || stem.Equals("PRN", StringComparison.OrdinalIgnoreCase)
            || stem.Equals("AUX", StringComparison.OrdinalIgnoreCase)
            || stem.Equals("NUL", StringComparison.OrdinalIgnoreCase))
            return true;
        if (stem.Length != 4)
            return false;
        var head = stem[..3];
        var tail = stem[3];
        return (head.Equals("COM", StringComparison.OrdinalIgnoreCase) || head.Equals("LPT", StringComparison.OrdinalIgnoreCase))
            && tail is >= '1' and <= '9';
    }
}
