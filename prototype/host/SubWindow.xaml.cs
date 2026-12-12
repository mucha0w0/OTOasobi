using Microsoft.UI.Windowing;
using OTOcetera;
using Microsoft.UI.Xaml;

namespace OTOcetera.Host;

public sealed partial class SubWindow : Window
{
    internal SubWindow(HostSession session, string id)
    {
        InitializeComponent();
        BrandIcons.ApplyWindow(this);
        Title = "オトセトラ";
        AppWindow.Title = "オトセトラ";
        if (AppWindow.Presenter is OverlappedPresenter presenter)
        {
            presenter.PreferredMinimumWidth = 480;
            presenter.PreferredMinimumHeight = 360;
        }

        AppAppearance.Load();
        PaintCaption(WindowChrome.UsesDark(AppAppearance.Theme));
        Closed += (_, _) => session.OnSubClosed(id);
        _ = session.AttachSubAsync(this, View, id);
    }

    internal void PaintCaption(bool dark, WindowChrome.CaptionPaint? paint = null) => WindowChrome.Paint(this, Root, dark, paint);
}
