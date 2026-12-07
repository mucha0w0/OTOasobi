using System.Runtime.InteropServices;
using Microsoft.UI.Windowing;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Media;
using Windows.UI;
using WinRT.Interop;

namespace Otoasobi.Host;

public sealed partial class MainWindow : Window
{
    const int WmNcLButtonDown = 0x00A1;
    const nint HtCaption = 2;
    const int MinWidth = 960;
    const int MinHeight = 640;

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
            KeepMinimum(presenter);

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
                DragByCaption();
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

    // 画面からの移動要求は、ボタンを押したまま Windows の移動へ渡す。配置は OS が行う。
    void DragByCaption()
    {
        if ((GetAsyncKeyState(1) & 0x8000) == 0)
            return;
        var hwnd = WindowNative.GetWindowHandle(this);
        DispatcherQueue.TryEnqueue(() =>
        {
            if ((GetAsyncKeyState(1) & 0x8000) == 0)
                return;
            ReleaseCapture();
            SendMessage(hwnd, WmNcLButtonDown, HtCaption, 0);
        });
    }

    static void KeepMinimum(OverlappedPresenter presenter)
    {
        presenter.PreferredMinimumWidth = MinWidth;
        presenter.PreferredMinimumHeight = MinHeight;
    }

    [DllImport("user32.dll")]
    static extern nint SendMessage(nint hWnd, int msg, nint wParam, nint lParam);

    [DllImport("user32.dll")]
    static extern bool ReleaseCapture();

    [DllImport("user32.dll")]
    static extern short GetAsyncKeyState(int vKey);
}
