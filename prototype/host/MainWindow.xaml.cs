using Microsoft.UI.Windowing;
using OTOcetera;
using Microsoft.UI.Xaml;

namespace OTOcetera.Host;

public sealed partial class MainWindow : Window
{
    const int MinWidth = 960;
    const int MinHeight = 640;

    readonly HostSession _session;

    public MainWindow()
    {
        InitializeComponent();
        BrandIcons.ApplyWindow(this);
        Title = "オトセトラ";
        AppWindow.Title = "オトセトラ";
        if (AppWindow.Presenter is OverlappedPresenter presenter)
            KeepMinimum(presenter);

        AppWindow.Resize(new Windows.Graphics.SizeInt32(1280, 800));
        AppAppearance.Load();
        PaintCaption(WindowChrome.UsesDark(AppAppearance.Theme));
        _session = new HostSession(this, View, ShowMissing);
        Closed += (_, _) => _session.Dispose();
        _ = _session.AttachAsync();
    }

    internal void PaintCaption(bool dark, WindowChrome.CaptionPaint? paint = null) => WindowChrome.Paint(this, Root, dark, paint);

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
