using System.Text.Json;
using OTOcetera;

namespace OtoParity;

public class WavStandardTests : IDisposable
{
    readonly string _dir = Directory.CreateTempSubdirectory("wav-standard").FullName;

    public void Dispose() => Directory.Delete(_dir, true);

    [Fact]
    public void MissingSettingsKeepTheCurrentConversion()
    {
        var settings = JsonSerializer.Deserialize<RecAppSettings>("{}", JsonFiles.Options);
        Assert.NotNull(settings);
        Assert.True(settings.WavMono);
        Assert.True(settings.WavRate);
        Assert.True(settings.WavBits);
        Assert.False(settings.WavDc);
    }

    [Fact]
    public void DefaultOptionsMakeStereo44100And16Bit()
    {
        var path = Path.Combine(_dir, "stereo.wav");
        var samples = new float[4];
        samples[0] = 0.4f;
        samples[1] = -0.4f;
        samples[2] = 0.4f;
        samples[3] = -0.4f;
        WavAudio.Write(path, new WavAudio
        {
            SampleRate = 48000,
            Channels = 2,
            BitsPerSample = 24,
            Samples = samples,
        });

        WavStandard.Convert(path, WavConvertOptions.Default);
        var read = WavAudio.Read(path);
        Assert.Equal(44100, read.SampleRate);
        Assert.Equal(1, read.Channels);
        Assert.Equal(16, read.BitsPerSample);
        Assert.False(read.Float);
        Assert.All(read.Samples, sample => Assert.InRange(sample, -0.02f, 0.02f));
    }

    [Fact]
    public void OffOptionsLeaveTheFile()
    {
        var path = Path.Combine(_dir, "keep.wav");
        WriteConstant(path, 0.25f, 2, 22050, 24);
        var before = File.ReadAllBytes(path);
        WavStandard.Convert(path, new WavConvertOptions(false, false, false, false));
        Assert.Equal(before, File.ReadAllBytes(path));
    }

    [Fact]
    public void EachOptionCanStayOff()
    {
        var path = Path.Combine(_dir, "partial.wav");
        WriteConstant(path, 0.2f, 2, 22050, 24);
        WavStandard.Convert(path, new WavConvertOptions(false, false, true, false));
        var bits = WavAudio.Read(path);
        Assert.Equal(2, bits.Channels);
        Assert.Equal(22050, bits.SampleRate);
        Assert.Equal(16, bits.BitsPerSample);

        WriteConstant(path, 0.2f, 2, 22050, 16);
        WavStandard.Convert(path, new WavConvertOptions(false, true, false, false));
        var rate = WavAudio.Read(path);
        Assert.Equal(2, rate.Channels);
        Assert.Equal(44100, rate.SampleRate);
        Assert.Equal(16, rate.BitsPerSample);
    }

    [Fact]
    public void DcRemovalSubtractsTheAverage()
    {
        var path = Path.Combine(_dir, "offset.wav");
        WriteConstant(path, 0.25f, 1, 44100, 16);
        WavStandard.Convert(path, new WavConvertOptions(false, false, false, true));
        var read = WavAudio.Read(path);
        Assert.Equal(1, read.Channels);
        Assert.Equal(44100, read.SampleRate);
        Assert.Equal(16, read.BitsPerSample);
        Assert.All(read.Samples, sample => Assert.InRange(sample, -0.01f, 0.01f));
    }

    [Fact]
    public void QuietDcOnACanonicalFileIsNotRewritten()
    {
        var path = Path.Combine(_dir, "quiet.wav");
        WriteConstant(path, 0, 1, 44100, 16);
        File.SetAttributes(path, FileAttributes.ReadOnly);
        try
        {
            WavStandard.Convert(path, new WavConvertOptions(true, true, true, true));
        }
        finally
        {
            File.SetAttributes(path, FileAttributes.Normal);
        }
    }

    static void WriteConstant(string path, float value, int channels, int rate, int bits)
    {
        var samples = new float[channels * 8];
        Array.Fill(samples, value);
        WavAudio.Write(path, new WavAudio
        {
            SampleRate = rate,
            Channels = channels,
            BitsPerSample = bits,
            Samples = samples,
        });
    }
}
