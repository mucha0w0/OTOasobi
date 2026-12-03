import type { PreviewEvent } from "./protocol"

export const presetListFallback = {
  oto: [{ name: "初期値", builtIn: true }],
  cvvc: [{ name: "初期値", builtIn: true }],
  effects: [
    { name: "標準", builtIn: true },
    { name: "明るく整える", builtIn: true },
    { name: "暖かく整える", builtIn: true },
    { name: "明瞭に整える", builtIn: true },
  ],
}

export type PresetLists = typeof presetListFallback

const pictureKeep = 12

export type KeptPicture = { picture: PreviewEvent; columns: number }

export function rememberPicture(cache: Map<string, KeptPicture>, name: string, picture: PreviewEvent, columns: number) {
  cache.delete(name)
  cache.set(name, { picture, columns })
  while (cache.size > pictureKeep) {
    const oldest = cache.keys().next().value
    if (oldest === undefined)
      break
    cache.delete(oldest)
  }
}

export function mergePreview(current: PreviewEvent | null, event: PreviewEvent, keepSpec: boolean): PreviewEvent {
  const loudness = event.loudness.length > 0
    ? event.loudness
    : keepSpec && current ? current.loudness : []
  const hasWave = event.lo.length > 0
  const hasSpec = event.specColumns > 0 && event.indices.length > 0
  if (hasSpec && !hasWave && current)
    return {
      ...current,
      duration: event.duration || current.duration,
      indices: event.indices,
      specColumns: event.specColumns,
      specRows: event.specRows,
      specT0: event.specT0,
      specT1: event.specT1,
      png: "",
      loudness,
      sampleRate: event.sampleRate || current.sampleRate,
    }
  if (hasWave && !hasSpec && keepSpec && current && current.indices.length > 0)
    return {
      ...current,
      lo: event.lo,
      hi: event.hi,
      waveT0: event.waveT0,
      waveT1: event.waveT1,
      duration: event.duration || current.duration,
      sampleRate: event.sampleRate || current.sampleRate,
      png: "",
      loudness,
    }
  if (hasWave && !hasSpec)
    return { ...event, indices: new Uint8Array(), specColumns: 0, specRows: 0, png: "", loudness }
  return { ...event, loudness }
}
