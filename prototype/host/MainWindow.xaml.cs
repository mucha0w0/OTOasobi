using System.Runtime.InteropServices;
using Microsoft.UI.Windowing;
using OTOcetera;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Media;
using Windows.UI;
using WinRT.Interop;

namespace OTOcetera.Host;

public sealed partial class MainWindow : Window
{
    const int MinWidth = 960;
    const int MinHeight = 640;
    const int CaptionColor = 35;
    const int BorderColor = 34;
    const int ImmersiveDarkMode = 20;

    readonly HostSession _session;

    public MainWindow()
    {
        InitializeComponent();
        Title = "オトセトラ";
        AppWindow.Title = "オトセトラ";
        if (AppWindow.Presenter is OverlappedPresenter presenter)
            KeepMinimum(presenter);

        AppWindow.Resize(new Windows.Graphics.SizeInt32(1280, 800));
        AppAppearance.Load();
        PaintCaption(UsesDarkCaption(AppAppearance.Theme));
        _session = new HostSession(this, View, ShowMissing);
        Closed += (_, _) => _session.Dispose();
        _ = _session.AttachAsync();
    }

    // メニューバー（--panel）と同じ色。中身の地は --bg のまま。
    public void PaintCaption(bool dark)
    {
        var page = dark ? Color.FromArgb(255, 22, 22, 22) : Color.FromArgb(255, 244, 244, 245);
        var ground = dark ? Color.FromArgb(255, 34, 34, 38) : Color.FromArgb(255, 255, 255, 255);
        var ink = dark ? Color.FromArgb(255, 228, 231, 235) : Color.FromArgb(255, 31, 41, 55);
        var muted = dark ? Color.FromArgb(255, 154, 163, 174) : Color.FromArgb(255, 75, 85, 99);
        var hover = dark ? Color.FromArgb(255, 63, 63, 70) : Color.FromArgb(255, 212, 212, 216);
        Root.Background = new SolidColorBrush(page);

        if (AppWindowTitleBar.IsCustomizationSupported())
        {
            var bar = AppWindow.TitleBar;
            bar.PreferredTheme = dark ? TitleBarTheme.Dark : TitleBarTheme.Light;
            bar.BackgroundColor = ground;
            bar.ForegroundColor = ink;
            bar.InactiveBackgroundColor = ground;
            bar.InactiveForegroundColor = muted;
            bar.ButtonBackgroundColor = ground;
            bar.ButtonForegroundColor = ink;
            bar.ButtonInactiveBackgroundColor = ground;
            bar.ButtonInactiveForegroundColor = muted;
            bar.ButtonHoverBackgroundColor = hover;
            bar.ButtonHoverForegroundColor = ink;
            bar.ButtonPressedBackgroundColor = hover;
            bar.ButtonPressedForegroundColor = ink;
        }

        var hwnd = WindowNative.GetWindowHandle(this);
        var mode = dark ? 1 : 0;
        DwmSetWindowAttribute(hwnd, ImmersiveDarkMode, ref mode, sizeof(int));
        var color = ColorRef(ground);
        DwmSetWindowAttribute(hwnd, CaptionColor, ref color, sizeof(int));
        DwmSetWindowAttribute(hwnd, BorderColor, ref color, sizeof(int));
    }

    static bool UsesDarkCaption(AppThemeChoice theme) => theme switch
    {
        AppThemeChoice.Dark => true,
        AppThemeChoice.Light => false,
        _ => SystemUsesDarkApps(),
    };

    static bool SystemUsesDarkApps()
    {
        try
        {
            using var key = Microsoft.Win32.Registry.CurrentUser.OpenSubKey(
                @"Software\Microsoft\Windows\CurrentVersion\Themes\Personalize");
            return key?.GetValue("AppsUseLightTheme") is int light && light == 0;
        }
        catch (System.Security.SecurityException)
        {
            return false;
        }
        catch (System.IO.IOException)
        {
            return false;
        }
    }

    static int ColorRef(Color color) => color.R | (color.G << 8) | (color.B << 16);

    [DllImport("dwmapi.dll")]
    static extern int DwmSetWindowAttribute(IntPtr hwnd, int attribute, ref int value, int size);

    void ShowMissing(string message)
    {
        View.Visibility = Visibility.Collapsed;
        MissingRuntimeText.Text = message;
        MissingRuntime.Visibility = Visibility.Visible;
    }

    void CloseClicked(object sender, RoutedEventArgs args) => Close();

    static void KeepMinimum(OverlappedPresenter presenter)
    {
        presenter.PreferredMinimumWidth = MinWidth;
        presenter.PreferredMinimumHeight = MinHeight;
    }
}
