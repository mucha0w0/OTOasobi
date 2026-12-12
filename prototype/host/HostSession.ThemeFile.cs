using System.Text.Json;
using OTOcetera;
using Windows.Storage.Pickers;
using WinRT.Interop;

namespace OTOcetera.Host;

sealed partial class HostSession
{
    bool _themeFile;

    async Task ThemeFileAsync(JsonElement root)
    {
        var op = Text(root, "op");
        if (_disposed || _themeFile || op is not ("save" or "load" or "apply"))
            return;
        _themeFile = true;
        try
        {
            if (op == "save")
                await SaveThemeFileAsync();
            else if (op == "load")
                await LoadThemeFileAsync();
            else
                await ApplySavedThemeAsync(Text(root, "path"));
        }
        finally
        {
            _themeFile = false;
        }
    }

    async Task SaveThemeFileAsync()
    {
        var picker = new FileSavePicker();
        InitializeWithWindow.Initialize(picker, WindowNative.GetWindowHandle(_window));
        picker.SuggestedStartLocation = PickerLocationId.DocumentsLibrary;
        picker.FileTypeChoices.Add(ThemeFile.FilterLabel, new List<string> { ThemeFile.Extension });
        picker.SuggestedFileName = ThemeFile.FileName(null);
        Windows.Storage.StorageFile? file;
        try
        {
            file = await picker.PickSaveFileAsync();
        }
        catch (Exception ex)
        {
            Post(new { type = "failed", message = ex.Message });
            return;
        }

        if (file == null || _disposed)
            return;
        var paint = ThemeFile.Capture(AppAppearance.Accent, AppAppearance.Colors);
        try
        {
            await Task.Run(() => ThemeFile.Write(file.Path, paint));
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            if (!_disposed)
                Post(new { type = "failed", message = ex.Message });
            return;
        }

        if (_disposed)
            return;
        ThemeLibrary.Remember(file.Path);
        PostThemes();
        Post(new { type = "notice", message = "保存しました。" });
    }

    async Task LoadThemeFileAsync()
    {
        var picker = new FileOpenPicker();
        InitializeWithWindow.Initialize(picker, WindowNative.GetWindowHandle(_window));
        picker.FileTypeFilter.Add(ThemeFile.Extension);
        picker.FileTypeFilter.Add(ThemeFile.PreviousExtension);
        Windows.Storage.StorageFile? file;
        try
        {
            file = await picker.PickSingleFileAsync();
        }
        catch (Exception ex)
        {
            Post(new { type = "failed", message = ex.Message });
            return;
        }

        if (file == null || _disposed)
            return;
        var path = file.Path;
        var loaded = await Task.Run(() =>
        {
            var read = ThemeFile.TryRead(path, out var paint);
            return (read, paint);
        });
        if (_disposed)
            return;
        if (loaded.read != null)
        {
            Post(new { type = "failed", message = loaded.read });
            return;
        }

        ThemeLibrary.Remember(path);
        var saved = ThemeLibrary.Load();
        var index = RecListHistory.IndexOf(saved, path);
        var stored = index >= 0 ? saved[index] : path;
        ThemeLibrary.SaveCurrent(stored);
        PostThemePaint(loaded.paint, stored);
        PostThemes();
        Post(new { type = "notice", message = "読み込みました。" });
    }

    async Task ApplySavedThemeAsync(string? path)
    {
        if (ThemeLibrary.TryBuiltIn(path, out var builtIn))
        {
            if (_disposed || !RgbColor.TryParse(builtIn.Accent, out var accent))
                return;
            AppAppearance.SaveTheme(builtIn.Theme);
            AppAppearance.SaveAccent(accent);
            AppAppearance.SaveColors(ThemeColors.Empty);
            ThemeLibrary.SaveCurrent(builtIn.Path);
            PostAppearance();
            return;
        }

        var saved = ThemeLibrary.Load();
        var index = RecListHistory.IndexOf(saved, path);
        if (index < 0 || _disposed)
        {
            if (!_disposed)
                Post(new { type = "failed", message = "そのテーマはありません。" });
            return;
        }

        var full = saved[index];
        var loaded = await Task.Run(() =>
        {
            var read = ThemeFile.TryRead(full, out var paint);
            return (read, paint);
        });
        if (_disposed)
            return;
        if (loaded.read != null)
        {
            Post(new { type = "failed", message = loaded.read });
            return;
        }

        ThemeLibrary.SaveCurrent(full);
        PostThemePaint(loaded.paint, full);
    }

    void PostThemePaint(ThemeFile.Paint paint, string path) =>
        Post(new
        {
            type = "themeFile",
            path,
            accent = paint.Accent,
            colors = new
            {
                light = ThemeColorText.Map(paint.Colors.Light),
                dark = ThemeColorText.Map(paint.Colors.Dark),
            },
        });

    void PostThemes()
    {
        Post(new
        {
            type = "themes",
            current = ThemeLibrary.LoadCurrent(),
            items = ThemeLibrary.List(ThemeLibrary.Load()).Select(item => new { path = item.Path, label = item.Label }).ToArray(),
        });
    }
}
