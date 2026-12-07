import { describe, expect, it } from "vitest"
import { activeListPane, firstRecRow } from "./listSelect"

const line = (wav: string, recorded: boolean, error: string | null = null) => ({ wav, recorded, error })

describe("開いたときのリスト", () => {
  it("最後に触ったリストが残っていれば、それを使う", () => {
    expect(activeListPane(["recList", "file"], "file")).toBe("file")
    expect(activeListPane(["file", "wave"], "aliasList")).toBe("file")
  })

  it("まだ触っていなければ、配置の先頭のリストを使う", () => {
    expect(activeListPane(["recList", "recScript", "file"], null)).toBe("recList")
    expect(activeListPane(["wave", "spec"], null)).toBeNull()
  })

  it("絞り込みで見えている先頭の行を返す", () => {
    const lines = [line("あ.wav", true), line("い.wav", false, "使えない文字"), line("う.wav", false)]
    expect(firstRecRow(lines, ["余.wav"], "all")).toEqual({ index: 0, wav: "あ.wav" })
    expect(firstRecRow(lines, [], "todo")).toEqual({ index: 2, wav: "う.wav" })
    expect(firstRecRow(lines, [], "done")).toEqual({ index: 0, wav: "あ.wav" })
    expect(firstRecRow(lines, ["余.wav"], "extra")).toEqual({ index: null, wav: "余.wav" })
    expect(firstRecRow([], [], "all")).toBeNull()
  })
})
