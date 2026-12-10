using OTOcetera;
using Windows.Storage.Pickers;
using WinRT.Interop;

namespace OTOcetera.Host;

sealed partial class HostSession
{
    bool _packing;

    async Task PackZipAsync(PackOmit omit)
    {
        if (_disposed || _packing)
            return;
        if (string.IsNullOrEmpty(_folder) || !Directory.Exists(_folder))
        {
            Post(new { type = "failed", message = "フォルダを開いてください。" });
            return;
        }

        var source = _folder;
        var name = Path.GetFileName(source.TrimEnd(Path.DirectorySeparatorChar, Path.AltDirectorySeparatorChar));
        var picker = new FileSavePicker();
        InitializeWithWindow.Initialize(picker, WindowNative.GetWindowHandle(_window));
        picker.SuggestedStartLocation = PickerLocationId.DocumentsLibrary;
        picker.FileTypeChoices.Add("zip", new List<string> { ".zip" });
        picker.SuggestedFileName = string.IsNullOrEmpty(name) ? "voice" : name;
        _packing = true;
        Post(new { type = "pack", busy = true });
        try
        {
            var file = await picker.PickSaveFileAsync();
            if (file == null || _disposed)
                return;
            var destination = file.Path;
            await Task.Run(() => VoicePack.WriteZip(source, destination, omit));
            if (!_disposed)
                Post(new { type = "notice", message = "出力しました。" });
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or ArgumentException)
        {
            if (!_disposed)
                Post(new { type = "failed", message = ex.Message });
        }
        finally
        {
            _packing = false;
            if (!_disposed)
                Post(new { type = "pack", busy = false });
        }
    }
}
