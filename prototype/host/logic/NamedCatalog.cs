using System.Text.Json;

namespace OTOcetera;

// 製品の名前と保存した名前の並び。名前の変更、削除、順番はここが検査する。
static class NamedCatalog
{
    public readonly record struct Item(string Name, bool BuiltIn);

    public static List<Item> Arrange(IEnumerable<string>? order, IEnumerable<string> storedNames, IReadOnlyList<string> builtIns) =>
        Arrange(order, storedNames, builtIns, keepFactory: true);

    // keepFactory が偽で並びが保存されているときは、並びから外した製品名を戻さない。
    public static List<Item> Arrange(IEnumerable<string>? order, IEnumerable<string> storedNames, IReadOnlyList<string> builtIns, bool keepFactory)
    {
        var builtIn = new HashSet<string>(builtIns);
        var stored = new List<string>();
        var known = new HashSet<string>();
        foreach (var name in storedNames)
        {
            if (string.IsNullOrEmpty(name) || !known.Add(name))
                continue;
            stored.Add(name);
        }

        var result = new List<Item>();
        var seen = new HashSet<string>();
        if (order != null)
        {
            foreach (var raw in order)
            {
                var name = (raw ?? "").Trim();
                if (name.Length == 0 || name.Length > NamedList.MaxNameLength || name.Any(char.IsControl) || !seen.Add(name))
                    continue;
                if (builtIn.Contains(name))
                    result.Add(new Item(name, !known.Contains(name)));
                else if (known.Contains(name))
                    result.Add(new Item(name, false));
            }
        }

        if (keepFactory || order == null)
        {
            foreach (var name in builtIns)
            {
                if (seen.Add(name))
                    result.Add(new Item(name, true));
            }
        }

        foreach (var name in stored)
        {
            if (seen.Add(name))
                result.Add(new Item(name, false));
        }

        return result;
    }

    public static string? TryRename<T>(
        List<T> stored,
        List<string> order,
        Func<T, string> read,
        Action<T, string> write,
        Func<string, bool> isBuiltIn,
        string? fromRaw,
        string? toRaw,
        Func<string, bool>? reserved = null)
    {
        var from = (fromRaw ?? "").Trim();
        if (isBuiltIn(from))
            return "そのプリセットは変更できません。";
        var index = stored.FindIndex(item => read(item) == from);
        if (index < 0)
            return "プリセットがありません。";
        var error = PresetUi.ReservedNameError(toRaw ?? "", reserved ?? isBuiltIn);
        if (error != null)
            return error;
        var to = (toRaw ?? "").Trim();
        if (to == from)
            return null;
        if (stored.Any(item => read(item) == to) || order.Contains(to))
            return "その名前は既にあります。";
        write(stored[index], to);
        var at = order.IndexOf(from);
        if (at >= 0)
            order[at] = to;
        else
            order.Add(to);
        return null;
    }

    public static string? TryDelete<T>(
        List<T> stored,
        List<string> order,
        Func<T, string> read,
        Func<string, bool> isBuiltIn,
        string? raw)
    {
        var name = (raw ?? "").Trim();
        if (isBuiltIn(name))
            return "そのプリセットは削除できません。";
        var index = stored.FindIndex(item => read(item) == name);
        if (index < 0 && !order.Contains(name))
            return "プリセットがありません。";
        if (index >= 0)
            stored.RemoveAt(index);
        order.Remove(name);
        return null;
    }

    public static string? TryMove(IList<string> order, string? raw, int step)
    {
        var name = (raw ?? "").Trim();
        var index = order.IndexOf(name);
        if (index < 0)
            return "プリセットがありません。";
        var next = index + step;
        if (next < 0 || next >= order.Count)
            return null;
        (order[index], order[next]) = (order[next], order[index]);
        return null;
    }

    public static List<T> InOrder<T>(IEnumerable<T> stored, IReadOnlyList<string> order, Func<T, string> read)
    {
        var map = new Dictionary<string, T>();
        foreach (var item in stored)
            map.TryAdd(read(item), item);
        var result = new List<T>();
        foreach (var name in order)
        {
            if (map.Remove(name, out var item))
                result.Add(item);
        }

        result.AddRange(map.Values);
        return result;
    }

    public static List<string>? ReadOrder(string path)
    {
        try
        {
            if (!File.Exists(path))
                return null;
            return JsonSerializer.Deserialize<List<string>>(File.ReadAllText(path), JsonFiles.Options);
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or JsonException)
        {
            return null;
        }
    }

    public static string? Commit<T>(
        Func<List<T>> load,
        Func<T, string> read,
        Action<IEnumerable<T>> save,
        string orderPath,
        IReadOnlyList<string> builtIns,
        Func<List<T>, List<string>, string?> edit,
        bool keepFactory = true)
    {
        var stored = load();
        var order = Arrange(ReadOrder(orderPath), stored.Select(read), builtIns, keepFactory).Select(item => item.Name).ToList();
        var error = edit(stored, order);
        if (error != null)
            return error;
        try
        {
            save(InOrder(stored, order, read));
            JsonFiles.Write(orderPath, order);
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            return ex.Message;
        }

        return null;
    }
}
