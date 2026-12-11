using OTOcetera;
using Windows.Storage.Pickers;
using WinRT.Interop;

namespace OTOcetera.Host;

sealed partial class HostSession
{
    bool _templateFile;

    async Task TemplateFileAsync(string? op, string? group)
    {
        if (_disposed || _templateFile || op is not ("save" or "load"))
            return;
        if (group is not ("layout" or "oto" or "cvvc" or "effects" or "recLists" or "guides"))
            return;
        _templateFile = true;
        try
        {
            if (op == "save")
                await SaveTemplateFileAsync(group);
            else
                await LoadTemplateFileAsync();
        }
        finally
        {
            _templateFile = false;
        }
    }

    async Task SaveTemplateFileAsync(string group)
    {
        var picker = new FileSavePicker();
        InitializeWithWindow.Initialize(picker, WindowNative.GetWindowHandle(_window));
        picker.SuggestedStartLocation = PickerLocationId.DocumentsLibrary;
        picker.FileTypeChoices.Add(TemplateFile.FilterLabel, new List<string> { TemplateFile.Extension });
        picker.SuggestedFileName = TemplateFile.SuggestedName(group);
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
        try
        {
            var document = TemplateFile.Capture(group);
            await Task.Run(() => TemplateFile.Write(file.Path, document));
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

    async Task LoadTemplateFileAsync()
    {
        var picker = new FileOpenPicker();
        InitializeWithWindow.Initialize(picker, WindowNative.GetWindowHandle(_window));
        picker.FileTypeFilter.Add(TemplateFile.Extension);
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
            var read = TemplateFile.TryRead(path, out var document);
            if (read != null || document == null)
                return (read ?? "テンプレートを読めません。", (TemplateFile.Document?)null);
            return (TemplateFile.Apply(document), document);
        });
        if (_disposed)
            return;
        if (loaded.Item2 != null)
            ShowTemplateFile(loaded.Item2);
        if (loaded.Item1 != null)
            Post(new { type = "failed", message = loaded.Item1 });
        else
            Post(new { type = "notice", message = "読み込みました。" });
    }

    void ShowTemplateFile(TemplateFile.Document document)
    {
        if (document.Layout != null)
            PostTemplates();
        if (document.Oto != null || document.Cvvc != null)
        {
            _oto.ReloadPresetCatalog();
            PostOto();
        }

        if (document.Oto != null || document.Cvvc != null || document.Effects != null)
            PostPresetLists();
        if (document.Effects != null)
            PostEffects(false);
        if (document.RecLists != null || document.Guides != null)
            PostKeptFiles();
    }
}
