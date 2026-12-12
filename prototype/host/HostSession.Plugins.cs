using OTOcetera;

namespace OTOcetera.Host;

sealed partial class HostSession
{
    PluginPackage? _pendingPlugin;
    int _pluginInstallGen;

    void HandlePluginInstall(string? op)
    {
        if (op == "cancel")
        {
            DiscardPendingPlugin();
            return;
        }

        if (op == "replace")
        {
            var pending = _pendingPlugin;
            _pendingPlugin = null;
            if (pending != null)
                CommitPlugin(pending);
            return;
        }

        if (op == "file")
            _ = PickPluginAsync();
    }

    async Task PickPluginAsync()
    {
        string? path;
        try
        {
            path = await PluginPicker.PickAsync(WindowNativeHandle());
        }
        catch (Exception)
        {
            PostPluginFail("読めませんでした。");
            return;
        }

        if (string.IsNullOrEmpty(path) || _disposed)
            return;
        if (!path.EndsWith(".ote", StringComparison.OrdinalIgnoreCase))
        {
            PostPluginFail("読めませんでした。");
            return;
        }

        _queue.TryEnqueue(() => _ = InstallPluginPathAsync(path));
    }

    async Task InstallPluginPathAsync(string path)
    {
        var gen = Interlocked.Increment(ref _pluginInstallGen);
        DiscardPendingPlugin();
        Post(new { type = "pluginInstall", phase = "clear" }, target: "main");
        var staging = Path.Combine(AppPaths.DataRoot, "plugin-staging-" + Guid.NewGuid().ToString("N"));
        PluginPackage package;
        try
        {
            package = await Task.Run(() => PluginPackage.Open(path, staging)).ConfigureAwait(false);
        }
        catch (Exception ex) when (ex is IOException or InvalidDataException or UnauthorizedAccessException)
        {
            _queue.TryEnqueue(() =>
            {
                if (_disposed || gen != Volatile.Read(ref _pluginInstallGen))
                    return;
                PostPluginFail(PluginFailText(ex));
            });
            return;
        }

        _queue.TryEnqueue(() =>
        {
            if (_disposed || gen != Volatile.Read(ref _pluginInstallGen))
            {
                package.Dispose();
                return;
            }

            OfferPlugin(package);
        });
    }

    void OfferPlugin(PluginPackage package)
    {
        if (package.InstalledAt(PluginsRoot()))
        {
            _pendingPlugin = package;
            Post(new { type = "pluginInstall", phase = "replace", title = package.Title }, target: "main");
            return;
        }

        CommitPlugin(package);
    }

    void CommitPlugin(PluginPackage package)
    {
        try
        {
            _pluginsRuntime.Release(package.Id);
            package.Commit(PluginsRoot());
            _plugins = PluginCatalog.Load(PluginsRoot());
            RemapPlugins();
            PostPlugins();
            PostStatus("追加しました。");
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or InvalidDataException)
        {
            PostPluginFail(PluginFailText(ex));
        }
        finally
        {
            package.Dispose();
        }
    }

    void DiscardPendingPlugin()
    {
        var pending = _pendingPlugin;
        _pendingPlugin = null;
        pending?.Dispose();
    }

    void RemapPlugins()
    {
        foreach (var page in _pages)
        {
            var core = page.View.CoreWebView2;
            if (page.Closing || core == null)
                continue;
            MapPlugins(core);
        }
    }

    static string PluginsRoot() => Path.Combine(AppPaths.DataRoot, "plugins");

    static long PluginRev(PluginCatalog.Item item)
    {
        try
        {
            var ms = new DateTimeOffset(File.GetLastWriteTimeUtc(Path.Combine(item.Directory, "manifest.json"))).ToUnixTimeMilliseconds();
            return ms > 0 ? ms : 0;
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            return 0;
        }
    }

    void PostPluginFail(string body) =>
        Post(new { type = "pluginInstall", phase = "failed", title = "追加できませんでした。", body }, target: "main");

    static string PluginFailText(Exception ex) => ex.Message switch
    {
        "manifest.json がありません。" => ex.Message,
        "プラグインが2件あります。" => ex.Message,
        "id がありません。" => ex.Message,
        "id が違います。" => ex.Message,
        _ => "読めませんでした。",
    };

    nint WindowNativeHandle() => WinRT.Interop.WindowNative.GetWindowHandle(_window);
}
