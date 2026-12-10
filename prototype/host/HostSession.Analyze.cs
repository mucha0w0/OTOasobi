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
    async Task SaveSpanCacheAsync()
    {
        if (_disposed || string.IsNullOrEmpty(_folder) || _oto.Files.Count == 0)
            return;
        try
        {
            await Analysis().SaveCacheAsync(_folder, _oto.Files, _projectFile);
        }
        catch (Exception ex)
        {
            if (!_disposed)
                Post(new { type = "failed", message = ex.Message });
        }
    }

    static List<(double Start, double End)> ReadSpanTimes(JsonElement value)
    {
        var times = new List<(double Start, double End)>();
        if (value.ValueKind != JsonValueKind.Array)
            return times;
        foreach (var item in value.EnumerateArray())
        {
            if (!item.TryGetProperty("start", out var startValue) || !item.TryGetProperty("end", out var endValue))
                return [];
            if (!startValue.TryGetDouble(out var start) || !endValue.TryGetDouble(out var end))
                return [];
            times.Add((start, end));
        }

        return times;
    }

    void BeginAnalyze(bool force)
    {
        if (string.IsNullOrEmpty(_folder) || _disposed)
            return;
        if (_preparing)
        {
            _afterPrepare = () => BeginAnalyze(force);
            return;
        }

        var gen = ++_analyzeGen;
        _cacheGen++;
        try
        {
            _analysis?.Cancel();
        }
        catch (IOException)
        {
        }

        _ = AnalyzeAsync(gen, force);
    }

    void BeginAnalyzeFiles(IReadOnlyList<string> names)
    {
        var list = names.Count > 0 ? names.ToList() : new List<string>();
        if (list.Count == 0 && !string.IsNullOrEmpty(_wavPath))
        {
            var current = Path.GetFileName(_wavPath);
            if (_listedNames.Any(name => string.Equals(name, current, StringComparison.OrdinalIgnoreCase)))
                list.Add(current);
        }

        if (_disposed || string.IsNullOrEmpty(_folder) || list.Count == 0)
        {
            Post(new { type = "failed", message = "ファイルを選んでください。" });
            return;
        }

        if (_preparing)
        {
            var pending = list.ToList();
            _afterPrepare = () => BeginAnalyzeFiles(pending);
            return;
        }

        if (_oto.IsBusy)
        {
            Post(new { type = "failed", message = "解析が終わるまで待ってください。" });
            return;
        }

        var gen = ++_analyzeGen;
        _cacheGen++;
        try
        {
            _analysis?.Cancel();
        }
        catch (IOException)
        {
        }

        _ = AnalyzeFilesAsync(gen, list);
    }

    async Task AnalyzeAsync(int gen, bool force)
    {
        var work = HoldOtoWork();
        PostOto();
        PostStatus("解析しています");
        var noted = new string[] { "" };
        try
        {
            var data = await Analysis().AnalyzeFolderAsync(
                _folder!,
                (done, total) => PostStatus($"解析しています　{done} / {total} ファイル"),
                force,
                (name, _, label) => NoteAnalyzing(gen, noted, name, label),
                file => AcceptAnalyzed(gen, file));
            if (gen != _analyzeGen || _disposed || data.Cancelled)
                return;
            if (!data.Ok)
                Post(new { type = "failed", message = string.IsNullOrEmpty(data.Error) ? "解析できませんでした。" : data.Error });
            else
            {
                _oto.SetFiles(data.Files);
                await SaveSpanCacheAsync();
            }
        }
        catch (Exception ex)
        {
            if (gen == _analyzeGen && !_disposed)
                Post(new { type = "failed", message = ex.Message });
        }
        finally
        {
            if (gen == _analyzeGen && !_disposed)
                FinishAnalyzing(work);
        }
    }

    async Task AnalyzeFilesAsync(int gen, IReadOnlyList<string> names)
    {
        var work = HoldOtoWork();
        PostOto();
        PostStatus(names.Count == 1 ? $"{names[0]} を解析しています" : "解析しています");
        var noted = new string[] { "" };
        try
        {
            var data = await Analysis().AnalyzeFilesAsync(
                _folder!,
                names,
                (done, total) => PostStatus($"解析しています　{done} / {total} ファイル"),
                (name, _, label) => NoteAnalyzing(gen, noted, name, label),
                file => AcceptAnalyzed(gen, file));
            if (gen != _analyzeGen || _disposed || data.Cancelled)
                return;
            if (!data.Ok)
                Post(new { type = "failed", message = string.IsNullOrEmpty(data.Error) ? "解析できませんでした。" : data.Error });
            else if (data.Files.Count == 0)
                Post(new { type = "failed", message = "解析できませんでした。" });
            else
            {
                foreach (var file in data.Files)
                    _oto.MergeFile(file);
                await SaveSpanCacheAsync();
                if (!string.IsNullOrWhiteSpace(data.Notice))
                    Post(new { type = "notice", message = data.Notice });
            }
        }
        catch (Exception ex)
        {
            if (gen == _analyzeGen && !_disposed)
                Post(new { type = "failed", message = ex.Message });
        }
        finally
        {
            if (gen == _analyzeGen && !_disposed)
                FinishAnalyzing(work);
        }
    }

    void NoteAnalyzing(int gen, string[] noted, string name, string label)
    {
        if (gen != _analyzeGen || _disposed)
            return;
        if (!string.IsNullOrEmpty(name))
            PostStatus(string.IsNullOrEmpty(label) ? name : $"{name}　{label}");
        if (string.Equals(noted[0], name, StringComparison.OrdinalIgnoreCase))
            return;
        noted[0] = name;
        var shown = name;
        if (!_queue.TryEnqueue(() =>
        {
            if (gen != _analyzeGen || _disposed || !_oto.IsBusy)
                return;
            _analyzingName = shown;
            Post(new { type = "analyzing", name = shown });
        }))
            return;
    }

    void AcceptAnalyzed(int gen, WavFile file)
    {
        if (!_queue.TryEnqueue(() =>
        {
            if (gen != _analyzeGen || _disposed || !_oto.IsBusy)
                return;
            _oto.MergeFile(file);
            var open = string.Equals(Path.GetFileName(_wavPath ?? ""), file.Name, StringComparison.OrdinalIgnoreCase);
            if (open)
                PostOto();
            if (string.Equals(_analyzingName, file.Name, StringComparison.OrdinalIgnoreCase))
            {
                _analyzingName = "";
                Post(new { type = "analyzing", name = "" });
            }
        }))
            return;
    }

    int HoldOtoWork()
    {
        lock (_otoWorkGate)
        {
            _oto.SetBusy(true);
            return ++_otoWork;
        }
    }

    bool ReleaseOtoWork(int token)
    {
        lock (_otoWorkGate)
        {
            if (_disposed || token != _otoWork)
                return false;
            _oto.SetBusy(false);
            return true;
        }
    }

    void AbandonOtoWork()
    {
        lock (_otoWorkGate)
        {
            _otoWork++;
            _oto.SetBusy(false);
        }
    }

    void FinishAnalyzing(int work)
    {
        if (!ReleaseOtoWork(work))
            return;
        _analyzingName = "";
        Post(new { type = "analyzing", name = "" });
        PostStatus("");
        PostOto();
        PumpRecordedAnalyze();
    }

    void QueueRecordedAnalyze(string path)
    {
        if (!_analyzeAfterRecord || _disposed)
            return;
        var name = Path.GetFileName(path);
        if (string.IsNullOrEmpty(name))
            return;
        lock (_recordedAnalyzeGate)
        {
            if (_recordedAnalyze.Contains(name))
                return;
            _recordedAnalyze.Enqueue(name);
        }

        PumpRecordedAnalyze();
    }

    void ClearRecordedAnalyze()
    {
        lock (_recordedAnalyzeGate)
            _recordedAnalyze.Clear();
    }

    void PumpRecordedAnalyze()
    {
        _queue.TryEnqueue(StartRecordedAnalyze);
    }

    void StartRecordedAnalyze()
    {
        if (_disposed || _preparing || string.IsNullOrEmpty(_folder) || _oto.IsBusy)
            return;
        string? name;
        lock (_recordedAnalyzeGate)
        {
            if (!_recordedAnalyze.TryDequeue(out name) || string.IsNullOrEmpty(name))
                return;
        }

        BeginAnalyzeFiles([name]);
    }

    void BeginSpansFromOto(IReadOnlyList<string>? names)
    {
        List<string>? list = null;
        if (names != null)
        {
            list = names.Count > 0 ? names.ToList() : [];
            if (list.Count == 0 && !string.IsNullOrEmpty(_wavPath))
            {
                var current = Path.GetFileName(_wavPath);
                if (_listedNames.Any(name => string.Equals(name, current, StringComparison.OrdinalIgnoreCase)))
                    list.Add(current);
            }

            if (_disposed || string.IsNullOrEmpty(_folder) || list.Count == 0)
            {
                Post(new { type = "failed", message = "ファイルを選んでください。" });
                return;
            }
        }
        else if (_disposed || string.IsNullOrEmpty(_folder))
            return;

        if (_preparing)
        {
            var pending = list;
            _afterPrepare = () => BeginSpansFromOto(pending);
            return;
        }

        if (_oto.IsBusy)
        {
            Post(new { type = "failed", message = "解析が終わるまで待ってください。" });
            return;
        }

        var gen = ++_analyzeGen;
        _cacheGen++;
        try
        {
            _analysis?.Cancel();
        }
        catch (IOException)
        {
        }

        _ = SpansFromOtoAsync(gen, list);
    }

    async Task SpansFromOtoAsync(int gen, IReadOnlyList<string>? names)
    {
        var work = HoldOtoWork();
        PostOto();
        PostStatus(names == null ? "区間を作っています" : names.Count == 1 ? $"{names[0]} の区間を作っています" : "区間を作っています");
        try
        {
            var bank = string.IsNullOrEmpty(_project) ? _folder! : _project;
            var data = await Analysis().SpansFromOtoAsync(
                _folder!,
                names,
                bank,
                (done, total) => PostStatus($"区間を作っています　{done} / {total} ファイル"),
                (name, _, label) => PostStatus(string.IsNullOrEmpty(label) ? name : $"{name}　{label}"));
            if (gen != _analyzeGen || _disposed || data.Cancelled)
                return;
            if (!data.Ok)
                Post(new { type = "failed", message = string.IsNullOrEmpty(data.Error) ? "区間を作れませんでした。" : data.Error });
            else if (data.Files.Count == 0)
                Post(new { type = "failed", message = "区間を作れませんでした。" });
            else
            {
                foreach (var file in data.Files)
                    _oto.MergeFile(file);
                await SaveSpanCacheAsync();
                if (!string.IsNullOrWhiteSpace(data.Notice))
                    Post(new { type = "notice", message = data.Notice });
            }
        }
        catch (Exception ex)
        {
            if (gen == _analyzeGen && !_disposed)
                Post(new { type = "failed", message = ex.Message });
        }
        finally
        {
            if (gen == _analyzeGen && ReleaseOtoWork(work))
            {
                PostStatus("");
                PostOto();
                PumpRecordedAnalyze();
            }
        }
    }
}
