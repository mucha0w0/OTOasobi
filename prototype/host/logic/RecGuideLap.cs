namespace Otoasobi;

// ガイド再生の位置から、マイクを開く周回と閉じる時刻を決める。
readonly record struct RecGuideCursor(int Lap, int TakeLap, double LastLoop, bool HavePos, int AtEnd)
{
    public static RecGuideCursor Begin { get; } = new(0, -1, 0, false, 0);
}

readonly record struct RecGuideTick(RecGuideCursor Cursor, bool Finish, bool Start, bool Replay, bool End);

static class RecGuideLap
{
    // 末尾に張り付いた回数。再生ループが戻らないときのやり直し。
    public const int EndHold = 8;

    public static RecGuideTick Tick(RecGuideCursor cursor, double position, double duration, double startAfter, double endBefore, bool advance)
    {
        if (duration <= 0)
            return new RecGuideTick(cursor, false, false, false, true);
        if (position < 0)
        {
            if (!cursor.HavePos)
                return new RecGuideTick(cursor, false, false, false, false);
            var stopped = cursor.TakeLap == cursor.Lap;
            var lap = cursor.Lap + (advance ? 1 : 0);
            return new RecGuideTick(new RecGuideCursor(lap, stopped ? -1 : cursor.TakeLap, 0, false, 0), stopped, false, advance, !advance);
        }

        var loop = position % duration;
        if (loop < 0)
            loop += duration;
        var wrapped = cursor.HavePos && loop + 0.2 < cursor.LastLoop;
        var lapNow = cursor.Lap;
        var take = cursor.TakeLap;
        var finish = false;
        if (wrapped && take == lapNow)
        {
            finish = true;
            take = -1;
        }

        if (wrapped)
            lapNow++;

        var atEnd = !wrapped && cursor.HavePos && loop + 0.05 >= duration && cursor.LastLoop + 0.05 >= duration
            ? cursor.AtEnd + 1
            : 0;
        var replay = false;
        var end = false;
        if (atEnd >= EndHold)
        {
            if (take == lapNow)
            {
                finish = true;
                take = -1;
            }

            if (advance)
            {
                replay = true;
                lapNow++;
            }
            else
                end = true;
        }

        var start = false;
        if (!replay && !end)
        {
            var recordEnd = duration - endBefore;
            var inside = loop + 0.03 >= startAfter && loop + 0.03 < recordEnd;
            if (take == lapNow && loop + 0.03 >= recordEnd)
            {
                finish = true;
                take = -1;
            }
            else if (take != lapNow && inside)
            {
                start = true;
                take = lapNow;
            }
        }

        var next = replay || end
            ? new RecGuideCursor(lapNow, take, 0, false, 0)
            : new RecGuideCursor(lapNow, take, loop, true, atEnd);
        return new RecGuideTick(next, finish, start, replay, end);
    }
}
