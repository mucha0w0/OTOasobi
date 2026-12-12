using System.Runtime.InteropServices;
using Microsoft.UI.Xaml;
using Microsoft.Win32;

namespace OTOcetera.Host;

static class BrandIcons
{
    public static void ApplyWindow(Window window)
    {
        var path = Path.Combine(AppContext.BaseDirectory, "app.ico");
        if (File.Exists(path))
            window.AppWindow.SetIcon(path);
    }

    // exe の隣の書類アイコンを、まだ誰も持っていない拡張子へ割り当てる。
    public static void ApplyFiles()
    {
        var changed = false;
        using var classes = Registry.CurrentUser.CreateSubKey(@"Software\Classes");
        if (classes == null)
            return;
        foreach (var file in BrandIcon.Files)
        {
            var iconPath = Path.Combine(AppContext.BaseDirectory, file.FileName);
            if (!File.Exists(iconPath))
                continue;
            changed |= Write(classes, file, iconPath);
        }

        if (changed)
            SHChangeNotify(0x08000000, 0, IntPtr.Zero, IntPtr.Zero);
    }

    static bool Write(RegistryKey classes, BrandIcon.Kind file, string iconPath)
    {
        var changed = false;
        using var prog = classes.CreateSubKey(file.ProgId);
        if (prog == null)
            return false;
        changed |= Put(prog, file.Title);
        using var icon = prog.CreateSubKey("DefaultIcon");
        if (icon != null)
            changed |= Put(icon, BrandIcon.IconValue(iconPath));
        using var ext = classes.CreateSubKey(file.Extension);
        if (ext == null)
            return changed;
        if (BrandIcon.ShouldClaim(ext.GetValue(null) as string, file.ProgId))
            changed |= Put(ext, file.ProgId);
        return changed;
    }

    static bool Put(RegistryKey key, string value)
    {
        if (key.GetValue(null) is string current && current == value)
            return false;
        key.SetValue(null, value);
        return true;
    }

    [DllImport("shell32.dll")]
    static extern void SHChangeNotify(uint eventId, uint flags, IntPtr item1, IntPtr item2);
}
