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
    void RetirePreview()
    {
        Interlocked.Increment(ref _previewGen);
        lock (_previewLock)
        {
            _previewQueued?.Superseded.TrySetResult(true);
            _previewQueued = null;
            _previewActive?.Superseded.TrySetResult(true);
        }
    }

    void EnqueuePreview(double t0, double t1, int columns, int rows)
    {
        if (_disposed)
            return;
        if (string.IsNullOrEmpty(_wavPath))
        {
            Post(new { type = "failed", message = "WAV を開いてください。" });
            return;
        }

        var job = new PreviewJob
        {
            Generation = Interlocked.Increment(ref _previewGen),
            Path = _wavPath,
            T0 = t0,
            T1 = t1,
            Columns = Math.Clamp(columns, 32, 1024),
            Rows = Math.Clamp(rows, 32, 256),
        };
        var start = false;
        lock (_previewLock)
        {
            _previewQueued?.Superseded.TrySetResult(true);
            _previewActive?.Superseded.TrySetResult(true);
            _previewQueued = job;
            if (_previewPump == 0)
            {
                _previewPump = 1;
                start = true;
            }
        }

        if (start)
            _ = PumpPreview();
    }

    async Task PumpPreview()
    {
        var stopped = false;
        try
        {
            while (!_disposed)
            {
                PreviewJob job;
                lock (_previewLock)
                {
                    if (_previewQueued == null)
                    {
                        _previewPump = 0;
                        stopped = true;
                        return;
                    }

                    job = _previewQueued;
                    _previewQueued = null;
                    _previewActive = job;
                }

                await RunPreview(job).ConfigureAwait(false);
                lock (_previewLock)
                {
                    if (_previewActive == job)
                        _previewActive = null;
                }
            }
        }
        finally
        {
            if (!stopped)
            {
                lock (_previewLock)
                {
                    if (_disposed || _previewQueued == null)
                        _previewPump = 0;
                    else
                        _ = PumpPreview();
                }
            }
        }
    }

    async Task RunPreview(PreviewJob job)
    {
        try
        {
            var waveTask = WaveAsync(job.Path);
            var finished = await Task.WhenAny(waveTask, job.Superseded.Task).ConfigureAwait(false);
            if (finished != waveTask || !PreviewCurrent(job))
            {
                Forget(waveTask);
                return;
            }

            var audio = await waveTask.ConfigureAwait(false);
            if (!PreviewCurrent(job))
                return;
            if (audio == null)
            {
                Post(new { type = "failed", message = "波形を読めませんでした。" });
                return;
            }

            var (lo, hi, waveT0, waveT1) = WaveRead.Peaks(audio, job.T0, job.T1, job.Columns);
            PostPreview(new PreviewPicture(
                true,
                null,
                lo,
                hi,
                "",
                "",
                0,
                0,
                false,
                waveT0,
                waveT1,
                waveT0,
                waveT1,
                audio.SampleRate,
                audio.Duration,
                []), job.Generation);
            if (!PreviewCurrent(job))
                return;
            var python = PreviewEngine();
            var load = python.LoadAsync(job.Path, job.T0, job.T1, job.Columns, job.Rows);
            finished = await Task.WhenAny(load, job.Superseded.Task).ConfigureAwait(false);
            if (finished != load || !PreviewCurrent(job))
            {
                Forget(load);
                return;
            }

            var picture = await load.ConfigureAwait(false);
            if (!PreviewCurrent(job) || picture.Skipped)
                return;
            if (!picture.Ok)
            {
                Post(new { type = "failed", message = picture.Error ?? "プレビューを作れませんでした。" });
                return;
            }

            PostPreview(picture, job.Generation);
        }
        catch (Exception ex) when (ex is IOException or FileNotFoundException or JsonException)
        {
            if (_python != null && !_python.Alive)
            {
                _python.Dispose();
                _python = null;
            }

            if (PreviewCurrent(job))
                Post(new { type = "failed", message = ex.Message });
        }
    }

    bool PreviewCurrent(PreviewJob job) =>
        !_disposed
        && job.Generation == Volatile.Read(ref _previewGen)
        && string.Equals(job.Path, _wavPath, StringComparison.OrdinalIgnoreCase);

    static void Forget(Task task) =>
        _ = task.ContinueWith(
            done => { _ = done.Exception; },
            CancellationToken.None,
            TaskContinuationOptions.OnlyOnFaulted | TaskContinuationOptions.ExecuteSynchronously,
            TaskScheduler.Default);

    PreviewProcess PreviewEngine()
    {
        if (_python != null && !_python.Alive)
        {
            _python.Dispose();
            _python = null;
        }

        return _python ??= new PreviewProcess();
    }

    AnalysisClient Analysis()
    {
        if (_analysis != null && !_analysis.Alive)
        {
            _analysis.Dispose();
            _analysis = null;
        }

        return _analysis ??= new AnalysisClient();
    }

    void PostPreview(PreviewPicture picture, int generation)
    {
        if (generation != Volatile.Read(ref _previewGen))
            return;
        Post(new
        {
            type = "preview",
            name = string.IsNullOrEmpty(_wavPath) ? "" : Path.GetFileName(_wavPath),
            duration = picture.Duration,
            lo = picture.Lo,
            hi = picture.Hi,
            png = "",
            spec = picture.Spec,
            specColumns = picture.SpecColumns,
            specRows = picture.SpecRows,
            specT0 = picture.SpecT0,
            specT1 = picture.SpecT1,
            waveT0 = picture.WaveT0,
            waveT1 = picture.WaveT1,
            sampleRate = picture.SampleRate,
            loudness = picture.Loudness,
            file = _fileToken,
        }, previewGen: generation);
    }

    WaveRead.Audio? LoadWave(string path, int epoch)
    {
        try
        {
            var audio = WaveRead.Load(path);
            if (audio != null)
                _waves.Store(path, audio, epoch);
            return audio;
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or InvalidDataException or ArgumentException)
        {
            return null;
        }
    }

    async Task<WaveRead.Audio?> WaveAsync(string path)
    {
        var cached = _waves.TryGet(path);
        if (cached != null)
            return cached;
        var pending = _waveLoad;
        if (pending != null && string.Equals(pending.Path, path, StringComparison.OrdinalIgnoreCase))
            return await pending.Task.ConfigureAwait(true);
        return await Task.Run(() => LoadWave(path, _waves.Epoch)).ConfigureAwait(true);
    }
}
