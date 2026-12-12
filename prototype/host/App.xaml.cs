using Microsoft.UI.Xaml;

namespace OTOcetera.Host;

public partial class App : Application
{
    public App()
    {
        InitializeComponent();
    }

    protected override void OnLaunched(LaunchActivatedEventArgs args)
    {
        try
        {
            BrandIcons.ApplyFiles();
        }
        catch (Exception)
        {
            // アイコンの割り当てに失敗しても、編集は続ける。
        }

        var window = new MainWindow();
        window.Activate();
    }
}
