using System.Text.Json;
using OTOcetera;
using Windows.Storage.Pickers;
using WinRT.Interop;

namespace OTOcetera.Host;

sealed partial class HostSession
{
    bool _templateFile;

    async Task TemplateFileAsync(JsonElement root)
    {
        var op = Text(root, "op");
        var group = Text(root, "group");
        if (_disposed || _templateFile || op is not ("save" or "load"))
            return;
        if (group is not ("layout" or "oto" or "cvvc" or "effects" or "recLists" or "guides"))
            return;
        _templateFile = true;
        try
        {
            if (group is "recLists" or "guides")
            {
                if (op == "save")
                    await SaveKeptFilesAsync(group);
                else
                    await LoadKeptFilesAsync(group);
            }
            else if (op == "save")
                await SaveTemplateFileAsync(group, Names(root), Text(root, "fileName"));
            else
                await LoadTemplateFileAsync();
        }
        finally
        {
            _templateFile = false;
        }
    }

    static List<string>? Names(JsonElement root)
    {
        if (!root.TryGetProperty("names", out var value) || value.ValueKind != JsonValueKind.Array)
            return null;
        var names = new List<string>();
        foreach (var item in value.EnumerateArray())
        {
            if (item.ValueKind != JsonValueKind.String)
                continue;
            var name = item.GetString();
            if (!string.IsNullOrEmpty(name))
                names.Add(name);
        }

        return names;
    }

    async Task SaveTemplateFileAsync(string group, IReadOnlyList<string>? names, string? fileName)
    {
        if (names is { Count: 0 })
        {
            Post(new { type = "failed", message = "テンプレートがありません。" });
            return;
        }

        TemplateFile.Document document;
        try
        {
            document = TemplateFile.Capture(group, names);
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            if (!_disposed)
                Post(new { type = "failed", message = ex.Message });
            return;
        }

        if (!TemplateFile.HasItems(document))
        {
            if (!_disposed)
                Post(new { type = "failed", message = "テンプレートがありません。" });
            return;
        }

        var picker = new FileSavePicker();
        InitializeWithWindow.Initialize(picker, WindowNative.GetWindowHandle(_window));
        picker.SuggestedStartLocation = PickerLocationId.DocumentsLibrary;
        picker.FileTypeChoices.Add(TemplateFile.FilterLabel, new List<string> { TemplateFile.Extension });
        picker.SuggestedFileName = TemplateFile.FileName(fileName, group);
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
    }

    async Task SaveKeptFilesAsync(string group)
    {
        var sources = group == "guides" ? RecGuideHistory.Load() : RecListHistory.Load();
        if (!sources.Any(path => RecFileExport.Include(group, path) && File.Exists(path)))
        {
            Post(new { type = "failed", message = "保存するファイルがありません。" });
            return;
        }

        string? folder;
        try
        {
            folder = await WavPicker.PickAsync(WindowNative.GetWindowHandle(_window), group == "guides" ? "ガイドBGMの保存先" : "録音リストの保存先");
        }
        catch (Exception ex)
        {
            Post(new { type = "failed", message = ex.Message });
            return;
        }

        if (string.IsNullOrEmpty(folder) || _disposed)
            return;
        var error = await Task.Run(() => RecFileExport.Copy(group, folder, sources));
        if (_disposed)
            return;
        if (error != null)
            Post(new { type = "failed", message = error });
        else
            Post(new { type = "notice", message = "保存しました。" });
    }

    async Task LoadKeptFilesAsync(string group)
    {
        var guides = group == "guides";
        var picker = new FileOpenPicker();
        InitializeWithWindow.Initialize(picker, WindowNative.GetWindowHandle(_window));
        picker.FileTypeFilter.Add(guides ? ".wav" : ".txt");
        IReadOnlyList<Windows.Storage.StorageFile> files;
        try
        {
            files = await picker.PickMultipleFilesAsync();
        }
        catch (Exception ex)
        {
            Post(new { type = "failed", message = ex.Message });
            return;
        }

        if (files == null || files.Count == 0 || _disposed)
            return;
        var paths = files.Select(file => file.Path).ToList();
        var saved = await Task.Run(() =>
        {
            IReadOnlyList<string> next = guides ? RecGuideHistory.Load() : RecListHistory.Load();
            for (var i = paths.Count - 1; i >= 0; i--)
            {
                if (!RecFileExport.Include(group, paths[i]))
                    continue;
                next = RecListHistory.Merge(paths[i], next);
            }

            return guides ? RecGuideHistory.Replace(next) : RecListHistory.Replace(next);
        });
        if (_disposed)
            return;
        if (!saved)
        {
            Post(new { type = "failed", message = "保存に失敗しました。" });
            return;
        }

        PostKeptFiles();
        Post(new { type = "notice", message = "読み込みました。" });
    }
}
