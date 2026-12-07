using System.Runtime.InteropServices;
using Microsoft.UI.Windowing;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Media;
using Windows.UI;
using WinRT.Interop;

namespace Otoasobi.Host;

public sealed partial class MainWindow : Window
{
    const uint WmNcLButtonDown = 0x00A1;
    const int HtCaption = 2;

    readonly HostSession _session;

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
        Closed += (_, _) => _session.Dispose();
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
        // WebView の処理の中で SendMessage すると、ボタンを離してから移動が始まる。
        if ((GetAsyncKeyState(1) & 0x8000) == 0)
            return;
        var hwnd = WindowNative.GetWindowHandle(this);
        GetCursorPos(out var point);
        ReleaseCapture();
        PostMessage(hwnd, WmNcLButtonDown, HtCaption, PackPoint(point.X, point.Y));
    }

    static nint PackPoint(int x, int y) => (nint)((ushort)x | ((uint)(ushort)y << 16));

    [StructLayout(LayoutKind.Sequential)]
    struct CursorPoint
    {
        public int X;
        public int Y;
    }

    [DllImport("user32.dll")]
    static extern bool ReleaseCapture();

    [DllImport("user32.dll")]
    static extern bool PostMessage(nint hWnd, uint msg, nint wParam, nint lParam);

    [DllImport("user32.dll")]
    static extern bool GetCursorPos(out CursorPoint point);

    [DllImport("user32.dll")]
    static extern short GetAsyncKeyState(int vKey);
}
