using System.Globalization;
using System.Reflection;
using System.Text;
using System.Text.Json;
using Microsoft.UI.Dispatching;
using OTOcetera;
using Microsoft.UI.Xaml.Controls;
using Microsoft.Web.WebView2.Core;
using WinRT.Interop;

namespace OTOcetera.Host;

sealed partial class HostSession : IDisposable
{
    static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    readonly MainWindow _window;
    readonly WebView2 _view;
    readonly Action<string> _showMissing;
    readonly DispatcherQueue _queue;
    readonly RecCapture _capture = new();
    readonly PreviewPlayer _player;
    readonly PreviewPlayer _take;
    readonly PreviewPlayer _audition;
    readonly DispatcherQueueTimer _timer;
    PreviewProcess? _python;
    AnalysisClient? _analysis;
    readonly OtoBridge _oto = new();
    readonly FrqBridge _frq = new();
    readonly RecBridge _rec = new();
    readonly BankBridge _bank = new();
    readonly EffectBridge _effects = new();
    readonly UpdateBridge _update = new();
    FileDrop? _drop;
    readonly PluginRuntime _pluginsRuntime = new();
    PluginCatalog _plugins = PluginCatalog.Empty;
    bool _applying;
    readonly DispatcherQueueTimer _otoSave;
    readonly DispatcherQueueTimer _otoIniSync;
    readonly DispatcherQueueTimer _otoRows;
    readonly DispatcherQueueTimer _prefixReload;
    FileSystemWatcher? _prefixWatch;
    FileSystemWatcher? _prefixYamlWatch;
    string? _prefixWatchDir;
    string? _prefixStamp;
    int _prefixWatchGen;
    int _prefixReloadTries;
    readonly object _postGate = new();
    readonly Queue<Outbound> _outbound = new();
    int _draining;
    int _analyzeGen;
    readonly object _recordedAnalyzeGate = new();
    readonly Queue<string> _recordedAnalyze = new();
    bool _analyzeAfterRecord;
    readonly object _otoWorkGate = new();
    int _otoWork;
    string _analyzingName = "";
    int _cacheGen;
    int _prepareGen;
    volatile bool _preparing;
    Action? _afterPrepare;
    string? _folder;
    string? _project;
    string _voice = "";
    string? _projectFile;
    string? _wavPath;
    string? _inputId;
    string? _outputId;
    bool _monitor;
    bool _watch;
    volatile bool _frqOpen;
    volatile bool _otoTable;
    bool _recording;
    bool _ready;
    bool _disposed;
    int _previewGen;
    int _frqSpecGen;
    int _otoGen;
    int _otoRowGen;
    int _otoPatchGen;
    int _otoIniSyncGen;
    int _otoIniSyncBusy;
    bool _otoIniSyncPending;
    int _fileToken;
    readonly object _previewLock = new();
    PreviewJob? _previewQueued;
    PreviewJob? _previewActive;
    int _previewPump;
    volatile int _fileGen;
    readonly object _frqGate = new();
    List<string> _listedNames = [];
    readonly WaveCache _waves = new();
    WaveLoad? _waveLoad;

    sealed class WaveLoad(string path, Task<WaveRead.Audio?> task)
    {
        public string Path { get; } = path;
        public Task<WaveRead.Audio?> Task { get; } = task;
    }
    int _countGen;
    readonly object _takeGate = new();
    bool _counting;
    bool _recordSession;
    int _recordScheduleGen;
    string? _recordStem;
    DateTime _recordStarted;
    bool _takePlaying;
    double _takeDuration;
    int _auditionGen;
    string _auditionWhich = "";
    string _auditionFile = "";

    public HostSession(MainWindow window, WebView2 view, Action<string> showMissing)
    {
        _window = window;
        _view = view;
        _showMissing = showMissing;
        _queue = DispatcherQueue.GetForCurrentThread();
        _bank.Bind(_queue);
        _player = new PreviewPlayer(_queue);
        _player.Failed += (_, message) => Post(new { type = "failed", message });
        _player.Ended += (_, _) => Post(new { type = "guide", playing = false });
        _take = new PreviewPlayer(_queue);
        _take.Failed += (_, message) => Post(new { type = "failed", message });
        _take.Ended += (_, _) =>
        {
            _takePlaying = false;
            Post(new { type = "take", playing = false, position = 0, duration = _takeDuration });
        };
        _audition = new PreviewPlayer(_queue);
        _audition.Failed += (_, message) => Post(new { type = "failed", message });
        _audition.Ended += (_, _) =>
        {
            if (_disposed)
                return;
            PostAudition(_auditionWhich, _auditionFile, false);
        };
        _timer = _queue.CreateTimer();
        _timer.Interval = TimeSpan.FromMilliseconds(100);
        _timer.IsRepeating = true;
        _timer.Tick += (_, _) => PostCapture();
        _otoSave = _queue.CreateTimer();
        _otoSave.Interval = TimeSpan.FromMilliseconds(400);
        _otoSave.IsRepeating = false;
        _otoSave.Tick += (_, _) => _oto.FlushSession();
        _otoIniSync = _queue.CreateTimer();
        _otoIniSync.Interval = TimeSpan.FromMilliseconds(400);
        _otoIniSync.IsRepeating = false;
        _otoIniSync.Tick += (_, _) =>
        {
            _otoIniSyncPending = false;
            _ = SyncOtoIniAsync();
        };
        _otoRows = _queue.CreateTimer();
        _otoRows.Interval = TimeSpan.FromMilliseconds(80);
        _otoRows.IsRepeating = false;
        _otoRows.Tick += (_, _) => PostOtoRows();
        _prefixReload = _queue.CreateTimer();
        _prefixReload.Interval = TimeSpan.FromMilliseconds(200);
        _prefixReload.IsRepeating = false;
        _prefixReload.Tick += (_, _) => ReloadPrefixFromDisk();
    }

    sealed class Outbound(object payload, int? previewGen, int? otoGen, int? otoRowGen, int? otoPatchGen)
    {
        public object Payload { get; } = payload;
        public int? PreviewGen { get; } = previewGen;
        public int? OtoGen { get; } = otoGen;
        public int? OtoRowGen { get; } = otoRowGen;
        public int? OtoPatchGen { get; } = otoPatchGen;
    }

    sealed class PreviewJob
    {
        public int Generation { get; init; }
        public string Path { get; init; } = "";
        public double T0 { get; init; }
        public double T1 { get; init; }
        public int Columns { get; init; }
        public int Rows { get; init; }
        public TaskCompletionSource<bool> Superseded { get; } = new(TaskCreationOptions.RunContinuationsAsynchronously);
    }

    public async Task AttachAsync()
    {
        try
        {
            var folder = Path.Combine(AppPaths.DataRoot, "probe-webview");
            Directory.CreateDirectory(folder);
            var environment = await CoreWebView2Environment.CreateWithOptionsAsync(null, folder, null);
            await _view.EnsureCoreWebView2Async(environment);
        }
        catch (Exception ex)
        {
            var missing = ex.GetType().Name.Contains("WebView2RuntimeNotFound", StringComparison.Ordinal)
                || ex is DllNotFoundException or FileNotFoundException;
            _showMissing(missing
                ? "WebView2 ランタイムが見つかりません。Windows に WebView2 ランタイムを入れてから、もう一度開いてください。"
                : "画面を開けませんでした。" + ex.Message);
            return;
        }

        if (_disposed || _view.CoreWebView2 == null)
            return;

        _view.CoreWebView2.Settings.IsStatusBarEnabled = false;
        // Ctrl+ホイールや Ctrl+± では画面全体の倍率を変えない。倍率は見た目のスライダー。
        _view.CoreWebView2.Settings.IsZoomControlEnabled = false;
        AppAppearance.Load();
        await _view.CoreWebView2.AddScriptToExecuteOnDocumentCreatedAsync(
            "document.documentElement.style.zoom='" + AppAppearance.Scale.ToString(CultureInfo.InvariantCulture) + "';" +
            "document.documentElement.dataset.panelsLocked='" + (AppAppearance.LockPanels ? "1" : "") + "';");
        _view.CoreWebView2.WebMessageReceived += OnMessage;
        var owner = WindowNative.GetWindowHandle(_window);
        _drop = FileDrop.Attach(owner, path => _ = InstallDroppedAsync(path));
        _view.CoreWebView2.NavigationCompleted += (_, _) => _drop?.Register(owner);
        MapPlugins();
        var url = Environment.GetEnvironmentVariable("OTOCETERA_UI_URL");
        if (!string.IsNullOrWhiteSpace(url))
        {
            _view.Source = new Uri(url);
            return;
        }

        var ui = Path.Combine(AppContext.BaseDirectory, "ui");
        _view.CoreWebView2.SetVirtualHostNameToFolderMapping(
            "otocetera.assets",
            ui,
            CoreWebView2HostResourceAccessKind.Deny);
        _view.Source = new Uri("https://otocetera.assets/index.html");
    }

    public void Dispose()
    {
        if (_disposed)
            return;
        RememberProjectLayout();
        _disposed = true;
        StopPrefixWatch();
        _drop?.Dispose();
        _timer.Stop();
        if (_recording)
        {
            var pending = DetachTake();
            if (pending != null)
                StoreTake(pending);
        }
        _pluginsRuntime.Dispose();
        _capture.Dispose();
        _player.Dispose();
        _take.Dispose();
        _audition.Dispose();
        _otoSave.Stop();
        _otoIniSync.Stop();
        _otoRows.Stop();
        _oto.FlushSession();
        _python?.Dispose();
        _analysis?.Dispose();
    }

    void OnMessage(CoreWebView2 sender, CoreWebView2WebMessageReceivedEventArgs args)
    {
        JsonDocument doc;
        try
        {
            doc = JsonDocument.Parse(args.WebMessageAsJson);
        }
        catch (JsonException)
        {
            return;
        }

        using (doc)
        {
            var root = doc.RootElement;
            var type = root.TryGetProperty("type", out var typeValue) ? typeValue.GetString() : null;
            switch (type)
            {
                case "hello":
                    _ = HelloAsync();
                    break;
                case "openFolder":
                    _ = OpenFolderAsync();
                    break;
                case "leaveFolder":
                    LeaveFolder();
                    break;
                case "revealFolder":
                    RevealFolder();
                    break;
                case "pickProjectPlace":
                    _ = PickProjectPlaceAsync(Text(root, "which"));
                    break;
                case "readProjectName":
                    ReadProjectName(Text(root, "parent"));
                    break;
                case "createProject":
                    _ = CreateProjectAsync(Text(root, "parent"), Text(root, "name"), Text(root, "mode"));
                    break;
                case "selectFile":
                    if (root.TryGetProperty("file", out var fileToken) && fileToken.TryGetInt32(out var parsedToken) && parsedToken > 0)
                        _fileToken = parsedToken;
                    SelectFile(Text(root, "name"));
                    break;
                case "preview":
                    EnqueuePreview(
                        Number(root, "t0"),
                        Number(root, "t1"),
                        Count(root, "columns", 800),
                        Count(root, "rows", 320));
                    break;
                case "setDevices":
                    _ = SetDevicesAsync(Text(root, "inputId"), Text(root, "outputId"));
                    break;
                case "wavConvert":
                    SaveWavConvert(root);
                    break;
                case "monitor":
                    _ = MonitorAsync(root.TryGetProperty("on", out var onValue) && onValue.ValueKind == JsonValueKind.True);
                    break;
                case "guide":
                    _ = GuideAsync(
                        Text(root, "note") ?? "C4",
                        (int)Math.Round(Number(root, "semitones")),
                        Number(root, "speed"),
                        Volume(root),
                        loop: false,
                        BpmOf(root),
                        MorasOf(root),
                        CountBeatsOf(root),
                        CountBeatsAfterOf(root),
                        MoraBeatsOf(root));
                    break;
                case "guideStop":
                    if (_recordSession || _recording || _counting)
                        StopRecord();
                    else
                    {
                        _player.Stop();
                        Post(new { type = "guide", playing = false });
                    }
                    break;
                case "guideFile":
                    HandleGuideFile(root);
                    break;
                case "take":
                    _ = HandleTakeAsync(root);
                    break;
                case "record":
                    _ = BeginRecordAsync(root);
                    break;
                case "recordStop":
                    StopRecord();
                    break;
                case "recSettings":
                    SaveRecSettings(root);
                    break;
                case "recList":
                    HandleRec(root);
                    break;
                case "frq":
                    HandleFrq(root);
                    break;
                case "bank":
                    HandleBank(root);
                    break;
                case "pack":
                    if (Text(root, "op") == "zip")
                        _ = PackZipAsync(
                            new PackOmit(Flag(root, "ocp"), Flag(root, "read"), Flag(root, "uspec"), Flag(root, "setParam"), Flag(root, "lbp"), Flag(root, "mac"), Flag(root, "frq"), Flag(root, "pmk"), Flag(root, "frc"), Flag(root, "vs4u"), Flag(root, "w4u"), Flag(root, "llsm"), Flag(root, "mrq")),
                            new PackInstall(Flag(root, "install"), Text(root, "installFolder") ?? "", Text(root, "installDescription") ?? ""),
                            Flag(root, "zip"),
                            Flag(root, "uar"));
                    break;
                case "voice":
                    if (Text(root, "op") == "create")
                        CreateVoice(Text(root, "name"));
                    else
                        SelectVoice(Text(root, "name"));
                    break;
                case "prefix":
                    HandlePrefix(root);
                    break;
                case "prefixColor":
                    HandlePrefixColor(root);
                    break;
                case "bankPick":
                    _ = PickBankAsync(Text(root, "which"));
                    break;
                case "effects":
                    HandleEffects(root);
                    break;
                case "watchMic":
                    _ = WatchMicAsync(root.TryGetProperty("on", out var watchValue) && watchValue.ValueKind == JsonValueKind.True);
                    break;
                case "watchPanels":
                    WatchPanels(
                        root.TryGetProperty("frq", out var frqOpen) && frqOpen.ValueKind == JsonValueKind.True,
                        root.TryGetProperty("oto", out var otoOpen) && otoOpen.ValueKind == JsonValueKind.True);
                    break;
                case "close":
                    _window.Close();
                    break;
                case "caption":
                    _window.PaintCaption(Text(root, "theme") == "dark");
                    break;
                case "layout":
                    SaveLayout(root);
                    break;
                case "openRecent":
                    _ = OpenRecentAsync(Text(root, "path"));
                    break;
                case "template":
                    ApplyTemplate(Text(root, "op"), Text(root, "name"), Text(root, "to"));
                    break;
                case "presetList":
                    EditPresetList(Text(root, "group"), Text(root, "op"), Text(root, "name"), Text(root, "to"));
                    break;
                case "recentFile":
                    EditRecentFile(Text(root, "group"), Text(root, "op"), Text(root, "path"), Text(root, "to"));
                    break;
                case "appearance":
                    SaveAppearance(root);
                    break;
                case "update":
                    _ = HandleUpdateAsync(Text(root, "op"));
                    break;
                case "about":
                    PostAbout();
                    break;
                case "oto":
                    HandleOto(root);
                    break;
                case "plugin":
                    StartPlugin(root);
                    break;
            }
        }
    }

    void MapPlugins()
    {
        if (_view.CoreWebView2 == null)
            return;
        _plugins = PluginCatalog.Load(Path.Combine(AppPaths.DataRoot, "plugins"));
        foreach (var item in _plugins.Items)
        {
            _view.CoreWebView2.SetVirtualHostNameToFolderMapping(
                item.Host,
                item.Directory,
                CoreWebView2HostResourceAccessKind.Deny);
        }
    }

    void PostPlugins()
    {
        Post(new
        {
            type = "plugins",
            items = _plugins.Items.Select(item => new
            {
                id = item.Id,
                title = item.Title,
                origin = item.Origin,
                entry = item.Entry,
            }).ToArray(),
        });
        if (_plugins.Errors.Count > 0)
            Post(new { type = "status", message = string.Join("、", _plugins.Errors) });
    }

    void StartPlugin(JsonElement root)
    {
        var id = Text(root, "id") ?? "";
        var request = Text(root, "request") ?? "";
        var op = Text(root, "op") ?? "";
        var path = Text(root, "path") ?? "";
        var text = Text(root, "text") ?? "";
        var encoding = Text(root, "encoding") ?? "";
        JsonElement? body = root.TryGetProperty("body", out var bodyValue) ? bodyValue.Clone() : null;
        var project = _project ?? _folder;
        var catalog = _plugins;
        _ = Task.Run(async () =>
        {
            var reply = await _pluginsRuntime.Execute(catalog, project, new PluginCall(id, request, op, path, text, encoding, body));
            Post(new
            {
                type = "plugin",
                id,
                request,
                ok = reply.Ok,
                result = reply.Result,
                error = reply.Error,
            });
        });
    }


    void PostStatus(string message) => Post(new { type = "status", message });

    void PostAbout()
    {
        var informational = Assembly.GetExecutingAssembly().GetCustomAttribute<AssemblyInformationalVersionAttribute>()?.InformationalVersion;
        Post(new
        {
            type = "about",
            version = ReleaseTrack.ProductVersion(informational),
            engine = File.Exists(AppPaths.EnginePython) ? "高精度" : "音響",
        });
    }

    static JsonElement Property(JsonElement root, string name) =>
        root.TryGetProperty(name, out var value) ? value : default;

    static double Volume(JsonElement root)
    {
        if (!root.TryGetProperty("volume", out var value) || !value.TryGetDouble(out var parsed))
            return 0.7;
        return Math.Clamp(parsed, 0, 1);
    }

    static int BpmOf(JsonElement root)
    {
        var bpm = Number(root, "bpm");
        return (int)Math.Clamp(Math.Round(bpm <= 0 ? 120 : bpm), 40, 240);
    }

    static int MorasOf(JsonElement root)
    {
        var moras = Number(root, "moras");
        return (int)Math.Clamp(Math.Round(moras <= 0 ? RecTone.DefaultMoras : moras), RecTone.MinMoras, RecTone.MaxMoras);
    }

    static double MoraBeatsOf(JsonElement root)
    {
        if (root.TryGetProperty("moraBeats", out var value) && value.TryGetDouble(out var beats))
            return Math.Clamp(beats, RecTone.MinMoraBeats, RecTone.MaxMoraBeats);
        return RecAppSettings.Load().MoraBeats;
    }

    static int CountBeatsOf(JsonElement root)
    {
        var beats = Number(root, "countBeats");
        return (int)Math.Clamp(Math.Round(beats <= 0 ? RecTone.DefaultCountBeats : beats), RecTone.MinCountBeats, RecTone.MaxCountBeats);
    }

    static int CountBeatsAfterOf(JsonElement root)
    {
        if (root.TryGetProperty("countBeatsAfter", out var after) && after.TryGetDouble(out var parsedAfter))
            return (int)Math.Clamp(Math.Round(parsedAfter), 0, RecTone.MaxCountBeats);
        if (root.TryGetProperty("countWhileMoras", out var legacy) && legacy.ValueKind == JsonValueKind.True)
            return RecTone.DefaultCountBeats;
        return 0;
    }

    static double RecStartAfterOf(JsonElement root)
    {
        if (root.TryGetProperty("recStartAfter", out var value) && value.TryGetDouble(out var seconds))
            return Math.Clamp(seconds, 0, 3);
        return RecAppSettings.Load().RecStartAfter;
    }

    static double RecEndBeforeOf(JsonElement root)
    {
        if (root.TryGetProperty("recEndBefore", out var value) && value.TryGetDouble(out var seconds))
            return Math.Clamp(seconds, 0, 3);
        return RecAppSettings.Load().RecEndBefore;
    }

    bool _keepRatios;
    bool _rememberLayout;
    LayoutNode? _layoutRoot;
    int _layoutSave;
    readonly object _layoutSaveGate = new();

    void SaveLayout(JsonElement message)
    {
        if (!message.TryGetProperty("root", out var body))
            return;
        LayoutNode? root = null;
        if (body.ValueKind is not JsonValueKind.Null and not JsonValueKind.Undefined)
        {
            try
            {
                root = JsonSerializer.Deserialize<LayoutNode>(body.GetRawText(), JsonFiles.Options);
            }
            catch (JsonException)
            {
                return;
            }
        }

        root = EditorLayout.ReplaceRetired(root);
        if (root != null && !EditorLayout.IsValid(root))
            return;
        _keepRatios = message.TryGetProperty("keepRatios", out var keep) && keep.ValueKind == JsonValueKind.True;
        _layoutRoot = root;
        _rememberLayout = true;
        var generation = Interlocked.Increment(ref _layoutSave);
        var snapshot = root;
        var keepRatios = _keepRatios;
        var project = _projectFile;
        _ = Task.Run(() =>
        {
            lock (_layoutSaveGate)
            {
                if (generation != Volatile.Read(ref _layoutSave))
                    return;
                EditorLayoutStore.Save(snapshot, keepRatios);
                if (!string.IsNullOrEmpty(project))
                    ProjectLayoutStore.Save(ProjectLayoutStore.FilePath, project, snapshot, keepRatios);
            }
        });
    }

    void PostLayout()
    {
        if (!EditorLayoutStore.TryLoad(out var root, out var keep))
            return;
        _layoutRoot = root;
        _keepRatios = keep;
        Post(new { type = "layout", root, keepRatios = keep });
    }

    // プロジェクトを開いたときだけ、見た目の「起動時の表示パネル」を当てる。
    void ApplyStartupPanels()
    {
        AppAppearance.Load();
        LayoutNode? root = null;
        var keep = false;
        if (AppAppearance.StartupPanels == PanelStartup.Restore)
        {
            if (string.IsNullOrEmpty(_projectFile) || !ProjectLayoutStore.TryLoad(ProjectLayoutStore.FilePath, _projectFile, out root, out keep))
            {
                root = null;
                keep = false;
            }
        }
        else if (AppAppearance.StartupPanels == PanelStartup.Template)
        {
            if (!TryTemplateLayout(AppAppearance.StartupTemplate, out root, out keep))
            {
                Post(new { type = "failed", message = "配置テンプレートがありません。" });
                root = null;
                keep = false;
            }
        }

        root = EditorLayout.WithExplorer(EditorLayout.ReplaceRetired(root));
        if (!EditorLayout.IsValid(root))
            root = null;
        _layoutRoot = root;
        _keepRatios = keep;
        _rememberLayout = false;
        var generation = Interlocked.Increment(ref _layoutSave);
        lock (_layoutSaveGate)
        {
            if (generation == Volatile.Read(ref _layoutSave))
                EditorLayoutStore.Save(root, keep);
        }

        Post(new { type = "layout", root, keepRatios = keep, force = true });
    }

    void RememberProjectLayout()
    {
        if (string.IsNullOrEmpty(_projectFile))
            return;
        if (AppAppearance.StartupPanels != PanelStartup.Restore && !_rememberLayout)
            return;
        var project = _projectFile;
        var root = _layoutRoot;
        var keep = _keepRatios;
        lock (_layoutSaveGate)
            ProjectLayoutStore.Save(ProjectLayoutStore.FilePath, project, root, keep);
    }

    bool TryTemplateLayout(string? name, out LayoutNode? root, out bool keep)
    {
        root = null;
        keep = false;
        var found = LayoutTemplateStore.Load().FirstOrDefault(template => template.Name == name);
        if (found != null)
        {
            root = EditorLayout.Clone(found.Root);
            keep = found.KeepRatios;
            return EditorLayout.IsValid(root);
        }

        if (name == LayoutTemplate.BuiltInName && LayoutTemplateStore.Catalog().Any(template => template.Name == name))
        {
            root = EditorLayout.CreateDefault();
            return true;
        }

        if (name == LayoutTemplate.RecordingName && LayoutTemplateStore.Catalog().Any(template => template.Name == name))
        {
            root = EditorLayout.CreateRecording();
            return true;
        }

        return false;
    }

    void EditPresetList(string? group, string? op, string? name, string? to)
    {
        var error = group switch
        {
            "oto" or "cvvc" => _oto.EditPresets(group, op, name, to),
            "effects" => EditEffectPresets(op, name, to),
            _ => "プリセットがありません。",
        };
        if (error != null)
            Post(new { type = "failed", message = error });
        PostPresetLists();
        if (group is "oto" or "cvvc")
            PostOto();
        if (group == "effects")
            PostEffects(false);
    }

    static string? EditEffectPresets(string? op, string? name, string? to) => op switch
    {
        "rename" => EffectRackPresetStore.Commit((stored, order) =>
        {
            var from = (name ?? "").Trim();
            if (stored.All(preset => preset.Name != from))
            {
                var factory = EffectRackPreset.BuiltIns.FirstOrDefault(preset => preset.Name == from);
                if (factory != null && order.Contains(from))
                    stored.Add(factory.CloneAsUser(from));
            }

            return NamedCatalog.TryRename(
                stored,
                order,
                preset => preset.Name,
                (preset, next) => preset.Name = next,
                _ => false,
                name,
                to,
                EffectRackPreset.IsReservedName);
        }),
        "delete" => EffectRackPresetStore.Commit((stored, order) => NamedCatalog.TryDelete(
            stored,
            order,
            preset => preset.Name,
            _ => false,
            name)),
        "move" => EffectRackPresetStore.Commit((stored, order) => NamedCatalog.TryMove(order, name, to == "up" ? -1 : 1)),
        _ => "プリセットがありません。",
    };

    void PostPresetLists()
    {
        Post(new
        {
            type = "presetLists",
            groups = new object[]
            {
                PresetGroup("oto", OtoPresetStore.Catalog()),
                PresetGroup("cvvc", CvvcPresetStore.Catalog()),
                PresetGroup("effects", EffectRackPresetStore.Catalog()),
            },
        });
    }

    static object PresetGroup(string id, IEnumerable<NamedCatalog.Item> items) => new
    {
        id,
        items = items.Select(item => new { name = item.Name, builtIn = item.BuiltIn }).ToArray(),
    };

    void PostTemplates()
    {
        var items = LayoutTemplateStore.Catalog()
            .Select(template => new { name = template.Name, builtIn = template.BuiltIn })
            .ToArray();
        Post(new { type = "templates", items });
    }

    void ApplyTemplate(string? op, string? name, string? to)
    {
        if (op is "save" or "rename" or "delete" or "move")
        {
            var error = op switch
            {
                "save" => SaveTemplate(name),
                "rename" => EditTemplates((stored, order) => LayoutTemplateStore.TryRename(stored, order, name, to)),
                "delete" => EditTemplates((stored, order) => LayoutTemplateStore.TryDelete(stored, order, name)),
                _ => EditTemplates((stored, order) => LayoutTemplateStore.TryMove(order, name, to == "up" ? -1 : 1)),
            };
            if (error != null)
                Post(new { type = "failed", message = error });
            else if (op is "rename" or "delete")
                FollowStartupTemplate(op, name, to);
            PostTemplates();
            return;
        }

        if (!TryTemplateLayout(name, out var root, out var keep))
        {
            Post(new { type = "failed", message = "配置テンプレートがありません。" });
            return;
        }

        root = EditorLayout.WithExplorer(root);
        _layoutRoot = root;
        _keepRatios = keep;
        _rememberLayout = true;
        var generation = Interlocked.Increment(ref _layoutSave);
        RememberProjectLayout();
        lock (_layoutSaveGate)
        {
            if (generation == Volatile.Read(ref _layoutSave))
                EditorLayoutStore.Save(root, keep);
        }

        Post(new { type = "layout", root, keepRatios = keep });
    }

    void FollowStartupTemplate(string op, string? name, string? to)
    {
        var current = AppAppearance.StartupTemplate;
        var from = (name ?? "").Trim();
        if (current.Length == 0 || current != from)
            return;
        var next = op == "rename" ? (to ?? "").Trim() : FallbackStartupTemplate(from);
        AppAppearance.SaveStartup(AppAppearance.StartupPanels, next);
        PostAppearance();
    }

    static string FallbackStartupTemplate(string removed)
    {
        var names = LayoutTemplateStore.Catalog().Select(item => item.Name).Where(item => !string.IsNullOrEmpty(item)).ToList();
        if (names.Contains(LayoutTemplate.BuiltInName) && LayoutTemplate.BuiltInName != removed)
            return LayoutTemplate.BuiltInName;
        return names.FirstOrDefault(item => item != removed) ?? "";
    }

    string? EditTemplates(Func<List<LayoutTemplate>, List<string>, string?> edit)
    {
        var stored = LayoutTemplateStore.Load().ToList();
        var order = LayoutTemplateStore.Catalog().Select(template => template.Name).ToList();
        var error = edit(stored, order);
        if (error != null)
            return error;
        try
        {
            LayoutTemplateStore.Persist(stored, order);
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            return ex.Message;
        }

        return null;
    }

    string? SaveTemplate(string? name)
    {
        var error = PresetUi.BasicNameError(name ?? "");
        if (error != null)
            return error;
        var trimmed = (name ?? "").Trim();
        if (!EditorLayoutStore.TryLoad(out var root, out var keep))
        {
            root = null;
            keep = _keepRatios;
        }

        return EditTemplates((stored, order) =>
        {
            var index = stored.FindIndex(template => template.Name == trimmed);
            var next = new LayoutTemplate { Name = trimmed, Root = root, KeepRatios = keep };
            if (index >= 0)
                stored[index] = next;
            else
            {
                stored.Add(next);
                if (!order.Contains(trimmed))
                    order.Add(trimmed);
            }

            return null;
        });
    }

    void PostAppearance()
    {
        AppAppearance.Load();
        Post(new
        {
            type = "appearance",
            theme = AppAppearance.Theme switch
            {
                AppThemeChoice.Light => "light",
                AppThemeChoice.Dark => "dark",
                _ => "system",
            },
            accent = AppAppearance.Accent?.ToHex(),
            scale = AppAppearance.Scale,
            lockPanels = AppAppearance.LockPanels,
            startupPanels = PanelStartupText.FileName(AppAppearance.StartupPanels),
            startupTemplate = AppAppearance.StartupTemplate,
            explorerFiles = AppAppearance.ExplorerFiles,
        });
    }

    void SaveAppearance(JsonElement root)
    {
        var theme = Text(root, "theme") switch
        {
            "light" => AppThemeChoice.Light,
            "dark" => AppThemeChoice.Dark,
            _ => AppThemeChoice.System,
        };
        AppAppearance.SaveTheme(theme);
        var accent = Text(root, "accent");
        AppAppearance.SaveAccent(RgbColor.TryParse(accent, out var color) ? color : null);
        if (root.TryGetProperty("scale", out var scale) && scale.TryGetDouble(out var value))
            AppAppearance.SaveScale(value);
        if (root.TryGetProperty("lockPanels", out var locked) && locked.ValueKind is JsonValueKind.True or JsonValueKind.False)
            AppAppearance.SaveLockPanels(locked.ValueKind == JsonValueKind.True);
        if (root.TryGetProperty("startupPanels", out var panels))
        {
            var template = root.TryGetProperty("startupTemplate", out var startupTemplate) ? startupTemplate.GetString() : AppAppearance.StartupTemplate;
            AppAppearance.SaveStartup(PanelStartupText.Parse(panels.GetString()), template);
        }
        if (root.TryGetProperty("explorerFiles", out var explorerFiles) && explorerFiles.ValueKind == JsonValueKind.Array)
        {
            var kinds = new List<string>();
            foreach (var item in explorerFiles.EnumerateArray())
            {
                if (item.ValueKind == JsonValueKind.String)
                    kinds.Add(item.GetString() ?? "");
            }

            AppAppearance.SaveExplorerFiles(kinds.ToArray());
        }
    }

    void StopEngines()
    {
        _python?.Dispose();
        _python = null;
        _analysis?.Dispose();
        _analysis = null;
    }

    void Post(object payload, int? previewGen = null, int? otoGen = null, int? otoRowGen = null, int? otoPatchGen = null)
    {
        if (_disposed)
            return;
        var start = false;
        lock (_postGate)
        {
            _outbound.Enqueue(new Outbound(payload, previewGen, otoGen, otoRowGen, otoPatchGen));
            if (_draining == 0)
            {
                _draining = 1;
                start = true;
            }
        }

        if (start)
            _ = Task.Run(DrainPosts);
    }

    void DrainPosts()
    {
        while (true)
        {
            Outbound item;
            lock (_postGate)
            {
                if (_outbound.Count == 0 || _disposed)
                {
                    _draining = 0;
                    return;
                }

                item = _outbound.Dequeue();
            }

            if (Stale(item))
                continue;
            string json;
            try
            {
                json = JsonSerializer.Serialize(item.Payload, Json);
            }
            catch (Exception ex) when (ex is NotSupportedException or JsonException)
            {
                continue;
            }

            if (_disposed || Stale(item))
                continue;
            _queue.TryEnqueue(() => Deliver(json));
        }
    }

    bool Stale(Outbound item)
    {
        if (item.PreviewGen is int preview && preview != Volatile.Read(ref _previewGen))
            return true;
        if (item.OtoGen is int oto && oto != Volatile.Read(ref _otoGen))
            return true;
        if (item.OtoRowGen is int row && row != Volatile.Read(ref _otoRowGen))
            return true;
        if (item.OtoPatchGen is int patch && patch != Volatile.Read(ref _otoPatchGen))
            return true;
        return false;
    }

    void Deliver(string json)
    {
        if (_disposed || !_ready || _view.CoreWebView2 == null)
            return;
        _view.CoreWebView2.PostWebMessageAsJson(json);
    }

    static double Number(JsonElement root, string name) =>
        root.TryGetProperty(name, out var value) && value.TryGetDouble(out var parsed) ? parsed : 0;

    static double? OptionalNumber(JsonElement root, string name) =>
        root.TryGetProperty(name, out var value) && value.TryGetDouble(out var parsed) ? parsed : null;

    static int Count(JsonElement root, string name, int fallback)
    {
        if (!root.TryGetProperty(name, out var value) || !value.TryGetInt32(out var parsed))
            return fallback;
        return parsed;
    }

    static string? Text(JsonElement root, string name) =>
        root.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.String ? value.GetString() : null;

    static bool Flag(JsonElement root, string name) =>
        root.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.True;
}
