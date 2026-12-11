namespace OTOcetera;

// プリセット名の判定。画面のダイアログは配布画面側にある。
static class PresetUi
{
    public static string? BasicNameError(string raw)
    {
        var name = raw.Trim();
        if (name.Length == 0)
            return "名前を入力してください。";
        if (name.Length > 40)
            return "名前は40文字までです。";
        if (name.Any(char.IsControl))
            return "名前に使えない文字があります。";
        return null;
    }

    public static string? ReservedNameError(
        string raw,
        Func<string, bool> reserved,
        string reservedMessage = "その名前は使えません。")
    {
        var basic = BasicNameError(raw);
        if (basic != null)
            return basic;
        if (reserved(raw.Trim()))
            return reservedMessage;
        return null;
    }

    // 同じ名前があるときは、うしろに (1)、(2) を付けて空いている名前を返す。40文字を超える分は手前を削る。
    public static string? FreeName(string name, Func<string, bool> taken)
    {
        if (!taken(name))
            return name;
        for (var n = 1; n <= 9999; n++)
        {
            var suffix = $"({n})";
            var room = NamedList.MaxNameLength - suffix.Length;
            var stem = name.Length <= room ? name : name[..room].TrimEnd();
            if (stem.Length == 0)
                continue;
            var candidate = stem + suffix;
            if (!taken(candidate))
                return candidate;
        }

        return null;
    }
}
