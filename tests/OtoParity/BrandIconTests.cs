using OTOcetera;

namespace OtoParity;

public class BrandIconTests
{
    [Fact]
    public void FilesMatchTheExtensions()
    {
        Assert.Equal(
            new[] { FolderState.Extension, TemplateFile.Extension, ThemeFile.Extension, ".ote" },
            BrandIcon.Files.Select(file => file.Extension).ToArray());
        Assert.All(BrandIcon.Files, file => Assert.EndsWith(".ico", file.FileName, StringComparison.Ordinal));
    }

    [Fact]
    public void ClaimsOnlyAnEmptyOrOwnExtension()
    {
        Assert.True(BrandIcon.ShouldClaim(null, "OTOcetera.ocp"));
        Assert.True(BrandIcon.ShouldClaim("", "OTOcetera.ocp"));
        Assert.True(BrandIcon.ShouldClaim("otocetera.ocp", "OTOcetera.ocp"));
        Assert.False(BrandIcon.ShouldClaim("Other.App", "OTOcetera.ocp"));
    }
}
