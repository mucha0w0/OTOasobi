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
    const uint SwpMove = 0x0001 | 0x0004 | 0x0010;

    readonly HostSession _session;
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
        {
            presenter.PreferredMinimumWidth = 960;
            presenter.PreferredMinimumHeight = 640;
        }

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
        // マウス入力は投稿した WM_NCLBUTTONDOWN より先に処理される。
        // ボタンを離してから移動が始まるので、押しているあいだは位置を直接合わせる。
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
            EndDrag();
            return;
        }
        if (message != WmMouseMove)
            return;
        var point = Marshal.PtrToStructure<MouseHookPoint>(lParam);
        MoveDraggedWindow(point.X, point.Y);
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

    [UnmanagedFunctionPointer(CallingConvention.StdCall)]
    delegate nint MouseHookProc(int nCode, nint wParam, nint lParam);

    [StructLayout(LayoutKind.Sequential)]
    struct MouseHookPoint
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
}
