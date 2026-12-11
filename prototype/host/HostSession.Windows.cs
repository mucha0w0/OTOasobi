using System.Globalization;
using System.Runtime.InteropServices;
using System.Text.Json;
using Microsoft.UI.Dispatching;
using Microsoft.UI.Xaml.Controls;
using Microsoft.Web.WebView2.Core;
using OTOcetera;
using WinRT.Interop;

namespace OTOcetera.Host;

sealed partial class HostSession
{
    readonly List<PageSlot> _pages = [];
    readonly List<SubSlot> _subs = [];
    readonly HashSet<string> _keepOnClose = new(StringComparer.Ordinal);
    List<LayoutWindow> _layoutWindows = [];
    bool _layoutLoaded;
    bool _shuttingDown;
    string? _postOnly;
    CoreWebView2Environment? _environment;
    PaneDrag? _drag;
    DispatcherQueueTimer? _dragTimer;
    string[] _viewSelected = [];
    string _viewActive = "";
    string _viewAnchor = "";
    int _viewFocus = -1;
    string _viewPinned = "";
    double _viewT0;
    double _viewT1;

    sealed class PageSlot
    {
        public string Id { get; init; } = "";
        public WebView2 View { get; init; } = null!;
        public nint Hwnd { get; set; }
        public bool Mic { get; set; }
        public bool Frq { get; set; }
        public bool Oto { get; set; }
    }

    sealed class SubSlot(string id, SubWindow window)
    {
        public string Id { get; } = id;
        public SubWindow Window { get; } = window;
    }

    sealed class PaneDrag
    {
        public string From { get; init; } = "";
        public string Pane { get; init; } = "";
        public double Width { get; init; }
        public double Height { get; init; }
        public string Over { get; set; } = "";
        public int X { get; set; }
        public int Y { get; set; }
    }

    void RegisterMain()
    {
        _pages.Add(new PageSlot
        {
            Id = "main",
            View = _view,
            Hwnd = WindowNative.GetWindowHandle(_window),
        });
    }

    public async Task AttachSubAsync(SubWindow window, WebView2 view, string id)
    {
        var page = new PageSlot
        {
            Id = id,
            View = view,
            Hwnd = WindowNative.GetWindowHandle(window),
        };
        _pages.Add(page);
        try
        {
            if (!await PrepareView(view))
                _pages.Remove(page);
            else
                view.Source = UiUri(id);
        }
        catch (Exception)
        {
            _pages.Remove(page);
        }
    }

    async Task<bool> PrepareView(WebView2 view)
    {
        if (_environment == null)
        {
            var folder = Path.Combine(AppPaths.DataRoot, "probe-webview");
            Directory.CreateDirectory(folder);
            _environment = await CoreWebView2Environment.CreateWithOptionsAsync(null, folder, null);
        }

        await view.EnsureCoreWebView2Async(_environment);
        if (_disposed || view.CoreWebView2 == null)
            return false;
        var core = view.CoreWebView2;
        core.Settings.IsStatusBarEnabled = false;
        core.Settings.IsZoomControlEnabled = false;
        AppAppearance.Load();
        await core.AddScriptToExecuteOnDocumentCreatedAsync(
            "document.documentElement.style.zoom='" + AppAppearance.Scale.ToString(CultureInfo.InvariantCulture) + "';" +
            "document.documentElement.dataset.panelsLocked='" + (AppAppearance.LockPanels ? "1" : "") + "';");
        core.WebMessageReceived += OnMessage;
        if (string.IsNullOrWhiteSpace(Environment.GetEnvironmentVariable("OTOCETERA_UI_URL")))
        {
            var ui = Path.Combine(AppContext.BaseDirectory, "ui");
            core.SetVirtualHostNameToFolderMapping("otocetera.assets", ui, CoreWebView2HostResourceAccessKind.Deny);
        }

        MapPlugins(core);
        return true;
    }

    static Uri UiUri(string? subId)
    {
        var raw = Environment.GetEnvironmentVariable("OTOCETERA_UI_URL");
        if (!string.IsNullOrWhiteSpace(raw))
        {
            var builder = new UriBuilder(raw);
            if (subId == null)
                return builder.Uri;
            var query = builder.Query.StartsWith("?", StringComparison.Ordinal) ? builder.Query[1..] : builder.Query;
            var extra = "role=sub&id=" + Uri.EscapeDataString(subId);
            builder.Query = string.IsNullOrEmpty(query) ? extra : query + "&" + extra;
            return builder.Uri;
        }

        if (subId == null)
            return new Uri("https://otocetera.assets/index.html");
        return new Uri("https://otocetera.assets/index.html?role=sub&id=" + Uri.EscapeDataString(subId));
    }

    public void OnSubClosed(string id) => _queue.TryEnqueue(() => FinishSubClose(id));

    void FinishSubClose(string id)
    {
        var keep = _shuttingDown || _keepOnClose.Remove(id);
        DetachPage(id);
        _subs.RemoveAll(item => item.Id == id);
        if (keep || _disposed)
            return;
        _layoutWindows = _layoutWindows.Where(item => item.Id != id).ToList();
        _rememberLayout = true;
        PersistForest();
        Post(ForestPayload(true));
    }

    void DetachPage(string id)
    {
        var page = _pages.FirstOrDefault(item => item.Id == id);
        if (page == null)
            return;
        if (page.View.CoreWebView2 != null)
            page.View.CoreWebView2.WebMessageReceived -= OnMessage;
        page.Mic = false;
        page.Frq = false;
        page.Oto = false;
        _pages.Remove(page);
        RecomputeWatch();
    }

    void HideSubs()
    {
        foreach (var sub in _subs.ToList())
            CloseHwnd(sub.Id);
    }

    void CloseHwnd(string id)
    {
        var sub = _subs.FirstOrDefault(item => item.Id == id);
        if (sub == null)
            return;
        _keepOnClose.Add(id);
        sub.Window.Close();
    }

    void OpenSub()
    {
        if (_disposed || _shuttingDown || string.IsNullOrEmpty(_folder))
            return;
        var id = NextSubId();
        var windows = EditorLayout.CloneWindows(_layoutWindows);
        windows.Add(new LayoutWindow { Id = id, Root = null });
        if (!EditorLayout.IsValidForest(_layoutRoot, windows))
            return;
        _layoutWindows = windows;
        _rememberLayout = true;
        PersistForest();
        Post(ForestPayload(true));
        CreateSub(id);
    }

    void CreateSub(string id)
    {
        if (_subs.Any(item => item.Id == id))
            return;
        var window = new SubWindow(this, id);
        var origin = _window.AppWindow.Position;
        var step = _subs.Count + 1;
        window.AppWindow.Move(new global::Windows.Graphics.PointInt32(origin.X + 32 * step, origin.Y + 32 * step));
        window.AppWindow.Resize(new global::Windows.Graphics.SizeInt32(960, 640));
        _subs.Add(new SubSlot(id, window));
        window.Activate();
    }

    string NextSubId()
    {
        var used = new HashSet<string>(StringComparer.Ordinal);
        foreach (var window in _layoutWindows)
        {
            if (window.Id != null)
                used.Add(window.Id);
        }

        for (var n = 1; n < 10000; n++)
        {
            var id = "s" + n.ToString(CultureInfo.InvariantCulture);
            if (!used.Contains(id))
                return id;
        }

        return "s1";
    }

    void SyncSubWindows()
    {
        if (_shuttingDown)
            return;
        if (string.IsNullOrEmpty(_folder))
        {
            HideSubs();
            return;
        }

        var wanted = new HashSet<string>(StringComparer.Ordinal);
        foreach (var window in _layoutWindows)
        {
            if (!string.IsNullOrEmpty(window.Id))
                wanted.Add(window.Id);
        }

        foreach (var sub in _subs.ToList())
        {
            if (!wanted.Contains(sub.Id))
                CloseHwnd(sub.Id);
        }

        foreach (var id in wanted)
        {
            if (_subs.All(item => item.Id != id))
                CreateSub(id);
        }
    }

    void PaintAll(bool dark)
    {
        _window.PaintCaption(dark);
        foreach (var sub in _subs)
            sub.Window.PaintCaption(dark);
    }

    void PersistForest()
    {
        var generation = Interlocked.Increment(ref _layoutSave);
        var root = EditorLayout.Clone(_layoutRoot);
        var windows = EditorLayout.CloneWindows(_layoutWindows);
        var keep = _keepRatios;
        var project = _projectFile;
        _ = Task.Run(() =>
        {
            lock (_layoutSaveGate)
            {
                if (generation != Volatile.Read(ref _layoutSave))
                    return;
                EditorLayoutStore.Save(root, keep, windows);
                if (!string.IsNullOrEmpty(project))
                    ProjectLayoutStore.Save(ProjectLayoutStore.FilePath, project, root, keep, windows);
            }
        });
    }

    object ForestPayload(bool force) => new
    {
        type = "layout",
        root = _layoutRoot,
        windows = _layoutWindows.Select(item => new { id = item.Id, root = item.Root }).ToArray(),
        keepRatios = _keepRatios,
        force,
    };

    object ViewPayload() => new
    {
        type = "view",
        selected = _viewSelected,
        active = _viewActive,
        anchor = _viewAnchor,
        focus = _viewFocus,
        pinnedAlias = _viewPinned,
        t0 = _viewT0,
        t1 = _viewT1,
    };

    void PushView(string id)
    {
        _postOnly = id;
        try
        {
            Post(new { type = "page", id });
            PostPlugins();
            Post(ForestPayload(true));
            PostCapture();
            PostRecSettings();
            PostWavConvert();
            PostEffects(true);
            PostRecent();
            PostTemplates();
            PostPresetLists();
            PostKeptFiles();
            PostAppearance();
            if (!string.IsNullOrEmpty(_folder))
            {
                PostFiles();
                var name = string.IsNullOrEmpty(_wavPath) ? null : Path.GetFileName(_wavPath);
                if (!string.IsNullOrEmpty(name))
                    PostOpened(name);
                PostOto();
                PostRec();
                PostPrefix();
                PostFrqCount();
                PostGuide();
                if (!string.IsNullOrEmpty(_analyzingName))
                    Post(new { type = "analyzing", name = _analyzingName });
            }

            Post(ViewPayload());
        }
        finally
        {
            _postOnly = null;
        }
    }

    void PostOthers(string except, object payload)
    {
        foreach (var page in _pages)
        {
            if (page.Id == except)
                continue;
            Post(payload, target: page.Id);
        }
    }

    string ViewIdOf(CoreWebView2 sender)
    {
        foreach (var page in _pages)
        {
            if (page.View.CoreWebView2 == sender)
                return page.Id;
        }

        return "main";
    }

    void NoteMic(string viewId, bool on)
    {
        var page = _pages.FirstOrDefault(item => item.Id == viewId);
        if (page == null)
            return;
        page.Mic = on;
        RecomputeWatch();
    }

    void NotePanels(string viewId, bool frq, bool oto)
    {
        var page = _pages.FirstOrDefault(item => item.Id == viewId);
        if (page == null)
            return;
        page.Frq = frq;
        page.Oto = oto;
        RecomputeWatch();
    }

    void RecomputeWatch()
    {
        var mic = _pages.Any(item => item.Mic);
        var frq = _pages.Any(item => item.Frq);
        var oto = _pages.Any(item => item.Oto);
        if (mic != _watch)
            _ = WatchMicAsync(mic);
        if (frq != _frqOpen || oto != _otoTable)
            WatchPanels(frq, oto);
    }

    void RelayView(JsonElement root, string from)
    {
        if (root.TryGetProperty("selected", out var selected) && selected.ValueKind == JsonValueKind.Array)
        {
            var names = new List<string>();
            foreach (var item in selected.EnumerateArray())
            {
                if (item.ValueKind == JsonValueKind.String && item.GetString() is string name)
                    names.Add(name);
            }

            _viewSelected = names.ToArray();
        }

        _viewActive = Text(root, "active") ?? "";
        _viewAnchor = Text(root, "anchor") ?? "";
        _viewFocus = (int)Math.Round(Number(root, "focus"));
        _viewPinned = Text(root, "pinnedAlias") ?? "";
        _viewT0 = Number(root, "t0");
        _viewT1 = Number(root, "t1");
        PostOthers(from, ViewPayload());
    }

    bool TryReadNode(JsonElement message, string name, out LayoutNode? node)
    {
        node = null;
        if (!message.TryGetProperty(name, out var body))
            return false;
        if (body.ValueKind is JsonValueKind.Null or JsonValueKind.Undefined)
            return true;
        try
        {
            node = JsonSerializer.Deserialize<LayoutNode>(body.GetRawText(), JsonFiles.Options);
            return true;
        }
        catch (JsonException)
        {
            return false;
        }
    }

    bool TryReadWindows(JsonElement message, out List<LayoutWindow> windows)
    {
        windows = [];
        if (!message.TryGetProperty("windows", out var body) || body.ValueKind != JsonValueKind.Array)
            return true;
        foreach (var item in body.EnumerateArray())
        {
            if (!TryReadNode(item, "root", out var root))
                return false;
            windows.Add(new LayoutWindow { Id = Text(item, "id"), Root = root });
        }

        return true;
    }

    void HandlePaneDrag(JsonElement root, string viewId)
    {
        var op = Text(root, "op");
        if (op == "start")
        {
            _drag = new PaneDrag
            {
                From = viewId,
                Pane = Text(root, "pane") ?? "",
                Width = Number(root, "width"),
                Height = Number(root, "height"),
                Over = viewId,
            };
            EnsureDragTimer();
            _dragTimer!.Start();
            return;
        }

        if (_drag == null)
            return;
        if (op == "cancel")
        {
            var from = _drag.From;
            StopDrag();
            Post(new { type = "paneDrag", op = "cancel" }, target: from);
            return;
        }

        if (op == "placed")
        {
            var from = _drag.From;
            StopDrag();
            Post(new { type = "paneDrag", op = "done" }, target: from);
        }
    }

    void EnsureDragTimer()
    {
        if (_dragTimer != null)
            return;
        _dragTimer = _queue.CreateTimer();
        _dragTimer.Interval = TimeSpan.FromMilliseconds(16);
        _dragTimer.IsRepeating = true;
        _dragTimer.Tick += (_, _) => TrackDrag();
    }

    void StopDrag()
    {
        _dragTimer?.Stop();
        _drag = null;
    }

    void TrackDrag()
    {
        var drag = _drag;
        if (drag == null)
            return;
        if ((GetAsyncKeyState(1) & 0x8000) == 0)
        {
            var over = drag.Over;
            var x = drag.X;
            var y = drag.Y;
            var from = drag.From;
            var pane = drag.Pane;
            var width = drag.Width;
            var height = drag.Height;
            StopDrag();
            if (over == from)
                Post(new { type = "paneDrag", op = "drop", x, y }, target: from);
            else if (over.Length == 0)
                Post(new { type = "paneDrag", op = "cancel" }, target: from);
            else
                Post(new { type = "paneDrop", window = over, x, y, pane, width, height, from }, target: over);
            return;
        }

        if (!GetCursorPos(out var point))
            return;
        var hit = WindowFromPoint(point);
        var overId = "";
        nint hwnd = 0;
        foreach (var page in _pages)
        {
            if (page.Hwnd != 0 && ContainsHwnd(page.Hwnd, hit))
            {
                overId = page.Id;
                hwnd = page.Hwnd;
                break;
            }
        }

        var clientX = 0;
        var clientY = 0;
        if (hwnd != 0)
        {
            var client = point;
            ScreenToClient(hwnd, ref client);
            var scale = AppAppearance.Scale;
            if (scale < 0.5 || scale > 2)
                scale = 1;
            clientX = (int)Math.Round(client.X / scale);
            clientY = (int)Math.Round(client.Y / scale);
        }

        if (overId == drag.Over && clientX == drag.X && clientY == drag.Y)
            return;
        drag.Over = overId;
        drag.X = clientX;
        drag.Y = clientY;
        Post(new { type = "paneHover", window = overId, x = clientX, y = clientY, pane = drag.Pane, width = drag.Width, height = drag.Height, from = drag.From });
    }

    // オーナーまでは辿らない。GetParent はオーナーを返すので、サブの上がメインになる。
    static bool ContainsHwnd(nint root, nint hit)
    {
        if (hit == 0 || root == 0)
            return false;
        if (GetAncestor(hit, 2) == root)
            return true;
        var current = hit;
        while (IsChildWindow(current))
        {
            current = GetParent(current);
            if (current == 0)
                return false;
            if (current == root)
                return true;
        }

        return current == root;
    }

    static bool IsChildWindow(nint hwnd) => (GetWindowLong(hwnd, -16) & 0x40000000) != 0;

    [StructLayout(LayoutKind.Sequential)]
    struct PointWin
    {
        public int X;
        public int Y;
    }

    [DllImport("user32.dll")]
    static extern bool GetCursorPos(out PointWin point);

    [DllImport("user32.dll")]
    static extern nint WindowFromPoint(PointWin point);

    [DllImport("user32.dll")]
    static extern bool ScreenToClient(nint hwnd, ref PointWin point);

    [DllImport("user32.dll")]
    static extern nint GetParent(nint hwnd);

    [DllImport("user32.dll", EntryPoint = "GetWindowLongW")]
    static extern int GetWindowLong(nint hwnd, int index);

    [DllImport("user32.dll")]
    static extern nint GetAncestor(nint hwnd, uint flags);

    [DllImport("user32.dll")]
    static extern short GetAsyncKeyState(int virtualKey);
}
