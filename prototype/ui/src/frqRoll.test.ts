import { describe, expect, it } from "vitest"
import {
  clampFrqPixels,
  dropFrames,
  fillSpecSheet,
  frqChanges,
  frqClampScroll,
  frqPan,
  frqPixelLimit,
  frqPixelMax,
  frqPixelMin,
  frqRow,
  frqRowMax,
  frqRowMin,
  frqRuler,
  frqScrollToKeepPitch,
  frqScrollToKeepPoint,
  frqSelectionStale,
  frqWheelAxes,
  frqWheelGesture,
  frqWheelNotches,
  frqZoomStep,
  hzOfMidi,
  logImageY,
  midiAtPixel,
  midiOf,
  noteName,
  pitchSpan,
  specX,
  strokeFrames,
  strokeFrq,
} from "./frqRoll"

function hz(midi: number) {
  return 440 * 2 ** ((midi - 69) / 12)
}

describe("frq の表示音域", () => {
  it("有声が無いときは C4 の上下 2 オクターブ", () => {
    expect(pitchSpan([])).toEqual({ low: 36, high: 84, center: 60 })
    expect(noteName(36)).toBe("C2")
    expect(noteName(60)).toBe("C4")
    expect(noteName(84)).toBe("C6")
  })

  it("C4 だけのときは C-1 も C9 も入らない", () => {
    const span = pitchSpan([hz(60), 0, hz(60)])
    expect(span.low).toBe(36)
    expect(span.high).toBe(84)
    expect(span.low).toBeGreaterThan(0)
    expect(span.high).toBeLessThan(120)
  })

  it("中央から外れた点は、その高さまで広げる", () => {
    const span = pitchSpan([hz(60), hz(60), hz(100)])
    expect(span.center).toBeCloseTo(60, 5)
    expect(span.low).toBe(36)
    expect(span.high).toBe(100)
  })

  it("偶数個の中央は、真ん中 2 つの平均", () => {
    const span = pitchSpan([hz(48), hz(72)])
    expect(span.center).toBeCloseTo(60, 5)
    expect(midiOf(hz(60))).toBeCloseTo(60, 5)
  })
})

describe("frq の背景", () => {
  it("段の中央が、その MIDI になる", () => {
    const y = frqRuler + (84 - 60) * frqRow + frqRow / 2 - 0.5
    expect(midiAtPixel(y, 84, frqRuler, frqRow)).toBeCloseTo(60, 5)
  })

  it("高い音ほど画像の上に寄る", () => {
    const high = logImageY(hz(84), 40, 8000, 96)
    const low = logImageY(hz(36), 40, 8000, 96)
    expect(high).not.toBeNull()
    expect(low).not.toBeNull()
    expect(high!).toBeLessThan(low!)
    expect(logImageY(8000, 40, 8000, 96)).toBe(0)
    expect(logImageY(40, 40, 8000, 96)).toBe(95)
    expect(logImageY(20, 40, 8000, 96)).toBeNull()
    expect(logImageY(9000, 40, 8000, 96)).toBeNull()
  })

  it("段の中央は、その周波数の行になる", () => {
    const rows = 96
    const fmin = hz(36)
    const fmax = hz(96)
    const y = frqRuler + (84 - 60) * frqRow + frqRow / 2 - 0.5
    const src = logImageY(hzOfMidi(midiAtPixel(y, 84, frqRuler, frqRow)), fmin, fmax, rows)!
    const top = midiOf(fmax)
    const bottom = midiOf(fmin)
    expect(src).toBeCloseTo(((top - 60) / (top - bottom)) * (rows - 1), 5)
  })

  it("スペクトログラムの時刻を、frq の幅へ置く", () => {
    expect(specX(0, 2, 256, 256, 4, 100)).toEqual({ x: 0, w: 50 })
    expect(specX(0, 4, 256, 256, 4, 100)).toEqual({ x: 0, w: 100 })
    expect(specX(0, (4 * 256) / 44100, 256, 44100, 4, 16)).toEqual({ x: 0, w: 16 })
  })

  it("鍵盤の高さへ、近い行をそのまま写す", () => {
    const source = new Uint8ClampedArray(8)
    source.set([255, 0, 0, 255, 0, 0, 255, 255])
    const target = new Uint8ClampedArray(frqRow * 4)
    fillSpecSheet(source, 1, 2, target, 1, frqRow, 84, 40, 8000)
    const top = logImageY(hzOfMidi(midiAtPixel(frqRuler, 84, frqRuler, frqRow)), 40, 8000, 2)!
    const pixel = target.subarray(0, 4)
    expect(Math.round(top)).toBe(0)
    expect(pixel[0]).toBe(255)
    expect(pixel[2]).toBe(0)
    expect(pixel[3]).toBe(255)
  })

  it("列はフレームの幅へそのまま並ぶ", () => {
    const source = new Uint8ClampedArray(8)
    source.set([255, 0, 0, 255, 0, 0, 255, 255])
    const target = new Uint8ClampedArray(8 * 4)
    fillSpecSheet(source, 2, 1, target, 8, 1, 60, hz(48), hz(72))
    expect(target[0]).toBe(255)
    expect(target[3 * 4]).toBe(255)
    expect(target[4 * 4 + 2]).toBe(255)
    expect(target[7 * 4]).toBe(0)
  })
})

describe("frq のホイール", () => {
  it("ノッチは画素 120、行 1、ページ 20", () => {
    expect(frqWheelNotches(-120, 0)).toBe(-1)
    expect(frqWheelNotches(3, 1)).toBe(3)
    expect(frqWheelNotches(1, 2)).toBe(20)
  })

  it("Shift は縦ホイールを横に読み、既に横ならそれを使う", () => {
    expect(frqWheelAxes(0, 120, false)).toEqual({ x: 0, y: 120 })
    expect(frqWheelAxes(30, 120, false)).toEqual({ x: 30, y: 120 })
    expect(frqWheelAxes(0, 120, true)).toEqual({ x: 120, y: 0 })
    expect(frqWheelAxes(120, 40, true)).toEqual({ x: 120, y: 0 })
  })

  it("ホイールは縦スクロール、Shift は横、Ctrl は横の拡大、Ctrl+Shift は縦の拡大", () => {
    expect(frqWheelGesture(0, -120, 0, false, false)).toEqual({ kind: "pan", x: 0, y: -1 })
    expect(frqWheelGesture(0, 120, 0, true, false)).toEqual({ kind: "pan", x: 1, y: 0 })
    expect(frqWheelGesture(0, -120, 0, false, true)).toEqual({ kind: "zoomX", notches: -1 })
    expect(frqWheelGesture(0, -120, 0, true, true)).toEqual({ kind: "zoomY", notches: -1 })
    expect(frqWheelGesture(-120, 0, 0, true, true)).toEqual({ kind: "zoomY", notches: -1 })
  })

  it("上へ回すと拡大し、端で止まる", () => {
    expect(frqZoomStep(14, -1, frqRowMin, frqRowMax)).toBeCloseTo(17.5, 5)
    expect(frqZoomStep(14, 1, frqRowMin, frqRowMax)).toBeCloseTo(11.2, 5)
    expect(frqZoomStep(frqRowMax, -1, frqRowMin, frqRowMax)).toBe(frqRowMax)
    expect(frqZoomStep(frqRowMin, 1, frqRowMin, frqRowMax)).toBe(frqRowMin)
    expect(frqZoomStep(14, 0, frqRowMin, frqRowMax)).toBe(14)
  })

  it("ポインタの音程と時刻を、拡大のあとにも同じ場所に留める", () => {
    const top = frqScrollToKeepPitch(100, 50, 14, 28, frqRuler)
    expect(top).toBeCloseTo(100 + (150 - frqRuler), 5)
    expect(frqScrollToKeepPitch(0, 10, 14, 28, frqRuler)).toBe(0)
    expect(frqScrollToKeepPoint(80, 40, 4, 8)).toBe(200)
  })

  it("スクロールは中身の端で止まる", () => {
    expect(frqPan(0, -1, 200, 1000)).toBe(0)
    expect(frqPan(0, 1, 200, 1000)).toBe(30)
    expect(frqClampScroll(900, 1000, 200)).toBe(800)
  })

  it("ペンは通ったフレームをその場で書き換え、変えた高さだけを残す", () => {
    const frequency = [100, 100, 100, 100, 100]
    strokeFrq(frequency, 0, 69, false, 4, 81, false)
    expect(frequency[0]).toBeCloseTo(440, 4)
    expect(frequency[2]).toBeCloseTo(hzOfMidi(75), 4)
    expect(frequency[4]).toBeCloseTo(880, 4)
    const same = [100]
    strokeFrq(same, 0, 60, false, 0, 69, false)
    expect(same[0]).toBeCloseTo(440, 4)
    const into = [100, 100, 100, 100, 100]
    strokeFrq(into, 0, 0, true, 4, 69, false)
    expect(into[0]).toBe(0)
    expect(into[1]).toBe(0)
    expect(into[2]).toBeCloseTo(440, 4)
    const change = frqChanges([100, 100, 100, 100, 100], frequency)
    expect(change?.frames).toEqual([0, 1, 2, 3, 4])
    expect(change?.previous).toEqual([100, 100, 100, 100, 100])
    expect(frqChanges([1, 2], [1, 2])).toBeNull()
    expect(strokeFrames(5, 4, 1)).toEqual([1, 2, 3, 4])
    expect(strokeFrames(5, -3, 1)).toEqual([0, 1])
    expect(strokeFrames(3, 1, 1)).toEqual([1])
    expect(dropFrames([0, 2, 4, 6], [2, 3, 4])).toEqual([0, 6])
    expect(dropFrames([1, 2], [8])).toEqual([1, 2])
    expect(frqSelectionStale([100, 200], [100, 440], false)).toBe(true)
    expect(frqSelectionStale([100, 200], [100, 440], true)).toBe(false)
    expect(frqSelectionStale([100], [100, 200], false)).toBe(true)
    expect(frqSelectionStale([100, 200], [100, 200], false)).toBe(false)
    expect(frqSelectionStale(null, [100], false)).toBe(false)
  })

  it("フレーム幅は既定より狭くせず、32px と 12000px で止まる", () => {
    expect(frqPixelLimit(100, 4)).toBe(frqPixelMax)
    expect(frqPixelLimit(10000, 2)).toBe(2)
    expect(clampFrqPixels(0.2, 100, 4)).toBe(frqPixelMin)
    expect(clampFrqPixels(100, 100, 4)).toBe(frqPixelMax)
  })
})
