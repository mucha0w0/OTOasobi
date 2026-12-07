using System.Runtime.InteropServices;
using Microsoft.UI.Windowing;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Media;
using Windows.UI;
using WinRT.Interop;

namespace Otoasobi.Host;

public sealed partial class MainWindow : Window
{
    const int WhMouseLl = 14;
    const int WmMouseMove = 0x0200;
    const int WmLButtonUp = 0x0202;
    const int SwRestore = 9;
    const int MonitorDefaultNull = 0;
    const int MonitorDefaultNearest = 2;
    const uint SwpMove = 0x0001 | 0x0004 | 0x0010;

    const int MinWidth = 960;
    const int MinHeight = 640;

    readonly HostSession _session;
    readonly Microsoft.UI.Dispatching.DispatcherQueue _ui;
    MouseHookProc? _dragHookProc;
    nint _dragHook;
    nint _dragHwnd;
    int _dragAnchorX;
    int _dragAnchorY;
    int _dragOriginX;
    int _dragOriginY;
    int _dragMaxWidth;
    bool _dragZoomed;
    bool _dragAnchored;
    bool _dragBusy;

    public event Action? MaximizedChanged;

    public MainWindow()
    {
        InitializeComponent();
        Title = "オトアソビ";
        AppWindow.Title = "オトアソビ";
        HideChrome();
        Activated += (_, _) => HideChrome();
        AppWindow.Changed += (_, args) =>
        {
            if (args.DidPresenterChange)
                MaximizedChanged?.Invoke();
        };
        if (AppWindow.Presenter is OverlappedPresenter presenter)
            KeepMinimum(presenter);
        _ui = DispatcherQueue;

        AppWindow.Resize(new Windows.Graphics.SizeInt32(1280, 800));
        _session = new HostSession(this, View, ShowMissing);
        Closed += (_, _) =>
        {
            EndDrag();
            _session.Dispose();
        };
        _ = _session.AttachAsync();
    }

    public bool IsMaximized =>
        AppWindow.Presenter is OverlappedPresenter presenter && presenter.State == OverlappedPresenterState.Maximized;

    public void WindowCommand(string? op)
    {
        if (AppWindow.Presenter is not OverlappedPresenter presenter)
            return;
        switch (op)
        {
            case "minimize":
                presenter.Minimize();
                break;
            case "maximize":
                if (presenter.State == OverlappedPresenterState.Maximized)
                    presenter.Restore();
                else
                    presenter.Maximize();
                break;
            case "drag":
                DragWindow();
                break;
        }
    }

    public void PaintCaption(bool dark)
    {
        var ground = dark ? Color.FromArgb(255, 22, 22, 22) : Color.FromArgb(255, 244, 244, 245);
        Root.Background = new SolidColorBrush(ground);
    }

    void HideChrome()
    {
        if (AppWindow.Presenter is OverlappedPresenter presenter)
            presenter.SetBorderAndTitleBar(true, false);
    }

    void ShowMissing(string message)
    {
        View.Visibility = Visibility.Collapsed;
        MissingRuntimeText.Text = message;
        MissingRuntime.Visibility = Visibility.Visible;
    }

    void CloseClicked(object sender, RoutedEventArgs args) => Close();

    void DragWindow()
    {
        // WebView からの移動要求は、ボタンを離したあとに Windows の移動へ渡ると追従が遅れる。
        // 押しているあいだは位置を合わせ、離したときに端ならスナップする。
        if (AppWindow.Presenter is OverlappedPresenter presenter)
            KeepMinimum(presenter);
        if (_dragHook != 0 || (GetAsyncKeyState(1) & 0x8000) == 0)
            return;
        var hwnd = WindowNative.GetWindowHandle(this);
        if (!GetWindowRect(hwnd, out var rect))
            return;
        _dragHwnd = hwnd;
        _dragOriginX = rect.Left;
        _dragOriginY = rect.Top;
        _dragMaxWidth = rect.Right - rect.Left;
        _dragZoomed = IsZoomed(hwnd);
        _dragAnchored = false;
        _dragHookProc = OnMouseHook;
        _dragHook = SetWindowsHookEx(WhMouseLl, _dragHookProc, 0, 0);
        if (_dragHook == 0)
        {
            _dragHookProc = null;
            _dragHwnd = 0;
        }
    }

    void EndDrag()
    {
        var hook = _dragHook;
        _dragHook = 0;
        _dragHwnd = 0;
        _dragZoomed = false;
        _dragAnchored = false;
        if (hook != 0)
            UnhookWindowsHookEx(hook);
        _dragHookProc = null;
    }

    nint OnMouseHook(int code, nint wParam, nint lParam)
    {
        if (code >= 0 && !_dragBusy)
        {
            _dragBusy = true;
            try
            {
                TrackDrag((int)wParam, lParam);
            }
            catch
            {
                EndDrag();
            }
            finally
            {
                _dragBusy = false;
            }
        }
        return CallNextHookEx(_dragHook, code, wParam, lParam);
    }

    void TrackDrag(int message, nint lParam)
    {
        if (_dragHwnd == 0)
            return;
        if (message == WmLButtonUp || (GetAsyncKeyState(1) & 0x8000) == 0)
        {
            var point = Marshal.PtrToStructure<MouseHookPoint>(lParam);
            EndDrag();
            var x = point.X;
            var y = point.Y;
            _ui.TryEnqueue(() => SnapReleased(x, y));
            return;
        }
        if (message != WmMouseMove)
            return;
        var move = Marshal.PtrToStructure<MouseHookPoint>(lParam);
        MoveDraggedWindow(move.X, move.Y);
    }

    void MoveDraggedWindow(int x, int y)
    {
        if (!_dragAnchored)
        {
            _dragAnchorX = x;
            _dragAnchorY = y;
            _dragAnchored = true;
            return;
        }
        if (_dragZoomed)
        {
            var offX = _dragAnchorX - _dragOriginX;
            var offY = _dragAnchorY - _dragOriginY;
            var maxWidth = Math.Max(1, _dragMaxWidth);
            _dragZoomed = false;
            ShowWindow(_dragHwnd, SwRestore);
            if (!GetWindowRect(_dragHwnd, out var restored))
                return;
            var restoredWidth = restored.Right - restored.Left;
            _dragOriginX = x - (int)(offX / (double)maxWidth * restoredWidth);
            _dragOriginY = y - offY;
            _dragAnchorX = x;
            _dragAnchorY = y;
        }
        SetWindowPos(
            _dragHwnd,
            0,
            _dragOriginX + (x - _dragAnchorX),
            _dragOriginY + (y - _dragAnchorY),
            0,
            0,
            SwpMove);
    }

    void SnapReleased(int x, int y)
    {
        var cursor = new CursorPoint { X = x, Y = y };
        var monitor = MonitorFromPoint(cursor, MonitorDefaultNearest);
        var info = new MonitorInfo { Size = Marshal.SizeOf<MonitorInfo>() };
        if (monitor == 0 || !GetMonitorInfo(monitor, ref info) || !GetWindowRect(WindowNative.GetWindowHandle(this), out var frame))
            return;
        var work = info.Work;
        var target = WindowSnap.At(
            x,
            y,
            work.Left,
            work.Top,
            work.Right,
            work.Bottom,
            OtherMonitor(monitor, work.Left - 1, y),
            OtherMonitor(monitor, work.Right, y),
            OtherMonitor(monitor, x, work.Top - 1),
            OtherMonitor(monitor, x, work.Bottom),
            frame.Left,
            frame.Top,
            frame.Right,
            frame.Bottom);
        if (target is not { } snap || AppWindow.Presenter is not OverlappedPresenter presenter)
            return;
        if (snap.Maximize)
        {
            presenter.Maximize();
            return;
        }
        if (presenter.State == OverlappedPresenterState.Maximized)
            presenter.Restore();
        if (snap.Width < presenter.PreferredMinimumWidth)
            presenter.PreferredMinimumWidth = snap.Width;
        if (snap.Height < presenter.PreferredMinimumHeight)
            presenter.PreferredMinimumHeight = snap.Height;
        AppWindow.MoveAndResize(new Windows.Graphics.RectInt32(snap.X, snap.Y, snap.Width, snap.Height));
    }

    static void KeepMinimum(OverlappedPresenter presenter)
    {
        presenter.PreferredMinimumWidth = MinWidth;
        presenter.PreferredMinimumHeight = MinHeight;
    }

    static bool OtherMonitor(nint monitor, int x, int y)
    {
        var other = MonitorFromPoint(new CursorPoint { X = x, Y = y }, MonitorDefaultNull);
        return other != 0 && other != monitor;
    }

    [UnmanagedFunctionPointer(CallingConvention.StdCall)]
    delegate nint MouseHookProc(int nCode, nint wParam, nint lParam);

    [StructLayout(LayoutKind.Sequential)]
    struct MouseHookPoint
    {
        public int X;
        public int Y;
    }

    [StructLayout(LayoutKind.Sequential)]
    struct CursorPoint
    {
        public int X;
        public int Y;
    }

    [StructLayout(LayoutKind.Sequential)]
    struct WindowRect
    {
        public int Left;
        public int Top;
        public int Right;
        public int Bottom;
    }

    [StructLayout(LayoutKind.Sequential)]
    struct MonitorInfo
    {
        public int Size;
        public WindowRect Monitor;
        public WindowRect Work;
        public uint Flags;
    }

    [DllImport("user32.dll", CharSet = CharSet.Auto, SetLastError = true)]
    static extern nint SetWindowsHookEx(int idHook, MouseHookProc lpfn, nint hMod, uint threadId);

    [DllImport("user32.dll")]
    static extern bool UnhookWindowsHookEx(nint hook);

    [DllImport("user32.dll")]
    static extern nint CallNextHookEx(nint hook, int nCode, nint wParam, nint lParam);

    [DllImport("user32.dll")]
    static extern bool SetWindowPos(nint hWnd, nint insertAfter, int x, int y, int cx, int cy, uint flags);

    [DllImport("user32.dll")]
    static extern bool GetWindowRect(nint hWnd, out WindowRect rect);

    [DllImport("user32.dll")]
    static extern bool ShowWindow(nint hWnd, int command);

    [DllImport("user32.dll")]
    static extern bool IsZoomed(nint hWnd);

    [DllImport("user32.dll")]
    static extern short GetAsyncKeyState(int vKey);

    [DllImport("user32.dll")]
    static extern nint MonitorFromPoint(CursorPoint point, int flags);

    [DllImport("user32.dll", CharSet = CharSet.Auto)]
    static extern bool GetMonitorInfo(nint monitor, ref MonitorInfo info);
}
