import { describe, expect, it } from "vitest"
import { fillSpecSheet, frqRow, frqRuler, hzOfMidi, logImageY, midiAtPixel, midiOf, noteName, pitchSpan, specX } from "./frqRoll"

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
    expect(specX(0, 4 * 256 / 44100, 256, 44100, 4, 16)).toEqual({ x: 0, w: 16 })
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
