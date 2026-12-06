import { describe, expect, it } from "vitest"
import { decodeBase64, shapeTone, specSensitivity, toneLut } from "./specTone"

describe("スペクトログラムの色", () => {
  it("端の色はグラデーションの端と同じ", () => {
    const lut = toneLut()
    expect([...lut.slice(0, 3)]).toEqual([0, 0, 4])
    expect([...lut.slice(255 * 3, 256 * 3)]).toEqual([252, 253, 191])
  })

  it("色番号の列をバイトのまま戻す", () => {
    expect([...decodeBase64(btoa("\x00\xff"))]).toEqual([0, 255])
  })

  it("中央の強度は色番号のままで、上は明るく下は暗い", () => {
    expect(specSensitivity(0.5)).toBe(1)
    expect(specSensitivity(0)).toBeCloseTo(0.25)
    expect(specSensitivity(1)).toBeCloseTo(4)
    expect(specSensitivity(-1)).toBeCloseTo(0.25)
    expect(shapeTone(128, 1)).toBe(128)
    expect(shapeTone(0, 4)).toBe(0)
    expect(shapeTone(255, 0.25)).toBe(255)
    expect(shapeTone(64, specSensitivity(1))).toBeGreaterThan(64)
    expect(shapeTone(64, specSensitivity(0))).toBeLessThan(64)
  })
})
