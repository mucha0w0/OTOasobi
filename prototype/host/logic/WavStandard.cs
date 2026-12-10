namespace OTOcetera;

// フォルダ読込み時に、オンの項目だけ WAV を書き換える。
// すでにその形式で、DC を除く必要が無い PCM は開くだけで、書き戻さない。
readonly record struct WavConvertOptions(bool Mono, bool Rate, bool Bits, bool Dc)
{
    public static WavConvertOptions Default { get; } = new(true, true, true, false);
}

static class WavStandard
{
    public const int SampleRate = 44100;
    public const int BitsPerSample = 16;
    public const int Channels = 1;

    const int Lobes = 16;
    const int KernelSteps = 8192;
    static readonly double[] Kernel = BuildKernel();

    public static void Convert(string path, WavConvertOptions options)
    {
        if (!options.Mono && !options.Rate && !options.Bits && !options.Dc)
            return;

        var name = Path.GetFileName(path);
        try
        {
            var matched = Matches(path, options);
            if (matched && !options.Dc)
                return;

            var audio = WavAudio.Read(path);
            if (audio.Channels < 1 || audio.Samples.Length < audio.Channels)
                throw new InvalidDataException($"{name} に波形がありません。");

            var channels = options.Mono ? Channels : audio.Channels;
            var samples = channels == audio.Channels ? audio.Samples : Downmix(audio.Samples, audio.Channels);
            var rate = options.Rate ? SampleRate : audio.SampleRate;
            if (rate != audio.SampleRate)
                samples = ResampleInterleaved(samples, channels, audio.SampleRate, rate);
            if (samples.Length < channels)
                throw new InvalidDataException($"{name} に波形がありません。");

            var bits = options.Bits ? BitsPerSample : audio.BitsPerSample;
            var isFloat = !options.Bits && audio.Float;
            if (options.Dc)
            {
                if (matched && !OffsetMatters(samples, channels, bits, isFloat))
                    return;
                RemoveDc(samples, channels);
            }

            var standard = new WavAudio
            {
                SampleRate = rate,
                Channels = channels,
                BitsPerSample = bits,
                Float = isFloat,
                Samples = samples,
            };
            var temp = path + ".converting";
            try
            {
                WavAudio.Write(temp, standard);
                File.Move(temp, path, overwrite: true);
            }
            catch
            {
                if (File.Exists(temp))
                    File.Delete(temp);
                throw;
            }
        }
        catch (EndOfStreamException ex)
        {
            throw new InvalidDataException($"{name} は WAV として読めません。", ex);
        }
    }

    static bool Matches(string path, WavConvertOptions options)
    {
        var name = Path.GetFileName(path);
        using var reader = new BinaryReader(File.OpenRead(path));
        var stream = reader.BaseStream;
        if (stream.Length < 12)
            throw new InvalidDataException($"{name} は WAV として読めません。");
        var riff = reader.ReadUInt32();
        reader.ReadUInt32();
        var wave = reader.ReadUInt32();
        if (riff != 0x46464952 || wave != 0x45564157)
            throw new InvalidDataException($"{name} は WAV として読めません。");

        ushort format = 0;
        ushort channels = 0;
        var sampleRate = 0;
        ushort bits = 0;
        ushort blockAlign = 0;
        var sawFmt = false;
        long dataBytes = 0;
        while (stream.Position + 8 <= stream.Length)
        {
            var id = reader.ReadUInt32();
            var chunkSize = reader.ReadUInt32();
            if (chunkSize > 512L * 1024 * 1024)
                throw new InvalidDataException($"{name} は大きすぎます。");
            var start = stream.Position;
            if (start + chunkSize > stream.Length)
                throw new InvalidDataException($"{name} は WAV として読めません。");
            if (id == 0x20746D66)
            {
                if (chunkSize < 16)
                    throw new InvalidDataException($"{name} は WAV として読めません。");
                format = reader.ReadUInt16();
                channels = reader.ReadUInt16();
                sampleRate = reader.ReadInt32();
                reader.ReadInt32();
                blockAlign = reader.ReadUInt16();
                bits = reader.ReadUInt16();
                sawFmt = true;
            }
            else if (id == 0x61746164)
            {
                dataBytes = chunkSize;
            }

            var skip = chunkSize - (stream.Position - start);
            if (skip > 0)
                stream.Position += skip;
            if ((chunkSize & 1) == 1 && stream.Position < stream.Length)
                stream.Position++;
        }

        if (!sawFmt || dataBytes < blockAlign || blockAlign <= 0)
            return false;
        if (options.Mono && channels != Channels)
            return false;
        if (options.Rate && sampleRate != SampleRate)
            return false;
        if (!options.Bits)
            return true;
        return format == 1
            && bits == BitsPerSample
            && blockAlign == channels * (BitsPerSample / 8);
    }

    static bool OffsetMatters(float[] interleaved, int channels, int bits, bool isFloat)
    {
        var frames = interleaved.Length / channels;
        if (frames < 1)
            return false;
        var limit = isFloat || bits >= 32 ? 1e-5 : 0.5 / Math.Pow(2, bits - 1);
        var mean = new double[channels];
        for (var i = 0; i < frames; i++)
        {
            var offset = i * channels;
            for (var channel = 0; channel < channels; channel++)
                mean[channel] += interleaved[offset + channel];
        }

        for (var channel = 0; channel < channels; channel++)
        {
            if (Math.Abs(mean[channel] / frames) > limit)
                return true;
        }

        return false;
    }

    static void RemoveDc(float[] interleaved, int channels)
    {
        var frames = interleaved.Length / channels;
        if (frames < 1)
            return;
        var mean = new double[channels];
        for (var i = 0; i < frames; i++)
        {
            var offset = i * channels;
            for (var channel = 0; channel < channels; channel++)
                mean[channel] += interleaved[offset + channel];
        }

        for (var channel = 0; channel < channels; channel++)
            mean[channel] /= frames;
        for (var i = 0; i < frames; i++)
        {
            var offset = i * channels;
            for (var channel = 0; channel < channels; channel++)
                interleaved[offset + channel] = Math.Clamp((float)(interleaved[offset + channel] - mean[channel]), -1f, 1f);
        }
    }

    static float[] ResampleInterleaved(float[] source, int channels, int sourceRate, int targetRate)
    {
        if (channels == 1)
            return Resample(source, sourceRate, targetRate);
        var frames = source.Length / channels;
        var split = new float[channels][];
        for (var channel = 0; channel < channels; channel++)
        {
            var column = new float[frames];
            for (var i = 0; i < frames; i++)
                column[i] = source[i * channels + channel];
            split[channel] = Resample(column, sourceRate, targetRate);
        }

        var length = split[0].Length;
        var dest = new float[length * channels];
        for (var i = 0; i < length; i++)
        {
            for (var channel = 0; channel < channels; channel++)
                dest[i * channels + channel] = split[channel][i];
        }

        return dest;
    }

    static float[] Downmix(float[] interleaved, int channels)
    {
        var frames = interleaved.Length / channels;
        var mono = new float[frames];
        for (var i = 0; i < frames; i++)
        {
            double sum = 0;
            var offset = i * channels;
            for (var channel = 0; channel < channels; channel++)
                sum += interleaved[offset + channel];
            mono[i] = (float)(sum / channels);
        }

        return mono;
    }

    static float[] Resample(float[] source, int sourceRate, int targetRate)
    {
        var scaled = source.Length * (double)targetRate / sourceRate;
        if (scaled > int.MaxValue - 1)
            throw new InvalidDataException("変換後の波形が大きすぎます。");
        var outLength = Math.Max(1, (int)Math.Round(scaled));
        var dest = new float[outLength];
        var cutoff = Math.Min(1.0, (double)targetRate / sourceRate);
        var half = (int)Math.Ceiling(Lobes / cutoff);
        var step = (double)sourceRate / targetRate;
        var length = source.Length;
        for (var i = 0; i < outLength; i++)
        {
            var srcPos = i * step;
            var center = (int)Math.Floor(srcPos);
            double sum = 0;
            double norm = 0;
            var from = center - half;
            var to = center + half;
            for (var j = from; j <= to; j++)
            {
                var weight = KernelAt((j - srcPos) * cutoff);
                if (weight == 0 || (uint)j >= (uint)length)
                    continue;
                sum += source[j] * weight;
                norm += weight;
            }

            dest[i] = Math.Abs(norm) < 1e-12 ? 0 : (float)(sum / norm);
        }

        return dest;
    }

    static double KernelAt(double x)
    {
        var ax = Math.Abs(x);
        if (ax >= Lobes)
            return 0;
        var pos = ax / Lobes * KernelSteps;
        var index = (int)pos;
        var frac = pos - index;
        return Kernel[index] + (Kernel[index + 1] - Kernel[index]) * frac;
    }

    static double[] BuildKernel()
    {
        var table = new double[KernelSteps + 1];
        for (var i = 0; i <= KernelSteps; i++)
        {
            var x = Lobes * i / (double)KernelSteps;
            table[i] = Sinc(x) * Blackman(x);
        }

        return table;
    }

    static double Sinc(double x)
    {
        if (x < 1e-12)
            return 1;
        var pix = Math.PI * x;
        return Math.Sin(pix) / pix;
    }

    static double Blackman(double x)
    {
        var u = 0.5 * (1.0 - x / Lobes);
        var angle = 2 * Math.PI * u;
        return 0.42 - 0.5 * Math.Cos(angle) + 0.08 * Math.Cos(2 * angle);
    }
}
