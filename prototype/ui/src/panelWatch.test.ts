import { describe, expect, it } from "vitest"
import { leaf } from "./layout"
import { panelWatch, sameWatch } from "./panelWatch"

describe("パネルの監視", () => {
  it("録音の面が開いていれば、マイクを見る", () => {
    expect(panelWatch(leaf("level"), null).mic).toBe(true)
    expect(panelWatch(leaf("file"), null).mic).toBe(false)
  })

  it("持ち上げ中の面は、閉じたとみなさない", () => {
    const watch = panelWatch(leaf("file"), "frqEdit")
    expect(watch.frq).toBe(true)
    expect(watch.oto).toBe(false)
    expect(panelWatch(leaf("file"), "otoParams").oto).toBe(true)
    expect(panelWatch(leaf("file"), "aliasList").oto).toBe(true)
    expect(panelWatch(leaf("file"), "rec").mic).toBe(true)
  })

  it("中身が同じ監視は、送り直さない", () => {
    const left = panelWatch(leaf("file"), null)
    const right = panelWatch(leaf("wave"), null)
    expect(sameWatch(left, right)).toBe(true)
    expect(sameWatch(left, panelWatch(leaf("monitor"), null))).toBe(false)
  })
})
