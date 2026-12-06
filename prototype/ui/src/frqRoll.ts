export const frqRow = 14
export const frqRuler = 20
export const frqUnvoiced = 22
export const frqOctaves = 2
export const frqRowMin = 6
export const frqRowMax = 56
export const frqPixelMin = 1
export const frqPixelMax = 32
const frqRollMaxWidth = 12000
const frqPanFraction = 0.15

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

// 同じフレームのときは、あとのサンプル（いまのポインタ）を書く。
// 片側が音程なしのときは、近い側の半分を 0 にし、音程のあいだは補間しない。
export function strokeFrq(
  frequency: number[],
  frameA: number,
  midiA: number,
  unvoicedA: boolean,
  frameB: number,
  midiB: number,
  unvoicedB: boolean,
) {
  if (frequency.length === 0)
    return
  if (frameA === frameB) {
    writeFrq(frequency, frameA, midiB, unvoicedB)
    return
  }
  const span = frameB - frameA
  const from = Math.min(frameA, frameB)
  const to = Math.max(frameA, frameB)
  for (let frame = from; frame <= to; frame++) {
    if (frame < 0 || frame >= frequency.length)
      continue
    const t = (frame - frameA) / span
    if (unvoicedA && unvoicedB) {
      frequency[frame] = 0
      continue
    }
    if (unvoicedA || unvoicedB) {
      const voiced = unvoicedA ? midiB : midiA
      const unvoiced = unvoicedA ? t < 0.5 : t >= 0.5
      frequency[frame] = unvoiced ? 0 : hzOfMidi(voiced)
      continue
    }
    frequency[frame] = hzOfMidi(midiA + (midiB - midiA) * t)
  }
}

export function strokeFrames(length: number, frameA: number, frameB: number): number[] {
  if (length <= 0)
    return []
  let from = Math.min(frameA, frameB)
  let to = Math.max(frameA, frameB)
  if (to < 0 || from >= length)
    return []
  from = Math.max(0, from)
  to = Math.min(length - 1, to)
  const frames: number[] = []
  for (let frame = from; frame <= to; frame++)
    frames.push(frame)
  return frames
}

export function frqSelectionStale(before: readonly number[] | null, after: readonly number[] | null, ownEdit: boolean): boolean {
  if (ownEdit || !before || !after)
    return false
  if (before.length !== after.length)
    return true
  for (let i = 0; i < after.length; i++) {
    if (before[i] !== after[i])
      return true
  }
  return false
}

export function dropFrames(selected: readonly number[], frames: readonly number[]): number[] {
  if (selected.length === 0 || frames.length === 0)
    return selected.slice()
  const drop = new Set(frames)
  return selected.filter((frame) => !drop.has(frame))
}

function writeFrq(frequency: number[], frame: number, midi: number, unvoiced: boolean) {
  if (frame < 0 || frame >= frequency.length)
    return
  frequency[frame] = unvoiced ? 0 : hzOfMidi(midi)
}

export function frqChanges(before: number[], after: number[]) {
  const frames: number[] = []
  const hz: number[] = []
  const previous: number[] = []
  const count = Math.min(before.length, after.length)
  for (let i = 0; i < count; i++) {
    if (before[i] === after[i])
      continue
    frames.push(i)
    previous.push(before[i]!)
    hz.push(after[i]!)
  }
  return frames.length === 0 ? null : { frames, hz, previous }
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
  keyRow = frqRow,
) {
  if (sourceWidth < 1 || sourceHeight < 1 || targetWidth < 1 || sourceWidth * sourceHeight * 4 > source.length)
    return
  const stride = targetWidth * 4
  for (let y = 0; y < targetHeight; y++) {
    const srcY = logImageY(hzOfMidi(midiAtPixel(frqRuler + y, high, frqRuler, keyRow)), fmin, fmax, sourceHeight)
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

// フレーム幅の上限。既定より狭くはせず、全体は 12000px、1 フレームは 32px まで。
export function frqPixelLimit(frames: number, base: number): number {
  const floor = Math.max(frqPixelMin, base)
  if (!(frames > 0))
    return Math.min(frqPixelMax, floor)
  return Math.min(frqPixelMax, Math.max(floor, frqRollMaxWidth / frames))
}

export function clampFrqPixels(pixels: number, frames: number, base: number): number {
  return Math.min(frqPixelLimit(frames, base), Math.max(frqPixelMin, pixels))
}

// ホイールの 1 ノッチ。上は負。画素は 120、行は 1、ページは 20 ノッチ。
export function frqWheelNotches(delta: number, deltaMode: number): number {
  if (deltaMode === 1)
    return delta
  if (deltaMode === 2)
    return delta * 20
  return delta / 120
}

// Shift は縦ホイールを横に読む。ブラウザが deltaX へ移しているときはそれを使う。
export function frqWheelAxes(deltaX: number, deltaY: number, shiftKey: boolean): { x: number; y: number } {
  if (!shiftKey)
    return { x: deltaX, y: deltaY }
  if (deltaX === 0)
    return { x: deltaY, y: 0 }
  return { x: deltaX, y: 0 }
}

export type FrqWheelGesture =
  | { kind: "pan"; x: number; y: number }
  | { kind: "zoomX"; notches: number }
  | { kind: "zoomY"; notches: number }

export function frqWheelGesture(
  deltaX: number,
  deltaY: number,
  deltaMode: number,
  shiftKey: boolean,
  ctrlKey: boolean,
): FrqWheelGesture {
  const axes = frqWheelAxes(deltaX, deltaY, shiftKey)
  if (ctrlKey) {
    const notches = frqWheelNotches(shiftKey ? axes.x : axes.y, deltaMode)
    return shiftKey ? { kind: "zoomY", notches } : { kind: "zoomX", notches }
  }
  return {
    kind: "pan",
    x: frqWheelNotches(axes.x, deltaMode),
    y: frqWheelNotches(axes.y, deltaMode),
  }
}

// 正のノッチは縮小。1 ノッチで 1.25 倍。
export function frqZoomStep(size: number, notches: number, min: number, max: number): number {
  const current = Math.min(max, Math.max(min, size))
  if (notches === 0 || !(size > 0))
    return current
  const capped = Math.max(-8, Math.min(8, notches))
  return Math.min(max, Math.max(min, size * 1.25 ** -capped))
}

export function frqClampScroll(scroll: number, content: number, viewport: number): number {
  const max = Math.max(0, content - Math.max(0, viewport))
  if (!Number.isFinite(scroll))
    return 0
  return Math.min(max, Math.max(0, scroll))
}

export function frqPan(scroll: number, notches: number, viewport: number, content: number): number {
  const view = viewport > 0 ? viewport : 240
  return frqClampScroll(scroll + notches * view * frqPanFraction, content, viewport)
}

// ルーラーは固定し、段の高さが変わってもポインタの音程を同じ場所に留める。
export function frqScrollToKeepPitch(
  scrollTop: number,
  pointerY: number,
  oldRow: number,
  newRow: number,
  ruler: number,
): number {
  if (!(oldRow > 0))
    return scrollTop
  const contentY = scrollTop + pointerY
  if (contentY <= ruler)
    return scrollTop
  return ruler + ((contentY - ruler) / oldRow) * newRow - pointerY
}

export function frqScrollToKeepPoint(scroll: number, pointer: number, oldSize: number, newSize: number): number {
  if (!(oldSize > 0))
    return scroll
  return (scroll + pointer) * (newSize / oldSize) - pointer
}
