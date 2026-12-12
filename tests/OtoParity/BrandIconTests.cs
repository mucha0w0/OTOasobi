using OTOcetera;

namespace OtoParity;

public class BrandIconTests
{
    [Fact]
    public void FilesMatchTheExtensions()
    {
        Assert.Equal(
            new[] { FolderState.Extension, TemplateFile.Extension, ThemeFile.Extension, PluginPackage.Extension },
            BrandIcon.Files.Select(file => file.Extension).ToArray());
        Assert.All(BrandIcon.Files, file => Assert.EndsWith(".ico", file.FileName, StringComparison.Ordinal));
    }

    [Fact]
    public void ClaimsOnlyAnEmptyOrOwnExtension()
    {
        Assert.True(BrandIcon.ShouldClaim(null, "OTOcetera.otcpj"));
        Assert.True(BrandIcon.ShouldClaim("", "OTOcetera.otcpj"));
        Assert.True(BrandIcon.ShouldClaim("otocetera.otcpj", "OTOcetera.otcpj"));
        Assert.False(BrandIcon.ShouldClaim("Other.App", "OTOcetera.otcpj"));
    }
}
