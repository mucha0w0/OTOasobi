using System.Globalization;
using System.Text;
using System.Text.Json;
using Microsoft.UI.Dispatching;
using OTOcetera;
using Microsoft.UI.Xaml.Controls;
using Microsoft.Web.WebView2.Core;
using Windows.Storage.Pickers;
using WinRT.Interop;

namespace OTOcetera.Host;

sealed partial class HostSession
{
    async Task SetDevicesAsync(string? inputId, string? outputId)
    {
        if (_disposed)
            return;
        if (_recording)
            StopRecord();
        _inputId = string.IsNullOrWhiteSpace(inputId) ? null : inputId;
        _outputId = string.IsNullOrWhiteSpace(outputId) ? null : outputId;
        _player.SetOutput(_outputId);
        _audition.SetOutput(_outputId);
        try
        {
            await _player.ApplyOutputAsync();
            await _audition.ApplyOutputAsync();
        }
        catch (Exception)
        {
            Post(new { type = "failed", message = "出力デバイスを開けませんでした。" });
        }

        if (_watch)
            await RestartCaptureAsync();
        PostCapture();
    }

    async Task MonitorAsync(bool on)
    {
        if (_disposed)
            return;
        _monitor = on;
        if (!_watch)
            return;
        if (!_capture.Running)
            await RestartCaptureAsync();
        try
        {
            await _capture.ApplyListenAsync(on, _outputId);
        }
        catch (Exception ex)
        {
            Post(new { type = "failed", message = ex.Message });
        }

        PostCapture();
    }

    void HandleGuideFile(JsonElement root)
    {
        if (root.TryGetProperty("pick", out var pick) && pick.ValueKind == JsonValueKind.True)
        {
            _ = PickGuideAsync();
            return;
        }

        if (root.TryGetProperty("manual", out var manual))
        {
            _rec.SetManual(manual.ValueKind == JsonValueKind.True);
            PostGuide();
            return;
        }

        var path = Text(root, "path");
        if (string.IsNullOrEmpty(path))
        {
            _rec.ClearGuide();
            PostGuide();
            return;
        }

        var error = _rec.UseGuide(path);
        if (error != null && error.StartsWith("missing-text:", StringComparison.Ordinal))
            Post(new { type = "notice", message = "同じ名前の txt がありません。" + error["missing-text:".Length..] });
        else if (error != null)
            Post(new { type = "failed", message = error });
        else
            TryApplyGuideScript(path);
        PostGuide();
    }

    async Task PickGuideAsync()
    {
        if (_disposed)
            return;
        var picker = new FileOpenPicker();
        InitializeWithWindow.Initialize(picker, WindowNative.GetWindowHandle(_window));
        picker.FileTypeFilter.Add(".wav");
        Windows.Storage.StorageFile? file;
        try
        {
            file = await picker.PickSingleFileAsync();
        }
        catch (Exception ex)
        {
            Post(new { type = "failed", message = ex.Message });
            return;
        }

        if (file == null || _disposed)
            return;
        var error = _rec.UseGuide(file.Path);
        if (error != null && error.StartsWith("missing-text:", StringComparison.Ordinal))
            Post(new { type = "notice", message = "同じ名前の txt がありません。" + error["missing-text:".Length..] });
        else if (error != null)
            Post(new { type = "failed", message = error });
        else
            TryApplyGuideScript(file.Path);
        PostGuide();
    }

    void TryApplyGuideScript(string wavPath)
    {
        if (string.IsNullOrWhiteSpace(wavPath) || !File.Exists(wavPath))
            return;
        double duration;
        try
        {
            var audio = WavAudio.Read(wavPath);
            duration = audio.Samples.Length / (double)Math.Max(1, audio.Channels) / audio.SampleRate;
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or InvalidDataException)
        {
            return;
        }

        var offsets = RecGuideScript.Parse(RecFolderStore.GuideTextPath(wavPath), duration);
        if (offsets.StartAfter == null && offsets.EndBefore == null)
            return;
        var settings = RecAppSettings.Load();
        if (offsets.StartAfter is double start)
            settings.RecStartAfter = start;
        if (offsets.EndBefore is double end)
            settings.RecEndBefore = end;
        settings.Save();
        PostRecSettings();
    }

    void PostGuide()
    {
        Post(_rec.GuideSnapshot());
        PostKeptFiles();
    }

    void PostKeptFiles()
    {
        var lists = RecListHistory.Load();
        var guides = RecGuideHistory.Load();
        Post(new
        {
            type = "keptFiles",
            lists = lists.Select(path => new { path, label = RecListHistory.Caption(path, lists) }).ToArray(),
            guides = guides.Select(path => new { path, label = RecListHistory.Caption(path, guides) }).ToArray(),
        });
    }

    void EditRecentFile(string? group, string? op, string? path, string? to)
    {
        var guides = group == "guides";
        if (group is not ("recLists" or "guides"))
        {
            Post(new { type = "failed", message = "そのファイルはありません。" });
            return;
        }

        var current = guides ? RecGuideHistory.Load() : RecListHistory.Load();
        if (RecListHistory.IndexOf(current, path) < 0)
        {
            Post(new { type = "failed", message = "そのファイルはありません。" });
            return;
        }

        var next = op switch
        {
            "delete" => RecListHistory.Without(current, path),
            "move" => RecListHistory.Shift(current, path, to == "up" ? -1 : 1),
            _ => null,
        };
        if (next == null)
        {
            Post(new { type = "failed", message = "その位置には動かせません。" });
            return;
        }

        var saved = guides ? RecGuideHistory.Replace(next) : RecListHistory.Replace(next);
        if (!saved)
        {
            Post(new { type = "failed", message = "保存できませんでした。" });
            PostKeptFiles();
            return;
        }

        if (op == "delete" && RecListHistory.Same(path, guides ? _rec.GuidePath : _rec.ListPath))
        {
            if (guides)
                _rec.ClearGuide();
            else
                _rec.ClearChoice();
        }

        if (guides)
            PostGuide();
        else
            PostRec();
    }

    async Task GuideAsync(string note, int semitones, double speed, double volume, bool loop, int bpm, int moras, int countBeats, int countBeatsAfter, double moraBeats)
    {
        if (_disposed)
            return;
        if (!_rec.Manual)
        {
            await PlayGuideFileAsync(semitones, speed, volume);
            return;
        }

        if (!RecTone.TryHertz(note, out var hz))
        {
            Post(new { type = "failed", message = "音名を読めませんでした。" });
            return;
        }

        // 「ガイドを聴く」と同じ音。次の行へ進む録音では、このまま繰り返す。
        var tone = RecTone.ManualGuide(hz, bpm, moras, RecTone.TargetRate, countEnabled: true, preCount: !loop, countBeats, countBeatsAfter, moraBeats);
        var shaped = RecTone.ShapeGuide(tone, 1, RecTone.TargetRate, speed, semitones);
        var wav = PreviewWav.Encode(shaped, 1, RecTone.TargetRate);
        _player.Volume = volume;
        var played = await _player.PlayAsync(wav, loop);
        Post(new { type = "guide", playing = played });
    }

    async Task PlayGuideFileAsync(int semitones, double speed, double volume)
    {
        var path = _rec.GuidePath;
        if (string.IsNullOrEmpty(path) || !File.Exists(path))
        {
            Post(new { type = "failed", message = "ガイドのファイルを選んでください。WAV を選ぶと、同じ名前の txt が対になります。" });
            Post(new { type = "guide", playing = false });
            return;
        }

        try
        {
            if (new FileInfo(path).Length > 32 * 1024 * 1024)
            {
                Post(new { type = "failed", message = "ガイドが大きすぎます。" });
                return;
            }

            byte[] wav;
            if (Math.Abs(speed - 1) < 0.001 && semitones == 0)
                wav = await File.ReadAllBytesAsync(path);
            else
            {
                var audio = await Task.Run(() => WavAudio.Read(path));
                var shaped = await Task.Run(() => RecTone.ShapeGuide(audio.Samples, audio.Channels, audio.SampleRate, speed == 0 ? 1 : speed, semitones));
                wav = PreviewWav.Encode(shaped, audio.Channels, audio.SampleRate);
            }

            _player.Volume = volume;
            var played = await _player.PlayAsync(wav, loop: false);
            Post(new { type = "guide", playing = played });
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or InvalidDataException)
        {
            Post(new { type = "failed", message = ex.Message });
            Post(new { type = "guide", playing = false });
        }
    }

    async Task HandleTakeAsync(JsonElement root)
    {
        var op = Text(root, "op");
        if (op == "stop")
        {
            _takePlaying = false;
            _take.Stop();
            Post(new { type = "take", playing = false, position = 0, duration = _takeDuration });
            return;
        }

        if (op == "wave")
        {
            PostTakeWave(Text(root, "name"));
            return;
        }

        if (string.IsNullOrEmpty(_folder))
        {
            Post(new { type = "failed", message = "フォルダを開いてください。" });
            return;
        }

        var name = Path.GetFileName(Text(root, "name") ?? "");
        var path = Path.Combine(_folder, name);
        if (name.Length == 0 || !File.Exists(path))
        {
            Post(new { type = "failed", message = "このファイルは存在しません。" });
            return;
        }

        try
        {
            var audio = await Task.Run(() => WavAudio.Read(path));
            var frames = audio.Channels <= 0 ? 0 : audio.Samples.Length / audio.Channels;
            _takeDuration = audio.SampleRate <= 0 ? 0 : frames / (double)audio.SampleRate;
            var bytes = await File.ReadAllBytesAsync(path);
            _take.Volume = 1;
            _takePlaying = true;
            var played = await _take.PlayAsync(bytes, loop: false);
            _takePlaying = played;
            Post(new { type = "take", playing = played, position = 0, duration = _takeDuration });
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or InvalidDataException)
        {
            _takePlaying = false;
            Post(new { type = "failed", message = ex.Message });
        }
    }

    void PostTakeWave(string? name)
    {
        if (string.IsNullOrEmpty(_folder) || string.IsNullOrEmpty(name))
        {
            Post(new { type = "takeWave", name = name ?? "", lo = Array.Empty<double>(), hi = Array.Empty<double>(), duration = 0 });
            return;
        }

        var file = Path.GetFileName(name);
        var path = Path.Combine(_folder, file);
        if (!File.Exists(path))
        {
            Post(new { type = "takeWave", name = file, lo = Array.Empty<double>(), hi = Array.Empty<double>(), duration = 0 });
            return;
        }

        try
        {
            var audio = WavAudio.Read(path);
            var frames = audio.Channels <= 0 ? 0 : audio.Samples.Length / audio.Channels;
            var mono = new float[frames];
            if (audio.Channels <= 1)
                mono = audio.Samples;
            else
            {
                for (var i = 0; i < frames; i++)
                {
                    double sum = 0;
                    for (var channel = 0; channel < audio.Channels; channel++)
                        sum += audio.Samples[i * audio.Channels + channel];
                    mono[i] = (float)(sum / audio.Channels);
                }
            }

            var (lo, hi) = PeakColumns.Columns(mono, WaveRead.Columns);
            var duration = audio.SampleRate <= 0 ? 0 : frames / (double)audio.SampleRate;
            Post(new { type = "takeWave", name = file, lo, hi, duration });
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or InvalidDataException)
        {
            Post(new { type = "failed", message = ex.Message });
        }
    }

    async Task WatchMicAsync(bool on)
    {
        if (_disposed)
            return;
        _watch = on;
        if (!on)
        {
            if (_recording)
                StopRecord();
            _timer.Stop();
            _capture.Stop();
            PostCapture();
            return;
        }

        if (!_timer.IsRunning)
            _timer.Start();
        await RestartCaptureAsync();
        PostCapture();
    }

    async Task RestartCaptureAsync()
    {
        try
        {
            await _capture.StartAsync(_inputId, _outputId);
            if (_monitor)
                await _capture.ApplyListenAsync(true, _outputId);
        }
        catch (Exception ex)
        {
            Post(new { type = "failed", message = ex.Message });
        }
    }

    async Task BeginRecordAsync(JsonElement root)
    {
        if (_disposed || _recording || _counting || _recordSession)
            return;
        if (!_capture.Running)
        {
            Post(new { type = "failed", message = "マイクが開いていません。" });
            return;
        }

        if (string.IsNullOrEmpty(_folder))
        {
            Post(new { type = "failed", message = "フォルダを開いてください。" });
            return;
        }

        var name = Text(root, "name");
        _recordStem = null;
        if (!string.IsNullOrWhiteSpace(name))
        {
            var error = RecNames.StemError(name) ?? RecNames.WavError(name + ".wav");
            if (error != null)
            {
                Post(new { type = "failed", message = error });
                return;
            }

            _recordStem = name.Trim();
        }

        var useGuide = !root.TryGetProperty("useGuide", out var useGuideValue) || useGuideValue.ValueKind == JsonValueKind.True;
        if (!useGuide)
        {
            if (_disposed || !_capture.Running)
                return;
            _capture.BeginTake();
            _recording = true;
            _recordStarted = DateTime.UtcNow;
            PostCapture();
            return;
        }

        var manualGuide = _rec.Manual;
        var bpm = (int)Math.Clamp(Math.Round(Number(root, "bpm") == 0 ? 120 : Number(root, "bpm")), 40, 240);
        var countBeats = CountBeatsOf(root);
        var advance = root.TryGetProperty("advance", out var advanceValue) && advanceValue.ValueKind == JsonValueKind.True;
        var startAfter = RecStartAfterOf(root);
        var endBefore = RecEndBeforeOf(root);
        var schedule = ++_recordScheduleGen;
        var plan = BuildRecordGuidePlan(root, manualGuide, bpm, MorasOf(root), countBeats, CountBeatsAfterOf(root), MoraBeatsOf(root));
        if (plan == null)
        {
            Post(new { type = "failed", message = "音名を読めませんでした。" });
            return;
        }

        if (plan.DurationSeconds < 0)
            return;
        if (plan.Wav == null)
        {
            Post(new { type = "failed", message = "ガイドのファイルを選んでください。WAV を選ぶと、同じ名前の txt が対になります。" });
            return;
        }

        var window = plan.DurationSeconds - endBefore - startAfter;
        if (window <= 0.05)
        {
            Post(new { type = "failed", message = "録音の範囲がありません。" });
            return;
        }

        _recordSession = true;
        Post(new { type = "recordSession", on = true });
        _player.Volume = Volume(root);
        var played = await _player.PlayAsync(plan.Wav, loop: false);
        if (_disposed || schedule != _recordScheduleGen)
            return;
        if (!played)
        {
            EndGuideSession(schedule);
            Post(new { type = "failed", message = "ガイドを再生できませんでした。" });
            return;
        }

        Post(new { type = "guide", playing = true });
        try
        {
            var cursor = RecGuideCursor.Begin;
            var filter = Text(root, "filter");
            async Task<bool> FinishLapAsync(bool replay)
            {
                var pending = DetachTake();
                PostCapture();
                if (pending == null)
                    return false;
                if (!advance)
                {
                    StoreTake(pending);
                    return false;
                }

                var next = _rec.NextSing(_recordStem, filter);
                if (string.IsNullOrEmpty(next))
                {
                    StoreTake(pending);
                    return false;
                }

                if (replay && !await ContinueGuideAsync(plan.Wav))
                {
                    StoreTake(pending);
                    return false;
                }

                _recordStem = next;
                Post(new { type = "recordCue", sing = next });
                StoreTake(pending);
                return true;
            }

            while (schedule == _recordScheduleGen && !_disposed)
            {
                var position = await PlayerPositionAsync();
                if (schedule != _recordScheduleGen || _disposed)
                    return;
                var tick = RecGuideLap.Tick(cursor, position, plan.DurationSeconds, startAfter, endBefore, advance);
                cursor = tick.Cursor;
                if (tick.Finish)
                {
                    if (!await FinishLapAsync(tick.Replay))
                        return;
                }
                else if (tick.End)
                    return;
                else if (tick.Replay && !await ContinueGuideAsync(plan.Wav))
                    return;

                if (tick.Start)
                {
                    if (!_capture.Running)
                        return;
                    if (!_recording)
                    {
                        _capture.BeginTake();
                        _recording = true;
                        _recordStarted = DateTime.UtcNow;
                        PostCapture();
                    }
                }

                await Task.Delay(30);
            }
        }
        finally
        {
            if (schedule == _recordScheduleGen)
                EndGuideSession(schedule);
        }
    }

    async Task<bool> ContinueGuideAsync(byte[] wav)
    {
        if (await RewindGuideAsync())
            return true;
        var done = new TaskCompletionSource<bool>(TaskCreationOptions.RunContinuationsAsynchronously);
        if (!_queue.TryEnqueue(() => _ = PlayGuideAgainAsync(wav, done)))
            done.TrySetResult(false);
        return await done.Task;
    }

    async Task<bool> RewindGuideAsync()
    {
        var done = new TaskCompletionSource<bool>(TaskCreationOptions.RunContinuationsAsynchronously);
        if (!_queue.TryEnqueue(() => done.TrySetResult(_player.Rewind())))
            done.TrySetResult(false);
        return await done.Task;
    }

    async Task PlayGuideAgainAsync(byte[] wav, TaskCompletionSource<bool> done)
    {
        try
        {
            done.TrySetResult(await _player.PlayAsync(wav, loop: false));
        }
        catch (Exception)
        {
            done.TrySetResult(false);
        }
    }

    async Task<double> PlayerPositionAsync()
    {
        var done = new TaskCompletionSource<double>(TaskCreationOptions.RunContinuationsAsynchronously);
        if (!_queue.TryEnqueue(() => done.TrySetResult(_player.IsPlaying ? _player.PositionSeconds : -1)))
            done.TrySetResult(0);
        return await done.Task;
    }

    void EndGuideSession(int schedule)
    {
        if (schedule != _recordScheduleGen)
            return;
        _recordScheduleGen++;
        _recordSession = false;
        _player.Stop();
        Post(new { type = "guide", playing = false });
        Post(new { type = "recordSession", on = false });
    }

    bool CommitTake()
    {
        var pending = DetachTake();
        PostCapture();
        if (pending == null)
            return false;
        return StoreTake(pending);
    }

    sealed record PendingTake(float[] Mono, int InputRate, double Elapsed, string Path);

    PendingTake? DetachTake()
    {
        double elapsed;
        lock (_takeGate)
        {
            if (!_recording)
                return null;
            elapsed = Math.Max(0, (DateTime.UtcNow - _recordStarted).TotalSeconds);
            _recording = false;
        }

        var (samples, channels, rate) = _capture.EndTake();
        var mono = RecTone.ToMono44100(samples, channels, rate);
        if (mono.Length == 0)
        {
            Post(new { type = "failed", message = "音が入りませんでした。" });
            return null;
        }

        if (string.IsNullOrEmpty(_folder))
        {
            Post(new { type = "failed", message = "フォルダを開いてください。" });
            return null;
        }

        var file = string.IsNullOrEmpty(_recordStem) ? RecNames.DummyWav : RecNames.WavName(_recordStem);
        return new PendingTake(mono, rate, elapsed, Path.Combine(_folder, file));
    }

    bool StoreTake(PendingTake pending)
    {
        try
        {
            WavAudio.Write(pending.Path, new WavAudio
            {
                SampleRate = RecTone.TargetRate,
                Channels = 1,
                BitsPerSample = 16,
                Samples = pending.Mono,
            });
            var read = WavAudio.Read(pending.Path);
            var seconds = read.Channels > 0 && read.SampleRate > 0
                ? read.Samples.Length / (double)read.Channels / read.SampleRate
                : 0;
            PostFiles();
            PostRec();
            Post(new
            {
                type = "saved",
                path = pending.Path,
                inputRate = pending.InputRate,
                headerRate = read.SampleRate,
                bits = read.BitsPerSample,
                channels = read.Channels,
                seconds,
                elapsed = pending.Elapsed,
            });
            QueueRecordedAnalyze(pending.Path);
            return true;
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or InvalidDataException)
        {
            Post(new { type = "failed", message = ex.Message });
            return false;
        }
    }

    sealed record RecordGuidePlan(byte[]? Wav, double DurationSeconds);

    RecordGuidePlan? BuildRecordGuidePlan(JsonElement root, bool manual, int bpm, int moras, int countBeats, int countBeatsAfter, double moraBeats)
    {
        var semitones = (int)Math.Round(Number(root, "semitones"));
        var speed = Number(root, "speed") == 0 ? 1 : Number(root, "speed");
        if (manual)
        {
            var note = Text(root, "note") ?? "C4";
            if (!RecTone.TryHertz(note, out var hz))
                return null;
            var tone = RecTone.ManualGuide(hz, bpm, moras, RecTone.TargetRate, countEnabled: true, preCount: true, countBeats, countBeatsAfter, moraBeats);
            var shaped = RecTone.ShapeGuide(tone, 1, RecTone.TargetRate, speed, semitones);
            var wav = PreviewWav.Encode(shaped, 1, RecTone.TargetRate);
            return new RecordGuidePlan(wav, shaped.Length / (double)RecTone.TargetRate);
        }

        var path = _rec.GuidePath;
        if (string.IsNullOrEmpty(path) || !File.Exists(path))
            return new RecordGuidePlan(null, 0);
        try
        {
            var audio = WavAudio.Read(path);
            var shaped = RecTone.ShapeGuide(audio.Samples, audio.Channels, audio.SampleRate, speed, semitones);
            var wav = PreviewWav.Encode(shaped, audio.Channels, audio.SampleRate);
            var seconds = shaped.Length / (double)Math.Max(1, audio.Channels) / audio.SampleRate;
            return new RecordGuidePlan(wav, seconds);
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or InvalidDataException)
        {
            Post(new { type = "failed", message = ex.Message });
            return new RecordGuidePlan(null, -1);
        }
    }

    void StopRecord()
    {
        if (_counting)
        {
            _countGen++;
            _counting = false;
            _player.Stop();
            Post(new { type = "recordWait", waiting = false });
            PostStatus("");
            return;
        }

        var schedule = _recordScheduleGen;
        EndGuideSession(schedule);
        if (_disposed || !_recording)
            return;
        CommitTake();
    }

    void HandleRec(JsonElement root)
    {
        if (string.IsNullOrEmpty(_folder))
        {
            Post(new { type = "failed", message = "フォルダを開いてください。" });
            return;
        }

        switch (Text(root, "op"))
        {
            case "none":
                _rec.ClearChoice();
                PostRec();
                break;
            case "open":
                var error = _rec.Load(Text(root, "path"), remember: true);
                if (error != null)
                    Post(new { type = "failed", message = error });
                PostRec();
                break;
            case "pick":
                _ = PickRecAsync();
                break;
        }
    }

    async Task PickRecAsync()
    {
        if (_disposed)
            return;
        var picker = new FileOpenPicker();
        InitializeWithWindow.Initialize(picker, WindowNative.GetWindowHandle(_window));
        picker.FileTypeFilter.Add(".txt");
        Windows.Storage.StorageFile? file;
        try
        {
            file = await picker.PickSingleFileAsync();
        }
        catch (Exception ex)
        {
            Post(new { type = "failed", message = ex.Message });
            return;
        }

        if (file == null || _disposed)
            return;
        var error = _rec.Load(file.Path, remember: true);
        if (error != null)
            Post(new { type = "failed", message = error });
        PostRec();
    }

    void SaveRecSettings(JsonElement root)
    {
        var settings = RecAppSettings.Load();
        var note = Text(root, "note");
        if (!string.IsNullOrEmpty(note) && RecTone.Notes.Contains(note))
            settings.Note = note;
        settings.GuidePitch = (int)Math.Clamp(Math.Round(Number(root, "semitones")), -12, 12);
        var speed = Number(root, "speed");
        settings.GuideSpeed = speed == 0 ? settings.GuideSpeed : Math.Clamp(speed, 0.5, 2);
        if (root.TryGetProperty("volume", out _))
            settings.GuideVolume = Volume(root);
        var bpm = Number(root, "bpm");
        if (bpm > 0)
            settings.Bpm = (int)Math.Clamp(Math.Round(bpm), 40, 240);
        if (root.TryGetProperty("moras", out _))
            settings.Moras = MorasOf(root);
        if (root.TryGetProperty("moraBeats", out _))
            settings.MoraBeats = MoraBeatsOf(root);
        if (root.TryGetProperty("countBeats", out _))
            settings.CountBeats = CountBeatsOf(root);
        if (root.TryGetProperty("countBeatsAfter", out _))
            settings.CountBeatsAfter = CountBeatsAfterOf(root);
        else if (root.TryGetProperty("countWhileMoras", out var moraCount) && moraCount.ValueKind == JsonValueKind.True && settings.CountBeatsAfter == 0)
            settings.CountBeatsAfter = RecTone.DefaultCountBeats;
        settings.AutoAdvance = root.TryGetProperty("advance", out var advance) && advance.ValueKind == JsonValueKind.True;
        if (root.TryGetProperty("useGuide", out var useGuide))
            settings.UseGuide = useGuide.ValueKind == JsonValueKind.True;
        if (root.TryGetProperty("analyzeAfter", out var analyzeAfter))
            settings.AnalyzeAfter = analyzeAfter.ValueKind == JsonValueKind.True;
        if (root.TryGetProperty("recStartAfter", out _))
            settings.RecStartAfter = RecStartAfterOf(root);
        if (root.TryGetProperty("recEndBefore", out _))
            settings.RecEndBefore = RecEndBeforeOf(root);
        settings.Save();
        _analyzeAfterRecord = settings.AnalyzeAfter;
    }

    void SaveWavConvert(JsonElement root)
    {
        var settings = RecAppSettings.Load();
        if (root.TryGetProperty("mono", out var mono))
            settings.WavMono = mono.ValueKind == JsonValueKind.True;
        if (root.TryGetProperty("rate", out var rate))
            settings.WavRate = rate.ValueKind == JsonValueKind.True;
        if (root.TryGetProperty("bits", out var bits))
            settings.WavBits = bits.ValueKind == JsonValueKind.True;
        if (root.TryGetProperty("dc", out var dc))
            settings.WavDc = dc.ValueKind == JsonValueKind.True;
        settings.Save();
        PostWavConvert();
    }

    void PostWavConvert()
    {
        var settings = RecAppSettings.Load();
        Post(new
        {
            type = "wavConvert",
            mono = settings.WavMono,
            rate = settings.WavRate,
            bits = settings.WavBits,
            dc = settings.WavDc,
        });
    }

    void PostRecSettings()
    {
        var settings = RecAppSettings.Load();
        _analyzeAfterRecord = settings.AnalyzeAfter;
        Post(new
        {
            type = "recSettings",
            note = settings.Note,
            semitones = settings.GuidePitch,
            speed = settings.GuideSpeed,
            volume = settings.GuideVolume,
            countBeats = settings.CountBeats,
            countBeatsAfter = settings.CountBeatsAfter,
            bpm = settings.Bpm,
            moras = settings.Moras,
            moraBeats = settings.MoraBeats,
            advance = settings.AutoAdvance,
            useGuide = settings.UseGuide,
            analyzeAfter = settings.AnalyzeAfter,
            recStartAfter = settings.RecStartAfter,
            recEndBefore = settings.RecEndBefore,
        });
    }

    void PostRec()
    {
        if (string.IsNullOrEmpty(_folder))
        {
            PostKeptFiles();
            return;
        }
        IReadOnlyList<string> names;
        try
        {
            names = WavNames(_folder);
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            names = [];
        }

        Post(_rec.Snapshot(names));
        PostGuide();
    }

    void PostCapture()
    {
        if (_disposed || !_ready)
            return;
        var (samples, rate) = _capture.CopyLive();
        var (lo, hi) = PeakColumns.Columns(samples, WaveRead.Columns);
        Post(new
        {
            type = "capture",
            running = _capture.Running,
            recording = _recording,
            rate = _capture.Running ? rate : 0,
            peak = _capture.Peak,
            lo,
            hi,
            listenError = _capture.ListenError,
        });
        if (_takePlaying)
            Post(new { type = "take", playing = true, position = _take.PositionSeconds, duration = _takeDuration });
    }
}
