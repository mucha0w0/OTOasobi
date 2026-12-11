import { describe, expect, it } from "vitest"
import { aimKey, armBox, foreignPreview, halfBox, hitDrop, hostToView, previewBox, type HitLeaf, type HitRegion, type ScreenBox } from "./dockHit"

const leaf: HitLeaf = { id: "wave", rect: { x: 0, y: 0, width: 400, height: 300 } }
const outer: HitRegion = { ids: ["wave", "spec"], rect: { x: 0, y: 0, width: 400, height: 300 } }
const inner: HitRegion = { ids: ["wave"], rect: { x: 0, y: 0, width: 400, height: 180 } }

function areaOverlap(a: ScreenBox, b: ScreenBox) {
  const width = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x)
  const height = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y)
  return width > 0 && height > 0
}

describe("ホストの座標", () => {
  it("100% ではそのまま、画面の倍率だけ割る", () => {
    expect(hostToView(120, 40, 1, 1)).toEqual({ x: 120, y: 40 })
    expect(hostToView(150, 30, 1.5, 1)).toEqual({ x: 100, y: 20 })
    expect(hostToView(150, 0, 1.5, 1.5)).toEqual({ x: 225, y: 0 })
  })
})

describe("ドロップ先", () => {
  it("置き先が同じなら、印の鍵は変わらない", () => {
    const aim = hitDrop([leaf], [inner], "file", 10, 90)
    const again = hitDrop([leaf], [inner], "file", 14, 90)
    expect(aimKey(aim)).toBe(aimKey(again))
    expect(aimKey(aim)).not.toBe(aimKey(hitDrop([leaf], [outer, inner], "file", 10, 150)))
  })

  it("中央の印は、その1枚だけを割る", () => {
    const mark = armBox(leaf.rect, "left")
    const aim = hitDrop([leaf], [outer, inner], "file", mark.x + mark.width / 2, mark.y + mark.height / 2)
    expect(aim?.edge).toBe("left")
    expect(aim?.targetIds).toEqual(["wave"])
    expect(aim?.hot).toBe(true)
  })

  it("端の帯は、同じ距離なら大きいまとまりを割る", () => {
    const aim = hitDrop([leaf], [inner, outer], "file", 10, 150)
    expect(aim?.edge).toBe("left")
    expect(aim?.targetIds).toEqual(["wave", "spec"])
    expect(aim?.hot).toBe(false)
    expect(aim?.arms).toBeNull()
  })

  it("1枚の端では、そのパネルの印を残す", () => {
    const aim = hitDrop([leaf], [inner], "file", 10, 100)
    expect(aim?.edge).toBe("left")
    expect(aim?.targetIds).toEqual(["wave"])
    expect(aim?.arms).toEqual(leaf.rect)
  })

  it("右へ入れる予告は、対象の右端から幅だけ戻る", () => {
    const half = halfBox({ x: 100, y: 40, width: 400, height: 200 }, "right")
    expect(previewBox(half, "right", 0.5)).toEqual({ x: 300, y: 40, width: 200, height: 200 })
    expect(previewBox(half, "right", 0.25)).toEqual({ x: 400, y: 40, width: 100, height: 200 })
  })

  it("左へ入れる予告は、対象の左端から始まる", () => {
    const half = halfBox({ x: 100, y: 40, width: 400, height: 200 }, "left")
    expect(previewBox(half, "left", 0.25)).toEqual({ x: 100, y: 40, width: 100, height: 200 })
  })

  it("上下左右の四角は重ならない", () => {
    const edges = ["left", "right", "top", "bottom"] as const
    const boxes = edges.map((edge) => armBox(leaf.rect, edge))
    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) expect(areaOverlap(boxes[i]!, boxes[j]!)).toBe(false)
    }
  })

  it("印でも端でもない中央では入れない", () => {
    const aim = hitDrop([leaf], [outer], "file", 200, 150)
    expect(aim?.edge).toBeNull()
    expect(aim?.arms).toEqual(leaf.rect)
  })
})

describe("別窓の予告", () => {
  it("中央は印だけで、緑の四角は出さない", () => {
    const aim = foreignPreview(hitDrop([leaf], [outer], "file", 200, 150))
    expect(aim?.edge).toBeNull()
    expect(aim?.arms).toEqual(leaf.rect)
    expect(aim?.highlight).toBeNull()
  })

  it("端の帯は緑の予告を出す", () => {
    const aim = foreignPreview(hitDrop([leaf], [inner, outer], "file", 10, 150))
    expect(aim?.edge).toBe("left")
    expect(aim?.highlight).not.toBeNull()
  })

  it("印の上は印と緑の四角を出す", () => {
    const mark = armBox(leaf.rect, "left")
    const aim = foreignPreview(hitDrop([leaf], [outer, inner], "file", mark.x + mark.width / 2, mark.y + mark.height / 2))
    expect(aim?.edge).toBe("left")
    expect(aim?.hot).toBe(true)
    expect(aim?.arms).toEqual(leaf.rect)
    expect(aim?.highlight).not.toBeNull()
  })
})
