import { describe, expect, it } from "vitest"
import { openPaneIds } from "./paneSlots"

describe("パネルの置き場", () => {
  it("手の中の id は、木から外れても開いたまま残す", () => {
    expect(openPaneIds(["file", "wave"], "spec")).toEqual(["file", "wave", "spec"])
  })

  it("すでに開いている id は足さない", () => {
    const ids = ["file", "wave"]
    expect(openPaneIds(ids, "wave")).toBe(ids)
  })

  it("持っていなければ、そのまま返す", () => {
    const ids = ["file"]
    expect(openPaneIds(ids, null)).toBe(ids)
  })
})
