import { describe, expect, it } from "vitest"
import { isSelectedKey, listScrollTop, listWindow, selectedKeys } from "./listWindow"

describe("リストの窓", () => {
  it("見えている行と前後だけを返す", () => {
    expect(listWindow(0, 100, 20, 0)).toEqual({ start: 0, end: 0 })
    expect(listWindow(0, 100, 20, 50)).toEqual({ start: 0, end: 14 })
    expect(listWindow(200, 100, 20, 50)).toEqual({ start: 2, end: 24 })
    expect(listWindow(10_000, 100, 20, 50)).toEqual({ start: 41, end: 50 })
  })

  it("上の余白の分だけ開始を遅らせる", () => {
    expect(listWindow(4, 100, 20, 50, 4)).toEqual(listWindow(0, 100, 20, 50, 0))
    expect(listWindow(24, 100, 20, 50, 4).start).toBe(0)
  })

  it("行を画面の中へ入れるスクロール位置を返す", () => {
    expect(listScrollTop(0, 100, 20, 0)).toBe(0)
    expect(listScrollTop(0, 100, 20, 10)).toBe(120)
    expect(listScrollTop(120, 100, 20, 0)).toBe(0)
    expect(listScrollTop(40, 100, 20, 3)).toBe(40)
    expect(listScrollTop(50, 100, 20, 0, 4)).toBe(4)
  })

  it("選択はファイル名の大小を区別しない", () => {
    const keys = selectedKeys(["A.wav", "あ.wav"])
    expect(isSelectedKey(keys, "a.wav")).toBe(true)
    expect(isSelectedKey(keys, "い.wav")).toBe(false)
  })
})
