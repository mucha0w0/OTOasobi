using OTOcetera;

namespace OtoParity;

public class EffectSourceTests
{
    [Fact]
    public void OriginalWinsOverTheFolderCopy()
    {
        var root = Path.Combine(Path.GetTempPath(), "oto-effect-source-" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(Path.Combine(root, EffectSource.FolderName));
        var original = Path.Combine(root, EffectSource.FolderName, "あ.wav");
        var direct = Path.Combine(root, "あ.wav");
        File.WriteAllBytes(original, [0]);
        File.WriteAllBytes(direct, [0]);
        try
        {
            Assert.Equal(original, EffectSource.PathOf(root, "あ.wav"));
        }
        finally
        {
            Directory.Delete(root, recursive: true);
        }
    }

    [Fact]
    public void FolderFileIsUsedWhenOriginalIsMissing()
    {
        var root = Path.Combine(Path.GetTempPath(), "oto-effect-source-" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(root);
        var direct = Path.Combine(root, "あ.wav");
        File.WriteAllBytes(direct, [0]);
        try
        {
            Assert.Equal(direct, EffectSource.PathOf(root, "あ.wav"));
            Assert.Null(EffectSource.PathOf(root, "無い.wav"));
        }
        finally
        {
            Directory.Delete(root, recursive: true);
        }
    }

    [Fact]
    public void RejectsPathsOutsideTheFileName()
    {
        Assert.Null(EffectSource.PathOf(@"C:\bank", @"..\あ.wav"));
        Assert.Null(EffectSource.PathOf(@"C:\bank", @"sub\あ.wav"));
        Assert.Null(EffectSource.PathOf(@"C:\bank", "あ.txt"));
        Assert.Null(EffectSource.PathOf(@"C:\bank", ""));
        Assert.Null(EffectSource.PathOf(null, "あ.wav"));
    }
}
