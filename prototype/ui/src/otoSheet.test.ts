import { describe, expect, it } from "vitest"
import type { OtoMark } from "./protocol"
import { cellText, clearCommands, commitCommands, copyText, freshAlias, normalizeRect, packSheet, pasteColumnIssue, pasteCommands, sheetColAt, sheetRowAt, tabCell, withInsertedRow, withoutRows } from "./otoSheet"

const mark = (partial: Partial<OtoMark>): OtoMark => ({
  alias: "あ",
  offset: 0.2,
  overlap: 0.25,
  preutter: 0.3,
  consonant: 0.4,
  blank: 0.8,
  file: "あ.wav",
  index: 0,
  autoAlias: "あ",
  name: "",
  comment: "",
  tuned: [false, false, false, false, false],
  ...partial,
})

describe("oto数値表", () => {
  const left = mark({})
  const right = mark({
    file: "い.wav",
    index: 1,
    alias: "い",
    autoAlias: "い",
    offset: 0.1,
    overlap: 0.12,
    preutter: 0.2,
    consonant: 0.3,
    blank: 0.5,
    comment: "次",
  })

  it("コピーは番号付きのエイリアスで、編集印は入れない", () => {
    const tuned = mark({ alias: "あ2", autoAlias: "あ", tuned: [true, false, false, false, false] })
    const text = copyText([tuned], normalizeRect({ row: 0, col: 0 }, { row: 0, col: 3 }))
    expect(text).toBe("あ.wav\tあ2\t200.000\t50.000")
    expect(cellText(tuned, 1)).toBe("あ2")
  })

  it("数値の貼り付けは、その欄だけをミリ秒で書き、0 未満のオフセットは 0 にする", () => {
    const one = pasteCommands([left], { row: 0, col: 2 }, normalizeRect({ row: 0, col: 2 }, { row: 0, col: 2 }), "-5")
    expect(one).toEqual([{
      type: "oto",
      op: "fields",
      file: "あ.wav",
      index: 0,
      alias: "あ",
      mode: "",
      offset: 0,
      overlap: 50,
      preutter: 100,
      consonant: 200,
      blank: -600,
    }])
    const overlap = pasteCommands([left], { row: 0, col: 3 }, normalizeRect({ row: 0, col: 3 }, { row: 0, col: 3 }), "-12,5")
    expect(overlap[0]).toMatchObject({ op: "fields", mode: "", overlap: -12.5, offset: 200 })
  })

  it("1 マスを範囲へ貼ると、その範囲を同じ値で埋める", () => {
    const commands = pasteCommands(
      [left, right],
      { row: 0, col: 7 },
      normalizeRect({ row: 0, col: 7 }, { row: 1, col: 7 }),
      "メモ",
    )
    expect(commands).toEqual([
      { type: "oto", op: "comment", file: "あ.wav", index: 0, alias: "あ", mode: "", comment: "メモ" },
      { type: "oto", op: "comment", file: "い.wav", index: 1, alias: "い", mode: "", comment: "メモ" },
    ])
  })

  it("名前と 5 つの数値がある行は、数値の列へ貼ると 5 欄へ入る", () => {
    const commands = pasteCommands(
      [left],
      { row: 0, col: 2 },
      normalizeRect({ row: 0, col: 2 }, { row: 0, col: 2 }),
      "か\t10\t-3\t20\t30\t-40",
    )
    expect(commands).toEqual([{
      type: "oto",
      op: "fields",
      file: "あ.wav",
      index: 0,
      alias: "あ",
      mode: "",
      offset: 10,
      overlap: -3,
      preutter: 20,
      consonant: 30,
      blank: -40,
    }])
  })

  it("エイリアスから貼ると隣の欄へ進み、ファイル名は変わらない", () => {
    const commands = pasteCommands(
      [left, right],
      { row: 0, col: 0 },
      normalizeRect({ row: 0, col: 0 }, { row: 0, col: 0 }),
      "あ.wav\tか\t10\nい.wav\tき\t",
    )
    expect(commands).toEqual([
      {
        type: "oto",
        op: "fields",
        file: "あ.wav",
        index: 0,
        alias: "あ",
        mode: "",
        offset: 10,
        overlap: 50,
        preutter: 100,
        consonant: 200,
        blank: -600,
      },
      { type: "oto", op: "aliasName", file: "あ.wav", index: 0, alias: "あ", mode: "", name: "か" },
      { type: "oto", op: "aliasName", file: "い.wav", index: 1, alias: "い", mode: "", name: "き" },
    ])
  })

  it("同じ値と、区切りの入ったエイリアスは送らない", () => {
    expect(commitCommands([left], { row: 0, col: 2 }, "200")).toEqual([])
    expect(commitCommands([left], { row: 0, col: 1 }, "あ *")).toEqual([])
    expect(commitCommands([mark({ name: "い" })], { row: 0, col: 1 }, "あ,い")).toEqual([])
  })

  it("列数が違う範囲には貼らない", () => {
    expect(pasteColumnIssue(normalizeRect({ row: 0, col: 2 }, { row: 3, col: 2 }), "10\n20")).toBeNull()
    expect(pasteColumnIssue(normalizeRect({ row: 0, col: 2 }, { row: 0, col: 4 }), "10\t20")).toBe("列の数が違います。")
    expect(pasteColumnIssue(normalizeRect({ row: 0, col: 2 }, { row: 0, col: 2 }), "10\t20\t30")).toBeNull()
  })

  it("複数行の貼り付けは1件にまとめる", () => {
    const commands = packSheet(pasteCommands(
      [left, right],
      { row: 0, col: 2 },
      normalizeRect({ row: 0, col: 2 }, { row: 1, col: 2 }),
      "10",
    ))
    expect(commands).toEqual([{
      type: "oto",
      op: "cells",
      rows: [
        { file: "あ.wav", index: 0, alias: "あ", offset: 10, overlap: 50, preutter: 100, consonant: 200, blank: -600 },
        { file: "い.wav", index: 1, alias: "い", offset: 10, overlap: 20, preutter: 100, consonant: 200, blank: -400 },
      ],
    }])
  })

  it("切り取りは数値を 0 にし、メモを空にする", () => {
    const commands = clearCommands(
      [left, right],
      normalizeRect({ row: 0, col: 1 }, { row: 1, col: 7 }),
    )
    expect(commands).toEqual([
      {
        type: "oto",
        op: "fields",
        file: "あ.wav",
        index: 0,
        alias: "あ",
        mode: "",
        offset: 0,
        overlap: 0,
        preutter: 0,
        consonant: 0,
        blank: 0,
      },
      {
        type: "oto",
        op: "fields",
        file: "い.wav",
        index: 1,
        alias: "い",
        mode: "",
        offset: 0,
        overlap: 0,
        preutter: 0,
        consonant: 0,
        blank: 0,
      },
      { type: "oto", op: "comment", file: "い.wav", index: 1, alias: "い", mode: "", comment: "" },
    ])
  })

  it("行の挿入は、そのファイルの行の直前か直後に足し、削除は番号を詰め直す", () => {
    expect(freshAlias("C4.wav")).toBe("C4")
    expect(freshAlias("a=b.wav")).toBe("新規")
    const third = mark({ file: "あ.wav", index: 1, alias: "う", autoAlias: "う" })
    const inserted = withInsertedRow([left, right, third], {
      file: "あ.wav",
      index: 0,
      after: true,
      alias: "あ",
      comment: "",
      offset: 0,
      overlap: 0,
      preutter: 0,
      consonant: 0,
      blank: 0,
    })
    expect(inserted.map((row) => `${row.file}:${row.index}:${row.alias}`)).toEqual([
      "あ.wav:0:あ",
      "あ.wav:1:あ",
      "い.wav:0:い",
      "あ.wav:2:う",
    ])
    const removed = withoutRows(inserted, [{ file: "あ.wav", index: 0 }, { file: "あ.wav", index: 2 }])
    expect(removed.map((row) => `${row.file}:${row.index}:${row.alias}`)).toEqual([
      "あ.wav:0:あ",
      "い.wav:0:い",
    ])
  })

  it("Tab は行末で次の行へ進む", () => {
    expect(tabCell({ row: 0, col: 7 }, false, 2)).toEqual({ row: 1, col: 0 })
    expect(tabCell({ row: 1, col: 7 }, false, 2)).toEqual({ row: 1, col: 7 })
  })

  it("ドラッグの行は、見出しの下を行高で割り、端で留める", () => {
    expect(sheetRowAt(10, 24, 24, 0)).toBe(0)
    expect(sheetRowAt(10, 24, 24, 50)).toBe(0)
    expect(sheetRowAt(24, 24, 24, 50)).toBe(0)
    expect(sheetRowAt(48, 24, 24, 50)).toBe(1)
    expect(sheetRowAt(10_000, 24, 24, 50)).toBe(49)
  })

  it("ドラッグの列は、各列の左端で決める", () => {
    const edges = [8, 40, 80]
    expect(sheetColAt(0, edges)).toBe(0)
    expect(sheetColAt(39, edges)).toBe(0)
    expect(sheetColAt(40, edges)).toBe(1)
    expect(sheetColAt(200, edges)).toBe(2)
    expect(sheetColAt(10, [])).toBe(0)
  })
})
