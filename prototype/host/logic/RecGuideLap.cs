namespace OTOcetera;

// ガイド再生の位置から、マイクを開く周回と、先頭へ戻す時刻を決める。
readonly record struct RecGuideCursor(int Lap, int TakeLap, double Last, bool HavePos, bool HeardStart)
{
    public static RecGuideCursor Begin { get; } = new(0, -1, 0, false, false);
}

readonly record struct RecGuideTick(RecGuideCursor Cursor, bool Finish, bool Start, bool Replay, bool End);

static class RecGuideLap
{
    public static RecGuideTick Tick(RecGuideCursor cursor, double position, double duration, double startAfter, double endBefore, bool advance)
    {
        if (duration <= 0)
            return new RecGuideTick(cursor, false, false, false, true);
        if (position < 0)
        {
            if (!cursor.HavePos)
                return new RecGuideTick(cursor, false, false, false, false);
            var finish = cursor.TakeLap == cursor.Lap;
            var lap = cursor.Lap + (advance ? 1 : 0);
            var next = new RecGuideCursor(lap, finish ? -1 : cursor.TakeLap, 0, false, false);
            return new RecGuideTick(next, finish, false, advance, !advance);
        }

        var heard = cursor.HeardStart || position < Math.Min(0.35, duration * 0.5);
        var wrapped = cursor.HavePos && cursor.HeardStart && position + 0.5 < cursor.Last && position < 0.45;
        var lapNow = cursor.Lap;
        var take = cursor.TakeLap;
        var finishNow = false;
        if (wrapped && take == lapNow)
        {
            finishNow = true;
            take = -1;
        }

        if (wrapped)
            lapNow++;

        // 末尾で一度だけ先頭へ戻す。戻したあとの位置は、先頭を聞くまで末尾と扱わない。
        if (advance && heard && !wrapped && position > 0.2 && position >= duration - 0.04)
        {
            if (take == lapNow)
            {
                finishNow = true;
                take = -1;
            }

            return new RecGuideTick(new RecGuideCursor(lapNow + 1, take, 0, false, false), finishNow, false, true, false);
        }

        var recordEnd = duration - endBefore;
        var inside = position + 0.03 >= startAfter && position + 0.03 < recordEnd;
        var start = false;
        if (take == lapNow && position + 0.03 >= recordEnd)
        {
            finishNow = true;
            take = -1;
        }
        else if (take != lapNow && inside)
        {
            start = true;
            take = lapNow;
        }

        return new RecGuideTick(new RecGuideCursor(lapNow, take, position, true, heard), finishNow, start, false, false);
    }
}
