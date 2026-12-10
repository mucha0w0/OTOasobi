using OTOcetera;

namespace OtoParity;

public class NamedCatalogTests
{
    [Fact]
    public void ArrangeKeepsBuiltInsAheadOfSavedNames()
    {
        var list = NamedCatalog.Arrange(null, ["やわらか", "かため"], ["初期値"]);
        Assert.Equal(["初期値", "やわらか", "かため"], list.Select(item => item.Name));
        Assert.True(list[0].BuiltIn);
        Assert.False(list[1].BuiltIn);
    }

    [Fact]
    public void RenameDeleteAndMoveSkipBuiltIns()
    {
        var stored = new List<NamedValue> { new("やわらか", 1), new("かため", 2) };
        var order = NamedCatalog.Arrange(null, stored.Select(item => item.Name), ["初期値", "標準"])
            .Select(item => item.Name)
            .ToList();

        Assert.Equal("そのプリセットは変更できません。", NamedCatalog.TryRename(stored, order, item => item.Name, (item, name) => item.Name = name, name => name is "初期値" or "標準", "初期値", "基本"));
        Assert.Equal("その名前は使えません。", NamedCatalog.TryRename(stored, order, item => item.Name, (item, name) => item.Name = name, name => name is "初期値" or "標準", "やわらか", "標準", name => name == "カスタム" || name is "初期値" or "標準"));
        Assert.Null(NamedCatalog.TryRename(stored, order, item => item.Name, (item, name) => item.Name = name, name => name is "初期値" or "標準", "やわらか", " まろやか "));
        Assert.Equal("まろやか", stored[0].Name);
        Assert.Equal(1, stored[0].Value);

        Assert.Equal("そのプリセットは削除できません。", NamedCatalog.TryDelete(stored, order, item => item.Name, name => name is "初期値" or "標準", "標準"));
        Assert.Null(NamedCatalog.TryDelete(stored, order, item => item.Name, name => name is "初期値" or "標準", "かため"));
        Assert.Equal(["初期値", "標準", "まろやか"], order);

        Assert.Null(NamedCatalog.TryMove(order, "まろやか", -1));
        Assert.Equal(["初期値", "まろやか", "標準"], order);
        Assert.Equal(["まろやか"], NamedCatalog.InOrder(stored, order, item => item.Name).Select(item => item.Name));
    }

    [Fact]
    public void SavedOrderDropsAFactoryNameThatWasRemoved()
    {
        var listed = NamedCatalog.Arrange(["やわらか"], ["やわらか"], ["初期値"], keepFactory: false);
        Assert.Equal(["やわらか"], listed.Select(item => item.Name));

        var order = new List<string> { "初期値", "やわらか" };
        var stored = new List<NamedValue> { new("やわらか", 1) };
        Assert.Null(NamedCatalog.TryDelete(stored, order, item => item.Name, _ => false, "初期値"));
        Assert.Equal(["やわらか"], order);
        Assert.Single(stored);
    }

    sealed class NamedValue(string name, int value)
    {
        public string Name { get; set; } = name;
        public int Value { get; } = value;
    }
}
