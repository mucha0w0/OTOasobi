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

// 対数スペクトログラムの行。0 が fmax、最後の行が fmin。どちらもその行の中心で、間隔は半音で等しい。
export function logImageY(hz: number, fmin: number, fmax: number, rows: number): number | null {
  if (!(hz > 0) || !(fmax > fmin) || rows < 1)
    return null
  const top = midiOf(fmax)
  const bottom = midiOf(fmin)
  const span = top - bottom
  if (!(span > 0))
    return null
  const y = rows === 1 ? 0 : ((top - midiOf(hz)) / span) * (rows - 1)
  if (y < -0.5 || y > rows - 0.5)
    return null
  return y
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
  targetWidth: number,
  targetHeight: number,
  high: number,
  fmin: number,
  fmax: number,
) {
  if (sourceWidth < 1 || sourceHeight < 1 || targetWidth < 1 || sourceWidth * sourceHeight * 4 > source.length)
    return
  const stride = targetWidth * 4
  for (let y = 0; y < targetHeight; y++) {
    const srcY = logImageY(hzOfMidi(midiAtPixel(frqRuler + y, high, frqRuler, frqRow)), fmin, fmax, sourceHeight)
    const dest = y * stride
    if (dest + stride > target.length)
      return
    if (srcY == null)
      continue
    const row = Math.min(sourceHeight - 1, Math.max(0, Math.round(srcY)))
    const rowStart = row * sourceWidth
    for (let x = 0; x < targetWidth; x++) {
      const col = Math.min(sourceWidth - 1, Math.max(0, Math.round((x + 0.5) * sourceWidth / targetWidth - 0.5)))
      const src = (rowStart + col) * 4
      const i = dest + x * 4
      target[i] = source[src] ?? 0
      target[i + 1] = source[src + 1] ?? 0
      target[i + 2] = source[src + 2] ?? 0
      target[i + 3] = source[src + 3] ?? 255
    }
  }
}
