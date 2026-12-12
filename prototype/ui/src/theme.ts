export type Rgb = { r: number; g: number; b: number }

export type ThemeChoice = "light" | "dark" | "system"

export function parseHex(hex: string): Rgb | null {
  const text = hex.trim().replace(/^#/, "")
  if (!/^[0-9a-fA-F]{6}$/.test(text)) return null
  return {
    r: Number.parseInt(text.slice(0, 2), 16),
    g: Number.parseInt(text.slice(2, 4), 16),
    b: Number.parseInt(text.slice(4, 6), 16),
  }
}

export function relativeLuminance({ r, g, b }: Rgb): number {
  const channel = (value: number) => {
    const s = value / 255
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b)
}

export function contrastRatio(fill: Rgb, ink: Rgb): number {
  const lighter = Math.max(relativeLuminance(fill), relativeLuminance(ink))
  const darker = Math.min(relativeLuminance(fill), relativeLuminance(ink))
  return (lighter + 0.05) / (darker + 0.05)
}

const black: Rgb = { r: 0, g: 0, b: 0 }
const white: Rgb = { r: 255, g: 255, b: 255 }

export function buttonColors(hex: string, theme: "light" | "dark"): { fill: string; ink: string } {
  const parsed = parseHex(hex) ?? parseHex(defaultAccent(theme))!
  if (theme === "dark") {
    const onBlack = contrastRatio(parsed, black)
    const onWhite = contrastRatio(parsed, white)
    return { fill: toHex(parsed), ink: onBlack >= onWhite ? "#000000" : "#ffffff" }
  }
  return { fill: toHex(darkenForWhiteText(parsed)), ink: "#ffffff" }
}

// 白文字が 4.5:1 に足りないときだけ、色相を残して明度を下げる。
function darkenForWhiteText(fill: Rgb): Rgb {
  if (contrastRatio(fill, white) >= 4.5) return fill
  const oklch = rgbToOklch(fill)
  let lo = 0
  let hi = oklch.L
  let best = 0
  for (let i = 0; i < 24; i++) {
    const mid = (lo + hi) / 2
    if (contrastRatio(oklchToRgb({ ...oklch, L: mid }), white) >= 4.5) {
      best = mid
      lo = mid
    } else {
      hi = mid
    }
  }
  return oklchToRgb({ ...oklch, L: best })
}

export function defaultAccent(theme: "light" | "dark"): string {
  return theme === "dark" ? "#2bb8a0" : "#0f766e"
}

type Oklch = { L: number; C: number; H: number }

export function correctAccent(hex: string, theme: "light" | "dark"): string {
  const rgb = parseHex(hex)
  if (!rgb) return defaultAccent(theme)
  const oklch = rgbToOklch(rgb)
  const [min, max] = theme === "dark" ? [0.65, 0.85] : [0.38, 0.58]
  if (oklch.L >= min && oklch.L <= max) return toHex(rgb)
  return toHex(oklchToRgb({ ...oklch, L: Math.min(max, Math.max(min, oklch.L)) }))
}

export function oklchOf(hex: string): Oklch | null {
  const rgb = parseHex(hex)
  return rgb ? rgbToOklch(rgb) : null
}

type Oklab = { L: number; a: number; b: number }

function rgbToOklab({ r, g, b }: Rgb): Oklab {
  const rl = linearize(r / 255)
  const gl = linearize(g / 255)
  const bl = linearize(b / 255)
  const l = Math.cbrt(0.4122214708 * rl + 0.5363325363 * gl + 0.0514459929 * bl)
  const m = Math.cbrt(0.2119034982 * rl + 0.6806995451 * gl + 0.1073969566 * bl)
  const s = Math.cbrt(0.0883024619 * rl + 0.2817188376 * gl + 0.6299787005 * bl)
  return {
    L: 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    a: 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    b: 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  }
}

function oklabToRgb({ L, a, b }: Oklab): Rgb {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3
  return {
    r: channel(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
    g: channel(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
    b: channel(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s),
  }
}

function rgbToOklch(rgb: Rgb): Oklch {
  const { L, a, b } = rgbToOklab(rgb)
  const C = Math.hypot(a, b)
  let H = (Math.atan2(b, a) * 180) / Math.PI
  if (H < 0) H += 360
  return { L, C, H }
}

function mixOklab(base: string, tint: string, tintAmount: number): string {
  const left = rgbToOklab(parseHex(base) ?? { r: 0, g: 0, b: 0 })
  const right = rgbToOklab(parseHex(tint) ?? { r: 0, g: 0, b: 0 })
  const t = Math.min(1, Math.max(0, tintAmount))
  return toHex(
    oklabToRgb({
      L: left.L * (1 - t) + right.L * t,
      a: left.a * (1 - t) + right.a * t,
      b: left.b * (1 - t) + right.b * t,
    }),
  )
}

function oklchToRgb({ L, C, H }: Oklch): Rgb {
  const radians = (H * Math.PI) / 180
  const a = C * Math.cos(radians)
  const b = C * Math.sin(radians)
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3
  return {
    r: channel(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
    g: channel(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
    b: channel(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s),
  }
}

function linearize(value: number) {
  return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
}

function channel(value: number) {
  const clamped = Math.min(1, Math.max(0, value))
  const encoded = clamped <= 0.0031308 ? 12.92 * clamped : 1.055 * clamped ** (1 / 2.4) - 0.055
  return Math.round(Math.min(1, Math.max(0, encoded)) * 255)
}

export function resolveTheme(choice: ThemeChoice, systemDark: boolean): "light" | "dark" {
  if (choice === "system") return systemDark ? "dark" : "light"
  return choice
}

// 閉じたメニューに出すテーマ。保存ファイルを選んでいるときはそのパス、明暗がライトかダークのときはその名前、端末のときはいまの明暗。
export function themeMenuValue(theme: ThemeChoice, tone: "light" | "dark", pick: string, paths: readonly string[]): string {
  if (pick.length > 0 && paths.includes(pick)) return pick
  if (theme === "light" || theme === "dark") return theme
  return tone
}

export const chromeKeys = ["bg", "panel", "title", "text", "muted", "line", "hover", "pressed", "danger", "success"] as const

export type ChromeKey = (typeof chromeKeys)[number]

export type ChromeColors = Partial<Record<ChromeKey, string>>

export type ThemeColors = { light: ChromeColors; dark: ChromeColors }

export type CaptionPaint = {
  bg: string
  panel: string
  text: string
  muted: string
  line: string
  hover: string
  pressed: string
}

const solidKeys = ["bg", "panel", "title", "text", "muted", "line", "danger", "success"] as const

type SolidKey = (typeof solidKeys)[number]

export const chromeLabels: Record<ChromeKey, string> = {
  bg: "背景",
  panel: "パネル",
  title: "見出し",
  text: "文字",
  muted: "補助文字",
  line: "境界",
  hover: "ホバー",
  pressed: "押下",
  danger: "エラー",
  success: "成功",
}

const chromeDefaults: Record<"light" | "dark", Record<SolidKey, string>> = {
  light: {
    bg: "#f4f4f5",
    panel: "#ffffff",
    title: "#e4e4e7",
    text: "#1f2937",
    muted: "#4b5563",
    line: "#d4d4d8",
    danger: "#dc2626",
    success: "#15803d",
  },
  dark: {
    bg: "#161616",
    panel: "#222226",
    title: "#3a3a40",
    text: "#e4e7eb",
    muted: "#9aa3ae",
    line: "#3f3f46",
    danger: "#f87171",
    success: "#4ade80",
  },
}

export function emptyThemeColors(): ThemeColors {
  return { light: {}, dark: {} }
}

export function normalizeHex(value: unknown): string | null {
  if (typeof value !== "string") return null
  const rgb = parseHex(value)
  return rgb ? toHex(rgb) : null
}

export function readThemeColors(value: unknown): ThemeColors {
  if (!value || typeof value !== "object") return emptyThemeColors()
  const record = value as Record<string, unknown>
  return { light: readChrome(record.light), dark: readChrome(record.dark) }
}

export function cloneThemeColors(colors: ThemeColors): ThemeColors {
  return { light: { ...colors.light }, dark: { ...colors.dark } }
}

export function putChrome(colors: ThemeColors, theme: "light" | "dark", key: ChromeKey, hex: string): ThemeColors {
  const next = normalizeHex(hex)
  if (!next) return colors
  return { ...colors, [theme]: { ...colors[theme], [key]: next } }
}

export function clearChrome(colors: ThemeColors, theme: "light" | "dark", key?: ChromeKey): ThemeColors {
  if (!key) return { ...colors, [theme]: {} }
  const side = { ...colors[theme] }
  delete side[key]
  return { ...colors, [theme]: side }
}

export function chromeShown(theme: "light" | "dark", colors: ThemeColors, key: ChromeKey): string {
  const set = normalizeHex(colors[theme][key])
  if (set) return set
  if (key === "hover" || key === "pressed") return mixOklab(chromeShown(theme, colors, "panel"), chromeShown(theme, colors, "text"), key === "hover" ? 0.08 : 0.14)
  return chromeDefaults[theme][key]
}

export function captionPaint(theme: "light" | "dark", colors: ThemeColors): CaptionPaint {
  return {
    bg: chromeShown(theme, colors, "bg"),
    panel: chromeShown(theme, colors, "panel"),
    text: chromeShown(theme, colors, "text"),
    muted: chromeShown(theme, colors, "muted"),
    line: chromeShown(theme, colors, "line"),
    hover: chromeShown(theme, colors, "hover"),
    pressed: chromeShown(theme, colors, "pressed"),
  }
}

export function applyChrome(theme: "light" | "dark", colors: ThemeColors) {
  const root = document.documentElement
  const side = colors[theme]
  for (const key of chromeKeys) {
    const hex = normalizeHex(side[key])
    if (hex) root.style.setProperty(`--${key}`, hex)
    else root.style.removeProperty(`--${key}`)
  }
}

function readChrome(value: unknown): ChromeColors {
  if (!value || typeof value !== "object") return {}
  const record = value as Record<string, unknown>
  const next: ChromeColors = {}
  for (const key of chromeKeys) {
    const hex = normalizeHex(record[key])
    if (hex) next[key] = hex
  }
  return next
}

function toHex({ r, g, b }: Rgb): string {
  return `#${[r, g, b].map((value) => value.toString(16).padStart(2, "0")).join("")}`
}
