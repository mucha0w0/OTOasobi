type SpecStop = readonly [number, number, number]

const flameStops: readonly SpecStop[] = [
  [0, 0, 4],
  [28, 16, 68],
  [79, 18, 123],
  [129, 37, 129],
  [181, 54, 122],
  [229, 80, 100],
  [251, 135, 97],
  [254, 194, 135],
  [252, 253, 191],
]

export const specPalettes = [
  { id: "flame", label: "炎", stops: flameStops },
  {
    id: "plasma",
    label: "プラズマ",
    stops: [
      [13, 8, 135],
      [84, 2, 163],
      [139, 10, 165],
      [185, 50, 137],
      [219, 92, 104],
      [244, 136, 73],
      [254, 188, 43],
      [240, 249, 33],
    ] as const,
  },
  {
    id: "forest",
    label: "森",
    stops: [
      [68, 1, 84],
      [72, 36, 117],
      [64, 67, 135],
      [52, 94, 141],
      [41, 120, 142],
      [32, 144, 140],
      [34, 167, 132],
      [68, 190, 112],
      [121, 209, 81],
      [189, 223, 38],
      [253, 231, 37],
    ] as const,
  },
  {
    id: "sea",
    label: "海",
    stops: [
      [4, 8, 28],
      [12, 36, 92],
      [16, 78, 148],
      [24, 124, 184],
      [64, 176, 204],
      [168, 220, 224],
      [244, 252, 255],
    ] as const,
  },
  {
    id: "heat",
    label: "熱",
    stops: [
      [0, 0, 0],
      [180, 0, 0],
      [255, 80, 0],
      [255, 200, 0],
      [255, 255, 180],
      [255, 255, 255],
    ] as const,
  },
  {
    id: "gray",
    label: "グレー",
    stops: [
      [0, 0, 0],
      [255, 255, 255],
    ] as const,
  },
] as const

export type SpecPaletteId = (typeof specPalettes)[number]["id"]

export function parseSpecPalette(id: string): SpecPaletteId {
  const name = id.trim().toLowerCase()
  return specPalettes.some((item) => item.id === name) ? (name as SpecPaletteId) : "flame"
}

export function specPaletteStops(id: string): readonly SpecStop[] {
  return specPalettes.find((item) => item.id === parseSpecPalette(id))?.stops ?? flameStops
}

export function specPaletteLabel(id: string): string {
  return specPalettes.find((item) => item.id === parseSpecPalette(id))?.label ?? "炎"
}

export function specPaletteGradient(id: string): string {
  const stops = specPaletteStops(id)
  const last = Math.max(1, stops.length - 1)
  const parts = stops.map((rgb, index) => `rgb(${rgb[0]} ${rgb[1]} ${rgb[2]}) ${(index / last) * 100}%`)
  return `linear-gradient(90deg, ${parts.join(", ")})`
}

function rint(value: number) {
  const floor = Math.floor(value)
  const frac = value - floor
  if (frac > 0.5) return floor + 1
  if (frac < 0.5) return floor
  return floor % 2 === 0 ? floor : floor + 1
}

export function toneLut(stops: readonly SpecStop[] = flameStops): Uint8ClampedArray {
  const lut = new Uint8ClampedArray(256 * 3)
  const last = stops.length - 1
  for (let index = 0; index < 256; index++) {
    const pos = (last * index) / 255
    const i0 = Math.floor(pos)
    const i1 = Math.min(i0 + 1, last)
    const blend = pos - i0
    const from = stops[i0] ?? stops[0]
    const to = stops[i1] ?? from
    lut[index * 3] = rint(from[0] * (1 - blend) + to[0] * blend)
    lut[index * 3 + 1] = rint(from[1] * (1 - blend) + to[1] * blend)
    lut[index * 3 + 2] = rint(from[2] * (1 - blend) + to[2] * blend)
  }
  return lut
}

let activePalette: SpecPaletteId = "flame"
let lut = toneLut()
let frames = new WeakMap<Uint8Array, ImageData>()

export function currentSpecPalette(): SpecPaletteId {
  return activePalette
}

export function installSpecPalette(id: string) {
  const next = parseSpecPalette(id)
  if (next === activePalette) return
  activePalette = next
  lut = toneLut(specPaletteStops(next))
  frames = new WeakMap()
}

export function decodeBase64(value: string): Uint8Array {
  const binary = atob(value)
  const bytes = new Uint8Array(binary.length)
  for (let index = 0; index < binary.length; index++) bytes[index] = binary.charCodeAt(index)
  return bytes
}

// 0 が 1/4、中央が今の色、1 が 4 倍。右へ動かすほど弱い帯も残る。
export function specSensitivity(position: number): number {
  const t = Math.min(1, Math.max(0, position))
  return 4 ** ((t - 0.5) * 2)
}

export function shapeTone(index: number, sensitivity: number): number {
  if (sensitivity === 1) return Math.min(255, Math.max(0, index))
  const unit = Math.min(1, Math.max(0, index / 255))
  const shaped = unit ** (1 / sensitivity) * 255
  return Math.min(255, Math.max(0, rint(shaped)))
}

export function specImage(indices: Uint8Array, columns: number, rows: number, sensitivity = 1): ImageData | null {
  const neutral = sensitivity === 1
  const cached = neutral ? frames.get(indices) : undefined
  if (cached && cached.width === columns && cached.height === rows) return cached
  if (columns < 1 || rows < 1 || indices.length < columns * rows) return null
  const image = new ImageData(columns, rows)
  const data = image.data
  const count = columns * rows
  for (let index = 0; index < count; index++) {
    const tone = shapeTone(indices[index] ?? 0, sensitivity) * 3
    const offset = index * 4
    data[offset] = lut[tone] ?? 0
    data[offset + 1] = lut[tone + 1] ?? 0
    data[offset + 2] = lut[tone + 2] ?? 0
    data[offset + 3] = 255
  }
  if (neutral) frames.set(indices, image)
  return image
}

export function paintIndices(ctx: CanvasRenderingContext2D, indices: Uint8Array, columns: number, rows: number) {
  const image = specImage(indices, columns, rows)
  if (!image) return false
  ctx.putImageData(image, 0, 0)
  return true
}
