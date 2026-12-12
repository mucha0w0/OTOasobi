using System.Runtime.InteropServices;
using Microsoft.UI.Windowing;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Media;
using OTOcetera;
using Windows.UI;
using WinRT.Interop;

namespace OTOcetera.Host;

static class WindowChrome
{
    const int CaptionColor = 35;
    const int BorderColor = 34;
    const int ImmersiveDarkMode = 20;

    public readonly record struct CaptionPaint(Color Bg, Color Panel, Color Text, Color Muted, Color Line, Color Hover, Color Pressed);

    public static CaptionPaint Defaults(bool dark) => dark
        ? new(
            Color.FromArgb(255, 28, 24, 20),
            Color.FromArgb(255, 42, 36, 30),
            Color.FromArgb(255, 237, 228, 216),
            Color.FromArgb(255, 179, 163, 148),
            Color.FromArgb(255, 74, 64, 56),
            Color.FromArgb(255, 74, 64, 56),
            Color.FromArgb(255, 74, 64, 56))
        : new(
            Color.FromArgb(255, 245, 239, 228),
            Color.FromArgb(255, 255, 248, 238),
            Color.FromArgb(255, 44, 36, 28),
            Color.FromArgb(255, 94, 81, 70),
            Color.FromArgb(255, 212, 196, 174),
            Color.FromArgb(255, 212, 196, 174),
            Color.FromArgb(255, 212, 196, 174));

    // メニューバー（パネル）と同じ色。枠もパネル。中身の地は背景。
    public static void Paint(Window window, Grid root, bool dark, CaptionPaint? paint = null)
    {
        var colors = paint ?? Defaults(dark);
        root.Background = new SolidColorBrush(colors.Bg);

        if (AppWindowTitleBar.IsCustomizationSupported())
        {
            var bar = window.AppWindow.TitleBar;
            bar.PreferredTheme = dark ? TitleBarTheme.Dark : TitleBarTheme.Light;
            bar.BackgroundColor = colors.Panel;
            bar.ForegroundColor = colors.Text;
            bar.InactiveBackgroundColor = colors.Panel;
            bar.InactiveForegroundColor = colors.Muted;
            bar.ButtonBackgroundColor = colors.Panel;
            bar.ButtonForegroundColor = colors.Text;
            bar.ButtonInactiveBackgroundColor = colors.Panel;
            bar.ButtonInactiveForegroundColor = colors.Muted;
            bar.ButtonHoverBackgroundColor = colors.Hover;
            bar.ButtonHoverForegroundColor = colors.Text;
            bar.ButtonPressedBackgroundColor = colors.Pressed;
            bar.ButtonPressedForegroundColor = colors.Text;
        }

        var hwnd = WindowNative.GetWindowHandle(window);
        var mode = dark ? 1 : 0;
        DwmSetWindowAttribute(hwnd, ImmersiveDarkMode, ref mode, sizeof(int));
        var color = ColorRef(colors.Panel);
        DwmSetWindowAttribute(hwnd, CaptionColor, ref color, sizeof(int));
        DwmSetWindowAttribute(hwnd, BorderColor, ref color, sizeof(int));
    }

    public static bool UsesDark(AppThemeChoice theme) => theme switch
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
}
