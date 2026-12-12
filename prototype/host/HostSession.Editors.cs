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
    void HandleOto(JsonElement root)
    {
        var op = Text(root, "op");
        switch (op)
        {
            case "mode":
                _oto.SetMode(Text(root, "mode"));
                RememberOto(true);
                break;
            case "slider":
                if (_oto.SetSlider(Text(root, "group"), Text(root, "key"), Number(root, "value")))
                    RememberOto(false);
                break;
            case "preset":
                _oto.SelectPreset(Text(root, "target"), Text(root, "name"));
                RememberOto(false);
                break;
            case "savePreset":
                var presetError = _oto.SavePreset(Text(root, "which"), Text(root, "name"));
                if (presetError != null)
                    Post(new { type = "failed", message = presetError });
                RememberOto(true);
                PostPresetLists();
                break;
            case "alias":
                _oto.SetAlias(Text(root, "which"), root.TryGetProperty("on", out var aliasOn) && aliasOn.ValueKind == JsonValueKind.True);
                RememberOto(true);
                break;
            case "scope":
                _oto.SetScope(Text(root, "scope"));
                RememberOto(true, syncIni: false);
                break;
            case "duplicates":
                _oto.SetDuplicates(Text(root, "duplicates"));
                RememberOto(true, syncIni: false);
                break;
            case "prefixMap":
                _oto.SetPrefixMap(root.TryGetProperty("on", out var prefixMapOn) && prefixMapOn.ValueKind == JsonValueKind.True);
                RememberOto(true, syncIni: false);
                break;
            case "analyze":
                BeginAnalyze(root.TryGetProperty("force", out var forceValue) && forceValue.ValueKind == JsonValueKind.True);
                break;
            case "analyzeFile":
                BeginAnalyzeFiles(ListedNames(root));
                break;
            case "otoSpans":
                BeginSpansFromOto(null);
                break;
            case "otoSpansFile":
                BeginSpansFromOto(ListedNames(root));
                break;
            case "write":
                _ = WriteOtoAsync();
                break;
            case "create":
                if (string.IsNullOrEmpty(_folder))
                {
                    Post(new { type = "failed", message = "フォルダを開いてください。" });
                    break;
                }

                try
                {
                    OtoIniFile.CreateEmpty(_folder);
                }
                catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
                {
                    Post(new { type = "failed", message = ex.Message });
                    break;
                }

                PostOto();
                break;
            case "tune":
            {
                var tuneFile = Text(root, "file");
                if (FileIsAnalyzing(tuneFile))
                    break;
                var tuneIndex = (int)Math.Round(Number(root, "index"));
                if (_oto.TunePoint(tuneFile, tuneIndex, (int)Math.Round(Number(root, "point")), Number(root, "time")))
                    RememberRow(tuneFile, tuneIndex);
                break;
            }
            case "spans":
                if (FileIsAnalyzing(Text(root, "file")))
                    break;
                if (_oto.MoveSpans(Text(root, "file"), ReadSpanTimes(Property(root, "spans"))))
                {
                    _ = SaveSpanCacheAsync();
                    ScheduleOtoRows();
                }
                break;
            case "fields":
            {
                var fieldFile = Text(root, "file");
                if (FileIsAnalyzing(fieldFile))
                    break;
                var fieldIndex = (int)Math.Round(Number(root, "index"));
                var alias = Text(root, "alias");
                var offset = Number(root, "offset");
                var overlap = Number(root, "overlap");
                var preutter = Number(root, "preutter");
                var consonant = Number(root, "consonant");
                var blank = Number(root, "blank");
                var mode = Text(root, "mode");
                EnqueueRowEdit(() => _oto.TuneFields(fieldFile, fieldIndex, alias, offset, overlap, preutter, consonant, blank, mode), fieldFile, fieldIndex);
                break;
            }
            case "aliasName":
            {
                var aliasFile = Text(root, "file");
                if (FileIsAnalyzing(aliasFile))
                    break;
                var aliasIndex = (int)Math.Round(Number(root, "index"));
                var alias = Text(root, "alias");
                var name = Text(root, "name");
                var mode = Text(root, "mode");
                EnqueueRowEdit(() => _oto.TuneAlias(aliasFile, aliasIndex, alias, name, mode), aliasFile, aliasIndex);
                break;
            }
            case "comment":
            {
                var commentFile = Text(root, "file");
                if (FileIsAnalyzing(commentFile))
                    break;
                var commentIndex = (int)Math.Round(Number(root, "index"));
                var alias = Text(root, "alias");
                var comment = Text(root, "comment");
                var mode = Text(root, "mode");
                EnqueueRowEdit(() => _oto.TuneComment(commentFile, commentIndex, alias, comment, mode), commentFile, commentIndex);
                break;
            }
            case "insertRow":
            {
                var file = Text(root, "file");
                if (FileIsAnalyzing(file))
                {
                    Post(new { type = "failed", message = "行を挿入できませんでした。" });
                    Post(new { type = "sheet" });
                    break;
                }
                var index = (int)Math.Round(Number(root, "index"));
                var after = root.TryGetProperty("after", out var afterValue) && afterValue.ValueKind == JsonValueKind.True;
                RunSheet(
                    () => _oto.InsertIniRow(file, index, Text(root, "anchor"), after, Text(root, "alias"), Number(root, "offset"), Number(root, "overlap"), Number(root, "preutter"), Number(root, "consonant"), Number(root, "blank"), Text(root, "comment"), CurrentWavName()),
                    "行を挿入できませんでした。");
                break;
            }
            case "deleteRows":
            {
                var rows = ReadIniRows(root);
                if (rows.Count == 0 || rows.Any(row => FileIsAnalyzing(row.File)))
                {
                    Post(new { type = "sheet" });
                    break;
                }
                RunSheet(() => _oto.DeleteIniRows(rows, CurrentWavName()), "行を削除できませんでした。");
                break;
            }
            case "cells":
            {
                var edits = ReadCells(root);
                if (edits.Count == 0 || edits.Any(edit => FileIsAnalyzing(edit.File)))
                {
                    Post(new { type = "sheet" });
                    break;
                }
                RunSheet(() => _oto.ApplyCells(edits, CurrentWavName()), "貼り付けできませんでした。");
                break;
            }
        }
    }

    static List<OtoIniFile.LineRef> ReadIniRows(JsonElement root)
    {
        var list = new List<OtoIniFile.LineRef>();
        if (!root.TryGetProperty("rows", out var rows) || rows.ValueKind != JsonValueKind.Array)
            return list;
        foreach (var row in rows.EnumerateArray())
        {
            var file = Text(row, "file");
            if (string.IsNullOrEmpty(file))
                continue;
            list.Add(new OtoIniFile.LineRef(file, (int)Math.Round(Number(row, "index")), Text(row, "alias") ?? ""));
        }

        return list;
    }

    static List<OtoBridge.CellEdit> ReadCells(JsonElement root)
    {
        var list = new List<OtoBridge.CellEdit>();
        if (!root.TryGetProperty("rows", out var rows) || rows.ValueKind != JsonValueKind.Array)
            return list;
        foreach (var row in rows.EnumerateArray())
        {
            var file = Text(row, "file");
            if (string.IsNullOrEmpty(file))
                continue;
            var hasFields = row.TryGetProperty("offset", out _);
            string? rename = null;
            if (row.TryGetProperty("name", out var nameNode) && nameNode.ValueKind == JsonValueKind.String)
                rename = nameNode.GetString();
            var hasComment = false;
            string? comment = null;
            if (row.TryGetProperty("comment", out var commentNode) && commentNode.ValueKind == JsonValueKind.String)
            {
                hasComment = true;
                comment = commentNode.GetString();
            }

            list.Add(new OtoBridge.CellEdit(
                file,
                (int)Math.Round(Number(row, "index")),
                Text(row, "alias") ?? "",
                hasFields,
                Number(row, "offset"),
                Number(row, "overlap"),
                Number(row, "preutter"),
                Number(row, "consonant"),
                Number(row, "blank"),
                rename,
                hasComment,
                comment));
        }

        return list;
    }

    void RememberOto(bool rowsNow, bool syncIni = false)
    {
        _otoSave.Stop();
        _otoSave.Start();
        if (syncIni && _oto.HasIni)
            ScheduleOtoIniSync();
        if (rowsNow)
            PostOto();
        else
        {
            PostOtoView();
            ScheduleOtoRows();
        }
    }

    void ScheduleOtoIniSync()
    {
        if (_disposed || !_oto.HasIni)
            return;
        _otoIniSyncPending = true;
        _otoIniSync.Stop();
        _otoIniSync.Start();
    }

    async Task SyncOtoIniAsync()
    {
        if (_disposed || string.IsNullOrEmpty(_folder) || _oto.Files.Count == 0 || _oto.Busy || _oto.SessionLocked)
            return;
        var modes = _oto.AliasModes();
        if (modes.Count == 0)
            return;
        if (Interlocked.CompareExchange(ref _otoIniSyncBusy, 1, 0) != 0)
        {
            ScheduleOtoIniSync();
            return;
        }

        var gen = Interlocked.Increment(ref _otoIniSyncGen);
        try
        {
            var parts = modes.Select(mode => new OtoWritePart(_oto.ExportFor(mode), _oto.Adjustments(mode))).ToList();
            var result = await Analysis().SyncOtoAsync(_folder, _oto.Files, parts).ConfigureAwait(true);
            if (_disposed || gen != _otoIniSyncGen)
                return;
            if (!result.Ok)
                Post(new { type = "failed", message = string.IsNullOrEmpty(result.Error) ? "oto.iniを書き込めませんでした。" : result.Error });
        }
        catch (Exception ex)
        {
            if (!_disposed && gen == _otoIniSyncGen)
                Post(new { type = "failed", message = ex.Message });
        }
        finally
        {
            Interlocked.Exchange(ref _otoIniSyncBusy, 0);
            if (_otoIniSyncPending)
                ScheduleOtoIniSync();
        }
    }

    async Task WriteOtoAsync()
    {
        if (_disposed || string.IsNullOrEmpty(_folder) || _oto.Files.Count == 0)
        {
            Post(new { type = "failed", message = "解析が終わってから生成できます。" });
            return;
        }

        var modes = _oto.AliasModes();
        if (modes.Count == 0)
        {
            Post(new { type = "failed", message = "単独音、連続音、CVVC のどれかを選んでください。" });
            return;
        }

        _otoIniSync.Stop();
        _otoIniSyncPending = false;
        Interlocked.Increment(ref _otoIniSyncGen);
        var work = HoldOtoWork();
        PostOto();
        try
        {
            var analysis = Analysis();
            var parts = modes.Select(mode => new OtoWritePart(_oto.ExportFor(mode), Array.Empty<OtoAdjustedEntry>())).ToList();
            var result = await analysis.WriteAsync(_folder, _oto.Files, parts, _oto.ScopeForWrite(), _projectFile, _oto.DuplicatesForWrite(), _oto.PrefixMapForWrite());
            if (_disposed)
                return;
            if (!result.Ok)
                Post(new { type = "failed", message = string.IsNullOrEmpty(result.Error) ? "oto.iniを生成できませんでした。" : result.Error });
            else
                Post(new { type = "notice", message = string.IsNullOrWhiteSpace(result.Notice) ? "oto.iniを生成しました。" : "oto.iniを生成しました。 " + result.Notice });
        }
        catch (Exception ex)
        {
            if (!_disposed)
                Post(new { type = "failed", message = ex.Message });
        }
        finally
        {
            if (ReleaseOtoWork(work))
            {
                PostOto();
                PumpRecordedAnalyze();
            }
        }
    }

    void HandleFrq(JsonElement root)
    {
        switch (Text(root, "op"))
        {
            case "write":
                _ = WriteFrqAsync(
                    Text(root, "mode"),
                    root.TryGetProperty("clear", out var clear) && clear.ValueKind == JsonValueKind.True,
                    ListedNames(root),
                    !root.TryGetProperty("calibrate", out var calibrate) || calibrate.ValueKind != JsonValueKind.False);
                break;
            case "stroke":
                lock (_frqGate)
                    PostFrqEdit(_frq.Stroke(Property(root, "points")));
                break;
            case "samples":
                lock (_frqGate)
                    PostFrqEdit(_frq.WriteSamples(Text(root, "name"), _folder, _wavPath, Property(root, "frames"), Property(root, "hz"), (int)Math.Round(Number(root, "edit"))));
                break;
            case "octave":
                lock (_frqGate)
                    PostFrqEdit(_frq.Shift(Property(root, "frames"), (int)Math.Round(Number(root, "octaves")), (int)Math.Round(Number(root, "edit"))));
                break;
            case "clear":
                lock (_frqGate)
                    PostFrqEdit(_frq.ClearPitch(Property(root, "frames"), (int)Math.Round(Number(root, "edit"))));
                break;
            case "spec":
                RequestFrqSpec();
                break;
        }
    }

    void RequestFrqSpec()
    {
        if (_disposed || string.IsNullOrEmpty(_wavPath))
            return;
        var path = _wavPath;
        var generation = Interlocked.Increment(ref _frqSpecGen);
        var name = Path.GetFileNameWithoutExtension(path);
        _ = Task.Run(async () =>
        {
            try
            {
                var picture = await PreviewEngine().LoadFrqSpecAsync(path).ConfigureAwait(false);
                if (_disposed || generation != Volatile.Read(ref _frqSpecGen))
                    return;
                if (!string.Equals(path, _wavPath, StringComparison.OrdinalIgnoreCase))
                    return;
                if (!picture.Ok)
                {
                    Post(new { type = "failed", message = picture.Error ?? "スペクトログラムを作れませんでした。" });
                    return;
                }

                if (picture.Skipped || picture.SpecColumns < 1 || picture.SpecRows < 1)
                    return;
                Post(new
                {
                    type = "frqSpec",
                    name,
                    spec = picture.Spec,
                    specColumns = picture.SpecColumns,
                    specRows = picture.SpecRows,
                    specT0 = picture.SpecT0,
                    specT1 = picture.SpecT1,
                    sampleRate = picture.SampleRate,
                    fmin = picture.Fmin,
                    fmax = picture.Fmax,
                });
            }
            catch (Exception ex) when (ex is IOException or FileNotFoundException or JsonException)
            {
                if (_python != null && !_python.Alive)
                {
                    _python.Dispose();
                    _python = null;
                }

                if (!_disposed && generation == Volatile.Read(ref _frqSpecGen))
                    Post(new { type = "failed", message = ex.Message });
            }
        });
    }

    async Task WriteFrqAsync(string? mode, bool clear, IReadOnlyList<string> names, bool calibrate)
    {
        if (_disposed || string.IsNullOrEmpty(_folder))
            return;
        if (_oto.IsBusy)
        {
            Post(new { type = "failed", message = "解析が終わるまで待ってください。" });
            return;
        }

        mode = mode is "missing" or "selected" ? mode : "all";
        object? only = null;
        if (mode == "selected")
        {
            var list = names.Count > 0 ? names.ToList() : new List<string>();
            if (list.Count == 0 && !string.IsNullOrEmpty(_wavPath))
            {
                var current = Path.GetFileName(_wavPath);
                if (!string.IsNullOrEmpty(current))
                    list.Add(current);
            }

            if (list.Count == 0)
            {
                Post(new { type = "failed", message = "ファイルを選んでください。" });
                return;
            }

            only = list.ToArray();
        }

        var work = HoldOtoWork();
        PostOto();
        PostStatus(".frqを計算しています");
        try
        {
            var result = await Analysis().WriteFrqAsync(
                _folder,
                mode,
                only,
                clear ? _oto.PreutterClears() : null,
                calibrate,
                (done, total) => PostStatus($".frqを計算しています　{done} / {total} ファイル"),
                (name, _, label) => PostStatus(string.IsNullOrEmpty(label) ? name : $"{name}　{label}"));
            if (_disposed)
                return;
            if (!result.Ok)
                Post(new { type = "failed", message = string.IsNullOrEmpty(result.Error) ? ".frqを生成できませんでした。" : result.Error });
            else
            {
                var notice = $"{result.Written} 件の .frq を書きました。";
                if (!string.IsNullOrWhiteSpace(result.Notice))
                    notice += " " + result.Notice;
                Post(new { type = "notice", message = notice });
            }

            if (!string.IsNullOrEmpty(_wavPath) && _frqOpen)
            {
                object view;
                lock (_frqGate)
                    view = _frq.View(_wavPath);
                Post(view);
            }
        }
        catch (Exception ex)
        {
            if (!_disposed)
                Post(new { type = "failed", message = ex.Message });
        }
        finally
        {
            if (ReleaseOtoWork(work))
            {
                PostStatus("");
                PostOto();
                PostFrqCount();
                PumpRecordedAnalyze();
            }
        }
    }

    void PostFrqEdit(object? view)
    {
        if (view == null)
            Post(new { type = "failed", message = "このファイルの .frq はありません。" });
        else
            Post(view);
    }

    void PostFrqCount()
    {
        if (string.IsNullOrEmpty(_folder) || !Directory.Exists(_folder))
        {
            Post(new { type = "frq", wavs = 0, frqs = 0, busy = false });
            return;
        }

        var counted = FrqBridge.Count(_folder);
        Post(new { type = "frq", wavs = counted.Wavs, frqs = counted.Frqs, busy = false });
    }

    void PostPrefix()
    {
        if (string.IsNullOrEmpty(_project))
            return;
        EnsurePrefixWatch();
        if (!TryReadPrefix(out var book, out var error))
        {
            if (error != null)
                Post(new { type = "failed", message = error });
            return;
        }

        SendPrefix(book!, onlyIfChanged: false);
    }

    void ReloadPrefixFromDisk()
    {
        if (_disposed || string.IsNullOrEmpty(_project))
            return;
        if (!TryReadPrefix(out var book, out var error))
        {
            if (error != null && ++_prefixReloadTries <= 8)
            {
                _prefixReload.Start();
                return;
            }

            _prefixReloadTries = 0;
            if (error != null)
                Post(new { type = "failed", message = error });
            return;
        }

        _prefixReloadTries = 0;
        SendPrefix(book!, onlyIfChanged: true);
    }

    bool TryReadPrefix(out VoiceBook? book, out string? error)
    {
        book = null;
        error = null;
        if (string.IsNullOrEmpty(_project))
            return false;
        try
        {
            book = PrefixColors.Read(_project);
            return true;
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            error = ex.Message;
            return false;
        }
    }

    void SendPrefix(VoiceBook book, bool onlyIfChanged)
    {
        var main = book.Colors[0];
        var stamp = new StringBuilder();
        foreach (var color in book.Colors)
        {
            stamp.Append(color.Name).Append('\n');
            for (var i = 0; i < color.Set.Length; i++)
                stamp.Append(color.Set[i] ? '1' : '0').Append(color.Prefix[i]).Append('\t').Append(color.Suffix[i]).Append('\n');
        }

        var text = stamp.ToString();
        if (onlyIfChanged && text == _prefixStamp)
            return;
        _prefixStamp = text;
        Post(new
        {
            type = "prefix",
            missing = !File.Exists(Path.Combine(_project!, PrefixMap.FileName)),
            colors = book.Colors.Select(color => new
            {
                name = color.Name,
                rows = PrefixMap.Notes.Select((note, index) =>
                {
                    var shown = PrefixColors.Shown(color, index, main);
                    return new { note, prefix = shown.Prefix, suffix = shown.Suffix, set = color.Name.Length == 0 || color.Set[index] };
                }).ToArray(),
            }).ToArray(),
        });
    }

    void EnsurePrefixWatch()
    {
        if (string.IsNullOrEmpty(_project) || !Directory.Exists(_project))
        {
            StopPrefixWatch();
            return;
        }

        if (_prefixWatch != null && string.Equals(_prefixWatchDir, _project, StringComparison.OrdinalIgnoreCase))
            return;
        StopPrefixWatch();
        _prefixWatchDir = _project;
        var generation = ++_prefixWatchGen;
        var watcher = new FileSystemWatcher(_project, PrefixMap.FileName)
        {
            NotifyFilter = NotifyFilters.FileName | NotifyFilters.LastWrite | NotifyFilters.Size | NotifyFilters.CreationTime,
            IncludeSubdirectories = false,
        };
        watcher.Changed += (_, _) => SchedulePrefixReload();
        watcher.Created += (_, _) => SchedulePrefixReload();
        watcher.Deleted += (_, _) => SchedulePrefixReload();
        watcher.Renamed += (_, _) => SchedulePrefixReload();
        watcher.Error += (_, _) =>
        {
            if (_disposed || generation != _prefixWatchGen)
                return;
            _queue.TryEnqueue(() =>
            {
                if (_disposed || generation != _prefixWatchGen)
                    return;
                StopPrefixWatch();
                EnsurePrefixWatch();
                QueuePrefixReload();
            });
        };
        watcher.EnableRaisingEvents = true;
        _prefixWatch = watcher;
        var yaml = new FileSystemWatcher(_project, PrefixColors.YamlName)
        {
            NotifyFilter = NotifyFilters.FileName | NotifyFilters.LastWrite | NotifyFilters.Size | NotifyFilters.CreationTime,
            IncludeSubdirectories = false,
        };
        yaml.Changed += (_, _) => SchedulePrefixReload();
        yaml.Created += (_, _) => SchedulePrefixReload();
        yaml.Deleted += (_, _) => SchedulePrefixReload();
        yaml.Renamed += (_, _) => SchedulePrefixReload();
        yaml.EnableRaisingEvents = true;
        _prefixYamlWatch = yaml;
    }

    void SchedulePrefixReload()
    {
        if (_disposed)
            return;
        _queue.TryEnqueue(QueuePrefixReload);
    }

    void QueuePrefixReload()
    {
        if (_disposed || string.IsNullOrEmpty(_project))
            return;
        _prefixReload.Stop();
        _prefixReload.Start();
    }

    void StopPrefixWatch()
    {
        _prefixWatchGen++;
        _prefixReload.Stop();
        _prefixReloadTries = 0;
        _prefixStamp = null;
        _prefixWatchDir = null;
        var watch = _prefixWatch;
        _prefixWatch = null;
        var yaml = _prefixYamlWatch;
        _prefixYamlWatch = null;
        if (watch != null)
        {
            watch.EnableRaisingEvents = false;
            watch.Dispose();
        }

        if (yaml == null)
            return;
        yaml.EnableRaisingEvents = false;
        yaml.Dispose();
    }

    void HandlePrefix(JsonElement root)
    {
        if (string.IsNullOrEmpty(_project))
        {
            Post(new { type = "failed", message = "フォルダを開いてください。" });
            return;
        }

        try
        {
            string? error;
            if (Text(root, "op") == "create")
                error = PrefixMap.CreateEmpty(_project);
            else
            {
                var set = !root.TryGetProperty("set", out var flag) || flag.ValueKind != JsonValueKind.False;
                error = PrefixColors.SetCell(_project, Text(root, "color"), Text(root, "note"), Text(root, "prefix"), Text(root, "suffix"), set);
            }

            if (error != null)
                Post(new { type = "failed", message = error });
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            Post(new { type = "failed", message = ex.Message });
        }

        PostPrefix();
    }

    void HandlePrefixColor(JsonElement root)
    {
        if (string.IsNullOrEmpty(_project))
        {
            Post(new { type = "failed", message = "フォルダを開いてください。" });
            return;
        }

        try
        {
            var op = Text(root, "op");
            string? error;
            if (op == "delete")
                error = PrefixColors.DeleteColor(_project, Text(root, "name"));
            else if (op == "add")
                error = PrefixColors.AddColor(_project, Text(root, "name"), PrefixRows(root));
            else
                error = "操作が違います。";
            if (error != null)
                Post(new { type = "failed", message = error });
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            Post(new { type = "failed", message = ex.Message });
        }

        PostPrefix();
    }

    static List<PrefixRow>? PrefixRows(JsonElement root)
    {
        if (!root.TryGetProperty("rows", out var rows) || rows.ValueKind != JsonValueKind.Array)
            return null;
        var list = new List<PrefixRow>();
        foreach (var item in rows.EnumerateArray())
        {
            if (item.ValueKind != JsonValueKind.Object)
                continue;
            if (item.TryGetProperty("set", out var flag) && flag.ValueKind == JsonValueKind.False)
                continue;
            var note = Text(item, "note");
            if (note == null)
                continue;
            list.Add(new PrefixRow(note, Text(item, "prefix") ?? "", Text(item, "suffix") ?? ""));
        }

        return list;
    }

    void OpenVoice(string folder)
    {
        _bank.Open(folder);
        _effects.SetFolder(folder);
        _ = PostBankAsync();
        PostEffects(wave: true);
    }

    void HandleBank(JsonElement root)
    {
        var error = _bank.Save(root, (int)Math.Round(Number(root, "generation")));
        if (error != null)
            Post(new { type = "failed", message = error });
    }

    async Task PickBankAsync(string? which)
    {
        if (_disposed)
            return;
        if (string.IsNullOrEmpty(_folder))
        {
            Post(new { type = "failed", message = "フォルダを開いてください。" });
            return;
        }

        var picker = new FileOpenPicker();
        InitializeWithWindow.Initialize(picker, WindowNative.GetWindowHandle(_window));
        picker.SuggestedStartLocation = PickerLocationId.PicturesLibrary;
        foreach (var ext in new[] { ".png", ".jpg", ".jpeg", ".bmp", ".gif", ".tif", ".tiff", ".webp", ".heic", ".ico" })
            picker.FileTypeFilter.Add(ext);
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

        if (file == null || _disposed || string.IsNullOrEmpty(_folder))
            return;
        var generation = _bank.Generation;
        string? error;
        try
        {
            error = which == "portrait"
                ? await _bank.SavePortraitAsync(file.Path)
                : await _bank.SaveIconAsync(file.Path);
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or InvalidDataException or ArgumentException)
        {
            error = ex.Message;
        }

        if (error != null)
            Post(new { type = "failed", message = error });
        else
            Post(new { type = "notice", message = which == "portrait" ? "立ち絵を設定しました。" : "100×100 の icon.bmp にしました。" });
        if (generation == _bank.Generation)
            await PostBankAsync();
    }

    async Task PostBankAsync()
    {
        var generation = _bank.Generation;
        object snapshot;
        try
        {
            snapshot = await _bank.SnapshotAsync();
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            Post(new { type = "failed", message = ex.Message });
            return;
        }

        if (!_disposed && generation == _bank.Generation)
            Post(snapshot);
    }

    void HandleEffects(JsonElement root)
    {
        switch (Text(root, "op"))
        {
            case "set":
                _effects.Set(root);
                break;
            case "preset":
                _effects.ApplyPreset(Text(root, "name"));
                PostEffects(wave: false);
                break;
            case "noise":
                _effects.SetNoise(Text(root, "file"), OptionalNumber(root, "start"), OptionalNumber(root, "end"));
                PostEffects(wave: true);
                break;
            case "apply":
                _ = ApplyEffectsAsync(!root.TryGetProperty("clear", out var clear) || clear.ValueKind != JsonValueKind.False);
                break;
            case "audition":
                _ = AuditionAsync(Text(root, "which"), Text(root, "file"));
                break;
            case "auditionStop":
                StopAudition();
                break;
        }
    }

    void StopAudition()
    {
        Interlocked.Increment(ref _auditionGen);
        _auditionWhich = "";
        _auditionFile = "";
        _audition.Stop();
        PostAudition("", "", false);
    }

    void PostAudition(string which, string file, bool playing) =>
        Post(new { type = "effectAudition", which, file, playing });

    async Task AuditionAsync(string? which, string? file)
    {
        var gen = Interlocked.Increment(ref _auditionGen);
        _audition.Stop();
        var after = which == "after";
        if (which is not ("before" or "after"))
        {
            PostAudition("", "", false);
            return;
        }

        if (string.IsNullOrEmpty(_folder))
        {
            Post(new { type = "failed", message = "フォルダを開いてください。" });
            PostAudition("", "", false);
            return;
        }

        if (_applying || _preparing)
        {
            Post(new { type = "failed", message = _preparing ? "準備が終わるまで待ってください。" : "エフェクトを適用しています。" });
            PostAudition("", "", false);
            return;
        }

        if (after && _effects.NeedsNoiseRange)
        {
            Post(new { type = "failed", message = "ノイズサプレッサーがオンです。原音から無音の範囲を選んでから、適用してください。" });
            PostAudition("", "", false);
            return;
        }

        var name = Path.GetFileName(file ?? "");
        var path = EffectSource.PathOf(_folder, name);
        if (path == null)
        {
            Post(new { type = "failed", message = "このファイルは存在しません。" });
            PostAudition("", "", false);
            return;
        }

        try
        {
            var bytes = await Task.Run(() => AuditionBytes(path, after));
            if (_disposed || gen != Volatile.Read(ref _auditionGen))
                return;
            _audition.Volume = 1;
            _audition.SetOutput(_outputId);
            var played = await _audition.PlayAsync(bytes, loop: false);
            if (_disposed || gen != Volatile.Read(ref _auditionGen))
                return;
            _auditionWhich = which;
            _auditionFile = name;
            PostAudition(which, name, played);
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or InvalidDataException)
        {
            if (_disposed || gen != Volatile.Read(ref _auditionGen))
                return;
            Post(new { type = "failed", message = ex.Message });
            PostAudition("", "", false);
        }
    }

    byte[] AuditionBytes(string path, bool after)
    {
        if (!after)
            return File.ReadAllBytes(path);
        var audio = WavAudio.Read(path);
        _effects.Chain.Render(audio.Samples, audio.Channels, audio.SampleRate);
        return PreviewWav.Encode(audio.Samples, audio.Channels, audio.SampleRate);
    }

    async Task ApplyEffectsAsync(bool clearAnalysis)
    {
        if (string.IsNullOrEmpty(_folder))
        {
            Post(new { type = "failed", message = "フォルダを開いてください。" });
            return;
        }

        if (_effects.NeedsNoiseRange)
        {
            Post(new { type = "failed", message = "ノイズサプレッサーがオンです。原音から無音の範囲を選んでから、適用してください。" });
            return;
        }

        if (_applying)
        {
            Post(new { type = "failed", message = "エフェクトを適用しています。" });
            return;
        }

        if (_preparing)
        {
            Post(new { type = "failed", message = "準備が終わるまで待ってください。" });
            return;
        }

        if (_oto.IsBusy)
        {
            Post(new { type = "failed", message = "解析が終わるまで待ってください。" });
            return;
        }

        var folder = _folder;
        StopAudition();
        _waves.Bump();
        _waveLoad = null;
        _applying = true;
        PostStatus("エフェクトを適用しています");
        try
        {
            await Task.Run(() => OriginalLibrary.Apply(folder, _effects.Chain, (name, index, count) =>
            {
                _queue.TryEnqueue(() =>
                {
                    if (!_disposed && _folder == folder)
                        PostStatus(name + "　" + index + " / " + count);
                });
            }));
            _waves.Bump();
            _waveLoad = null;
            if (_disposed || _folder != folder)
                return;
            if (clearAnalysis)
            {
                try
                {
                    FolderState.ClearCache(folder);
                }
                catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
                {
                }

                _oto.ClearSpans();
                PostOto();
            }

            PostStatus("");
        }
        catch (Exception ex)
        {
            _waves.Bump();
            _waveLoad = null;
            if (!_disposed && _folder == folder)
            {
                PostStatus("");
                Post(new { type = "failed", message = "適用できませんでした。" + ex.Message });
            }
        }
        finally
        {
            _applying = false;
        }
    }

    void WatchPanels(bool frq, bool oto)
    {
        var openFrq = frq && !_frqOpen;
        var openOto = oto && !_otoTable;
        _frqOpen = frq;
        _otoTable = oto;
        if (!frq)
        {
            lock (_frqGate)
                _frq.Clear();
        }
        else if (openFrq && !string.IsNullOrEmpty(_wavPath))
        {
            var path = _wavPath;
            var fileGen = _fileGen;
            _ = Task.Run(() =>
            {
                object? view = null;
                lock (_frqGate)
                {
                    if (!_frqOpen || fileGen != _fileGen)
                        return;
                    view = _frq.View(path);
                }

                if (!_disposed && fileGen == _fileGen && _frqOpen && view != null)
                    Post(view);
            });
        }

        if (!oto)
            _otoRows.Stop();
        else if (openOto)
            PostOtoRows();
    }

    string? CurrentWavName() => string.IsNullOrEmpty(_wavPath) ? null : Path.GetFileName(_wavPath);

    bool FileIsAnalyzing(string? name) =>
        !string.IsNullOrEmpty(name)
        && !string.IsNullOrEmpty(_analyzingName)
        && string.Equals(name, _analyzingName, StringComparison.OrdinalIgnoreCase);

    Task _rowEdits = Task.CompletedTask;
    readonly object _rowEditGate = new();

    // 数値、エイリアス、メモの確定はメッセージ処理を待たせない。書き戻しは 1 件ずつ。
    void EnqueueRowEdit(Func<bool> edit, string? file, int index)
    {
        lock (_rowEditGate)
        {
            _rowEdits = _rowEdits.ContinueWith(done =>
            {
                _ = done.Exception;
                if (_disposed)
                    return;
                try
                {
                    if (!edit())
                        return;
                    _queue.TryEnqueue(ArmOtoSave);
                    DeliverOtoView(Interlocked.Increment(ref _otoGen), CurrentWavName());
                    if (_otoTable && !string.IsNullOrEmpty(file) && index >= 0)
                        DeliverOtoRows(file, index);
                }
            catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or ObjectDisposedException)
            {
            }
        }, CancellationToken.None, TaskContinuationOptions.RunContinuationsAsynchronously, TaskScheduler.Default);
        }
    }

    void RunSheet(Func<OtoBridge.SheetPatch?> work, string fail)
    {
        lock (_rowEditGate)
        {
            _rowEdits = _rowEdits.ContinueWith(done =>
            {
                _ = done.Exception;
                if (_disposed)
                    return;
                try
                {
                    var patch = work();
                    if (patch == null)
                        Post(new { type = "failed", message = fail });
                    else
                    {
                        var rowGen = Interlocked.Increment(ref _otoRowGen);
                        Post(_oto.PackRows(CurrentWavName(), patch.Value, Volatile.Read(ref _otoGen), rowGen), otoRowGen: rowGen);
                        if (patch.Value.RefreshOpen)
                            DeliverOtoView(Interlocked.Increment(ref _otoGen), CurrentWavName());
                        _queue.TryEnqueue(ArmOtoSave);
                    }
                }
                catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or ObjectDisposedException)
                {
                    Post(new { type = "failed", message = fail });
                }

                Post(new { type = "sheet" });
            }, CancellationToken.None, TaskContinuationOptions.RunContinuationsAsynchronously, TaskScheduler.Default);
        }
    }

    void ArmOtoSave()
    {
        if (_disposed)
            return;
        _otoSave.Stop();
        _otoSave.Start();
        _otoRows.Stop();
    }

    void RememberRow(string? file, int index)
    {
        ArmOtoSave();
        PostOtoView();
        if (_otoTable && !string.IsNullOrEmpty(file) && index >= 0)
            PostOtoRows(file, index);
    }

    void PostOto()
    {
        _otoRows.Stop();
        PostOtoView();
        if (_otoTable)
            PostOtoRows();
    }

    void PostOtoView()
    {
        var generation = Interlocked.Increment(ref _otoGen);
        var name = CurrentWavName();
        _ = Task.Run(() => DeliverOtoView(generation, name));
    }

    void DeliverOtoView(int generation, string? name)
    {
        if (_disposed || generation != Volatile.Read(ref _otoGen))
            return;
        var payload = _oto.Snapshot(name, false, generation);
        Post(payload, otoGen: generation);
    }

    void PostOtoRows() => PostOtoRows(null, -1);

    void PostOtoRows(string? patchFile, int patchIndex)
    {
        if (_disposed || !_otoTable)
            return;
        var viewGeneration = Volatile.Read(ref _otoGen);
        var name = CurrentWavName();
        _ = Task.Run(() => DeliverOtoRows(patchFile, patchIndex, viewGeneration, name));
    }

    void DeliverOtoRows(string? patchFile, int patchIndex)
    {
        DeliverOtoRows(patchFile, patchIndex, Volatile.Read(ref _otoGen), CurrentWavName());
    }

    void DeliverOtoRows(string? patchFile, int patchIndex, int viewGeneration, string? name)
    {
        if (_disposed || !_otoTable)
            return;
        var posted = _oto.CaptureRows(name, viewGeneration, patchFile, patchIndex, asPatch =>
        {
            if (asPatch)
                return (Volatile.Read(ref _otoRowGen), Interlocked.Increment(ref _otoPatchGen));
            return (Interlocked.Increment(ref _otoRowGen), (int?)null);
        });
        if (posted == null || _disposed)
            return;
        Post(posted.Value.Payload, otoRowGen: posted.Value.RowGen, otoPatchGen: posted.Value.PatchGen);
    }

    void ScheduleOtoRows()
    {
        if (!_otoTable)
            return;
        _otoRows.Stop();
        _otoRows.Start();
    }

    async Task HandleUpdateAsync(string? op)
    {
        if (op is "file" or "folder")
        {
            string? path;
            try
            {
                path = await PickEngineAsync();
            }
            catch (Exception ex)
            {
                PostUpdate("failed", "更新できませんでした", ex.Message);
                return;
            }

            if (string.IsNullOrEmpty(path) || _disposed)
                return;
            await _update.InstallFromPackageAsync(path, PostUpdate, StopEngines);
        }
    }

    async Task<string?> PickEngineAsync()
    {
        var picker = new FileOpenPicker();
        InitializeWithWindow.Initialize(picker, WindowNative.GetWindowHandle(_window));
        picker.FileTypeFilter.Add(".zip");
        Windows.Storage.StorageFile? file;
        try
        {
            file = await picker.PickSingleFileAsync();
        }
        catch (Exception)
        {
            return null;
        }

        return file?.Path;
    }

    async Task InstallDroppedAsync(string path)
    {
        if (_disposed)
            return;
        if (path.EndsWith(".ote", StringComparison.OrdinalIgnoreCase))
        {
            _queue.TryEnqueue(() => _ = InstallPluginPathAsync(path));
            return;
        }

        await _update.InstallFromPackageAsync(path, PostUpdate, StopEngines);
    }

    void PostUpdate(string phase, string title, string body) =>
        Post(new { type = "update", phase, title, body });

    void PostEffects(bool wave)
    {
        if (wave)
            Post(_effects.NoiseWave());
        Post(_effects.Snapshot());
    }
}
