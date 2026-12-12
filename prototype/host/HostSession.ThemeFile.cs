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
        if (_disposed || _themeFile || op is not ("save" or "load"))
            return;
        _themeFile = true;
        try
        {
            if (op == "save")
                await SaveThemeFileAsync();
            else
                await LoadThemeFileAsync();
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

        if (!_disposed)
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

        Post(new
        {
            type = "themeFile",
            accent = loaded.paint.Accent,
            colors = new
            {
                light = ThemeColorText.Map(loaded.paint.Colors.Light),
                dark = ThemeColorText.Map(loaded.paint.Colors.Dark),
            },
        });
        Post(new { type = "notice", message = "読み込みました。" });
    }
}
