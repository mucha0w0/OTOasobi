namespace Otoasobi;

readonly record struct WindowSnapTarget(int X, int Y, int Width, int Height, bool Maximize);

static class WindowSnap
{
    public const int Margin = 8;

    public static WindowSnapTarget? At(
        int x,
        int y,
        int left,
        int top,
        int right,
        int bottom,
        bool blockedLeft,
        bool blockedRight,
        bool blockedTop,
        bool blockedBottom)
    {
        var width = right - left;
        var height = bottom - top;
        if (width < 2 || height < 2)
            return null;
        var onLeft = !blockedLeft && x <= left + Margin;
        var onRight = !blockedRight && x >= right - 1 - Margin;
        var onTop = !blockedTop && y <= top + Margin;
        var onBottom = !blockedBottom && y >= bottom - 1 - Margin;
        var halfW = width / 2;
        var halfH = height / 2;
        if (onLeft && onTop)
            return new WindowSnapTarget(left, top, halfW, halfH, false);
        if (onRight && onTop)
            return new WindowSnapTarget(left + halfW, top, width - halfW, halfH, false);
        if (onLeft && onBottom)
            return new WindowSnapTarget(left, top + halfH, halfW, height - halfH, false);
        if (onRight && onBottom)
            return new WindowSnapTarget(left + halfW, top + halfH, width - halfW, height - halfH, false);
        if (onLeft)
            return new WindowSnapTarget(left, top, halfW, height, false);
        if (onRight)
            return new WindowSnapTarget(left + halfW, top, width - halfW, height, false);
        if (onTop)
            return new WindowSnapTarget(left, top, width, height, true);
        return null;
    }
}
