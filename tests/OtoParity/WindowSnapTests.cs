using Otoasobi;

namespace OtoParity;

public class WindowSnapTests
{
    [Fact]
    public void LeavesTheMiddleAlone()
    {
        Assert.Null(WindowSnap.At(500, 400, 0, 0, 1000, 800, false, false, false, false));
    }

    [Fact]
    public void SnapsTheOuterEdgesAndCorners()
    {
        Assert.Equal(new WindowSnapTarget(0, 0, 500, 800, false), WindowSnap.At(2, 400, 0, 0, 1000, 800, false, false, false, false));
        Assert.Equal(new WindowSnapTarget(500, 0, 500, 800, false), WindowSnap.At(998, 400, 0, 0, 1000, 800, false, false, false, false));
        Assert.Equal(new WindowSnapTarget(0, 0, 1000, 800, true), WindowSnap.At(500, 1, 0, 0, 1000, 800, false, false, false, false));
        Assert.Equal(new WindowSnapTarget(0, 0, 500, 400, false), WindowSnap.At(0, 0, 0, 0, 1000, 800, false, false, false, false));
        Assert.Equal(new WindowSnapTarget(500, 400, 500, 400, false), WindowSnap.At(999, 799, 0, 0, 1000, 800, false, false, false, false));
        Assert.Null(WindowSnap.At(500, 799, 0, 0, 1000, 800, false, false, false, false));
    }

    [Fact]
    public void SkipsAnEdgeThatMeetsAnotherMonitor()
    {
        Assert.Null(WindowSnap.At(0, 400, 0, 0, 1000, 800, true, false, false, false));
        Assert.Equal(new WindowSnapTarget(0, 0, 500, 800, false), WindowSnap.At(0, 400, 0, 0, 1000, 800, false, false, true, false));
    }
}
