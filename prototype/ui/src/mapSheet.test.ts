import { describe, expect, it } from "vitest"
import { mapColumns, mapCommitCommands, mapCopyText, mapPasteCommands } from "./mapSheet"
import { normalizeRect, tabCell } from "./otoSheet"
import type { PrefixRow } from "./protocol"

const row = (note: string, prefix = "", suffix = ""): PrefixRow => ({ note, prefix, suffix })

describe("mapエディター", () => {
  const rows = [row("B7", "", "高"), row("A#7", "低", "")]

  it("コピーは選んだマスをタブ区切りにする", () => {
    expect(mapCopyText(rows, normalizeRect({ row: 0, col: 0 }, { row: 1, col: 2 }))).toBe("B7\t\t高\nA#7\t低\t")
  })

  it("1 マスを範囲へ貼ると、前と後を同じ文字で埋める", () => {
    expect(mapPasteCommands(rows, { row: 0, col: 1 }, normalizeRect({ row: 0, col: 1 }, { row: 1, col: 2 }), "あ")).toEqual([
      { type: "prefix", color: "", note: "B7", prefix: "あ", suffix: "あ" },
      { type: "prefix", color: "", note: "A#7", prefix: "あ", suffix: "あ" },
    ])
  })

  it("キーから貼ると音名は飛ばし、前と後をその行へ入れる", () => {
    expect(mapPasteCommands(rows, { row: 0, col: 0 }, normalizeRect({ row: 0, col: 0 }, { row: 0, col: 0 }), "C4\t上\t下")).toEqual([
      { type: "prefix", color: "", note: "B7", prefix: "上", suffix: "下" },
    ])
  })

  it("同じ値と、キーだけの貼り付けは送らない", () => {
    expect(mapCommitCommands(rows, { row: 1, col: 1 }, "低")).toEqual([])
    expect(mapPasteCommands(rows, { row: 0, col: 0 }, normalizeRect({ row: 0, col: 0 }, { row: 1, col: 0 }), "C4")).toEqual([])
  })

  it("Tab は後の次で下のキーへ進む", () => {
    expect(tabCell({ row: 0, col: 2 }, false, rows.length, mapColumns.length)).toEqual({ row: 1, col: 0 })
  })
})
