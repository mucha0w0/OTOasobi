import { describe, expect, it } from "vitest"
import { fileListLabel } from "./FileList"

describe("fileListLabel", () => {
  it("keeps the extension while .wav is shown", () => {
    expect(fileListLabel("あ.wav", true)).toBe("あ.wav")
    expect(fileListLabel("あ.WAV", true)).toBe("あ.WAV")
  })

  it("drops a trailing .wav when hidden", () => {
    expect(fileListLabel("あ.wav", false)).toBe("あ")
    expect(fileListLabel("あ.WAV", false)).toBe("あ")
    expect(fileListLabel("note.wav.bak", false)).toBe("note.wav.bak")
  })
})
