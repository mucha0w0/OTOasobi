using System.Text.Json;
using Otoasobi;

namespace Otoasobi.Host;

// スライダー、プリセット、oto.ini の材料。数値の計算は製品の OtoMarks と OtoExport。
sealed class OtoBridge
{
    const double DefaultOverlap = 50;
    const double DefaultVcConsonant = 100;
    const double DefaultVcBlank = 100;

    readonly List<WavFile> _files = [];
    readonly OtoSliderState _mono = new();
    readonly Dictionary<string, double> _overlap = [];
    readonly RenzokuSliderState _renzoku = new();
    readonly CvvcSliderState _cvvc = new();
    readonly List<OtoPreset> _presets = [];
    readonly List<CvvcPreset> _cvvcPresets = [];
    List<string> _otoOrder = [];
    List<string> _cvvcOrder = [];
    string? _folder;
    IniRow[]? _sentRows;
    (bool Exists, long Ticks, long Length, int Notes)? _sentStamp;
    int _dirtyRow = -1;
    bool _locked;
    string _mode = "mono";
    string _preset = OtoPreset.BuiltInName;
    string _rest = OtoPreset.BuiltInName;
    string _lead = OtoPreset.BuiltInName;
    string _cvvcName = CvvcPreset.BuiltInName;
    bool _aliasMonoWanted = true;
    bool _aliasRenzoku;
    bool _aliasCvvc;
    string _scope = "all";
    string _duplicates = "all";
    bool _prefixMap;
    bool _busy;
    readonly OtoAdjustBook _adjust = new();
    readonly object _gate = new();
    string? _loudPath;
    double[]? _loudness;

    public bool Busy => _busy;

    public bool SessionLocked => _locked;

    public bool Analyzed => _files.Count > 0;

    public bool IsBusy => _busy;

    public void Open(string folder)
    {
        lock (_gate)
            OpenUnlocked(folder);
    }

    void OpenUnlocked(string folder)
    {
        if (!string.IsNullOrEmpty(_folder) && !string.Equals(_folder, folder, StringComparison.OrdinalIgnoreCase))
            FlushSession();
        _folder = folder;
        _sentRows = null;
        _sentStamp = null;
        _dirtyRow = -1;
        _files.Clear();
        _loudPath = null;
        _loudness = null;
        ReloadLibraries();
        var session = OtoSaveStore.TryLoadSession(folder, out var keep);
        if (session != null)
        {
            _locked = false;
            Apply(session);
        }
        else if (!keep)
        {
            _locked = false;
            Apply(new OtoSaveFile());
        }
        else
        {
            _locked = true;
        }
    }

    public void FlushSession()
    {
        if (_locked || string.IsNullOrEmpty(_folder))
            return;
        try
        {
            OtoSaveStore.WriteSession(_folder, Capture(false));
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or ArgumentException)
        {
        }
    }

    public void SetBusy(bool busy) => _busy = busy;

    public void SetFiles(IReadOnlyList<WavFile> files)
    {
        lock (_gate)
        {
            _files.Clear();
            _files.AddRange(files);
        }
    }

    public void ClearSpans()
    {
        lock (_gate)
        {
            foreach (var file in _files)
                file.Spans.Clear();
        }
    }

    public void MergeFile(WavFile file)
    {
        lock (_gate)
        {
            var index = _files.FindIndex(item => string.Equals(item.Name, file.Name, StringComparison.OrdinalIgnoreCase));
            if (index < 0)
                _files.Add(file);
            else
                _files[index] = file;
        }
    }

    public object[] PreutterClears()
    {
        var map = new Dictionary<string, List<double[]>>(StringComparer.OrdinalIgnoreCase);
        foreach (var file in _files)
        {
            foreach (var mark in Marks(file.Name))
            {
                if (double.IsNaN(mark.Offset) || double.IsNaN(mark.Preutter) || mark.Preutter <= mark.Offset)
                    continue;
                if (!map.TryGetValue(file.Name, out var ranges))
                {
                    ranges = [];
                    map[file.Name] = ranges;
                }

                ranges.Add([mark.Offset, mark.Preutter]);
            }
        }

        return map.Select(pair => new { name = pair.Key, ranges = pair.Value }).ToArray();
    }

    public IReadOnlyList<WavFile> Files => _files;

    public bool SetSlider(string? group, string? key, double value)
    {
        lock (_gate)
            return SetSliderUnlocked(group, key, value);
    }

    bool SetSliderUnlocked(string? group, string? key, double value)
    {
        if (string.IsNullOrEmpty(group) || string.IsNullOrEmpty(key))
            return false;
        switch (group)
        {
            case "mono":
                if (key == "offset")
                    _mono.Offset = Seconds(value, -0.1, 0.1, 0);
                else if (key == "consonant")
                    _mono.Consonant = Seconds(value, 0, 0.2, 0.2);
                else if (key == "blank")
                    _mono.Blank = Seconds(value, -0.1, 0.1, 0);
                else
                    return false;
                return true;
            case "monoOverlap":
                if (!Known(key))
                    return false;
                _overlap[key] = ConsonantOverlap.Stored(value);
                return true;
            case "renzoku":
                if (key == "offset")
                    _renzoku.Offset = Seconds(value, -0.1, 0.1, 0);
                else if (key == "consonant")
                    _renzoku.Consonant = Seconds(value, 0, 0.2, 0.2);
                else if (key == "blank")
                    _renzoku.Blank = Seconds(value, -0.1, 0.1, 0);
                else if (key == "overlap")
                    _renzoku.Overlap = CvvcPresetStore.Percent(value, DefaultOverlap);
                else
                    return false;
                return true;
            case "cvvc":
                if (key == "consonant")
                    _cvvc.Consonant = Seconds(value, 0, 0.2, 0.2);
                else if (key == "blank")
                    _cvvc.Blank = Seconds(value, -0.1, 0.1, 0);
                else if (key == "vcOffset")
                    _cvvc.VcOffset = Seconds(value, -0.1, 0.1, 0);
                else if (key == "vcOverlap")
                    _cvvc.VcOverlap = CvvcPresetStore.Percent(value, DefaultOverlap);
                else
                    return false;
                return true;
            case "cvvcOverlap":
                return PutPercent(_cvvc.Overlap, key, value, DefaultOverlap);
            case "vcConsonant":
                return PutPercent(_cvvc.VcConsonant, key, value, DefaultVcConsonant);
            case "vcBlank":
                return PutPercent(_cvvc.VcBlank, key, value, DefaultVcBlank);
            default:
                return false;
        }
    }

    public void SetMode(string? mode)
    {
        _mode = mode switch
        {
            "renzoku" => "renzoku",
            "cvvc" => "cvvc",
            _ => "mono",
        };
    }

    public void SelectPreset(string? target, string? name)
    {
        if (target == "cvvc")
        {
            var preset = FindCvvc(name);
            _cvvcName = preset.Name;
            ApplyCvvc(preset);
            return;
        }

        var oto = FindOto(name);
        if (target == "rest")
        {
            _rest = oto.Name;
            _lead = oto.Name;
        }
        else if (target == "lead")
        {
            _lead = oto.Name;
            _rest = oto.Name;
        }
        else
        {
            _preset = oto.Name;
            ApplyMono(oto);
        }
    }

    public string? SavePreset(string? which, string? raw)
    {
        try
        {
            if (which == "cvvc")
                return SaveCvvc(raw);
            var error = PresetUi.BasicNameError(raw ?? "");
            if (error != null)
                return error;
            var name = (raw ?? "").Trim();
            var existing = _presets.FirstOrDefault(preset => preset.Name == name);
            if (existing == null)
            {
                existing = new OtoPreset { Name = name };
                _presets.Add(existing);
            }

            CopyMono(existing);
            _preset = name;
            OtoPresetStore.Save(_presets);
            return null;
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or ArgumentException)
        {
            return ex.Message;
        }
    }

    public void SetAlias(string? which, bool on)
    {
        if (which == "renzoku")
            _aliasRenzoku = on;
        else if (which == "cvvc")
            _aliasCvvc = on;
        else if (!_aliasRenzoku && !_aliasCvvc)
            _aliasMonoWanted = on;
    }

    public void SetScope(string? scope)
    {
        if (!HasIni)
        {
            _scope = "all";
            return;
        }

        _scope = scope switch
        {
            "missing" => "missing",
            "overlap" => "overlap",
            _ => "all",
        };
    }

    public void SetDuplicates(string? duplicates)
    {
        _duplicates = duplicates == "first" ? "first" : "all";
    }

    public void SetPrefixMap(bool on)
    {
        _prefixMap = on;
    }

    public List<string> AliasModes()
    {
        var modes = new List<string>();
        if (_aliasMonoWanted && !_aliasRenzoku && !_aliasCvvc)
            modes.Add("mono");
        if (_aliasRenzoku)
            modes.Add("renzoku");
        if (_aliasCvvc)
            modes.Add("cvvc");
        return modes;
    }

    public string ScopeForWrite() => HasIni ? _scope : "all";

    public string DuplicatesForWrite() => _duplicates == "first" ? "first" : "all";

    public bool PrefixMapForWrite() => _prefixMap;

    public OtoExport ExportFor(string mode)
    {
        if (mode == "cvvc")
            return CvvcExport();
        if (mode == "renzoku")
            return RenzokuExport();
        return MonoExport();
    }

    public string? SaveNamed(string? raw, bool replace)
    {
        if (string.IsNullOrEmpty(_folder))
            return "フォルダを開いてください。";
        var error = OtoSaveStore.NameError(raw ?? "");
        if (error != null)
            return error;
        var name = (raw ?? "").Trim();
        var path = OtoSaveStore.FilePathFor(_folder, name);
        if (!replace && File.Exists(path))
            return "exists";
        try
        {
            var file = Capture(true);
            file.Name = name;
            OtoSaveStore.WriteNamed(_folder, file);
            FlushSession();
            return null;
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or ArgumentException)
        {
            return ex.Message;
        }
    }

    public string? LoadNamed(string? name)
    {
        if (string.IsNullOrEmpty(_folder))
            return "フォルダを開いてください。";
        var error = OtoSaveStore.NameError(name ?? "");
        if (error != null)
            return error;
        try
        {
            Apply(OtoSaveStore.Read(OtoSaveStore.FilePathFor(_folder, (name ?? "").Trim())));
            FlushSession();
            return null;
        }
        catch (InvalidDataException ex)
        {
            return ex.Message;
        }
        catch (JsonException)
        {
            return "ファイルの内容を読めませんでした。";
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or ArgumentException)
        {
            return ex.Message;
        }
    }

    public object Snapshot(string? fileName, bool includeRows, int generation, int rowGeneration = 0, bool includeViewFields = true)
    {
        lock (_gate)
            return View(fileName, includeRows ? Views(BuildRows()) : null, false, generation, rowGeneration, includeViewFields);
    }

    public readonly record struct RowDelivery(object Payload, int RowGen, int? PatchGen);

    // 更新印が前回と同じときは null。印が変わっても行が同じなら送らない。1 行だけ変わって、すでに全行を送っていればその行だけ。
    public RowDelivery? CaptureRows(string? fileName, int viewGeneration, string? patchFile, int patchIndex, Func<bool, (int RowGen, int? PatchGen)> stamp)
    {
        lock (_gate)
        {
            var before = RowStamp();
            if (TryDirtyPatch(fileName, viewGeneration, patchFile, patchIndex, before, stamp, out var patched))
                return patched;
            if (_sentRows != null && _sentStamp == before)
                return null;
            _dirtyRow = -1;
            var rows = BuildRows();
            var after = RowStamp();
            var stable = before == after;
            var at = string.IsNullOrEmpty(patchFile) ? -1 : FindRow(rows, patchFile, patchIndex);
            var asPatch = at >= 0 && _sentRows != null;
            if (SameRows(_sentRows, rows))
            {
                if (stable)
                    _sentStamp = before;
                return null;
            }

            var (rowGen, patchGen) = stamp(asPatch);
            _sentRows = rows;
            _sentStamp = stable ? after : null;
            var views = asPatch ? new[] { rows[at].View() } : Views(rows);
            return new RowDelivery(View(fileName, views, asPatch, viewGeneration, rowGen, false), rowGen, patchGen);
        }
    }

    // 確定で差し替えた 1 行は、全行を読み直さずにその行だけ送る。
    bool TryDirtyPatch(string? fileName, int viewGeneration, string? patchFile, int patchIndex, (bool Exists, long Ticks, long Length, int Notes) before, Func<bool, (int RowGen, int? PatchGen)> stamp, out RowDelivery? delivery)
    {
        delivery = null;
        if (_sentRows == null || _dirtyRow < 0 || _dirtyRow >= _sentRows.Length)
            return false;
        if (string.IsNullOrEmpty(patchFile) || patchIndex < 0)
            return false;
        var row = _sentRows[_dirtyRow];
        if (row.Index != patchIndex || !row.File.Equals(patchFile, StringComparison.OrdinalIgnoreCase))
            return false;
        _dirtyRow = -1;
        _sentStamp = before;
        var (rowGen, patchGen) = stamp(true);
        delivery = new RowDelivery(View(fileName, [row.View()], true, viewGeneration, rowGen, false), rowGen, patchGen);
        return true;
    }

    (bool Exists, long Ticks, long Length, int Notes) RowStamp()
    {
        var file = OtoIniFile.Probe(_folder);
        return (file.Exists, file.Ticks, file.Length, _adjust.Revision);
    }

    object View(string? fileName, object[]? rows, bool rowPatch, int generation, int rowGeneration, bool includeViewFields, string? splice = null, int spliceAt = -1) => new
    {
            type = "oto",
            generation,
            rowGeneration,
            mode = _mode,
            busy = _busy,
            analyzed = _files.Count > 0,
            hasIni = HasIni,
            scope = HasIni ? _scope : "all",
            duplicates = _duplicates == "first" ? "first" : "all",
            prefixMap = _prefixMap,
            aliasMono = _aliasRenzoku || _aliasCvvc || _aliasMonoWanted,
            aliasMonoLocked = _aliasRenzoku || _aliasCvvc,
            aliasRenzoku = _aliasRenzoku,
            aliasCvvc = _aliasCvvc,
            presets = NamedCatalog.Arrange(_otoOrder, _presets.Select(preset => preset.Name), [OtoPreset.BuiltInName], keepFactory: false).Select(preset => preset.Name).ToArray(),
            cvvcPresets = NamedCatalog.Arrange(_cvvcOrder, _cvvcPresets.Select(preset => preset.Name), [CvvcPreset.BuiltInName], keepFactory: false).Select(preset => preset.Name).ToArray(),
            saves = Saves(),
            standalonePreset = _preset,
            standaloneDirty = MonoDirty(),
            restPreset = _rest,
            leadPreset = _lead,
            cvvcPreset = _cvvcName,
            cvvcDirty = CvvcDirty(),
            offset = _mono.Offset,
            consonant = _mono.Consonant,
            blank = _mono.Blank,
            overlap = Shown(_overlap, DefaultOverlap),
            renzokuOffset = _renzoku.Offset,
            renzokuConsonant = _renzoku.Consonant,
            renzokuBlank = _renzoku.Blank,
            renzokuOverlap = _renzoku.Overlap,
            cvvcConsonant = _cvvc.Consonant,
            cvvcBlank = _cvvc.Blank,
            cvvcOverlap = Shown(_cvvc.Overlap, DefaultOverlap),
            vcOffset = _cvvc.VcOffset,
            vcOverlap = _cvvc.VcOverlap,
            vcConsonant = Shown(_cvvc.VcConsonant, DefaultVcConsonant),
            vcBlank = Shown(_cvvc.VcBlank, DefaultVcBlank),
            kinds = ConsonantOverlap.Kinds.Select(kind => new { group = kind.Group, key = kind.Key, caption = kind.Caption }).ToArray(),
            fromIni = includeViewFields,
            spans = includeViewFields ? SpansOf(fileName) : null,
            marks = includeViewFields ? FileMarks(fileName) : null,
            rowPatch,
            splice,
            spliceAt,
            rows,
    };

    public object PackRows(string? fileName, SheetPatch patch, int generation, int rowGeneration) =>
        View(fileName, patch.Rows, patch.RowPatch, generation, rowGeneration, false, patch.Splice, patch.SpliceAt);

    public readonly record struct CellEdit(
        string File,
        int Index,
        string Alias,
        bool HasFields,
        double Offset,
        double Overlap,
        double Preutter,
        double Consonant,
        double Blank,
        string? Rename,
        bool HasComment,
        string? Comment);

    public readonly record struct SheetPatch(object[] Rows, bool RowPatch, string? Splice, int SpliceAt, bool RefreshOpen);

    public List<OtoAdjustedEntry> Adjustments(string mode) =>
        _adjust.For(mode).Select(entry => entry.Copy()).ToList();

    public bool TunePoint(string? fileName, int index, int point, double time)
    {
        if (!HasIni || string.IsNullOrEmpty(fileName) || point < 0 || point >= OtoTune.PointCount)
            return false;
        var marks = IniMarks(fileName);
        if (index < 0 || index >= marks.Count)
            return false;
        var basis = marks[index];
        var duration = DurationOf(fileName);
        var current = basis;
        var stack = new bool[OtoTune.PointCount];
        stack[point] = true;
        var next = new double?[OtoTune.PointCount];
        next[point] = OtoTune.ClampGroup(current, stack, time, duration);
        var placed = OtoTune.Apply(basis, next, duration);
        return OtoIniFile.TryPatchLine(_folder, fileName, index, placed, basis.Alias);
    }

    public bool MoveSpans(string? fileName, IReadOnlyList<(double Start, double End)> times)
    {
        var file = FindFile(fileName);
        if (file == null || times.Count == 0 || times.Count != file.Spans.Count)
            return false;
        var duration = Math.Max(file.Duration, 0);
        foreach (var span in file.Spans)
            duration = Math.Max(duration, span.End);
        foreach (var (start, end) in times)
        {
            if (!double.IsFinite(start) || !double.IsFinite(end))
                return false;
            if (start < -1e-4 || end > duration + 1e-4 || end - start < 1e-6)
                return false;
        }

        for (var i = 0; i < times.Count; i++)
        {
            file.Spans[i].Start = times[i].Start;
            file.Spans[i].End = times[i].End;
        }

        return true;
    }

    public bool TuneFields(string? fileName, int index, string? alias, double offset, double overlap, double preutter, double consonant, double blank, string? mode = null)
    {
        lock (_gate)
        {
            if (!LineBasis(fileName, index, alias, out var mark, out var at))
                return false;
            var placed = OtoIni.FromFields(mark, offset, overlap, preutter, consonant, blank);
            if (!OtoIniFile.TryPatchLine(_folder, fileName!, index, placed, mark.Alias))
                return false;
            if (at >= 0 && _sentRows != null)
                StoreSent(at, _sentRows[at] with
                {
                    Offset = placed.Offset,
                    Overlap = placed.Overlap,
                    Preutter = placed.Preutter,
                    Consonant = placed.Consonant,
                    Blank = placed.Blank,
                });
            return true;
        }
    }

    public bool TuneAlias(string? fileName, int index, string? alias, string? name, string? mode = null)
    {
        lock (_gate)
        {
            if (!LineBasis(fileName, index, alias, out var mark, out var at))
                return false;
            var cleaned = OtoIni.CleanAlias(name);
            if (cleaned == null)
                return false;
            if (string.Equals(cleaned, mark.Alias, StringComparison.Ordinal))
                return true;
            var note = Match(_adjust.For("ini"), fileName!, index, mark.Alias);
            if (note != null)
            {
                note.Alias = cleaned;
                _adjust.Touch();
            }
            if (!OtoIniFile.TryPatchLine(_folder, fileName!, index, mark, mark.Alias, cleaned))
                return false;
            if (at >= 0 && _sentRows != null)
                StoreSent(at, _sentRows[at] with { Alias = cleaned });
            return true;
        }
    }

    public bool TuneComment(string? fileName, int index, string? alias, string? comment, string? mode = null)
    {
        lock (_gate)
        {
            if (!LineBasis(fileName, index, alias, out _, out var at))
                return false;
            var cleaned = OtoIni.CleanComment(comment);
            _adjust.RememberComment("ini", fileName!, index, alias ?? "", cleaned);
            if (at >= 0 && _sentRows != null)
                StoreSent(at, _sentRows[at] with { Comment = cleaned ?? "" });
            return true;
        }
    }

    public SheetPatch? InsertIniRow(string? fileName, int index, string? anchor, bool after, string? alias, double offset, double overlap, double preutter, double consonant, double blank, string? comment, string? openFile)
    {
        lock (_gate)
        {
            if (string.IsNullOrEmpty(_folder) || string.IsNullOrEmpty(fileName) || !HasIni || index < 0)
                return null;
            var cleaned = OtoIni.CleanAlias(alias);
            if (cleaned == null)
                return null;
            var marks = OtoIniFile.MarksForFile(_folder, fileName);
            if (index >= marks.Count)
                return null;
            _ = anchor;
            var placed = OtoIni.FromFields(marks[index], offset, overlap, preutter, consonant, blank);
            if (!OtoIniFile.TryInsertLine(_folder, fileName, index, after, null, cleaned, placed))
                return null;
            var newIndex = after ? index + 1 : index;
            _adjust.NudgeTableComments(fileName, newIndex, 1);
            var note = OtoIni.CleanComment(comment);
            if (note != null)
                _adjust.RememberComment("ini", fileName, newIndex, cleaned, note);
            var row = new IniRow(fileName, newIndex, cleaned, note ?? "", placed.Offset, placed.Overlap, placed.Preutter, placed.Consonant, placed.Blank);
            var visual = SpliceInserted(fileName, index, after, row);
            _sentStamp = RowStamp();
            _dirtyRow = -1;
            return new SheetPatch([row.View()], false, "insert", visual, SameOpen(fileName, openFile));
        }
    }

    public SheetPatch? DeleteIniRows(IReadOnlyList<OtoIniFile.LineRef> rows, string? openFile)
    {
        lock (_gate)
        {
            if (string.IsNullOrEmpty(_folder) || rows.Count == 0 || !HasIni)
                return null;
            if (!OtoIniFile.TryDeleteLines(_folder, rows))
                return null;
            foreach (var row in rows.OrderByDescending(row => row.Index))
                _adjust.NudgeTableComments(row.File, row.Index, -1);
            var views = new object[rows.Count];
            for (var i = 0; i < rows.Count; i++)
                views[i] = new IniRow(rows[i].File, rows[i].Index, rows[i].Alias, "", 0, 0, 0, 0, 0).View();
            _sentRows = _sentRows == null ? BuildRows() : DropSent(_sentRows, rows);
            _sentStamp = RowStamp();
            _dirtyRow = -1;
            var refresh = false;
            foreach (var row in rows)
                refresh |= SameOpen(row.File, openFile);
            return new SheetPatch(views, false, "delete", -1, refresh);
        }
    }

    public SheetPatch? ApplyCells(IReadOnlyList<CellEdit> edits, string? openFile)
    {
        lock (_gate)
        {
            if (string.IsNullOrEmpty(_folder) || edits.Count == 0 || !HasIni)
                return null;
            var patches = new List<OtoIniFile.LinePatch>();
            var comments = new List<(string File, int Index, string Alias, string? Comment)>();
            var changed = new List<IniRow>();
            var refresh = false;
            var sent = _sentRows != null && _sentStamp == RowStamp() ? _sentRows : null;
            var place = new Dictionary<string, int>(sent?.Length ?? 0);
            if (sent != null)
            {
                for (var i = 0; i < sent.Length; i++)
                    place[IndexKey(sent[i].File, sent[i].Index)] = i;
            }

            var fileMarks = new Dictionary<string, List<OtoMark>>(StringComparer.OrdinalIgnoreCase);
            foreach (var edit in edits)
            {
                OtoMark mark;
                var kept = "";
                if (sent != null && place.TryGetValue(IndexKey(edit.File, edit.Index), out var at))
                {
                    var row = sent[at];
                    if (!AliasMatches(row.Alias, edit.Alias))
                        continue;
                    mark = row.ToMark();
                    kept = row.Comment;
                }
                else
                {
                    if (!fileMarks.TryGetValue(edit.File, out var marks))
                    {
                        marks = OtoIniFile.MarksForFile(_folder!, edit.File);
                        fileMarks[edit.File] = marks;
                    }

                    if (edit.Index < 0 || edit.Index >= marks.Count || !AliasMatches(marks[edit.Index].Alias, edit.Alias))
                        continue;
                    mark = marks[edit.Index];
                }
                var placed = edit.HasFields
                    ? OtoIni.FromFields(mark, edit.Offset, edit.Overlap, edit.Preutter, edit.Consonant, edit.Blank)
                    : mark;
                string? rename = null;
                if (edit.Rename != null)
                {
                    rename = OtoIni.CleanAlias(edit.Rename);
                    if (rename == null || string.Equals(rename, mark.Alias, StringComparison.Ordinal))
                        rename = null;
                }

                if (edit.HasFields || rename != null)
                    patches.Add(new OtoIniFile.LinePatch(edit.File, edit.Index, mark.Alias, placed, rename));
                var finalAlias = rename ?? mark.Alias;
                var keptComment = edit.HasComment ? edit.Comment : string.IsNullOrEmpty(kept) ? null : kept;
                if (edit.HasComment || rename != null)
                    comments.Add((edit.File, edit.Index, finalAlias, keptComment));
                var comment = edit.HasComment ? OtoIni.CleanComment(edit.Comment) ?? "" : keptComment ?? "";
                changed.Add(new IniRow(edit.File, edit.Index, finalAlias, comment, placed.Offset, placed.Overlap, placed.Preutter, placed.Consonant, placed.Blank));
                refresh |= SameOpen(edit.File, openFile);
            }

            if (changed.Count == 0)
                return null;
            if (patches.Count > 0 && !OtoIniFile.TryPatchLines(_folder, patches))
                return null;
            if (comments.Count > 0)
                _adjust.SetComments(comments);
            StoreChanged(changed);
            var views = new object[changed.Count];
            for (var i = 0; i < changed.Count; i++)
                views[i] = changed[i].View();
            return new SheetPatch(views, true, null, -1, refresh);
        }
    }

    void StoreChanged(List<IniRow> changed)
    {
        if (_sentRows == null)
        {
            _sentRows = BuildRows();
            _sentStamp = RowStamp();
            _dirtyRow = -1;
            return;
        }

        var copy = (IniRow[])_sentRows.Clone();
        var at = new Dictionary<string, int>(copy.Length);
        for (var i = 0; i < copy.Length; i++)
            at[NoteKey(copy[i].File, copy[i].Index, copy[i].Alias)] = i;
        foreach (var row in changed)
        {
            if (!at.TryGetValue(NoteKey(row.File, row.Index, row.Alias), out var index))
            {
                index = -1;
                for (var i = 0; i < copy.Length; i++)
                {
                    if (copy[i].Index == row.Index && copy[i].File.Equals(row.File, StringComparison.OrdinalIgnoreCase))
                    {
                        index = i;
                        break;
                    }
                }
            }

            if (index >= 0 && index < copy.Length)
                copy[index] = row;
        }

        _sentRows = copy;
        _sentStamp = RowStamp();
        _dirtyRow = -1;
    }

    void ForgetSent()
    {
        _sentRows = null;
        _sentStamp = null;
        _dirtyRow = -1;
    }

    void StoreSent(int at, IniRow row)
    {
        if (_sentRows == null || at < 0 || at >= _sentRows.Length)
            return;
        var copy = (IniRow[])_sentRows.Clone();
        copy[at] = row;
        _sentRows = copy;
        _sentStamp = RowStamp();
        _dirtyRow = at;
    }

    bool IniLine(string? fileName, int index, string? alias, out OtoMark mark)
    {
        mark = default;
        if (string.IsNullOrEmpty(_folder) || string.IsNullOrEmpty(fileName) || !HasIni)
            return false;
        var marks = OtoIniFile.MarksForFile(_folder, fileName);
        if (index < 0 || index >= marks.Count)
            return false;
        mark = marks[index];
        return AliasMatches(mark.Alias, alias);
    }

    // 表に送った行が今の印と一致するときだけ、その行を根拠にする。
    bool LineBasis(string? fileName, int index, string? alias, out OtoMark mark, out int at)
    {
        mark = default;
        at = -1;
        if (string.IsNullOrEmpty(_folder) || string.IsNullOrEmpty(fileName) || !HasIni)
            return false;
        if (_sentRows != null && _sentStamp == RowStamp())
        {
            at = FindRow(_sentRows, fileName, index);
            if (at < 0)
                return false;
            mark = _sentRows[at].ToMark();
            return AliasMatches(mark.Alias, alias);
        }

        return IniLine(fileName, index, alias, out mark);
    }

    static bool AliasMatches(string stored, string? alias)
    {
        var left = stored.Replace("*", "").Trim();
        var right = (alias ?? "").Replace("*", "").Trim();
        return left.Equals(right, StringComparison.Ordinal);
    }

    bool StorePlaced(WavFile file, int index, OtoMark auto, OtoMark placed, string mode)
    {
        var stored = new OtoAdjustedEntry
        {
            File = file.Name,
            Index = index,
            Alias = auto.Alias,
        };
        for (var point = 0; point < OtoTune.PointCount; point++)
        {
            var at = OtoTune.RoundSeconds(placed.At(point));
            stored.SetPoint(point, Math.Abs(at - auto.At(point)) <= OtoTune.MagnetSeconds ? null : at);
        }

        _adjust.Remember(mode, stored);
        return true;
    }

    readonly record struct IniRow(
        string File,
        int Index,
        string Alias,
        string Comment,
        double Offset,
        double Overlap,
        double Preutter,
        double Consonant,
        double Blank)
    {
        public OtoMark ToMark() => new(Alias, Offset, Overlap, Preutter, Consonant, Blank);

        public object View() => new
        {
            file = File,
            index = Index,
            mode = "ini",
            alias = Alias,
            autoAlias = Alias,
            name = "",
            comment = Comment,
            tuned = new bool[OtoTune.PointCount],
            offset = Offset,
            overlap = Overlap,
            preutter = Preutter,
            consonant = Consonant,
            blank = Blank,
        };
    }

    static object[] Views(IniRow[] rows)
    {
        var views = new object[rows.Length];
        for (var i = 0; i < rows.Length; i++)
            views[i] = rows[i].View();
        return views;
    }

    static bool SameRows(IniRow[]? left, IniRow[] right)
    {
        if (left == null || left.Length != right.Length)
            return false;
        for (var i = 0; i < left.Length; i++)
        {
            if (left[i] != right[i])
                return false;
        }

        return true;
    }

    static int FindRow(IniRow[] rows, string file, int index)
    {
        for (var i = 0; i < rows.Length; i++)
        {
            if (rows[i].Index == index && rows[i].File.Equals(file, StringComparison.OrdinalIgnoreCase))
                return i;
        }

        return -1;
    }

    static string NoteKey(string file, int index, string alias) =>
        file.ToUpperInvariant() + "\n" + index.ToString(System.Globalization.CultureInfo.InvariantCulture) + "\n" + alias;

    static string IndexKey(string file, int index) =>
        file.ToUpperInvariant() + "\n" + index.ToString(System.Globalization.CultureInfo.InvariantCulture);

    static bool SameOpen(string file, string? open) =>
        !string.IsNullOrEmpty(open) && file.Equals(open, StringComparison.OrdinalIgnoreCase);

    int SpliceInserted(string file, int index, bool after, IniRow row)
    {
        if (_sentRows == null)
        {
            _sentRows = BuildRows();
            return FindRow(_sentRows, file, row.Index);
        }

        var list = _sentRows.ToList();
        var visual = list.Count;
        for (var i = 0; i < list.Count; i++)
        {
            if (!list[i].File.Equals(file, StringComparison.OrdinalIgnoreCase) || list[i].Index != index)
                continue;
            visual = after ? i + 1 : i;
            break;
        }

        for (var i = 0; i < list.Count; i++)
        {
            if (list[i].File.Equals(file, StringComparison.OrdinalIgnoreCase) && list[i].Index >= row.Index)
                list[i] = list[i] with { Index = list[i].Index + 1 };
        }

        if (visual > list.Count)
            visual = list.Count;
        list.Insert(visual, row);
        _sentRows = list.ToArray();
        return visual;
    }

    static IniRow[] DropSent(IniRow[] rows, IReadOnlyList<OtoIniFile.LineRef> removed)
    {
        var drop = new HashSet<string>(removed.Count);
        foreach (var item in removed)
            drop.Add(item.File.ToUpperInvariant() + "\n" + item.Index.ToString(System.Globalization.CultureInfo.InvariantCulture));
        var list = new List<IniRow>(rows.Length);
        foreach (var row in rows)
        {
            var key = row.File.ToUpperInvariant() + "\n" + row.Index.ToString(System.Globalization.CultureInfo.InvariantCulture);
            if (!drop.Contains(key))
                list.Add(row);
        }

        var counts = new Dictionary<string, int>(StringComparer.OrdinalIgnoreCase);
        for (var i = 0; i < list.Count; i++)
        {
            var index = counts.GetValueOrDefault(list[i].File);
            counts[list[i].File] = index + 1;
            if (list[i].Index != index)
                list[i] = list[i] with { Index = index };
        }

        return list.ToArray();
    }

    IniRow[] BuildRows()
    {
        if (string.IsNullOrEmpty(_folder) || !HasIni)
            return [];
        var counts = new Dictionary<string, int>(StringComparer.OrdinalIgnoreCase);
        var notes = _adjust.For("ini");
        var lookup = new Dictionary<string, OtoAdjustedEntry>(notes.Count);
        foreach (var entry in notes)
        {
            var key = NoteKey(entry.File, entry.Index, entry.Alias);
            if (!lookup.ContainsKey(key))
                lookup[key] = entry;
        }

        var rows = new List<IniRow>();
        foreach (var line in OtoIniFile.ReadLines(_folder))
        {
            if (!OtoIniFile.TryParseLine(line, out var wav, out var alias, out var mark))
                continue;
            var index = counts.GetValueOrDefault(wav);
            counts[wav] = index + 1;
            lookup.TryGetValue(NoteKey(wav, index, alias), out var note);
            rows.Add(new IniRow(wav, index, alias, note?.Comment ?? "", mark.Offset, mark.Overlap, mark.Preutter, mark.Consonant, mark.Blank));
        }

        return rows.ToArray();
    }

    string Which(string? mode) => mode is "mono" or "renzoku" or "cvvc" ? mode : _mode;

    object[] FileMarks(string? fileName)
    {
        if (!HasIni)
            return [];
        var marks = IniMarks(fileName);
        var views = new object[marks.Count];
        for (var i = 0; i < marks.Count; i++)
            views[i] = ShownIni(fileName!, i, marks[i]).View;
        return views;
    }

    WavFile? FindFile(string? fileName) =>
        string.IsNullOrEmpty(fileName)
            ? null
            : _files.FirstOrDefault(item => string.Equals(item.Name, fileName, StringComparison.OrdinalIgnoreCase));

    // 表へ送った行が今の印と一致するあいだは、そこからその WAV の行を出す。
    List<OtoMark> IniMarks(string? fileName)
    {
        if (string.IsNullOrEmpty(_folder) || string.IsNullOrEmpty(fileName))
            return [];
        lock (_gate)
        {
            if (_sentRows != null && _sentStamp == RowStamp())
            {
                var marks = new List<OtoMark>();
                foreach (var row in _sentRows)
                {
                    if (row.File.Equals(fileName, StringComparison.OrdinalIgnoreCase))
                        marks.Add(row.ToMark());
                }

                return marks;
            }
        }

        return OtoIniFile.MarksForFile(_folder, fileName);
    }

    double DurationOf(string fileName)
    {
        var known = FindFile(fileName)?.Duration ?? 0;
        if (known > 0 || string.IsNullOrEmpty(_folder) || fileName.IndexOfAny(Path.GetInvalidFileNameChars()) >= 0)
            return Math.Max(known, 0);
        return WavAudio.TryDuration(Path.Combine(_folder, fileName)) ?? 0;
    }

    ShownRow ShownIni(string fileName, int index, OtoMark mark) => new(
        fileName,
        index,
        mark.Alias,
        null,
        new
        {
            file = fileName,
            index,
            alias = mark.Alias,
            autoAlias = mark.Alias,
            name = "",
            comment = "",
            tuned = new bool[OtoTune.PointCount],
            offset = mark.Offset,
            overlap = mark.Overlap,
            preutter = mark.Preutter,
            consonant = mark.Consonant,
            blank = mark.Blank,
        });

    static OtoAdjustedEntry? Match(List<OtoAdjustedEntry> list, string file, int index, string alias)
    {
        foreach (var entry in list)
        {
            if (entry.Index == index && entry.File.Equals(file, StringComparison.OrdinalIgnoreCase) && entry.Alias == alias)
                return entry;
        }

        return null;
    }

    sealed record ShownRow(string File, int Index, string AutoAlias, string? Name, object View);

    object[] SpansOf(string? fileName)
    {
        var file = string.IsNullOrEmpty(fileName)
            ? null
            : _files.FirstOrDefault(item => string.Equals(item.Name, fileName, StringComparison.OrdinalIgnoreCase));
        if (file == null)
            return [];
        return file.Spans.Select(span => new { start = span.Start, end = span.End, label = span.Label, token = span.Token }).ToArray();
    }

    public bool HasIni => OtoIniFile.Exists(_folder);

    void ReloadLibraries()
    {
        _presets.Clear();
        _presets.AddRange(OtoPresetStore.Load());
        _otoOrder = OtoPresetStore.Catalog().Select(preset => preset.Name).ToList();
        _cvvcPresets.Clear();
        _cvvcPresets.AddRange(CvvcPresetStore.Load());
        _cvvcOrder = CvvcPresetStore.Catalog().Select(preset => preset.Name).ToList();
    }

    public string? EditPresets(string? which, string? op, string? name, string? to)
    {
        lock (_gate)
        {
            var error = which switch
            {
                "oto" => EditOtoPresets(op, name, to),
                "cvvc" => EditCvvcPresets(op, name, to),
                _ => "プリセットがありません。",
            };
            if (error != null)
                return error;
            RetargetPreset(which, op, name, to);
            ReloadLibraries();
            return null;
        }
    }

    static string? EditOtoPresets(string? op, string? name, string? to) => op switch
    {
        "rename" => OtoPresetStore.Commit((stored, order) =>
        {
            KeepFactory(stored, order, name, OtoPreset.BuiltInName, OtoPresetStore.Factory);
            return NamedCatalog.TryRename(stored, order, preset => preset.Name, (preset, next) => preset.Name = next, _ => false, name, to);
        }),
        "delete" => OtoPresetStore.Commit((stored, order) => NamedCatalog.TryDelete(stored, order, preset => preset.Name, _ => false, name)),
        "move" => OtoPresetStore.Commit((stored, order) => NamedCatalog.TryMove(order, name, to == "up" ? -1 : 1)),
        _ => "プリセットがありません。",
    };

    static string? EditCvvcPresets(string? op, string? name, string? to) => op switch
    {
        "rename" => CvvcPresetStore.Commit((stored, order) =>
        {
            KeepFactory(stored, order, name, CvvcPreset.BuiltInName, CvvcPresetStore.Factory);
            return NamedCatalog.TryRename(stored, order, preset => preset.Name, (preset, next) => preset.Name = next, _ => false, name, to);
        }),
        "delete" => CvvcPresetStore.Commit((stored, order) => NamedCatalog.TryDelete(stored, order, preset => preset.Name, _ => false, name)),
        "move" => CvvcPresetStore.Commit((stored, order) => NamedCatalog.TryMove(order, name, to == "up" ? -1 : 1)),
        _ => "プリセットがありません。",
    };

    static void KeepFactory<T>(List<T> stored, IReadOnlyList<string> order, string? raw, string factoryName, Func<T> create) where T : INamedPreset
    {
        var name = (raw ?? "").Trim();
        if (name != factoryName || stored.Any(preset => preset.Name == name) || !order.Contains(name))
            return;
        stored.Add(create());
    }

    void RetargetPreset(string? which, string? op, string? name, string? to)
    {
        var from = (name ?? "").Trim();
        if (op == "rename")
        {
            var next = (to ?? "").Trim();
            if (which == "cvvc")
            {
                if (_cvvcName == from)
                    _cvvcName = next;
                return;
            }

            if (_preset == from)
                _preset = next;
            if (_rest == from)
                _rest = next;
            if (_lead == from)
                _lead = next;
            return;
        }

        if (op != "delete")
            return;
        if (which == "cvvc")
        {
            if (_cvvcName == from)
                _cvvcName = CvvcPresetStore.Catalog().Select(preset => preset.Name).FirstOrDefault() ?? "";
            return;
        }

        var fallback = OtoPresetStore.Catalog().Select(preset => preset.Name).FirstOrDefault() ?? "";
        if (_preset == from)
            _preset = fallback;
        if (_rest == from)
            _rest = fallback;
        if (_lead == from)
            _lead = fallback;
    }

    void Apply(OtoSaveFile file)
    {
        if (file.Presets != null)
        {
            _presets.Clear();
            _presets.AddRange(file.Presets.Where(preset => !preset.BuiltIn));
            try
            {
                OtoPresetStore.Save(_presets);
            }
            catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
            {
            }
        }

        if (file.CvvcPresets != null)
        {
            _cvvcPresets.Clear();
            _cvvcPresets.AddRange(file.CvvcPresets.Where(preset => !preset.BuiltIn));
            try
            {
                CvvcPresetStore.Save(_cvvcPresets);
            }
            catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
            {
            }
        }

        _mode = file.Mode;
        _preset = FindOto(file.StandalonePreset).Name;
        _rest = FindOto(file.RestPreset).Name;
        _lead = FindOto(file.LeadPreset).Name;
        _cvvcName = FindCvvc(file.CvvcPreset).Name;
        _mono.Offset = file.Standalone.Offset;
        _mono.Consonant = file.Standalone.Consonant;
        _mono.Blank = file.Standalone.Blank;
        _overlap.Clear();
        foreach (var (key, value) in file.Standalone.Overlap)
            _overlap[key] = value;
        _renzoku.Offset = file.Renzoku.Offset;
        _renzoku.Consonant = file.Renzoku.Consonant;
        _renzoku.Blank = file.Renzoku.Blank;
        _renzoku.Overlap = file.Renzoku.Overlap;
        _cvvc.Consonant = file.Cvvc.Consonant;
        _cvvc.Blank = file.Cvvc.Blank;
        _cvvc.VcOffset = file.Cvvc.VcOffset;
        _cvvc.VcOverlap = file.Cvvc.VcOverlap;
        Replace(_cvvc.Overlap, file.Cvvc.Overlap);
        Replace(_cvvc.VcConsonant, file.Cvvc.VcConsonant);
        Replace(_cvvc.VcBlank, file.Cvvc.VcBlank);
        IReadOnlyList<string> aliases = file.Aliases ?? file.Mode switch
        {
            "cvvc" => ["cvvc"],
            "renzoku" => ["renzoku"],
            _ => ["mono"],
        };
        _aliasMonoWanted = aliases.Contains("mono");
        _aliasRenzoku = aliases.Contains("renzoku");
        _aliasCvvc = aliases.Contains("cvvc");
        LoadAdjust(file.Adjustments);
    }

    void LoadAdjust(OtoAdjustBook? book)
    {
        _adjust.Mono.Clear();
        _adjust.Renzoku.Clear();
        _adjust.Cvvc.Clear();
        if (book != null)
        {
            _adjust.Mono.AddRange(book.Mono.Select(entry => entry.Copy()));
            _adjust.Renzoku.AddRange(book.Renzoku.Select(entry => entry.Copy()));
            _adjust.Cvvc.AddRange(book.Cvvc.Select(entry => entry.Copy()));
        }

        _adjust.Touch();
    }

    OtoSaveFile Capture(bool libraries)
    {
        var file = new OtoSaveFile
        {
            Version = OtoSaveFile.CurrentVersion,
            Kind = OtoSaveFile.KindId,
            Mode = _mode,
            Aliases = CaptureAliases(),
            StandalonePreset = _preset,
            RestPreset = _rest,
            CvvcPreset = _cvvcName,
            LeadPreset = _lead,
            Standalone = new OtoSliderState
            {
                Offset = Math.Round(_mono.Offset, 3),
                Consonant = Math.Round(_mono.Consonant, 3),
                Blank = Math.Round(_mono.Blank, 3),
                Overlap = new Dictionary<string, double>(_overlap),
            },
            Renzoku = new RenzokuSliderState
            {
                Offset = Math.Round(_renzoku.Offset, 3),
                Consonant = Math.Round(_renzoku.Consonant, 3),
                Blank = Math.Round(_renzoku.Blank, 3),
                Overlap = _renzoku.Overlap,
            },
            Adjustments = _adjust.IsEmpty ? null : _adjust.Copy(),
            Cvvc = new CvvcSliderState
            {
                Consonant = Math.Round(_cvvc.Consonant, 3),
                Blank = Math.Round(_cvvc.Blank, 3),
                VcOffset = Math.Round(_cvvc.VcOffset, 3),
                VcOverlap = _cvvc.VcOverlap,
                Overlap = new Dictionary<string, double>(_cvvc.Overlap),
                VcConsonant = new Dictionary<string, double>(_cvvc.VcConsonant),
                VcBlank = new Dictionary<string, double>(_cvvc.VcBlank),
            },
        };
        if (!libraries)
            return file;
        file.Presets = _presets.ToList();
        file.CvvcPresets = _cvvcPresets.ToList();
        return file;
    }

    List<string> CaptureAliases()
    {
        var list = new List<string>();
        if (_aliasMonoWanted)
            list.Add("mono");
        if (_aliasRenzoku)
            list.Add("renzoku");
        if (_aliasCvvc)
            list.Add("cvvc");
        return list;
    }

    object[] Saves()
    {
        if (string.IsNullOrEmpty(_folder))
            return [];
        return OtoSaveStore.List(_folder)
            .Select(item => new { name = item.Name, mode = OtoSaveStore.ModeLabel(item.Mode) })
            .ToArray();
    }

    List<OtoMark> Marks(string? fileName)
    {
        var marks = new List<OtoMark>();
        if (string.IsNullOrEmpty(fileName))
            return marks;
        var file = _files.FirstOrDefault(item => string.Equals(item.Name, fileName, StringComparison.OrdinalIgnoreCase));
        if (file == null || string.IsNullOrEmpty(_folder))
            return marks;
        OtoMarks.Fill(file, ExportFor(_mode), marks, Loudness(Path.Combine(_folder, file.Name)));
        var duration = Math.Max(file.Duration, 0);
        for (var i = 0; i < marks.Count; i++)
        {
            var entry = Match(_adjust.For(_mode), file.Name, i, marks[i].Alias);
            marks[i] = OtoTune.Apply(marks[i], entry?.Points(), duration);
        }

        return marks;
    }

    double[]? Loudness(string path)
    {
        if (_loudPath == path)
            return _loudness;
        _loudPath = path;
        try
        {
            _loudness = FileLoudness.FromFile(path);
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or InvalidDataException)
        {
            _loudness = null;
        }

        return _loudness;
    }

    OtoExport MonoExport() => new(
        Math.Round(-_mono.Offset * 1000.0),
        Math.Round(_mono.Consonant * 1000.0),
        _mono.Blank,
        EngineOverlap(_overlap));

    OtoExport RenzokuExport()
    {
        var rest = FindOto(_rest);
        return new(
            Math.Round(-_renzoku.Offset * 1000.0),
            Math.Round(_renzoku.Consonant * 1000.0),
            _renzoku.Blank,
            new Dictionary<string, double>(),
            "renzoku",
            _renzoku.Overlap / 100.0,
            Math.Round(-rest.Offset * 1000.0),
            Math.Round(rest.Consonant * 1000.0),
            rest.Blank,
            EngineOverlap(StoredMap(rest.Overlap)));
    }

    OtoExport CvvcExport()
    {
        var lead = FindOto(_lead);
        return new(
            0,
            Math.Round(_cvvc.Consonant * 1000.0),
            _cvvc.Blank,
            PercentMap(_cvvc.Overlap, DefaultOverlap),
            "cvvc",
            0.5,
            0,
            200,
            0,
            null,
            Math.Round(-_cvvc.VcOffset * 1000.0),
            PercentMap(_cvvc.VcConsonant, DefaultVcConsonant),
            PercentMap(_cvvc.VcBlank, DefaultVcBlank),
            _cvvc.VcOverlap / 100.0,
            Math.Round(-lead.Offset * 1000.0),
            Math.Round(lead.Consonant * 1000.0),
            lead.Blank,
            EngineOverlap(StoredMap(lead.Overlap)));
    }

    static Dictionary<string, double> EngineOverlap(Dictionary<string, double> stored)
    {
        var overlap = new Dictionary<string, double>(ConsonantOverlap.Kinds.Length);
        foreach (var (_, key, _) in ConsonantOverlap.Kinds)
            overlap[key] = ConsonantOverlap.ToEngine(stored.TryGetValue(key, out var value) ? value : DefaultOverlap);
        return overlap;
    }

    static Dictionary<string, double> StoredMap(Dictionary<string, double> source)
    {
        var map = new Dictionary<string, double>(ConsonantOverlap.Kinds.Length);
        foreach (var (_, key, _) in ConsonantOverlap.Kinds)
            map[key] = source.TryGetValue(key, out var value) ? ConsonantOverlap.Stored(value) : DefaultOverlap;
        return map;
    }

    static Dictionary<string, double> PercentMap(Dictionary<string, double> source, double fallback)
    {
        var map = new Dictionary<string, double>(ConsonantOverlap.Kinds.Length);
        foreach (var (_, key, _) in ConsonantOverlap.Kinds)
        {
            var percent = source.TryGetValue(key, out var value) ? value : fallback;
            map[key] = Math.Clamp(percent, 0, 100) / 100.0;
        }

        return map;
    }

    void ApplyMono(OtoPreset preset)
    {
        _mono.Offset = preset.Offset;
        _mono.Consonant = preset.Consonant;
        _mono.Blank = preset.Blank;
        _overlap.Clear();
        foreach (var (_, key, _) in ConsonantOverlap.Kinds)
        {
            _overlap[key] = preset.Overlap.TryGetValue(key, out var value)
                ? ConsonantOverlap.Stored(value)
                : DefaultOverlap;
        }
    }

    void CopyMono(OtoPreset preset)
    {
        preset.Offset = Math.Round(_mono.Offset, 3);
        preset.Consonant = Math.Round(_mono.Consonant, 3);
        preset.Blank = Math.Round(_mono.Blank, 3);
        preset.Overlap.Clear();
        foreach (var (_, key, _) in ConsonantOverlap.Kinds)
        {
            preset.Overlap[key] = ConsonantOverlap.Stored(
                _overlap.TryGetValue(key, out var value) ? value : DefaultOverlap);
        }
    }

    void ApplyCvvc(CvvcPreset preset)
    {
        _cvvc.Consonant = preset.Consonant;
        _cvvc.Blank = preset.Blank;
        _cvvc.VcOffset = preset.VcOffset;
        _cvvc.VcOverlap = CvvcPresetStore.Percent(preset.VcOverlap, DefaultOverlap);
        Replace(_cvvc.Overlap, preset.Overlap);
        Replace(_cvvc.VcConsonant, preset.VcConsonant);
        Replace(_cvvc.VcBlank, preset.VcBlank);
    }

    void CopyCvvc(CvvcPreset preset)
    {
        preset.Consonant = Math.Round(_cvvc.Consonant, 3);
        preset.Blank = Math.Round(_cvvc.Blank, 3);
        preset.VcOffset = Math.Round(_cvvc.VcOffset, 3);
        preset.VcOverlap = _cvvc.VcOverlap;
        preset.Overlap = new Dictionary<string, double>(_cvvc.Overlap);
        preset.VcConsonant = new Dictionary<string, double>(_cvvc.VcConsonant);
        preset.VcBlank = new Dictionary<string, double>(_cvvc.VcBlank);
    }

    string? SaveCvvc(string? raw)
    {
        var error = PresetUi.BasicNameError(raw ?? "");
        if (error != null)
            return error;
        var name = (raw ?? "").Trim();
        var existing = _cvvcPresets.FirstOrDefault(preset => preset.Name == name);
        if (existing == null)
        {
            existing = new CvvcPreset { Name = name };
            _cvvcPresets.Add(existing);
        }

        CopyCvvc(existing);
        _cvvcName = name;
        CvvcPresetStore.Save(_cvvcPresets);
        return null;
    }

    bool MonoDirty()
    {
        var preset = FindOto(_preset);
        if (Math.Round(_mono.Offset, 3) != Math.Round(preset.Offset, 3))
            return true;
        if (Math.Round(_mono.Consonant, 3) != Math.Round(preset.Consonant, 3))
            return true;
        if (Math.Round(_mono.Blank, 3) != Math.Round(preset.Blank, 3))
            return true;
        foreach (var (_, key, _) in ConsonantOverlap.Kinds)
        {
            var expected = preset.Overlap.TryGetValue(key, out var value)
                ? ConsonantOverlap.Stored(value)
                : DefaultOverlap;
            var actual = _overlap.TryGetValue(key, out var intent) ? intent : DefaultOverlap;
            if (Math.Round(actual, 3) != Math.Round(expected, 3))
                return true;
        }

        return false;
    }

    bool CvvcDirty()
    {
        var preset = FindCvvc(_cvvcName);
        if (Math.Round(_cvvc.Consonant, 3) != Math.Round(preset.Consonant, 3))
            return true;
        if (Math.Round(_cvvc.Blank, 3) != Math.Round(preset.Blank, 3))
            return true;
        if (Math.Round(_cvvc.VcOffset, 3) != Math.Round(preset.VcOffset, 3))
            return true;
        if (Math.Round(_cvvc.VcOverlap) != Math.Round(CvvcPresetStore.Percent(preset.VcOverlap, DefaultOverlap)))
            return true;
        return !SamePercent(_cvvc.Overlap, preset.Overlap, DefaultOverlap)
            || !SamePercent(_cvvc.VcConsonant, preset.VcConsonant, DefaultVcConsonant)
            || !SamePercent(_cvvc.VcBlank, preset.VcBlank, DefaultVcBlank);
    }

    static bool SamePercent(Dictionary<string, double> actual, Dictionary<string, double> expected, double fallback)
    {
        foreach (var (_, key, _) in ConsonantOverlap.Kinds)
        {
            var left = actual.TryGetValue(key, out var value) ? value : fallback;
            var right = expected.TryGetValue(key, out var stored)
                ? CvvcPresetStore.Percent(stored, fallback)
                : fallback;
            if (Math.Round(left) != Math.Round(right))
                return false;
        }

        return true;
    }

    OtoPreset FindOto(string? name)
    {
        var found = _presets.FirstOrDefault(preset => preset.Name == name);
        if (found != null)
            return found;
        if (string.IsNullOrEmpty(name) || name == OtoPreset.BuiltInName)
            return BuiltInOto();
        return BuiltInOto();
    }

    CvvcPreset FindCvvc(string? name)
    {
        var found = _cvvcPresets.FirstOrDefault(preset => preset.Name == name);
        if (found != null)
            return found;
        if (string.IsNullOrEmpty(name) || name == CvvcPreset.BuiltInName)
            return BuiltInCvvc();
        return BuiltInCvvc();
    }

    static OtoPreset BuiltInOto() => new()
    {
        Name = OtoPreset.BuiltInName,
        BuiltIn = true,
        Offset = 0,
        Consonant = 0.2,
        Blank = 0,
    };

    static CvvcPreset BuiltInCvvc() => new()
    {
        Name = CvvcPreset.BuiltInName,
        BuiltIn = true,
        Consonant = 0.2,
        Blank = 0,
        VcOffset = 0,
        VcOverlap = DefaultOverlap,
    };

    static bool PutPercent(Dictionary<string, double> dest, string key, double value, double fallback)
    {
        if (!Known(key))
            return false;
        dest[key] = CvvcPresetStore.Percent(value, fallback);
        return true;
    }

    static bool Known(string key)
    {
        foreach (var (_, kind, _) in ConsonantOverlap.Kinds)
        {
            if (kind == key)
                return true;
        }

        return false;
    }

    static Dictionary<string, double> Shown(Dictionary<string, double> source, double fallback)
    {
        var map = new Dictionary<string, double>(ConsonantOverlap.Kinds.Length);
        foreach (var (_, key, _) in ConsonantOverlap.Kinds)
            map[key] = source.TryGetValue(key, out var value) ? value : fallback;
        return map;
    }

    static void Replace(Dictionary<string, double> dest, Dictionary<string, double>? source)
    {
        dest.Clear();
        if (source == null)
            return;
        foreach (var (key, value) in source)
            dest[key] = value;
    }

    static double Seconds(double value, double lo, double hi, double fallback)
    {
        if (double.IsNaN(value) || double.IsInfinity(value))
            return fallback;
        return Math.Clamp(Math.Round(value, 3), lo, hi);
    }
}
