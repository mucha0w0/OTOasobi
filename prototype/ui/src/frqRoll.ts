export const frqRow = 14
export const frqRuler = 20
export const frqUnvoiced = 22
export const frqOctaves = 2

const names = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"]

export function midiOf(hertz: number): number {
  return 69 + 12 * Math.log2(hertz / 440)
}

export function noteName(midi: number): string {
  const whole = Math.floor(midi)
  const degree = ((whole % 12) + 12) % 12
  return `${names[degree]}${Math.floor(whole / 12) - 1}`
}

export function isBlack(midi: number): boolean {
  const degree = ((Math.floor(midi) % 12) + 12) % 12
  return degree === 1 || degree === 3 || degree === 6 || degree === 8 || degree === 10
}

// 有声の中央から上下 2 オクターブ。中央より外の点は、その高さまで広げる。
// 有声が無いときは C4 を中央にする。
export function pitchSpan(frequency: number[]): { low: number; high: number; center: number } {
  const midis: number[] = []
  for (const hz of frequency) {
    if (hz > 0 && Number.isFinite(hz))
      midis.push(midiOf(hz))
  }
  if (midis.length === 0)
    return { low: 60 - 12 * frqOctaves, high: 60 + 12 * frqOctaves, center: 60 }
  midis.sort((a, b) => a - b)
  const mid = midis.length % 2 === 1
    ? midis[(midis.length - 1) / 2]
    : (midis[midis.length / 2 - 1] + midis[midis.length / 2]) / 2
  let low = Math.floor(mid - 12 * frqOctaves)
  let high = Math.ceil(mid + 12 * frqOctaves)
  low = Math.min(low, Math.floor(midis[0]))
  high = Math.max(high, Math.ceil(midis[midis.length - 1]))
  return { low, high, center: mid }
}

export function hzOfMidi(midi: number): number {
  return 440 * 2 ** ((midi - 69) / 12)
}

// 画素 y の中心の音程。整数 MIDI の段の中央がその音になる。
export function midiAtPixel(y: number, high: number, ruler: number, row: number): number {
  return high - (y + 0.5 - ruler) / row + 0.5
}

function hzToMel(hz: number): number {
  return 2595 * Math.log10(1 + hz / 700)
}

// メル画像の上端からの位置。0 が fmax、rows が fmin。範囲の外は null。
export function melImageY(hz: number, fmin: number, fmax: number, rows: number): number | null {
  if (!(hz > 0) || !(fmax > fmin) || rows < 1 || hz < fmin || hz > fmax)
    return null
  const low = hzToMel(fmin)
  const high = hzToMel(fmax)
  if (!(high > low))
    return null
  return (1 - (hzToMel(hz) - low) / (high - low)) * rows
}

// frq の全フレームが占める時間へ、スペクトログラムの区間を置く。
export function specX(
  specT0: number,
  specT1: number,
  hop: number,
  sampleRate: number,
  frames: number,
  width: number,
): { x: number; w: number } | null {
  if (!(width > 0) || !(specT1 > specT0))
    return null
  const span = hop > 0 && sampleRate > 0 && frames > 0
    ? (frames * hop) / sampleRate
    : specT1 - specT0
  if (!(span > 0))
    return null
  return {
    x: (specT0 / span) * width,
    w: ((specT1 - specT0) / span) * width,
  }
}

export function fillSpecSheet(
  source: Uint8ClampedArray,
  sourceWidth: number,
  sourceHeight: number,
  target: Uint8ClampedArray,
  targetHeight: number,
  high: number,
  fmin: number,
  fmax: number,
) {
  const rowBytes = sourceWidth * 4
  if (sourceWidth < 1 || sourceHeight < 1 || rowBytes * sourceHeight > source.length)
    return
  for (let y = 0; y < targetHeight; y++) {
    const srcY = melImageY(hzOfMidi(midiAtPixel(frqRuler + y, high, frqRuler, frqRow)), fmin, fmax, sourceHeight)
    if (srcY == null)
      continue
    const y0 = Math.min(sourceHeight - 1, Math.max(0, Math.floor(srcY)))
    const y1 = Math.min(sourceHeight - 1, y0 + 1)
    const frac = Math.min(1, Math.max(0, srcY - y0))
    const dest = y * rowBytes
    if (dest + rowBytes > target.length)
      return
    const a = y0 * rowBytes
    const b = y1 * rowBytes
    const blend = 1 - frac
    for (let i = 0; i < rowBytes; i += 4) {
      target[dest + i] = Math.round((source[a + i] ?? 0) * blend + (source[b + i] ?? 0) * frac)
      target[dest + i + 1] = Math.round((source[a + i + 1] ?? 0) * blend + (source[b + i + 1] ?? 0) * frac)
      target[dest + i + 2] = Math.round((source[a + i + 2] ?? 0) * blend + (source[b + i + 2] ?? 0) * frac)
      target[dest + i + 3] = 255
    }
  }
}
