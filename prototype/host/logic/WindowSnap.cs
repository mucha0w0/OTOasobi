namespace Otoasobi;

readonly record struct WindowSnapTarget(int X, int Y, int Width, int Height, bool Maximize);

static class WindowSnap
{
    public const int Margin = 24;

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
        bool blockedBottom,
        int winLeft = int.MaxValue,
        int winTop = int.MaxValue,
        int winRight = int.MinValue,
        int winBottom = int.MinValue)
    {
        var width = right - left;
        var height = bottom - top;
        if (width < 2 || height < 2)
            return null;
        var midX = left + width / 2;
        var midY = top + height / 2;
        var onLeft = !blockedLeft && (x <= left + Margin || (winLeft <= left + Margin && x <= midX));
        var onRight = !blockedRight && (x >= right - 1 - Margin || (winRight >= right - Margin && x >= midX));
        var onTop = !blockedTop && (y <= top + Margin || (winTop <= top + Margin && y <= midY));
        var onBottom = !blockedBottom && (y >= bottom - 1 - Margin || (winBottom >= bottom - Margin && y >= midY));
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
