import { describe, expect, it } from "vitest"
import { buttonColors, captionPaint, chromeShown, clearChrome, contrastRatio, correctAccent, defaultAccent, emptyThemeColors, oklchOf, parseHex, putChrome, readThemeColors, themeMenuValue } from "./theme"

describe("アクセントの文字色", () => {
  it("ライトでは文字を白にし、白とのコントラストを 4.5 以上にする", () => {
    for (const hex of ["#ffffff", "#000000", "#ffe600", "#0f766e", "#ff66cc"]) {
      const colors = buttonColors(correctAccent(hex, "light"), "light")
      expect(colors.ink).toBe("#ffffff")
      const fill = parseHex(colors.fill)
      const ink = parseHex(colors.ink)
      expect(fill).not.toBeNull()
      expect(ink).not.toBeNull()
      expect(contrastRatio(fill!, ink!)).toBeGreaterThanOrEqual(4.5)
    }
  })

  it("ダークでは白と黒のうちコントラストが高い方を選ぶ", () => {
    for (const hex of ["#ffffff", "#000000", "#ffe600"]) {
      const colors = buttonColors(correctAccent(hex, "dark"), "dark")
      const fill = parseHex(colors.fill)
      const ink = parseHex(colors.ink)
      expect(fill).not.toBeNull()
      expect(ink).not.toBeNull()
      expect(contrastRatio(fill!, ink!)).toBeGreaterThanOrEqual(4.5)
    }
  })
})

describe("アクセントの明度", () => {
  it("範囲の中にある色は、その色のまま", () => {
    for (const [hex, theme] of [
      ["#0f766e", "light"],
      ["#2bb8a0", "dark"],
    ] as const) {
      const oklch = oklchOf(hex)
      expect(oklch).not.toBeNull()
      const [min, max] = theme === "dark" ? [0.65, 0.85] : [0.38, 0.58]
      expect(oklch!.L).toBeGreaterThanOrEqual(min)
      expect(oklch!.L).toBeLessThanOrEqual(max)
      expect(correctAccent(hex, theme)).toBe(hex)
      expect(defaultAccent(theme)).toBe(hex)
    }
  })

  it("範囲の外では明度だけを収め、色相は残す", () => {
    const source = "#7f1d1d"
    const before = oklchOf(source)
    const corrected = correctAccent(source, "dark")
    const after = oklchOf(corrected)
    expect(before).not.toBeNull()
    expect(after).not.toBeNull()
    expect(before!.L).toBeLessThan(0.65)
    expect(after!.L).toBeGreaterThanOrEqual(0.65 - 0.02)
    expect(after!.L).toBeLessThanOrEqual(0.85 + 0.02)
    expect(hueGap(before!.H, after!.H)).toBeLessThan(2)
    const light = oklchOf(correctAccent("#ffe600", "light"))
    expect(light!.L).toBeLessThanOrEqual(0.58 + 0.02)
    expect(light!.L).toBeGreaterThanOrEqual(0.38 - 0.02)
  })
})

describe("共通色", () => {
  it("書いていない項目は、その明暗の規定", () => {
    const colors = emptyThemeColors()
    expect(chromeShown("light", colors, "bg")).toBe("#f4f4f5")
    expect(chromeShown("dark", colors, "panel")).toBe("#222226")
    expect(chromeShown("light", colors, "danger")).toBe("#dc2626")
    expect(chromeShown("dark", colors, "success")).toBe("#4ade80")
    const hover = chromeShown("light", colors, "hover")
    const pressed = chromeShown("light", colors, "pressed")
    expect(hover).not.toBe("#ffffff")
    expect(hover).not.toBe("#1f2937")
    expect(relativeOf(pressed)).toBeLessThan(relativeOf(hover))
  })

  it("上書きは、その明暗だけに効く", () => {
    const colors = putChrome(emptyThemeColors(), "dark", "bg", "#112233")
    expect(chromeShown("dark", colors, "bg")).toBe("#112233")
    expect(chromeShown("light", colors, "bg")).toBe("#f4f4f5")
    expect(clearChrome(colors, "dark", "bg")).toEqual(emptyThemeColors())
  })

  it("16進6桁以外は捨てる", () => {
    expect(readThemeColors({ light: { bg: "#abc", nope: "#112233", text: "ABCDEF" }, dark: { hover: "red", pressed: "#ff00ff" } })).toEqual({
      light: { text: "#abcdef" },
      dark: { pressed: "#ff00ff" },
    })
    expect(readThemeColors(null)).toEqual(emptyThemeColors())
  })

  it("タイトルバーへ渡す色は、上書きと規定を合わせた単色", () => {
    const paint = captionPaint("light", putChrome(emptyThemeColors(), "light", "panel", "#eeeeee"))
    expect(paint.panel).toBe("#eeeeee")
    expect(paint.bg).toBe("#f4f4f5")
    expect(paint.hover).toMatch(/^#[0-9a-f]{6}$/)
  })
})

describe("テーマのメニュー", () => {
  const paths = ["light", "dark", "C:/a/海.otctm"]

  it("選んだ保存テーマの名前を出す", () => {
    expect(themeMenuValue("light", "light", "C:/a/海.otctm", paths)).toBe("C:/a/海.otctm")
  })

  it("明暗がライトかダークのときは、その名前を出す", () => {
    expect(themeMenuValue("dark", "dark", "", paths)).toBe("dark")
    expect(themeMenuValue("light", "light", "missing", paths)).toBe("light")
  })

  it("端末に合わせているときは、いまの明暗の名前を出す", () => {
    expect(themeMenuValue("system", "dark", "", paths)).toBe("dark")
  })
})

function relativeOf(hex: string) {
  const rgb = parseHex(hex)
  expect(rgb).not.toBeNull()
  return rgb!.r + rgb!.g + rgb!.b
}

function hueGap(left: number, right: number) {
  const gap = Math.abs(left - right) % 360
  return Math.min(gap, 360 - gap)
}
