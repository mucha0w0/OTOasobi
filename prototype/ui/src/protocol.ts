import { isPluginFolderId, isSubWindowId, parseForest, type LayoutNode, type LayoutWindow } from "./layout"
import { decodeBase64, parseSpecPalette, type SpecPaletteId } from "./specTone"
import type { PhoneSpan } from "./spans"
import { normalizeHex, readThemeColors, type ThemeColors } from "./theme"

export type { SpecPaletteId }

export const explorerFileKinds = ["wav", "frq", "ini", "txt", "yaml", "map", "bmp"] as const
export type ExplorerFileKind = (typeof explorerFileKinds)[number]

export function readExplorerFiles(value: unknown): ExplorerFileKind[] {
  if (!Array.isArray(value)) return ["wav"]
  const picked = new Set(value.flatMap((item) => (typeof item === "string" ? [item.trim().replace(/^\./, "").toLowerCase()] : [])))
  return explorerFileKinds.filter((kind) => picked.has(kind))
}

export type PreviewGesture = "boundary" | "pan" | "zoom" | "resize"

export type PageCommand =
  | { type: "hello"; window?: string }
  | { type: "openFolder" }
  | { type: "leaveFolder" }
  | { type: "revealFolder" }
  | { type: "pickProjectPlace"; which: "record" | "existing" }
  | { type: "readProjectName"; parent: string }
  | { type: "createProject"; mode: "record" | "existing"; parent: string; name: string }
  | { type: "selectFile"; name: string; file?: number }
  | { type: "preview"; t0: number; t1: number; columns: number; rows: number }
  | { type: "setDevices"; inputId: string; outputId: string }
  | { type: "wavConvert"; mono: boolean; rate: boolean; bits: boolean; dc: boolean }
  | { type: "monitor"; on: boolean }
  | { type: "guide"; note: string; semitones: number; speed: number; volume?: number; bpm?: number; moras?: number; moraBeats?: number; countBeats?: number; countBeatsAfter?: number }
  | { type: "guideStop" }
  | {
      type: "record"
      name?: string
      countBeats?: number
      countBeatsAfter?: number
      bpm?: number
      moras?: number
      moraBeats?: number
      volume?: number
      note?: string
      semitones?: number
      speed?: number
      recStartAfter?: number
      recEndBefore?: number
      useGuide?: boolean
      advance?: boolean
      filter?: "all" | "todo" | "done" | "extra"
    }
  | { type: "recordStop" }
  | { type: "recSettings"; note: string; semitones: number; speed: number; volume: number; countBeats: number; countBeatsAfter: number; bpm: number; moras: number; moraBeats: number; advance: boolean; useGuide: boolean; analyzeAfter: boolean; recStartAfter: number; recEndBefore: number }
  | { type: "recList"; op: "none" | "pick" | "open"; path?: string }
  | { type: "frq"; op: "write"; mode: "all" | "missing" | "selected"; clear: boolean; calibrate?: boolean; names?: string[] }
  | { type: "frq"; op: "stroke"; points: { frame: number; midi: number; unvoiced: boolean }[] }
  | { type: "frq"; op: "samples"; name: string; frames: number[]; hz: number[]; previous?: number[]; edit?: number }
  | { type: "frq"; op: "octave"; frames: number[]; octaves: number; edit?: number }
  | { type: "frq"; op: "clear"; frames: number[]; edit?: number }
  | { type: "frq"; op: "spec" }
  | { type: "bank"; generation: number; name: string; image: string; sample: string; author: string; web: string; profile: BankRow[]; extra: string; readme: string; voice: string; version: string; locales: BankLocale[]; portrait: string; opacity: number; height: number }
  | { type: "voice"; name: string; op?: "create" }
  | { type: "prefix"; op: "create" }
  | { type: "prefix"; color?: string; note: string; prefix: string; suffix: string; set?: boolean }
  | { type: "prefixColor"; op: "add"; name: string; rows?: PrefixRow[] }
  | { type: "prefixColor"; op: "delete"; name: string }
  | { type: "bankPick"; which: "icon" | "portrait" }
  | {
      type: "pack"
      op: "zip"
      zip: boolean
      uar: boolean
      ocp: boolean
      read: boolean
      uspec: boolean
      setParam: boolean
      lbp: boolean
      mac: boolean
      frq: boolean
      pmk: boolean
      frc: boolean
      vs4u: boolean
      w4u: boolean
      llsm: boolean
      mrq: boolean
      original: boolean
      install: boolean
      installFolder: string
      installDescription: string
    }
  | {
      type: "effects"
      op: "set"
      noiseEnabled: boolean
      noiseReduction: number
      highpassEnabled: boolean
      highpassHz: number
      highpassSlope: number
      eqEnabled: boolean
      gains: number[]
      compressorEnabled: boolean
      compressorRatio: number
      compressorReduction: number
      normalizeEnabled: boolean
      normalizeTarget: number
    }
  | { type: "effects"; op: "preset"; name: string }
  | { type: "effects"; op: "noise"; file: string; start?: number; end?: number }
  | { type: "effects"; op: "apply"; clear: boolean }
  | { type: "effects"; op: "audition"; which: "before" | "after"; file: string }
  | { type: "effects"; op: "auditionStop" }
  | { type: "watchMic"; on: boolean }
  | { type: "watchPanels"; frq: boolean; oto: boolean }
  | { type: "close" }
  | { type: "caption"; theme: "light" | "dark"; bg: string; panel: string; text: string; muted: string; line: string; hover: string; pressed: string }
  | { type: "layout"; root: LayoutNode | null; windows?: LayoutWindow[]; keepRatios?: boolean; forest?: boolean; window?: string }
  | { type: "openSub" }
  | { type: "view"; selected: string[]; active: string; anchor: string; focus: number; pinnedAlias: string; t0: number; t1: number }
  | { type: "paneDrag"; op: "start"; pane: string; width: number; height: number; gen: number; window?: string }
  | { type: "paneDrag"; op: "cancel" | "placed"; gen: number; window?: string }
  | { type: "guideFile"; manual?: boolean; path?: string; pick?: boolean }
  | { type: "take"; op: "play" | "stop" | "wave"; name?: string }
  | { type: "openRecent"; path: string }
  | { type: "template"; op: "apply" | "save" | "delete"; name: string }
  | { type: "template"; op: "rename"; name: string; to: string }
  | { type: "template"; op: "move"; name: string; to: "up" | "down" }
  | { type: "templateFile"; op: "save" | "load"; group: "layout" | "oto" | "cvvc" | "effects" | "recLists" | "guides"; names?: string[]; fileName?: string }
  | { type: "themeFile"; op: "save" | "load" }
  | { type: "themeFile"; op: "apply"; path: string }
  | { type: "presetList"; group: "oto" | "cvvc" | "effects"; op: "rename"; name: string; to: string }
  | { type: "presetList"; group: "oto" | "cvvc" | "effects"; op: "delete"; name: string }
  | { type: "presetList"; group: "oto" | "cvvc" | "effects"; op: "move"; name: string; to: "up" | "down" }
  | { type: "recentFile"; group: "recLists" | "guides"; op: "delete"; path: string }
  | { type: "recentFile"; group: "recLists" | "guides"; op: "move"; path: string; to: "up" | "down" }
  | { type: "appearance"; theme: "light" | "dark" | "system"; accent: string | null; scale: number; lockPanels: boolean; startupPanels: StartupPanels; startupTemplate: string; showWav: boolean; explorerFiles: ExplorerFileKind[]; specPalette: SpecPaletteId; colors: ThemeColors }
  | { type: "update"; op: "file" | "folder" }
  | { type: "about" }
  | { type: "oto"; op: "mode"; mode: string }
  | { type: "oto"; op: "slider"; group: string; key: string; value: number }
  | { type: "oto"; op: "preset"; target: string; name: string }
  | { type: "oto"; op: "savePreset"; which: string; name: string }
  | { type: "oto"; op: "alias"; which: string; on: boolean }
  | { type: "oto"; op: "scope"; scope: string }
  | { type: "oto"; op: "duplicates"; duplicates: "all" | "first" }
  | { type: "oto"; op: "prefixMap"; on: boolean }
  | { type: "oto"; op: "analyze"; force: boolean }
  | { type: "oto"; op: "analyzeFile"; names: string[] }
  | { type: "oto"; op: "otoSpans" }
  | { type: "oto"; op: "otoSpansFile"; names: string[] }
  | { type: "oto"; op: "write" }
  | { type: "oto"; op: "create" }
  | { type: "oto"; op: "tune"; file: string; index: number; point: number; time: number }
  | { type: "oto"; op: "spans"; file: string; spans: { start: number; end: number }[] }
  | { type: "oto"; op: "fields"; file: string; index: number; alias: string; mode?: string; offset: number; overlap: number; preutter: number; consonant: number; blank: number }
  | { type: "oto"; op: "aliasName"; file: string; index: number; alias: string; mode?: string; name: string }
  | { type: "oto"; op: "comment"; file: string; index: number; alias: string; mode?: string; comment: string }
  | { type: "oto"; op: "cells"; rows: { file: string; index: number; alias: string; offset?: number; overlap?: number; preutter?: number; consonant?: number; blank?: number; name?: string; comment?: string }[] }
  | { type: "oto"; op: "insertRow"; file: string; index: number; anchor: string; after: boolean; alias: string; offset: number; overlap: number; preutter: number; consonant: number; blank: number; comment: string }
  | { type: "oto"; op: "deleteRows"; rows: { file: string; index: number; alias: string }[] }
  | { type: "plugin"; id: string; request: string; op: "list" | "read" | "write" | "run"; path?: string; text?: string; encoding?: "utf-8" | "cp932"; body?: unknown }
  | { type: "pluginInstall"; op: "file" | "replace" | "cancel" }

export type DeviceInfo = { id: string; label: string }

export type LayoutTemplateItem = { name: string; builtIn: boolean }

export type StartupPanels = "none" | "restore" | "template"

export const previewColumnLimit = 1024
export const previewRowLimit = 256

export type PreviewEvent = {
  type: "preview"
  name: string
  duration: number
  lo: number[]
  hi: number[]
  png: string
  indices: Uint8Array
  specColumns: number
  specRows: number
  specT0: number
  specT1: number
  waveT0: number
  waveT1: number
  sampleRate: number
  loudness: number[]
  file: number
}

export type CaptureEvent = {
  type: "capture"
  running: boolean
  recording: boolean
  rate: number
  peak: number
  lo: number[]
  hi: number[]
  listenError: string | null
}

export type SavedEvent = {
  type: "saved"
  path: string
  inputRate: number
  headerRate: number
  bits: number
  channels: number
  seconds: number
  elapsed: number
}

export type WavConvert = { mono: boolean; rate: boolean; bits: boolean; dc: boolean }

export type HostEvent =
  | { type: "devices"; inputs: DeviceInfo[]; outputs: DeviceInfo[] }
  | ({ type: "wavConvert" } & WavConvert)
  | { type: "files"; folder: string; voice: string; voices: string[]; names: string[]; tree: { name: string; files: string[] }[]; file: number }
  | { type: "opened"; name: string; missing?: boolean; file: number }
  | { type: "status"; message: string }
  | { type: "analyzing"; name: string }
  | { type: "recordWait"; waiting: boolean }
  | { type: "recordSession"; on: boolean }
  | { type: "recordCue"; sing: string }
  | { type: "frq"; wavs: number; frqs: number; busy: boolean }
  | { type: "pack"; busy: boolean }
  | FrqViewEvent
  | FrqSpecEvent
  | RecListEvent
  | RecSettingsEvent
  | BankEvent
  | PrefixEvent
  | EffectsEvent
  | PreviewEvent
  | CaptureEvent
  | { type: "guide"; playing: boolean }
  | { type: "guideFile"; manual: boolean; path: string; label: string; recent: { path: string; label: string }[] }
  | { type: "take"; playing: boolean; position: number; duration: number }
  | { type: "takeWave"; name: string; lo: number[]; hi: number[]; duration: number }
  | { type: "effectAudition"; which: "before" | "after" | ""; file: string; playing: boolean }
  | NoiseWaveEvent
  | { type: "recent"; folders: { path: string; name: string }[] }
  | { type: "projectPlace"; which: "record" | "existing"; path: string; name: string }
  | { type: "projectName"; path: string; found: boolean; name: string }
  | { type: "templates"; items: LayoutTemplateItem[] }
  | { type: "presetLists"; groups: { id: "oto" | "cvvc" | "effects"; items: LayoutTemplateItem[] }[] }
  | { type: "keptFiles"; lists: { path: string; label: string }[]; guides: { path: string; label: string }[] }
  | { type: "themes"; current: string; items: { path: string; label: string }[] }
  | { type: "appearance"; theme: "light" | "dark" | "system"; accent: string | null; scale: number; lockPanels: boolean; startupPanels: StartupPanels; startupTemplate: string; showWav: boolean; explorerFiles: ExplorerFileKind[]; specPalette: SpecPaletteId; colors: ThemeColors }
  | { type: "themeFile"; path: string; accent: string | null; colors: ThemeColors }
  | { type: "update"; phase: "progress" | "done" | "failed"; title: string; body: string }
  | { type: "about"; version: string; engine: string }
  | SavedEvent
  | { type: "failed"; message: string }
  | { type: "sheet" }
  | { type: "notice"; message: string }
  | { type: "page"; id: string }
  | { type: "layout"; root: LayoutNode | null; windows: LayoutWindow[]; keepRatios: boolean; force?: boolean }
  | { type: "view"; selected: string[]; active: string; anchor: string; focus: number; pinnedAlias: string; t0: number; t1: number }
  | { type: "paneHover"; window: string; x: number; y: number; pane: string; width: number; height: number; from: string; gen: number }
  | { type: "paneDrop"; window: string; x: number; y: number; pane: string; width: number; height: number; from: string; gen: number }
  | { type: "paneDrag"; op: "cancel" | "done" | "drop" | "release"; x?: number; y?: number; gen: number; from: string }
  | { type: "plugins"; items: PluginItem[] }
  | { type: "plugin"; id: string; request: string; ok: boolean; result: unknown; error: string | null }
  | { type: "pluginInstall"; phase: "replace" | "failed" | "clear"; title: string; body: string }
  | OtoState

export type PluginItem = { id: string; title: string; origin: string; entry: string; rev?: number }

export type PluginReply = { type: "plugin"; id: string; request: string; ok: boolean; result: unknown; error: string | null }

export function pluginOrigin(id: string): string {
  return `https://${id.replaceAll(".", "-")}.plugins.otocetera.assets`
}

export type FrqViewEvent = {
  type: "frqView"
  missing: boolean
  name: string
  hop: number
  sampleRate: number
  frequency: number[]
  error: string | null
  edit: number
}

export type FrqSpecEvent = {
  type: "frqSpec"
  name: string
  indices: Uint8Array
  specColumns: number
  specRows: number
  specT0: number
  specT1: number
  sampleRate: number
  fmin: number
  fmax: number
}

export type RecLineInfo = {
  sing: string
  comment: string
  error: string | null
  recorded: boolean
  wav: string
}

export type RecListEvent = {
  type: "recList"
  path: string
  recent: { path: string; label: string }[]
  lines: RecLineInfo[]
  outside: string[]
}

export type RecSettingsEvent = {
  type: "recSettings"
  note: string
  semitones: number
  speed: number
  volume: number
  countBeats: number
  countBeatsAfter: number
  bpm: number
  moras: number
  moraBeats: number
  advance: boolean
  useGuide: boolean
  analyzeAfter: boolean
  recStartAfter: number
  recEndBefore: number
}

export type BankRow = { label: string; value: string; fullwidth: boolean }

export type BankLocale = { code: string; name: string }

export type PrefixRow = { note: string; prefix: string; suffix: string; set?: boolean }

export type PrefixColor = { name: string; rows: PrefixRow[] }

export type PrefixEvent = {
  type: "prefix"
  missing: boolean
  colors: PrefixColor[]
}

export type BankEvent = {
  type: "bank"
  generation: number
  name: string
  image: string
  sample: string
  samples: string[]
  author: string
  web: string
  profile: BankRow[]
  extra: string
  readme: string
  encoding: string
  voice: string
  version: string
  locales: BankLocale[]
  languages: { code: string; label: string }[]
  portrait: string
  opacity: number
  height: number
  icon: string | null
  portraitImage: string | null
}

export type NoiseWaveEvent = {
  type: "noiseWave"
  file: string
  lo: number[]
  hi: number[]
  duration: number
  viewStart: number
  viewLength: number
}

export type EffectAudition = {
  which: "before" | "after" | ""
  file: string
  playing: boolean
}

export type EffectsEvent = {
  type: "effects"
  preset: string
  presets: string[]
  noiseEnabled: boolean
  noiseReduction: number
  noiseFiles: string[]
  noiseFile: string
  noiseStart: number
  noiseEnd: number
  noiseReady: boolean
  noiseMessage: string | null
  highpassEnabled: boolean
  highpassHz: number
  highpassSlope: number
  eqEnabled: boolean
  gains: number[]
  compressorEnabled: boolean
  compressorRatio: number
  compressorReduction: number
  normalizeEnabled: boolean
  normalizeTarget: number
  noiseNote: string | null
  order: string[]
}

export type OtoMark = {
  alias: string
  offset: number
  overlap: number
  preutter: number
  consonant: number
  blank: number
  file: string
  index: number
  autoAlias: string
  name: string
  comment: string
  tuned: boolean[]
  mode?: string
}

export type OtoKind = { group: string; key: string; caption: string }

export type OtoState = {
  type: "oto"
  generation: number
  rowGeneration: number
  mode: "mono" | "renzoku" | "cvvc"
  busy: boolean
  analyzed: boolean
  hasIni: boolean
  /** true のとき marks は oto.ini を読んだ結果。 */
  fromIni?: boolean
  scope: "all" | "missing" | "overlap"
  duplicates: "all" | "first"
  prefixMap: boolean
  aliasMono: boolean
  aliasMonoLocked: boolean
  aliasRenzoku: boolean
  aliasCvvc: boolean
  presets: string[]
  cvvcPresets: string[]
  standalonePreset: string
  standaloneDirty: boolean
  restPreset: string
  leadPreset: string
  cvvcPreset: string
  cvvcDirty: boolean
  offset: number
  consonant: number
  blank: number
  overlap: Record<string, number>
  renzokuOffset: number
  renzokuConsonant: number
  renzokuBlank: number
  renzokuOverlap: number
  cvvcConsonant: number
  cvvcBlank: number
  cvvcOverlap: Record<string, number>
  vcOffset: number
  vcOverlap: number
  vcConsonant: Record<string, number>
  vcBlank: Record<string, number>
  kinds: OtoKind[]
  /** oto.ini の線。行更新だけのイベントでは省略される。 */
  marks?: OtoMark[]
  /** 1 行だけ届いたとき true。rows はその行。 */
  rowPatch?: boolean
  splice?: "insert" | "delete"
  spliceAt?: number
  rows: OtoMark[] | null
  /** 音素区間。行更新だけのイベントでは省略される。 */
  spans?: PhoneSpan[]
}

export function iniMarksForFile(marks: OtoMark[] | undefined, fileName: string): OtoMark[] {
  if (!marks || !fileName) return []
  return marks.filter((mark) => mark.file.length === 0 || mark.file.toLowerCase() === fileName.toLowerCase())
}

export function previewStillCovers(picture: Pick<PreviewEvent, "indices" | "specT0" | "specT1" | "waveT0" | "waveT1"> | null, askedColumns: number, range: { t0: number; t1: number }, columns: number): boolean {
  if (!picture || picture.indices.length === 0 || askedColumns !== columns) return false
  const near = (left: number, right: number) => Math.abs(left - right) <= 1e-4
  return near(picture.waveT0, range.t0) && near(picture.waveT1, range.t1) && near(picture.specT0, range.t0) && near(picture.specT1, range.t1)
}

export function requestsPreview(gesture: PreviewGesture): boolean {
  return gesture === "pan"
}

export function requestsPreviewAfter(gesture: PreviewGesture): boolean {
  return gesture === "pan" || gesture === "zoom" || gesture === "resize"
}

export function timeAt(x: number, width: number, t0: number, t1: number, panPx = 0): number {
  if (!(width > 0)) return t0
  return t0 + ((x - panPx) / width) * (t1 - t0)
}

export function xAt(time: number, width: number, t0: number, t1: number, panPx = 0): number {
  const span = t1 - t0
  if (!(span > 0) || !(width > 0)) return panPx
  return ((time - t0) / span) * width + panPx
}

export function shownInputRate(capture: { rate: number } | null): number | null {
  if (!capture || !(capture.rate > 0)) return null
  return capture.rate
}

export function parseHostEvent(value: unknown): HostEvent | null {
  if (!isRecord(value) || typeof value.type !== "string") return null
  switch (value.type) {
    case "devices":
      if (!Array.isArray(value.inputs) || !Array.isArray(value.outputs)) return null
      return {
        type: "devices",
        inputs: value.inputs.filter(isDevice),
        outputs: value.outputs.filter(isDevice),
      }
    case "wavConvert":
      return {
        type: "wavConvert",
        mono: value.mono !== false,
        rate: value.rate !== false,
        bits: value.bits !== false,
        dc: value.dc === true,
      }
    case "files":
      if (typeof value.folder !== "string" || !Array.isArray(value.names)) return null
      return {
        type: "files",
        folder: value.folder,
        voice: typeof value.voice === "string" ? value.voice : "",
        voices: Array.isArray(value.voices) ? value.voices.filter((item): item is string => typeof item === "string") : [],
        names: value.names.filter((item): item is string => typeof item === "string"),
        tree: voiceTree(value.tree),
        file: numberOr(value.file, 0),
      }
    case "opened":
      return typeof value.name === "string" ? { type: "opened", name: value.name, missing: value.missing === true, file: numberOr(value.file, 0) } : null
    case "status":
      return typeof value.message === "string" ? { type: "status", message: value.message } : null
    case "analyzing":
      return { type: "analyzing", name: typeof value.name === "string" ? value.name : "" }
    case "recordWait":
      return { type: "recordWait", waiting: value.waiting === true }
    case "recordSession":
      return { type: "recordSession", on: value.on === true }
    case "recordCue":
      return { type: "recordCue", sing: typeof value.sing === "string" ? value.sing : "" }
    case "frq":
      return { type: "frq", wavs: numberOr(value.wavs, 0), frqs: numberOr(value.frqs, 0), busy: value.busy === true }
    case "pack":
      return { type: "pack", busy: value.busy === true }
    case "frqView":
      return {
        type: "frqView",
        missing: value.missing === true,
        name: typeof value.name === "string" ? value.name : "",
        hop: numberOr(value.hop, 0),
        sampleRate: numberOr(value.sampleRate, 0),
        frequency: Array.isArray(value.frequency) ? value.frequency.filter((item): item is number => typeof item === "number" && Number.isFinite(item)) : [],
        error: typeof value.error === "string" ? value.error : null,
        edit: numberOr(value.edit, 0),
      }
    case "frqSpec":
      return {
        type: "frqSpec",
        name: typeof value.name === "string" ? value.name : "",
        indices: decodeBase64(typeof value.spec === "string" ? value.spec : ""),
        specColumns: numberOr(value.specColumns, 0),
        specRows: numberOr(value.specRows, 0),
        specT0: numberOr(value.specT0, 0),
        specT1: numberOr(value.specT1, 0),
        sampleRate: numberOr(value.sampleRate, 0),
        fmin: numberOr(value.fmin, 0),
        fmax: numberOr(value.fmax, 0),
      }
    case "recList":
      return parseRecList(value)
    case "recSettings":
      return {
        type: "recSettings",
        note: typeof value.note === "string" ? value.note : "C4",
        semitones: numberOr(value.semitones, 0),
        speed: numberOr(value.speed, 1),
        volume: numberOr(value.volume, 0.7),
        countBeats: numberOr(value.countBeats, 4),
        countBeatsAfter: (() => {
          if (typeof value.countBeatsAfter === "number") return numberOr(value.countBeatsAfter, 0)
          if (value.countWhileMoras === true) return 4
          return 0
        })(),
        bpm: numberOr(value.bpm, 120),
        moras: numberOr(value.moras, 5),
        moraBeats: numberOr(value.moraBeats, 1),
        advance: value.advance === true,
        useGuide: value.useGuide !== false,
        analyzeAfter: value.analyzeAfter === true,
        recStartAfter: numberOr(value.recStartAfter, 0),
        recEndBefore: numberOr(value.recEndBefore, 0),
      }
    case "bank":
      return parseBank(value)
    case "prefix":
      return parsePrefix(value)
    case "effects":
      return parseEffects(value)
    case "preview":
      if (!Array.isArray(value.lo) || !Array.isArray(value.hi)) return null
      return {
        type: "preview",
        name: typeof value.name === "string" ? value.name : "",
        duration: numberOr(value.duration, 0),
        lo: value.lo.filter((item): item is number => typeof item === "number"),
        hi: value.hi.filter((item): item is number => typeof item === "number"),
        png: typeof value.png === "string" ? value.png : "",
        indices: decodeBase64(typeof value.spec === "string" ? value.spec : ""),
        specColumns: numberOr(value.specColumns, 0),
        specRows: numberOr(value.specRows, 0),
        specT0: numberOr(value.specT0, 0),
        specT1: numberOr(value.specT1, 0),
        waveT0: numberOr(value.waveT0, 0),
        waveT1: numberOr(value.waveT1, 0),
        sampleRate: numberOr(value.sampleRate, 0),
        loudness: Array.isArray(value.loudness) ? value.loudness.filter((item): item is number => typeof item === "number") : [],
        file: numberOr(value.file, 0),
      }
    case "capture":
      if (!Array.isArray(value.lo) || !Array.isArray(value.hi)) return null
      return {
        type: "capture",
        running: value.running === true,
        recording: value.recording === true,
        rate: numberOr(value.rate, 0),
        peak: numberOr(value.peak, 0),
        lo: value.lo.filter((item): item is number => typeof item === "number"),
        hi: value.hi.filter((item): item is number => typeof item === "number"),
        listenError: typeof value.listenError === "string" ? value.listenError : null,
      }
    case "guide":
      return { type: "guide", playing: value.playing === true }
    case "saved":
      if (typeof value.path !== "string") return null
      return {
        type: "saved",
        path: value.path,
        inputRate: numberOr(value.inputRate, 0),
        headerRate: numberOr(value.headerRate, 0),
        bits: numberOr(value.bits, 0),
        channels: numberOr(value.channels, 0),
        seconds: numberOr(value.seconds, 0),
        elapsed: numberOr(value.elapsed, 0),
      }
    case "failed":
      return typeof value.message === "string" ? { type: "failed", message: value.message } : null
    case "sheet":
      return { type: "sheet" }
    case "notice":
      return typeof value.message === "string" ? { type: "notice", message: value.message } : null
    case "oto":
      return parseOto(value)
    case "page":
      if (value.id === "main") return { type: "page", id: "main" }
      return typeof value.id === "string" && isSubWindowId(value.id) ? { type: "page", id: value.id } : null
    case "layout": {
      const keepRatios = value.keepRatios === true
      const force = value.force === true
      const forest = parseForest(value.root ?? null, value.windows ?? [])
      if (!forest) return null
      return { type: "layout", root: forest.root, windows: forest.windows, keepRatios, force }
    }
    case "view":
      return {
        type: "view",
        selected: Array.isArray(value.selected) ? value.selected.filter((item): item is string => typeof item === "string") : [],
        active: typeof value.active === "string" ? value.active : "",
        anchor: typeof value.anchor === "string" ? value.anchor : "",
        focus: numberOr(value.focus, -1),
        pinnedAlias: typeof value.pinnedAlias === "string" ? value.pinnedAlias : "",
        t0: numberOr(value.t0, 0),
        t1: numberOr(value.t1, 0),
      }
    case "paneHover":
    case "paneDrop":
      if (typeof value.pane !== "string" || typeof value.window !== "string" || typeof value.from !== "string") return null
      return { type: value.type, window: value.window, x: numberOr(value.x, 0), y: numberOr(value.y, 0), pane: value.pane, width: numberOr(value.width, 0), height: numberOr(value.height, 0), from: value.from, gen: numberOr(value.gen, 0) }
    case "paneDrag":
      if (value.op !== "cancel" && value.op !== "done" && value.op !== "drop" && value.op !== "release") return null
      return { type: "paneDrag", op: value.op, x: numberOr(value.x, 0), y: numberOr(value.y, 0), gen: numberOr(value.gen, 0), from: typeof value.from === "string" ? value.from : "" }
    case "plugins":
      return Array.isArray(value.items) ? { type: "plugins", items: value.items.flatMap(parsePluginItem) } : null
    case "pluginInstall":
      if (value.phase !== "replace" && value.phase !== "failed" && value.phase !== "clear") return null
      return {
        type: "pluginInstall",
        phase: value.phase,
        title: typeof value.title === "string" ? value.title : "",
        body: typeof value.body === "string" ? value.body : "",
      }
    case "plugin":
      if (typeof value.id !== "string" || !isPluginFolderId(value.id) || typeof value.request !== "string") return null
      return {
        type: "plugin",
        id: value.id,
        request: value.request,
        ok: value.ok === true,
        result: value.result ?? null,
        error: typeof value.error === "string" ? value.error : null,
      }
    case "guideFile":
      return {
        type: "guideFile",
        manual: value.manual !== false,
        path: typeof value.path === "string" ? value.path : "",
        label: typeof value.label === "string" ? value.label : "",
        recent: Array.isArray(value.recent) ? value.recent.flatMap((item) => (isRecord(item) && typeof item.path === "string" ? [{ path: item.path, label: typeof item.label === "string" ? item.label : item.path }] : [])) : [],
      }
    case "take":
      return { type: "take", playing: value.playing === true, position: numberOr(value.position, 0), duration: numberOr(value.duration, 0) }
    case "effectAudition":
      return {
        type: "effectAudition",
        which: value.which === "before" || value.which === "after" ? value.which : "",
        file: typeof value.file === "string" ? value.file : "",
        playing: value.playing === true,
      }
    case "takeWave":
      return {
        type: "takeWave",
        name: typeof value.name === "string" ? value.name : "",
        lo: Array.isArray(value.lo) ? value.lo.filter((item): item is number => typeof item === "number") : [],
        hi: Array.isArray(value.hi) ? value.hi.filter((item): item is number => typeof item === "number") : [],
        duration: numberOr(value.duration, 0),
      }
    case "noiseWave":
      return {
        type: "noiseWave",
        file: typeof value.file === "string" ? value.file : "",
        lo: Array.isArray(value.lo) ? value.lo.filter((item): item is number => typeof item === "number") : [],
        hi: Array.isArray(value.hi) ? value.hi.filter((item): item is number => typeof item === "number") : [],
        duration: numberOr(value.duration, 0),
        viewStart: numberOr(value.viewStart, 0),
        viewLength: numberOr(value.viewLength, 0),
      }
    case "recent":
      return {
        type: "recent",
        folders: Array.isArray(value.folders) ? value.folders.flatMap((item) => (isRecord(item) && typeof item.path === "string" ? [{ path: item.path, name: typeof item.name === "string" ? item.name : item.path }] : [])) : [],
      }
    case "projectPlace":
      return typeof value.path === "string"
        ? {
            type: "projectPlace",
            which: value.which === "existing" ? "existing" : "record",
            path: value.path,
            name: typeof value.name === "string" ? value.name : "",
          }
        : null
    case "projectName":
      return typeof value.path === "string"
        ? {
            type: "projectName",
            path: value.path,
            found: value.found === true,
            name: typeof value.name === "string" ? value.name : "",
          }
        : null
    case "templates":
      return {
        type: "templates",
        items: Array.isArray(value.items) ? value.items.flatMap((item) => (isRecord(item) && typeof item.name === "string" ? [{ name: item.name, builtIn: item.builtIn === true }] : [])) : strings(value.names).map((name) => ({ name, builtIn: false })),
      }
    case "presetLists":
      return {
        type: "presetLists",
        groups: Array.isArray(value.groups)
          ? value.groups.flatMap((group) => {
              if (!isRecord(group) || (group.id !== "oto" && group.id !== "cvvc" && group.id !== "effects")) return []
              const items = Array.isArray(group.items) ? group.items.flatMap((item) => (isRecord(item) && typeof item.name === "string" ? [{ name: item.name, builtIn: item.builtIn === true }] : [])) : []
              return [{ id: group.id, items }]
            })
          : [],
      }
    case "keptFiles":
      return {
        type: "keptFiles",
        lists: pathLabels(value.lists),
        guides: pathLabels(value.guides),
      }
    case "themes":
      return { type: "themes", current: typeof value.current === "string" ? value.current : "", items: pathLabels(value.items) }
    case "appearance":
      return {
        type: "appearance",
        theme: value.theme === "light" || value.theme === "dark" ? value.theme : "system",
        accent: typeof value.accent === "string" ? value.accent : null,
        scale: uiScale(value.scale),
        lockPanels: value.lockPanels === true,
        startupPanels: value.startupPanels === "restore" || value.startupPanels === "template" ? value.startupPanels : "none",
        startupTemplate: typeof value.startupTemplate === "string" ? value.startupTemplate : "",
        showWav: value.showWav !== false,
        explorerFiles: readExplorerFiles(value.explorerFiles),
        specPalette: parseSpecPalette(typeof value.specPalette === "string" ? value.specPalette : ""),
        colors: readThemeColors(value.colors),
      }
    case "themeFile":
      return {
        type: "themeFile",
        path: typeof value.path === "string" ? value.path : "",
        accent: normalizeHex(value.accent),
        colors: readThemeColors(value.colors),
      }
    case "update":
      return {
        type: "update",
        phase: value.phase === "progress" || value.phase === "done" ? value.phase : "failed",
        title: typeof value.title === "string" ? value.title : "",
        body: typeof value.body === "string" ? value.body : "",
      }
    case "about":
      return {
        type: "about",
        version: typeof value.version === "string" ? value.version : "",
        engine: typeof value.engine === "string" ? value.engine : "",
      }
    default:
      return null
  }
}

function pathLabels(value: unknown): { path: string; label: string }[] {
  return Array.isArray(value) ? value.flatMap((item) => (isRecord(item) && typeof item.path === "string" ? [{ path: item.path, label: typeof item.label === "string" ? item.label : item.path }] : [])) : []
}

function parseOto(value: Record<string, unknown>): OtoState | null {
  if (value.mode !== "mono" && value.mode !== "renzoku" && value.mode !== "cvvc") return null
  if (value.scope !== "all" && value.scope !== "missing" && value.scope !== "overlap") return null
  return {
    type: "oto",
    generation: numberOr(value.generation, 0),
    rowGeneration: numberOr(value.rowGeneration, 0),
    mode: value.mode,
    busy: value.busy === true,
    analyzed: value.analyzed === true,
    hasIni: value.hasIni === true,
    fromIni: value.fromIni === true,
    scope: value.scope,
    duplicates: value.duplicates === "first" ? "first" : "all",
    prefixMap: value.prefixMap === true,
    aliasMono: value.aliasMono === true,
    aliasMonoLocked: value.aliasMonoLocked === true,
    aliasRenzoku: value.aliasRenzoku === true,
    aliasCvvc: value.aliasCvvc === true,
    presets: strings(value.presets),
    cvvcPresets: strings(value.cvvcPresets),
    standalonePreset: typeof value.standalonePreset === "string" ? value.standalonePreset : "初期値",
    standaloneDirty: value.standaloneDirty === true,
    restPreset: typeof value.restPreset === "string" ? value.restPreset : "初期値",
    leadPreset: typeof value.leadPreset === "string" ? value.leadPreset : "初期値",
    cvvcPreset: typeof value.cvvcPreset === "string" ? value.cvvcPreset : "初期値",
    cvvcDirty: value.cvvcDirty === true,
    offset: numberOr(value.offset, 0),
    consonant: numberOr(value.consonant, 0.2),
    blank: numberOr(value.blank, 0),
    overlap: numberMap(value.overlap),
    renzokuOffset: numberOr(value.renzokuOffset, 0),
    renzokuConsonant: numberOr(value.renzokuConsonant, 0.2),
    renzokuBlank: numberOr(value.renzokuBlank, 0),
    renzokuOverlap: numberOr(value.renzokuOverlap, 50),
    cvvcConsonant: numberOr(value.cvvcConsonant, 0.2),
    cvvcBlank: numberOr(value.cvvcBlank, 0),
    cvvcOverlap: numberMap(value.cvvcOverlap),
    vcOffset: numberOr(value.vcOffset, 0),
    vcOverlap: numberOr(value.vcOverlap, 50),
    vcConsonant: numberMap(value.vcConsonant),
    vcBlank: numberMap(value.vcBlank),
    kinds: Array.isArray(value.kinds)
      ? value.kinds.flatMap((item) => {
          if (!isRecord(item) || typeof item.group !== "string" || typeof item.key !== "string" || typeof item.caption !== "string") return []
          return [{ group: item.group, key: item.key, caption: item.caption }]
        })
      : [],
    marks: value.marks == null ? undefined : parseMarks(value.marks),
    rowPatch: value.rowPatch === true,
    splice: value.splice === "insert" || value.splice === "delete" ? value.splice : undefined,
    spliceAt: typeof value.spliceAt === "number" ? value.spliceAt : undefined,
    rows: Array.isArray(value.rows) ? parseMarks(value.rows) : null,
    spans: value.spans == null ? undefined : parseSpans(value.spans),
  }
}

function parseMarks(value: unknown): OtoMark[] {
  if (!Array.isArray(value)) return []
  return value.flatMap((item) => {
    if (!isRecord(item) || typeof item.alias !== "string") return []
    const tuned = Array.isArray(item.tuned) ? item.tuned.map((flag) => flag === true) : [false, false, false, false, false]
    return [
      {
        alias: item.alias,
        offset: numberOr(item.offset, 0),
        overlap: numberOr(item.overlap, 0),
        preutter: numberOr(item.preutter, 0),
        consonant: numberOr(item.consonant, 0),
        blank: numberOr(item.blank, 0),
        file: typeof item.file === "string" ? item.file : "",
        index: numberOr(item.index, 0),
        autoAlias: typeof item.autoAlias === "string" ? item.autoAlias : item.alias,
        name: typeof item.name === "string" ? item.name : "",
        comment: typeof item.comment === "string" ? item.comment : "",
        tuned,
        mode: typeof item.mode === "string" ? item.mode : "",
      },
    ]
  })
}

function parsePrefix(value: Record<string, unknown>): PrefixEvent | null {
  const colors = Array.isArray(value.colors)
    ? value.colors.flatMap((item) => {
        if (!isRecord(item) || typeof item.name !== "string" || !Array.isArray(item.rows)) return []
        return [{ name: item.name, rows: parsePrefixRows(item.rows) }]
      })
    : []
  if (colors.length === 0 && Array.isArray(value.rows)) colors.push({ name: "", rows: parsePrefixRows(value.rows) })
  if (colors.length === 0) return null
  if (!colors.some((color) => color.name === "")) colors.unshift({ name: "", rows: [] })
  return { type: "prefix", missing: value.missing === true, colors }
}

function parsePrefixRows(value: unknown[]): PrefixRow[] {
  return value.flatMap((item) => {
    if (!isRecord(item) || typeof item.note !== "string") return []
    return [
      {
        note: item.note,
        prefix: typeof item.prefix === "string" ? item.prefix : "",
        suffix: typeof item.suffix === "string" ? item.suffix : "",
        set: item.set !== false,
      },
    ]
  })
}

function parseBank(value: Record<string, unknown>): BankEvent | null {
  if (typeof value.name !== "string" || typeof value.encoding !== "string") return null
  const profile = Array.isArray(value.profile)
    ? value.profile.flatMap((item) => {
        if (!isRecord(item)) return []
        return [
          {
            label: typeof item.label === "string" ? item.label : "",
            value: typeof item.value === "string" ? item.value : "",
            fullwidth: item.fullwidth !== false,
          },
        ]
      })
    : [{ label: "", value: "", fullwidth: true }]
  const locales = Array.isArray(value.locales)
    ? value.locales.flatMap((item) => {
        if (!isRecord(item)) return []
        return [{ code: typeof item.code === "string" ? item.code : "", name: typeof item.name === "string" ? item.name : "" }]
      })
    : [{ code: "", name: "" }]
  return {
    type: "bank",
    generation: numberOr(value.generation, 0),
    name: value.name,
    image: typeof value.image === "string" ? value.image : "",
    sample: typeof value.sample === "string" ? value.sample : "",
    samples: strings(value.samples),
    author: typeof value.author === "string" ? value.author : "",
    web: typeof value.web === "string" ? value.web : "",
    profile: profile.length > 0 ? profile : [{ label: "", value: "", fullwidth: true }],
    extra: typeof value.extra === "string" ? value.extra : "",
    readme: typeof value.readme === "string" ? value.readme : "",
    encoding: value.encoding,
    voice: typeof value.voice === "string" ? value.voice : "",
    version: typeof value.version === "string" ? value.version : "",
    locales: locales.length > 0 ? locales : [{ code: "", name: "" }],
    languages: Array.isArray(value.languages)
      ? value.languages.flatMap((item) => {
          if (!isRecord(item) || typeof item.code !== "string" || typeof item.label !== "string") return []
          return [{ code: item.code, label: item.label }]
        })
      : [],
    portrait: typeof value.portrait === "string" ? value.portrait : "",
    opacity: numberOr(value.opacity, 0.67),
    height: numberOr(value.height, 0),
    icon: typeof value.icon === "string" ? value.icon : null,
    portraitImage: typeof value.portraitImage === "string" ? value.portraitImage : null,
  }
}

function parseEffects(value: Record<string, unknown>): EffectsEvent | null {
  if (!Array.isArray(value.gains) || !Array.isArray(value.presets)) return null
  return {
    type: "effects",
    preset: typeof value.preset === "string" ? value.preset : "カスタム",
    presets: strings(value.presets),
    noiseEnabled: value.noiseEnabled === true,
    noiseReduction: numberOr(value.noiseReduction, 8),
    noiseFiles: strings(value.noiseFiles),
    noiseFile: typeof value.noiseFile === "string" ? value.noiseFile : "",
    noiseStart: numberOr(value.noiseStart, 0),
    noiseEnd: numberOr(value.noiseEnd, 0),
    noiseReady: value.noiseReady === true,
    noiseMessage: typeof value.noiseMessage === "string" ? value.noiseMessage : null,
    highpassEnabled: value.highpassEnabled === true,
    highpassHz: numberOr(value.highpassHz, 80),
    highpassSlope: numberOr(value.highpassSlope, 12),
    eqEnabled: value.eqEnabled === true,
    gains: value.gains.filter((item): item is number => typeof item === "number").slice(0, 8),
    compressorEnabled: value.compressorEnabled === true,
    compressorRatio: numberOr(value.compressorRatio, 2.5),
    compressorReduction: numberOr(value.compressorReduction, 3),
    normalizeEnabled: value.normalizeEnabled === true,
    normalizeTarget: numberOr(value.normalizeTarget, -1),
    noiseNote: typeof value.noiseNote === "string" ? value.noiseNote : null,
    order: strings(value.order),
  }
}

function parseRecList(value: Record<string, unknown>): RecListEvent | null {
  if (typeof value.path !== "string" || !Array.isArray(value.lines) || !Array.isArray(value.outside)) return null
  return {
    type: "recList",
    path: value.path,
    recent: Array.isArray(value.recent)
      ? value.recent.flatMap((item) => {
          if (!isRecord(item) || typeof item.path !== "string" || typeof item.label !== "string") return []
          return [{ path: item.path, label: item.label }]
        })
      : [],
    lines: value.lines.flatMap((item) => {
      if (!isRecord(item) || typeof item.sing !== "string" || typeof item.wav !== "string") return []
      return [
        {
          sing: item.sing,
          comment: typeof item.comment === "string" ? item.comment : "",
          error: typeof item.error === "string" ? item.error : null,
          recorded: item.recorded === true,
          wav: item.wav,
        },
      ]
    }),
    outside: value.outside.filter((item): item is string => typeof item === "string"),
  }
}

function parseSpans(value: unknown): PhoneSpan[] {
  if (!Array.isArray(value)) return []
  return value.flatMap((item) => {
    if (!isRecord(item) || typeof item.label !== "string") return []
    return [
      {
        start: numberOr(item.start, 0),
        end: numberOr(item.end, 0),
        label: item.label,
        token: typeof item.token === "string" ? item.token : "",
      },
    ]
  })
}

function strings(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : []
}

function numberMap(value: unknown): Record<string, number> {
  if (!isRecord(value)) return {}
  const result: Record<string, number> = {}
  for (const [key, item] of Object.entries(value)) {
    if (typeof item === "number" && Number.isFinite(item)) result[key] = item
  }
  return result
}

function parsePluginItem(value: unknown): PluginItem[] {
  if (!isRecord(value) || typeof value.id !== "string" || typeof value.title !== "string" || typeof value.origin !== "string" || typeof value.entry !== "string") return []
  const title = value.title.trim()
  if (!isPluginFolderId(value.id) || title.length === 0 || value.origin !== pluginOrigin(value.id) || !isPluginEntry(value.entry)) return []
  const item: PluginItem = { id: value.id, title, origin: value.origin, entry: value.entry }
  if (typeof value.rev === "number" && Number.isSafeInteger(value.rev) && value.rev > 0) item.rev = value.rev
  return [item]
}

function isPluginEntry(entry: string): boolean {
  if (entry.length === 0 || entry.length > 120 || entry.startsWith("/") || entry.includes("\\") || entry.includes(":") || entry.includes("..")) return false
  return entry.split("/").every((part) => part.length > 0 && part !== "." && part !== "..")
}

function voiceTree(value: unknown): { name: string; files: string[] }[] {
  if (!Array.isArray(value)) return []
  const rows: { name: string; files: string[] }[] = []
  for (const item of value) {
    if (!isRecord(item) || typeof item.name !== "string" || !Array.isArray(item.files)) continue
    rows.push({
      name: item.name,
      files: item.files.filter((file): file is string => typeof file === "string"),
    })
  }
  return rows
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null
}

function isDevice(value: unknown): value is DeviceInfo {
  return isRecord(value) && typeof value.id === "string" && typeof value.label === "string"
}

function numberOr(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback
}

export function uiScale(value: unknown): number {
  const number = typeof value === "number" && Number.isFinite(value) ? value : 1
  const stepped = Math.round(number * 10) / 10
  return Math.min(2, Math.max(0.5, stepped))
}
