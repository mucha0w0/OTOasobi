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
    async Task HelloAsync()
    {
        if (_disposed)
            return;
        _ready = true;
        PostPlugins();
        PostLayout();
        try
        {
            var inputs = await RecCapture.DevicesAsync();
            var outputs = await RecCapture.PlaybackDevicesAsync();
            Post(new
            {
                type = "devices",
                inputs = inputs.Select(device => new { id = device.Id, label = device.Label }).ToArray(),
                outputs = outputs.Select(device => new { id = device.Id, label = device.Label }).ToArray(),
            });
        }
        catch (Exception ex)
        {
            Post(new { type = "failed", message = ex.Message });
        }

        PostCapture();
        PostRecSettings();
        PostWavConvert();
        PostEffects(wave: true);
        PostRecent();
        PostTemplates();
        PostPresetLists();
        PostKeptFiles();
        PostThemes();
        PostAppearance();
        FlushPendingViews();
    }

    void RevealFolder()
    {
        if (_disposed || string.IsNullOrEmpty(_folder) || !Directory.Exists(_folder))
            return;
        try
        {
            OtoSaveStore.OpenFolder(_folder);
        }
        catch (Exception ex) when (ex is InvalidOperationException or System.ComponentModel.Win32Exception)
        {
            Post(new { type = "failed", message = ex.Message });
        }
    }

    void LeaveFolder()
    {
        if (_disposed || string.IsNullOrEmpty(_folder))
            return;
        if (_recordSession || _recording || _counting)
            StopRecord();
        CancelDrag();
        _player.Stop();
        StopAudition();
        try
        {
            _analysis?.Cancel();
        }
        catch (IOException)
        {
        }

        _analyzeGen++;
        ClearRecordedAnalyze();
        AbandonOtoWork();
        _analyzingName = "";
        Post(new { type = "analyzing", name = "" });
        _cacheGen++;
        _prepareGen++;
        _preparing = false;
        _afterPrepare = null;
        _oto.FlushSession();
        _fileToken++;
        _fileGen++;
        RememberProjectLayout();
        _rememberLayout = false;
        HideSubs();
        _folder = null;
        _project = null;
        StopPrefixWatch();
        _voice = "";
        _projectFile = null;
        FolderState.Bind(null);
        _wavPath = null;
        _listedNames = [];
        RetirePreview();
        Post(new { type = "files", folder = "", voice = "", voices = Array.Empty<string>(), names = Array.Empty<string>(), tree = Array.Empty<VoiceFolder.VoiceFiles>(), file = _fileToken }, target: "main");
        Post(new { type = "guide", playing = false }, target: "main");
    }

    async Task OpenFolderAsync()
    {
        if (_disposed)
            return;
        var picker = new FileOpenPicker();
        InitializeWithWindow.Initialize(picker, WindowNative.GetWindowHandle(_window));
        picker.FileTypeFilter.Add(FolderState.Extension);
        picker.FileTypeFilter.Add(FolderState.PreviousExtension);
        picker.FileTypeFilter.Add(FolderState.LegacyExtension);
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
        try
        {
            AdoptProject(file.Path);
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            Post(new { type = "failed", message = ex.Message });
        }
    }

    async Task PickProjectPlaceAsync(string? which)
    {
        if (_disposed)
            return;
        var existing = which == "existing";
        string? folder;
        try
        {
            folder = await WavPicker.PickAsync(WindowNative.GetWindowHandle(_window), "フォルダを選ぶ");
        }
        catch (Exception ex)
        {
            Post(new { type = "failed", message = ex.Message });
            return;
        }

        if (string.IsNullOrEmpty(folder) || _disposed)
            return;
        Post(new
        {
            type = "projectPlace",
            which = existing ? "existing" : "record",
            path = folder,
            name = existing ? ProjectFolder.ReadName(folder) : "",
        });
    }

    void ReadProjectName(string? parent)
    {
        if (_disposed)
            return;
        var path = (parent ?? "").Trim();
        var found = path.Length > 0 && Directory.Exists(path);
        Post(new
        {
            type = "projectName",
            path,
            found,
            name = found ? ProjectFolder.ReadName(path) : "",
        });
    }

    async Task CreateProjectAsync(string? parent, string? rawName, string? mode)
    {
        if (mode == "existing")
        {
            await CreateExistingProjectAsync(parent, rawName);
            return;
        }

        await CreateNewProjectAsync(parent, rawName);
    }

    async Task CreateExistingProjectAsync(string? parent, string? rawName)
    {
        if (_disposed)
            return;
        var error = ProjectFolder.CheckVoiceName(rawName, out var name);
        if (error != null)
        {
            Post(new { type = "failed", message = error });
            return;
        }

        if (string.IsNullOrWhiteSpace(parent) || !Directory.Exists(parent))
        {
            Post(new { type = "failed", message = "フォルダを選んでください。" });
            return;
        }

        string folder;
        string? project;
        try
        {
            folder = Path.TrimEndingDirectorySeparator(Path.GetFullPath(parent));
            project = ProjectFolder.ProjectFile(folder);
        }
        catch (Exception ex) when (ex is IOException or ArgumentException or NotSupportedException)
        {
            Post(new { type = "failed", message = "この場所には作成できません。" });
            return;
        }

        if (project == null)
        {
            Post(new { type = "failed", message = "この場所には作成できません。" });
            return;
        }

        try
        {
            if (ProjectFolder.HasProject(folder))
            {
                Post(new { type = "failed", message = ProjectFolder.AlreadyExists });
                return;
            }

            var writeError = ProjectFolder.StoreName(folder, name);
            if (writeError != null)
            {
                Post(new { type = "failed", message = writeError });
                return;
            }
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or DecoderFallbackException)
        {
            Post(new { type = "failed", message = ex.Message });
            return;
        }

        try
        {
            AdoptProject(project);
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            Post(new { type = "failed", message = ex.Message });
        }

        await Task.CompletedTask;
    }

    async Task CreateNewProjectAsync(string? parent, string? rawName)
    {
        if (_disposed)
            return;
        var error = ProjectFolder.CheckName(rawName, out var name);
        if (error != null)
        {
            Post(new { type = "failed", message = error });
            return;
        }

        if (string.IsNullOrWhiteSpace(parent) || !Directory.Exists(parent))
        {
            Post(new { type = "failed", message = "作成する場所を選んでください。" });
            return;
        }

        string? path;
        try
        {
            path = ProjectFolder.Combine(parent, name);
        }
        catch (Exception ex) when (ex is IOException or ArgumentException or NotSupportedException)
        {
            Post(new { type = "failed", message = "この場所には作成できません。" });
            return;
        }

        if (path == null)
        {
            Post(new { type = "failed", message = "この場所には作成できません。" });
            return;
        }

        if (Directory.Exists(path) || File.Exists(path))
        {
            Post(new { type = "failed", message = "同じ名前のフォルダが既にあります。" });
            return;
        }

        var project = Path.Combine(path, name + FolderState.Extension);
        try
        {
            Directory.CreateDirectory(path);
            ProjectFolder.Write(path, name);
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            try
            {
                if (Directory.Exists(path))
                    Directory.Delete(path, true);
            }
            catch (Exception)
            {
            }

            Post(new { type = "failed", message = ex.Message });
            return;
        }

        try
        {
            AdoptProject(project);
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            Post(new { type = "failed", message = ex.Message });
        }

        await Task.CompletedTask;
    }

    async Task OpenRecentAsync(string? path)
    {
        if (_disposed)
            return;
        var project = ResolveProject(path);
        if (project == null)
        {
            if (!string.IsNullOrWhiteSpace(path))
                RecentFolders.Forget(path);
            PostRecent();
            Post(new { type = "failed", message = "プロジェクトを開けませんでした。" });
            return;
        }

        try
        {
            AdoptProject(project);
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            Post(new { type = "failed", message = ex.Message });
        }

        await Task.CompletedTask;
    }

    void AdoptProject(string projectFile)
    {
        var opened = FolderState.UseCurrent(projectFile);
        if (!string.Equals(opened, projectFile, StringComparison.OrdinalIgnoreCase))
        {
            RecentFolders.Forget(projectFile);
            ProjectLayoutStore.Retarget(ProjectLayoutStore.FilePath, projectFile, opened);
            projectFile = opened;
        }

        var folder = Path.GetDirectoryName(projectFile);
        if (string.IsNullOrEmpty(folder) || !FolderState.IsProjectFile(projectFile))
            throw new IOException("プロジェクトを開けませんでした。");
        if (!string.IsNullOrEmpty(_folder))
            PrepareToLeaveVoice();
        RememberProjectLayout();
        _rememberLayout = false;
        FolderState.Bind(projectFile);
        _projectFile = Path.GetFullPath(projectFile);
        _project = folder;
        _folder = null;
        _voice = "";
        var voice = VoiceFolder.Remembered(folder);
        if (!VoiceFolder.TryResolve(folder, voice, out _))
            voice = "";
        EnterVoice(voice, projectChanged: true);
        RememberRecent(_projectFile);
        PostRecent();
    }

    void SelectVoice(string? name)
    {
        if (string.IsNullOrEmpty(_project))
        {
            Post(new { type = "failed", message = "フォルダを開いてください。" });
            return;
        }

        EnterVoice(name ?? "", projectChanged: false);
    }

    void CreateVoice(string? raw)
    {
        if (string.IsNullOrEmpty(_project))
        {
            Post(new { type = "failed", message = "フォルダを開いてください。" });
            return;
        }

        var error = VoiceFolder.Create(_project, raw, out var name);
        if (error != null)
        {
            Post(new { type = "failed", message = error });
            return;
        }

        EnterVoice(name, projectChanged: false);
    }

    void EnterVoice(string voice, bool projectChanged)
    {
        if (string.IsNullOrEmpty(_project) || !VoiceFolder.TryResolve(_project, voice, out var full))
        {
            Post(new { type = "failed", message = "フォルダを開けませんでした。" });
            return;
        }

        var same = string.Equals(_folder, full, StringComparison.OrdinalIgnoreCase) && string.Equals(_voice, voice, StringComparison.OrdinalIgnoreCase);
        if (!projectChanged && same)
        {
            PostFiles();
            return;
        }

        if (!string.IsNullOrEmpty(_folder))
            PrepareToLeaveVoice();
        else
            _fileToken++;
        _voice = string.IsNullOrEmpty(voice) ? "" : Path.GetFileName(full);
        _folder = full;
        if (!string.IsNullOrEmpty(_projectFile))
            VoiceFolder.Remember(_project, _voice);
        List<string> names;
        try
        {
            names = WavNames(full);
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            Post(new { type = "failed", message = ex.Message });
            names = [];
        }

        _listedNames = names;
        _wavPath = null;
        RetirePreview();
        if (projectChanged)
            ApplyStartupPanels();
        PostFiles();
        _oto.Open(full);
        _rec.OpenFolder(full);
        if (projectChanged)
        {
            OpenVoice(_project);
            PostPresetLists();
            PostPrefix();
        }

        _effects.SetFolder(full);
        PostOto();
        PostRec();
        PostFrqCount();
        PostEffects(wave: true);
        EnsureWorkSessionFile();
        BeginLoadCache();
        BeginPrepareFolder();
    }

    void PrepareToLeaveVoice()
    {
        if (_recordSession || _recording || _counting)
            StopRecord();
        _player.Stop();
        StopAudition();
        try
        {
            _analysis?.Cancel();
        }
        catch (IOException)
        {
        }

        _analyzeGen++;
        ClearRecordedAnalyze();
        AbandonOtoWork();
        _analyzingName = "";
        Post(new { type = "analyzing", name = "" });
        _cacheGen++;
        _prepareGen++;
        _preparing = false;
        _afterPrepare = null;
        _oto.FlushSession();
        _fileToken++;
        _fileGen++;
        _wavPath = null;
        RetirePreview();
    }

    void RememberRecent(string? path)
    {
        var project = ResolveProject(path);
        if (!string.IsNullOrEmpty(project) && File.Exists(project))
        {
            RecentFolders.Remember(project);
            var folder = Path.GetDirectoryName(Path.GetFullPath(project));
            if (!string.IsNullOrEmpty(folder))
                RecentFolders.Forget(folder);
            return;
        }

        if (!string.IsNullOrEmpty(path))
            RecentFolders.Remember(path);
    }

    static string? ResolveProject(string? path)
    {
        if (string.IsNullOrWhiteSpace(path))
            return null;
        if (File.Exists(path) && FolderState.IsProjectFile(path))
            return path;
        if (!Directory.Exists(path))
            return null;
        foreach (var name in new[] { FolderState.FileName, FolderState.PreviousFileName, FolderState.LegacyFileName })
        {
            var named = Path.Combine(path, name);
            if (File.Exists(named))
                return named;
        }

        string[] found;
        try
        {
            found = Directory.GetFiles(path, "*" + FolderState.Extension);
            if (found.Length == 0)
                found = Directory.GetFiles(path, "*" + FolderState.PreviousExtension);
            if (found.Length == 0)
                found = Directory.GetFiles(path, "*" + FolderState.LegacyExtension);
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            return null;
        }

        if (found.Length == 1)
            return found[0];
        var stem = Path.GetFileName(Path.TrimEndingDirectorySeparator(path));
        return stem.Length == 0 ? null : Path.Combine(path, stem + FolderState.Extension);
    }

    void EnsureWorkSessionFile()
    {
        if (string.IsNullOrEmpty(_folder) || _oto.SessionLocked)
            return;
        try
        {
            if (!FolderState.HasSession(_folder))
                _oto.FlushSession();
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or ArgumentException)
        {
        }
    }

    void BeginLoadCache()
    {
        if (string.IsNullOrEmpty(_folder) || _disposed)
            return;
        var gen = ++_cacheGen;
        var folder = _folder;
        _ = LoadCacheAsync(gen, folder);
    }

    async Task LoadCacheAsync(int gen, string folder)
    {
        try
        {
            var data = await Analysis().LoadCacheAsync(folder, _projectFile);
            if (gen != _cacheGen || _disposed || _folder != folder || data.Cancelled)
                return;
            if (!data.Ok)
            {
                if (!string.IsNullOrEmpty(data.Error))
                    Post(new { type = "failed", message = data.Error });
                return;
            }

            if (data.Files.Count > 0)
                _oto.SetFiles(data.Files);
            if (!string.IsNullOrWhiteSpace(data.Notice))
                Post(new { type = "notice", message = data.Notice });
            PostOto();
        }
        catch (Exception ex)
        {
            if (gen == _cacheGen && !_disposed && _folder == folder)
                Post(new { type = "failed", message = ex.Message });
        }
    }

    void BeginPrepareFolder()
    {
        if (string.IsNullOrEmpty(_folder) || _disposed)
            return;
        var gen = ++_prepareGen;
        _ = PrepareFolderAsync(gen);
    }

    async Task PrepareFolderAsync(int gen)
    {
        var folder = _folder!;
        _preparing = true;
        PostStatus("準備しています");
        string? error = null;
        try
        {
            var stored = RecAppSettings.Load();
            var options = new WavConvertOptions(stored.WavMono, stored.WavRate, stored.WavBits, stored.WavDc);
            await Task.Run(() => OriginalLibrary.Prepare(folder, options, (label, index, count) =>
            {
                _queue.TryEnqueue(() =>
                {
                    if (!_disposed && _folder == folder && gen == _prepareGen)
                        PostStatus(label + "　" + index + " / " + count);
                });
            })).ConfigureAwait(false);
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or InvalidDataException)
        {
            error = ex.Message;
        }
        catch (Exception)
        {
            error = "準備できませんでした。";
        }

        if (!_queue.TryEnqueue(() => FinishPrepare(gen, folder, error)))
        {
            if (gen == _prepareGen)
            {
                _preparing = false;
                _afterPrepare = null;
            }
        }
    }

    void FinishPrepare(int gen, string folder, string? error)
    {
        if (_disposed || gen != _prepareGen)
            return;
        _preparing = false;
        if (!string.Equals(_folder, folder, StringComparison.OrdinalIgnoreCase))
        {
            _afterPrepare = null;
            return;
        }

        _waves.Bump();
        _waveLoad = null;
        PostStatus("");
        if (error != null)
        {
            Post(new { type = "failed", message = error });
            _afterPrepare = null;
            PumpRecordedAnalyze();
            return;
        }

        var action = _afterPrepare;
        _afterPrepare = null;
        action?.Invoke();
        PumpRecordedAnalyze();
    }

    void SelectFile(string? name)
    {
        if (_disposed)
            return;
        if (string.IsNullOrEmpty(_folder))
        {
            Post(new { type = "failed", message = "フォルダを開いてください。" });
            return;
        }

        if (!IsPlainFileName(name))
        {
            Post(new { type = "failed", message = "ファイル名だけを指定してください。" });
            return;
        }

        var match = _listedNames.FirstOrDefault(item => string.Equals(item, name, StringComparison.OrdinalIgnoreCase));
        if (match == null)
        {
            if (name!.EndsWith(".wav", StringComparison.OrdinalIgnoreCase))
            {
                _wavPath = null;
                RetirePreview();
                _fileGen++;
                _waveLoad = null;
                lock (_frqGate)
                {
                    _frq.Clear();
                    if (_frqOpen)
                        Post(_frq.View(null));
                }
                PostOpened(name!, missing: true);
                PostOtoView();
                return;
            }

            Post(new { type = "failed", message = "このファイルは存在しません。" });
            return;
        }

        _wavPath = Path.Combine(_folder, match);
        RetirePreview();
        PostOpened(match);
        PostOtoView();
        BeginFile(_wavPath);
    }

    void BeginFile(string path)
    {
        var fileGen = ++_fileGen;
        var epoch = _waves.Epoch;
        var cached = _waves.TryGet(path);
        var task = cached != null
            ? Task.FromResult<WaveRead.Audio?>(cached)
            : Task.Run(() => LoadWave(path, epoch));
        _waveLoad = new WaveLoad(path, task);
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

    void PostFiles()
    {
        if (string.IsNullOrEmpty(_folder))
            return;
        try
        {
            var names = WavNames(_folder);
            _listedNames = names;
            Post(FileListMessage(names));
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            Post(new { type = "failed", message = ex.Message });
        }
    }

    static List<string> WavNames(string folder)
    {
        var names = new List<string>();
        foreach (var path in Directory.EnumerateFiles(folder))
        {
            if (path.EndsWith(".wav", StringComparison.OrdinalIgnoreCase))
                names.Add(Path.GetFileName(path));
        }

        names.Sort(StringComparer.OrdinalIgnoreCase);
        return names;
    }

    List<string> ListedNames(JsonElement root)
    {
        var names = new List<string>();
        if (!root.TryGetProperty("names", out var value) || value.ValueKind != JsonValueKind.Array)
            return names;
        foreach (var item in value.EnumerateArray())
        {
            if (item.ValueKind != JsonValueKind.String)
                continue;
            var name = item.GetString();
            if (!IsPlainFileName(name))
                continue;
            var match = _listedNames.FirstOrDefault(entry => string.Equals(entry, name, StringComparison.OrdinalIgnoreCase));
            if (match != null && !names.Any(entry => string.Equals(entry, match, StringComparison.OrdinalIgnoreCase)))
                names.Add(match);
        }

        return names;
    }

    static bool IsPlainFileName(string? name)
    {
        if (string.IsNullOrWhiteSpace(name) || name is "." or "..")
            return false;
        return name.IndexOfAny(['\\', '/', ':']) < 0;
    }

    void PostOpened(string name, bool missing = false) =>
        Post(new { type = "opened", name, missing, file = _fileToken });

    object FileListMessage(IReadOnlyList<string> names)
    {
        var project = _project ?? _folder ?? "";
        var voices = string.IsNullOrEmpty(project) ? Array.Empty<string>() : VoiceFolder.Names(project);
        var tree = string.IsNullOrEmpty(project) ? Array.Empty<VoiceFolder.VoiceFiles>() : VoiceFolder.Tree(project);
        return new { type = "files", folder = project, voice = _voice, voices, names, tree, file = _fileToken };
    }

    void PostRecent()
    {
        var folders = new List<object>();
        var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach (var path in RecentFolders.Load())
        {
            var project = ResolveProject(path);
            if (project == null || !File.Exists(project))
            {
                if (!File.Exists(path))
                    RecentFolders.Forget(path);
                continue;
            }

            try
            {
                project = Path.GetFullPath(project);
            }
            catch (Exception ex) when (ex is ArgumentException or NotSupportedException or PathTooLongException)
            {
                continue;
            }

            if (!seen.Add(project))
            {
                RecentFolders.Forget(path);
                continue;
            }

            folders.Add(new { path = project, name = CharacterName(project) });
        }

        Post(new { type = "recent", folders });
    }

    static string CharacterName(string project)
    {
        var folder = Path.GetDirectoryName(project);
        var fallback = Path.GetFileNameWithoutExtension(project);
        if (fallback.Length == 0)
            fallback = project;
        if (string.IsNullOrEmpty(folder))
            return fallback;
        var path = Path.Combine(folder, "character.txt");
        try
        {
            if (!File.Exists(path))
                return fallback;
            var name = VoicebankText.ParseCharacter(VoicebankText.Decode(File.ReadAllBytes(path))).Name.Trim();
            return name.Length == 0 ? fallback : name;
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            return fallback;
        }
    }
}
