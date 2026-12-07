using Microsoft.UI.Windowing;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Media;
using Windows.UI;

namespace Otoasobi.Host;

public sealed partial class MainWindow : Window
{
    const int MinWidth = 960;
    const int MinHeight = 640;

    readonly HostSession _session;

    public MainWindow()
    {
        InitializeComponent();
        Title = "オトアソビ";
        AppWindow.Title = "オトアソビ";
        if (AppWindow.Presenter is OverlappedPresenter presenter)
            KeepMinimum(presenter);

        AppWindow.Resize(new Windows.Graphics.SizeInt32(1280, 800));
        _session = new HostSession(this, View, ShowMissing);
        Closed += (_, _) => _session.Dispose();
        _ = _session.AttachAsync();
    }

    public void PaintCaption(bool dark)
    {
        var ground = dark ? Color.FromArgb(255, 22, 22, 22) : Color.FromArgb(255, 244, 244, 245);
        Root.Background = new SolidColorBrush(ground);
    }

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
