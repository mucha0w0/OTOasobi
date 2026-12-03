import { useCallback, useEffect, useRef, useState } from "react"
import { BankPanel } from "./BankPanel"
import { MapPanel } from "./MapPanel"
import { Dock } from "./Dock"
import { EffectsPanel } from "./EffectsPanel"
import { aliasId, aliasPanelMode, aliasStepIndex, aliasWheelIndex, findAlias, markIndexForAlias, pendingAliasReady, selectedAliasIds, shownAliasId } from "./aliasList"
import { Explorer, type VoiceTree } from "./Explorer"
import { AliasList, FileList, type FileListHandle } from "./FileList"
import { applyFileClick, emptyFilePick, pruneFilePick, sameName, type FilePick } from "./filePick"
import { activeListPane, firstRecRow, isListPane, type ListPane } from "./listSelect"
import { nextFileIndex } from "./fileStep"
import { FrqEditor } from "./FrqEditor"
import { FrqPanel } from "./FrqPanel"
import { GraphBand, type BandHandle, type BandKind, type GraphModel, type LiveTune } from "./GraphBand"
import {
  absorbBank,
  absorbEffects,
  absorbPrefix,
  absorbOto,
  applySnapshot,
  clearsHistory,
  describeEdit,
  emptyHistory,
  emptySnapshot,
  frqStep,
  groupEdits,
  pushStep,
  redoHistory,
  textFieldOwnsUndo,
  undoHistory,
  type EditSnapshot,
  type FrqRadios,
  type History,
  type PendingEdit,
} from "./history"
import { connectHost } from "./host"
import { contains, createDefault, hidePane, idsOf, parseLayout, pluginPaneId, registerPlugins, showPane, type LayoutNode, type PaneBox } from "./layout"
import { createLiveBus, type LiveBus } from "./live"
import { MenuBar } from "./MenuBar"
import { OtoTable } from "./OtoTable"
import { AnalyzePanel, OtoIni, OtoSettings } from "./OtoPanels"
import { PluginFrame, type PluginContext } from "./PluginFrame"
import { iniMarksForFile, previewColumnLimit, previewRowLimit, previewStillCovers, requestsPreviewAfter, uiScale, type BankEvent, type DeviceInfo, type EffectsEvent, type FrqViewEvent, type HostEvent, type LayoutTemplateItem, type NoiseWaveEvent, type OtoMark, type OtoState, type PageCommand, type PluginItem, type PluginReply, type PrefixEvent, type PreviewEvent, type RecListEvent } from "./protocol"
import { RecListPanel, RecScriptPanel } from "./RecPanels"
import { LogBar, noticeTone, ToneRow, type NoticeTone } from "./notice"
import { createPointerBus } from "./ruler"
import { Segmented } from "./Segmented"
import { PaneSlots } from "./paneSlots"
import { SettingsDialog, settingsTabs, type TemplateGroup } from "./settings"
import { GuidePanel, LevelPanel, MonitorPanel, RecPanel, type GuideFileState } from "./SidePanels"
import type { PhoneSpan } from "./spans"
import { buttonColors, correctAccent, defaultAccent, resolveTheme, type ThemeChoice } from "./theme"
import type { Range } from "./viewport"

function applyPageScale(scale: number) {
  document.documentElement.style.zoom = String(scale)
}

function applyPanelsLocked(locked: boolean) {
  if (locked)
    document.documentElement.dataset.panelsLocked = "1"
  else
    delete document.documentElement.dataset.panelsLocked
}

const pictureKeep = 12

const presetListFallback = {
  oto: [{ name: "初期値", builtIn: true }],
  cvvc: [{ name: "初期値", builtIn: true }],
  effects: [
    { name: "標準", builtIn: true },
    { name: "明るく整える", builtIn: true },
    { name: "暖かく整える", builtIn: true },
    { name: "明瞭に整える", builtIn: true },
  ],
}

function templateGroups(layout: LayoutTemplateItem[], presets: typeof presetListFallback): TemplateGroup[] {
  return [
    { id: "layout", title: "配置", items: layout },
    { id: "oto", title: "単独音", items: presets.oto },
    { id: "cvvc", title: "CVVC", items: presets.cvvc },
    { id: "effects", title: "エフェクター", items: presets.effects },
  ]
}

type KeptPicture = { picture: PreviewEvent; columns: number }

function rememberPicture(cache: Map<string, KeptPicture>, name: string, picture: PreviewEvent, columns: number) {
  cache.delete(name)
  cache.set(name, { picture, columns })
  while (cache.size > pictureKeep) {
    const oldest = cache.keys().next().value
    if (oldest === undefined)
      break
    cache.delete(oldest)
  }
}

function mergePreview(current: PreviewEvent | null, event: PreviewEvent, keepSpec: boolean): PreviewEvent {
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

const graphKinds: Record<string, BandKind> = {
  wave: "wave",
  spec: "spec",
  loud: "loud",
  otoBand: "oto",
}

function isTextControl(target: EventTarget | null): target is HTMLInputElement | HTMLTextAreaElement {
  if (target instanceof HTMLTextAreaElement)
    return true
  if (!(target instanceof HTMLInputElement))
    return false
  return !["button", "checkbox", "color", "file", "radio", "range", "reset", "submit"].includes(target.type)
}

function stampActiveText() {
  const target = document.activeElement
  if (!isTextControl(target))
    return
  target.dataset.history = target.value
}

export function App() {
  const sendRef = useRef<(command: PageCommand) => void>(() => undefined)
  const rawSend = useRef<(command: PageCommand) => void>(() => undefined)
  const applyRef = useRef<(event: HostEvent) => void>(() => undefined)
  const bands = useRef(new Set<BandHandle>())
  const boxes = useRef<Record<string, PaneBox>>({})
  const pictureRef = useRef<PreviewEvent | null>(null)
  const pictureName = useRef("")
  const loadingFile = useRef<string | null>(null)
  const wheeling = useRef(false)
  const wheelHold = useRef<{ picture: PreviewEvent | null; note: string; range: Range; pictureName: string } | null>(null)
  const pictureCache = useRef(new Map<string, KeptPicture>())
  const previewAsk = useRef({ t0: 0, t1: 0, columns: 0 })
  const otoRef = useRef<OtoState | null>(null)
  const otoGenRef = useRef(-1)
  const otoRowGenRef = useRef(-1)
  const fileToken = useRef(0)
  const fileArmed = useRef("")
  const folderRef = useRef("")
  const voiceRef = useRef("")
  const pendingTreeFile = useRef<{ voice: string; file: string } | null>(null)
  const rangeRef = useRef<Range>({ t0: 0, t1: 0 })
  const marksRef = useRef<OtoMark[]>([])
  const spansRef = useRef<PhoneSpan[]>([])
  const noteRef = useRef("")
  const missingRef = useRef(false)
  const focusRef = useRef(-1)
  const pendingFocus = useRef<{ file: string; index: number; alias?: string; autoAlias: string; mode?: string } | null>(null)
  const liveRef = useRef<LiveTune | null>(null)
  const draftRef = useRef<PhoneSpan[] | null>(null)
  const modelRef = useRef<GraphModel>({ picture: null, range: rangeRef.current, marks: [], spans: [], note: "", otoIniMissing: false, focus: -1, live: null, draft: null })
  const fileNameRef = useRef("")
  const namesRef = useRef<string[]>([])
  const previewTimer = useRef<number | undefined>(undefined)
  const fileStepTimer = useRef<number | undefined>(undefined)
  const stepTarget = useRef<number | null>(null)
  const aliasStepTarget = useRef<number | null>(null)
  const busRef = useRef<LiveBus | null>(null)
  if (!busRef.current)
    busRef.current = createLiveBus()
  const bus = busRef.current

  const [connected, setConnected] = useState(false)
  const [theme, setTheme] = useState<ThemeChoice>("system")
  const [scale, setScale] = useState(() => uiScale(Number.parseFloat(document.documentElement.style.zoom)))
  const [lockPanels, setLockPanels] = useState(() => document.documentElement.dataset.panelsLocked === "1")
  const [systemDark, setSystemDark] = useState(() => window.matchMedia("(prefers-color-scheme: dark)").matches)
  const [accent, setAccent] = useState<string | null>(null)
  const pointerState = useRef<ReturnType<typeof createPointerBus> | null>(null)
  if (!pointerState.current)
    pointerState.current = createPointerBus()
  const pointerBus = pointerState.current
  const [inputs, setInputs] = useState<DeviceInfo[]>([])
  const [outputs, setOutputs] = useState<DeviceInfo[]>([])
  const [inputId, setInputId] = useState("")
  const [outputId, setOutputId] = useState("")
  const [monitor, setMonitor] = useState(false)
  const [note, setNote] = useState("C4")
  const [semitones, setSemitones] = useState(0)
  const [speed, setSpeed] = useState(1)
  const [volume, setVolume] = useState(0.7)
  const [countBeats, setCountBeats] = useState(4)
  const [countBeatsAfter, setCountBeatsAfter] = useState(0)
  const [bpm, setBpm] = useState(120)
  const [moras, setMoras] = useState(5)
  const [moraBeats, setMoraBeats] = useState(1)
  const [recStartAfter, setRecStartAfter] = useState(0)
  const [recEndBefore, setRecEndBefore] = useState(0)
  const [advance, setAdvance] = useState(false)
  const [useGuide, setUseGuide] = useState(true)
  const [guideSession, setGuideSession] = useState(false)
  const [guidePlaying, setGuidePlaying] = useState(false)
  const [folder, setFolder] = useState("")
  const [voice, setVoice] = useState("")
  const [tree, setTree] = useState<VoiceTree[]>([])
  const [names, setNames] = useState<string[]>([])
  const [fileName, setFileName] = useState("")
  const pickRef = useRef<FilePick>(emptyFilePick)
  const [pick, setPick] = useState<FilePick>(emptyFilePick)
  const fileListRef = useRef<FileListHandle>(null)
  const aliasListRef = useRef<FileListHandle>(null)
  const [focusIndex, setFocusIndex] = useState(-1)
  const [pinnedAlias, setPinnedAlias] = useState("")
  const pinnedAliasRef = useRef("")
  const [picture, setPicture] = useState<PreviewEvent | null>(null)
  const [notice, setNotice] = useState<{ message: string; tone: NoticeTone } | null>(null)
  const [settings, setSettings] = useState(false)
  const [layout, setLayout] = useState<LayoutNode | null>(() => createDefault())
  const layoutRef = useRef(layout)
  const activeListRef = useRef<ListPane | null>(null)
  const autoSelect = useRef<ListPane | null>(null)
  const [oto, setOto] = useState<OtoState | null>(null)
  const [saveOpen, setSaveOpen] = useState(false)
  const [saveName, setSaveName] = useState("")
  const [loadOpen, setLoadOpen] = useState(false)
  const [replaceName, setReplaceName] = useState<string | null>(null)
  const [reanalyzeOpen, setReanalyzeOpen] = useState(false)
  const [oneOpen, setOneOpen] = useState(false)
  const [otoAllOpen, setOtoAllOpen] = useState(false)
  const [otoOneOpen, setOtoOneOpen] = useState(false)
  const [status, setStatus] = useState("")
  const [waiting, setWaiting] = useState(false)
  const [frqCount, setFrqCount] = useState({ wavs: 0, frqs: 0, busy: false })
  const [frqView, setFrqView] = useState<FrqViewEvent | null>(null)
  const [recList, setRecList] = useState<RecListEvent | null>(null)
  const [recIndex, setRecIndex] = useState<number | null>(null)
  const [recFilter, setRecFilter] = useState<"all" | "todo" | "done" | "extra">("all")
  const [overwriteWav, setOverwriteWav] = useState<string | null>(null)
  const [bank, setBank] = useState<BankEvent | null>(null)
  const [prefixMap, setPrefixMap] = useState<PrefixEvent | null>(null)
  const [effects, setEffects] = useState<EffectsEvent | null>(null)
  const [noiseWave, setNoiseWave] = useState<NoiseWaveEvent | null>(null)
  const [guideFile, setGuideFile] = useState<GuideFileState>({ manual: true, path: "", label: "", recent: [] })
  const [takeWave, setTakeWave] = useState<{ name: string; lo: number[]; hi: number[]; duration: number } | null>(null)
  const [takePlay, setTakePlay] = useState({ playing: false, position: 0, duration: 0 })
  const [recentFolders, setRecentFolders] = useState<{ path: string; name: string }[]>([])
  const [createOpen, setCreateOpen] = useState(false)
  const [createMode, setCreateMode] = useState<"record" | "existing">("record")
  const [recordName, setRecordName] = useState("")
  const [recordPlace, setRecordPlace] = useState("")
  const [existingName, setExistingName] = useState("")
  const [existingPlace, setExistingPlace] = useState("")
  const [createError, setCreateError] = useState("")
  const [creating, setCreating] = useState(false)
  const createOpenRef = useRef(false)
  const existingPlaceRef = useRef("")
  const [templates, setTemplates] = useState<LayoutTemplateItem[] | null>(null)
  const [presetLists, setPresetLists] = useState(presetListFallback)
  const [templateOpen, setTemplateOpen] = useState(false)
  const [templateName, setTemplateName] = useState("")
  const [plugins, setPlugins] = useState<PluginItem[]>([])
  const pluginPorts = useRef(new Map<string, (reply: PluginReply) => void>())
  const bindPlugin = useCallback((id: string, send: ((reply: PluginReply) => void) | null) => {
    if (send)
      pluginPorts.current.set(id, send)
    else
      pluginPorts.current.delete(id)
  }, [])
  const [updatePrompt, setUpdatePrompt] = useState<{ phase: string; title: string; body: string } | null>(null)
  const [frqMode, setFrqMode] = useState<FrqRadios["mode"]>("all")
  const [frqPreutter, setFrqPreutter] = useState<FrqRadios["preutter"]>("keep")
  const [canUndo, setCanUndo] = useState(false)
  const [canRedo, setCanRedo] = useState(false)
  const layoutTouched = useRef(false)
  const acceptLayout = useRef(false)
  const keepRatios = useRef(false)
  const accentCustom = useRef(false)
  const recTouched = useRef(false)
  const recListRef = useRef<RecListEvent | null>(null)
  const recIndexRef = useRef<number | null>(null)
  const advanceRef = useRef(false)
  const recFilterRef = useRef<"all" | "todo" | "done" | "extra">("all")
  const useGuideRef = useRef(true)
  const recordNameRef = useRef<string | null>(null)
  const historyRef = useRef<History>(emptyHistory())
  const batchRef = useRef<PendingEdit[]>([])
  const batchQueued = useRef(false)
  const replaying = useRef(false)
  const suppressRec = useRef(false)
  const guidePick = useRef(false)
  const recPick = useRef(false)
  const replayRef = useRef<(direction: "undo" | "redo") => void>(() => undefined)
  const snapRef = useRef<EditSnapshot | null>(null)
  if (!snapRef.current) {
    snapRef.current = {
      ...emptySnapshot(),
      appearance: { theme, accent: null, scale, lockPanels },
      monitor,
      rec: { note, semitones, speed, volume, countBeats, countBeatsAfter, bpm, moras, moraBeats, advance, useGuide, recStartAfter, recEndBefore },
    }
  }
  const resolved = resolveTheme(theme, systemDark)
  const accentPaint = buttonColors(correctAccent(accent ?? defaultAccent(resolved), resolved), resolved)
  document.documentElement.dataset.theme = resolved
  document.documentElement.style.setProperty("--accent", accentPaint.fill)
  document.documentElement.style.setProperty("--on-accent", accentPaint.ink)
  pictureRef.current = picture
  otoRef.current = oto
  fileNameRef.current = fileName
  folderRef.current = folder
  voiceRef.current = voice
  namesRef.current = names
  layoutRef.current = layout
  recListRef.current = recList
  recIndexRef.current = recIndex
  advanceRef.current = advance
  recFilterRef.current = recFilter
  useGuideRef.current = useGuide
  createOpenRef.current = createOpen
  existingPlaceRef.current = existingPlace
  modelRef.current = viewModel()

  const register = useCallback((handle: BandHandle) => {
    bands.current.add(handle)
    return () => bands.current.delete(handle)
  }, [])

  useEffect(() => {
    const connection = connectHost((event) => applyRef.current(event))
    rawSend.current = connection.send
    setConnected(window.chrome?.webview != null)
    connection.send({ type: "hello" })
    return () => {
      window.clearTimeout(previewTimer.current)
      connection.close()
    }
  }, [])

  useEffect(() => {
    const focus = (event: FocusEvent) => {
      const target = event.target
      if (!isTextControl(target) || target.dataset.history != null)
        return
      target.dataset.history = target.value
    }
    const markList = (event: Event) => {
      const target = event.target
      if (!(target instanceof Element))
        return
      const pane = target.closest("[data-pane]")?.getAttribute("data-pane")
      if (pane && isListPane(pane))
        activeListRef.current = pane
    }
    window.addEventListener("focusin", focus)
    window.addEventListener("pointerdown", markList, true)
    return () => {
      window.removeEventListener("focusin", focus)
      window.removeEventListener("pointerdown", markList, true)
    }
  }, [])

  useEffect(() => {
    const media = window.matchMedia("(prefers-color-scheme: dark)")
    const apply = () => setSystemDark(media.matches)
    media.addEventListener("change", apply)
    return () => media.removeEventListener("change", apply)
  }, [])

  useEffect(() => {
    sendRef.current({ type: "caption", theme: resolved })
  }, [resolved])

  useEffect(() => {
    const blockZoom = (event: WheelEvent) => {
      if (event.ctrlKey)
        event.preventDefault()
    }
    window.addEventListener("wheel", blockZoom, { capture: true, passive: false })
    return () => window.removeEventListener("wheel", blockZoom, { capture: true })
  }, [])

  useEffect(() => {
    const keys = (event: KeyboardEvent) => {
      if (event.ctrlKey && !event.altKey && !event.shiftKey && (event.key.toLowerCase() === "z" || event.key.toLowerCase() === "y")) {
        const target = event.target
        const text = isTextControl(target)
        if (textFieldOwnsUndo(text, text ? target.value : "", text ? target.dataset.history ?? null : null))
          return
        event.preventDefault()
        replayRef.current(event.key.toLowerCase() === "z" ? "undo" : "redo")
        return
      }
      if (event.ctrlKey && event.key.toLowerCase() === "o") {
        event.preventDefault()
        sendRef.current({ type: "openFolder" })
      }
      if (event.ctrlKey && event.key.toLowerCase() === "s") {
        event.preventDefault()
        if (oto?.analyzed && !oto.busy)
          sendRef.current({ type: "oto", op: "write" })
      }
      if (event.key === "Escape" && focusRef.current >= 0) {
        const target = event.target
        if (target instanceof HTMLElement && target.closest("input, textarea, select"))
          return
        pendingFocus.current = null
        liveRef.current = null
        draftRef.current = null
        setFocus(-1)
      }
    }
    window.addEventListener("keydown", keys)
    return () => window.removeEventListener("keydown", keys)
  }, [oto])

  useEffect(() => {
    sendRef.current({ type: "watchMic", on: contains(layout, "rec") || contains(layout, "level") || contains(layout, "monitor") })
    sendRef.current({ type: "watchPanels", frq: contains(layout, "frqEdit"), oto: contains(layout, "otoParams") || contains(layout, "aliasList") })
  }, [layout])

  useEffect(() => {
    if (!fileName || missingRef.current || stepTarget.current != null)
      return
    const frame = window.requestAnimationFrame(() => sendPreview(rangeRef.current))
    return () => window.cancelAnimationFrame(frame)
  }, [fileName])

  useEffect(() => {
    if (suppressRec.current) {
      suppressRec.current = false
      return
    }
    if (!recTouched.current)
      return
    const timer = window.setTimeout(() => {
      sendRef.current({
        type: "recSettings",
        note,
        semitones,
        speed,
        volume,
        countBeats,
        countBeatsAfter,
        bpm,
        moras,
        moraBeats,
        advance,
        useGuide,
        recStartAfter,
        recEndBefore,
      })
    }, 300)
    return () => window.clearTimeout(timer)
  }, [advance, bpm, countBeats, countBeatsAfter, moraBeats, moras, note, recEndBefore, recStartAfter, semitones, speed, useGuide, volume])

  function viewModel(over: Partial<GraphModel> = {}): GraphModel {
    return {
      picture: pictureRef.current,
      range: rangeRef.current,
      marks: marksRef.current,
      spans: spansRef.current,
      note: noteRef.current,
      otoIniMissing: otoRef.current?.hasIni === false,
      focus: focusRef.current,
      live: liveRef.current,
      draft: draftRef.current,
      ...over,
    }
  }

  function redraw() {
    for (const band of bands.current)
      band.redraw()
  }

  function setFocus(index: number) {
    if (focusRef.current === index) {
      setFocusIndex(index)
      return
    }
    focusRef.current = index
    setFocusIndex(index)
    modelRef.current = viewModel()
    redraw()
  }

  function sendPreview(range: Range) {
    if (!fileNameRef.current || missingRef.current)
      return
    const spec = [...bands.current].find((band) => band.kind === "spec")
    const measured = spec?.pixelSize() ?? { columns: 800, rows: 256 }
    const columns = Math.min(previewColumnLimit, Math.max(32, measured.columns))
    const kept = pictureCache.current.get(fileNameRef.current)
    if (kept && previewStillCovers(kept.picture, kept.columns, range, columns))
      return
    previewAsk.current = { t0: range.t0, t1: range.t1, columns }
    sendRef.current({
      type: "preview",
      t0: range.t0,
      t1: range.t1,
      columns,
      rows: Math.min(previewRowLimit, Math.max(32, measured.rows)),
    })
  }

  function schedulePreview() {
    window.clearTimeout(previewTimer.current)
    previewTimer.current = window.setTimeout(() => sendPreview(rangeRef.current), 180)
  }

  function onRange(range: Range, commit: boolean) {
    rangeRef.current = range
    modelRef.current = viewModel()
    redraw()
    if (!requestsPreviewAfter(commit ? "pan" : "zoom"))
      return
    if (commit) {
      window.clearTimeout(previewTimer.current)
      sendPreview(range)
      return
    }
    schedulePreview()
  }

  function showWheelLoading() {
    if (!wheeling.current) {
      wheeling.current = true
      wheelHold.current = {
        picture: pictureRef.current,
        note: noteRef.current,
        range: { ...rangeRef.current },
        pictureName: pictureName.current,
      }
    }
    if (pictureRef.current == null && noteRef.current === "読み込み中")
      return
    pictureName.current = ""
    noteRef.current = "読み込み中"
    setPicture(null)
    pictureRef.current = null
    rangeRef.current = { t0: 0, t1: 0 }
    pendingFocus.current = null
    focusRef.current = -1
    setFocusIndex(-1)
    liveRef.current = null
    draftRef.current = null
    modelRef.current = viewModel()
    redraw()
  }

  function restoreWheelHold() {
    const held = wheelHold.current
    wheeling.current = false
    wheelHold.current = null
    if (!held)
      return
    pictureName.current = held.pictureName
    noteRef.current = held.note
    pictureRef.current = held.picture
    rangeRef.current = held.range
    setPicture(held.picture)
    modelRef.current = viewModel()
    redraw()
  }

  function showFilePending(name: string) {
    loadingFile.current = name
    const cached = pictureCache.current.get(name)
    if (cached) {
      pictureName.current = name
      noteRef.current = ""
      setPicture(cached.picture)
      pictureRef.current = cached.picture
      rangeRef.current = { t0: cached.picture.waveT0, t1: cached.picture.waveT1 }
    } else {
      pictureName.current = ""
      noteRef.current = "読み込み中"
      setPicture(null)
      pictureRef.current = null
      rangeRef.current = { t0: 0, t1: 0 }
    }
    marksRef.current = []
    focusRef.current = -1
    setFocusIndex(-1)
    liveRef.current = null
    draftRef.current = null
    modelRef.current = viewModel()
    redraw()
  }

  function commitPick(next: FilePick) {
    pickRef.current = next
    setPick(next)
  }

  function armFile(name: string) {
    if (fileArmed.current !== "" && sameName(fileArmed.current, name))
      return fileToken.current
    fileArmed.current = name
    fileToken.current += 1
    return fileToken.current
  }

  function acceptFileEcho(file: number | undefined) {
    const echoed = file ?? 0
    if (echoed < fileToken.current)
      return false
    if (echoed > fileToken.current)
      fileToken.current = echoed
    return true
  }

  function chooseFile(name: string) {
    window.clearTimeout(fileStepTimer.current)
    stepTarget.current = null
    fileListRef.current?.highlight(name)
    const file = armFile(name)
    if (!sameName(name, fileNameRef.current)) {
      wheeling.current = false
      wheelHold.current = null
      showFilePending(name)
    } else if (wheeling.current)
      restoreWheelHold()
    sendRef.current({ type: "selectFile", name, file })
  }

  function focusFile(name: string) {
    const listed = namesRef.current.some((item) => sameName(item, name))
    commitPick(listed
      ? { selected: [name], active: name, anchor: name }
      : { selected: [], active: name, anchor: name })
    chooseFile(name)
  }

  function pinAlias(id: string) {
    pinnedAliasRef.current = id
    setPinnedAlias(id)
  }

  function openExplorerFile(voiceName: string, file: string) {
    window.clearTimeout(fileStepTimer.current)
    aliasStepTarget.current = null
    pinAlias("")
    pendingFocus.current = null
    if (voiceName !== voiceRef.current) {
      pendingTreeFile.current = { voice: voiceName, file }
      sendRef.current({ type: "voice", name: voiceName })
      return
    }
    pendingTreeFile.current = null
    clickFile(file, false, false)
  }

  function clickFile(name: string, shift: boolean, ctrl: boolean) {
    window.clearTimeout(fileStepTimer.current)
    aliasStepTarget.current = null
    pinAlias("")
    pendingFocus.current = null
    const next = applyFileClick(namesRef.current, pickRef.current, name, shift, ctrl)
    const changed = !sameName(next.active, pickRef.current.active)
    commitPick(next)
    if (changed)
      chooseFile(next.active)
    else {
      fileListRef.current?.release()
      aliasListRef.current?.release()
    }
  }

  function selectAllFiles() {
    const list = namesRef.current
    if (list.length === 0)
      return
    const active = list.find((name) => sameName(name, pickRef.current.active)) ?? ""
    const anchor = list.find((name) => sameName(name, pickRef.current.anchor)) ?? active
    commitPick({ selected: [...list], active: active || list[0] || "", anchor: anchor || list[0] || "" })
    if (!active && list[0])
      chooseFile(list[0])
    else {
      fileListRef.current?.release()
      aliasListRef.current?.release()
    }
  }

  function applyAlias(row: OtoMark) {
    pendingFocus.current = { file: row.file, index: row.index, alias: row.alias, autoAlias: row.autoAlias, mode: row.mode }
    const mode = aliasPanelMode(row.mode)
    const modeChanged = mode != null && mode !== otoRef.current?.mode
    if (modeChanged)
      sendRef.current({ type: "oto", op: "mode", mode })
    if (!sameName(row.file, fileNameRef.current) || modeChanged)
      return
    setFocus(markIndexForAlias(row, marksRef.current, otoRef.current?.mode))
  }

  function clickAlias(id: string, shift: boolean, ctrl: boolean) {
    const row = findAlias(otoRef.current?.rows ?? [], id)
    if (!row)
      return
    clickFile(row.file, shift, ctrl)
    pinAlias(id)
    aliasListRef.current?.highlight(id)
    if (!sameName(pickRef.current.active, row.file))
      return
    applyAlias(row)
  }

  function stepGraph(direction: number) {
    if (contains(layout, "aliasList"))
      stepAlias(direction)
    else
      stepFile(direction)
  }

  function stepAlias(direction: number) {
    const rows = otoRef.current?.rows ?? []
    if (rows.length === 0 || direction === 0)
      return
    const index = aliasWheelIndex(rows, fileNameRef.current, focusRef.current, otoRef.current?.mode, pinnedAliasRef.current, aliasStepTarget.current)
    const next = nextFileIndex(index, rows.length, direction)
    if (next < 0 || next === index)
      return
    const row = rows[next]
    if (!row)
      return
    aliasStepTarget.current = next
    stepTarget.current = null
    armFile(row.file)
    const pickNow = pickRef.current
    const pickSame = sameName(pickNow.active, row.file)
      && pickNow.selected.length === 1
      && sameName(pickNow.selected[0] ?? "", row.file)
    if (!pickSame)
      commitPick({ selected: [row.file], active: row.file, anchor: row.file })
    fileListRef.current?.highlight(row.file)
    aliasListRef.current?.highlight(aliasId(row))
    if (!sameName(row.file, fileNameRef.current))
      showWheelLoading()
    window.clearTimeout(fileStepTimer.current)
    fileStepTimer.current = window.setTimeout(() => {
      const landed = aliasStepTarget.current
      const rowsNow = otoRef.current?.rows ?? []
      const chosen = landed == null ? null : rowsNow[landed] ?? null
      wheeling.current = false
      if (!chosen) {
        aliasStepTarget.current = null
        fileListRef.current?.release()
        aliasListRef.current?.release()
        restoreWheelHold()
        return
      }
      applyAlias(chosen)
      pinAlias(aliasId(chosen))
      const mode = aliasPanelMode(chosen.mode)
      const waiting = !sameName(chosen.file, fileNameRef.current) || (mode != null && mode !== otoRef.current?.mode)
      const synced = !waiting && aliasStepIndex(rowsNow, fileNameRef.current, focusRef.current, otoRef.current?.mode) === landed
      if (synced)
        aliasStepTarget.current = null
      if (!sameName(chosen.file, fileNameRef.current))
        focusFile(chosen.file)
      else {
        if (synced) {
          fileListRef.current?.release()
          aliasListRef.current?.release()
        }
        restoreWheelHold()
      }
    }, 200)
  }

  function stepFile(direction: number) {
    const list = namesRef.current
    if (list.length === 0 || direction === 0)
      return
    const shown = stepTarget.current == null ? fileNameRef.current : list[stepTarget.current] ?? ""
    const index = list.findIndex((name) => sameName(name, shown))
    const next = nextFileIndex(stepTarget.current ?? index, list.length, direction)
    if (next < 0 || next === (stepTarget.current ?? index))
      return
    const name = list[next]
    if (!name)
      return
    stepTarget.current = next
    aliasStepTarget.current = null
    armFile(name)
    commitPick({ selected: [name], active: name, anchor: name })
    fileListRef.current?.highlight(name)
    aliasListRef.current?.release()
    showWheelLoading()
    window.clearTimeout(fileStepTimer.current)
    fileStepTimer.current = window.setTimeout(() => {
      const landed = stepTarget.current
      const chosen = landed == null ? "" : namesRef.current[landed] ?? ""
      wheeling.current = false
      if (chosen && !sameName(chosen, fileNameRef.current))
        focusFile(chosen)
      else {
        stepTarget.current = null
        fileListRef.current?.release()
        aliasListRef.current?.release()
        restoreWheelHold()
      }
    }, 200)
  }

  function fillEmptyPick(wait: boolean) {
    if (pickRef.current.selected.length > 0)
      return
    const pane = activeListPane(layoutRef.current ? idsOf(layoutRef.current) : [], activeListRef.current)
    if (pane === "aliasList") {
      if (wait) {
        autoSelect.current = "aliasList"
        return
      }
      const row = otoRef.current?.rows?.[0]
      if (row) {
        clickAlias(aliasId(row), false, false)
        return
      }
    } else if (pane === "recList") {
      if (wait) {
        autoSelect.current = "recList"
        return
      }
      const list = recListRef.current
      const hit = firstRecRow(list?.lines ?? [], list?.outside ?? [], recFilterRef.current)
      if (hit) {
        chooseRec(hit.index, hit.wav)
        return
      }
    }
    const name = namesRef.current[0]
    if (name)
      focusFile(name)
  }

  function applyHost(event: HostEvent) {
    switch (event.type) {
      case "devices":
        setInputs(event.inputs)
        setOutputs(event.outputs)
        break
      case "files": {
        if (event.names.some((name) => sameName(name, fileNameRef.current)))
          missingRef.current = false
        const keep = missingRef.current || event.names.some((name) => sameName(name, fileNameRef.current))
        setCreateOpen(false)
        setCreating(false)
        const projectChanged = event.folder !== folderRef.current
        const scopeChanged = projectChanged || event.voice !== voiceRef.current
        const wanted = pendingTreeFile.current
        const wantedName = wanted && !projectChanged && wanted.voice === event.voice
          ? event.names.find((name) => sameName(name, wanted.file)) ?? ""
          : ""
        if (wanted && (projectChanged || wanted.voice === event.voice))
          pendingTreeFile.current = null
        if (scopeChanged) {
          pictureCache.current.clear()
          otoGenRef.current = -1
          otoRowGenRef.current = -1
          fileArmed.current = ""
          fileToken.current = Math.max(fileToken.current + 1, event.file)
          batchRef.current = []
          historyRef.current = emptyHistory()
          guidePick.current = false
          recPick.current = false
          setCanUndo(false)
          setCanRedo(false)
          const previous = snapRef.current ?? emptySnapshot()
          snapRef.current = {
            ...previous,
            oto: null,
            marks: [],
            spans: [],
            bank: projectChanged ? null : previous.bank,
            prefix: projectChanged ? [] : previous.prefix,
            guide: { manual: true, path: "" },
            recListPath: "",
          }
          if (projectChanged)
            setPrefixMap(null)
          if (otoRef.current) {
            const cleared = { ...otoRef.current, rows: [], marks: [], spans: [] }
            otoRef.current = cleared
            setOto(cleared)
          }
        }
        setFolder(event.folder)
        setVoice(event.voice)
        setTree(event.tree)
        voiceRef.current = event.voice
        setNames(event.names)
        namesRef.current = event.names
        if (wantedName)
          commitPick({ selected: [wantedName], active: wantedName, anchor: wantedName })
        else if (scopeChanged)
          commitPick(keep ? { selected: [fileNameRef.current], active: fileNameRef.current, anchor: fileNameRef.current } : emptyFilePick)
        else if (!keep)
          commitPick(emptyFilePick)
        else
          commitPick(pruneFilePick(event.names, pickRef.current))
        window.clearTimeout(fileStepTimer.current)
        if (wheeling.current)
          restoreWheelHold()
        stepTarget.current = null
        if (scopeChanged)
          aliasStepTarget.current = null
        fileListRef.current?.release()
        if (scopeChanged || aliasStepTarget.current == null)
          aliasListRef.current?.release()
        if (wantedName)
          chooseFile(wantedName)
        else if (!keep) {
          fileNameRef.current = ""
          setFileName("")
          setPicture(null)
          pictureRef.current = null
          rangeRef.current = { t0: 0, t1: 0 }
          noteRef.current = ""
          pendingFocus.current = null
          focusRef.current = -1
          setFocusIndex(-1)
          liveRef.current = null
          draftRef.current = null
          modelRef.current = viewModel()
          redraw()
        }
        if (!event.folder)
          autoSelect.current = null
        else if (!wantedName && pickRef.current.selected.length === 0)
          fillEmptyPick(scopeChanged)
        else if (!wantedName && scopeChanged) {
          const kept = event.names.find((name) => sameName(name, fileNameRef.current))
          if (kept)
            chooseFile(kept)
        }
        break
      }
      case "opened": {
        if (!acceptFileEcho(event.file))
          break
        fileNameRef.current = event.name
        missingRef.current = event.missing === true
        marksRef.current = []
        focusRef.current = -1
        setFocusIndex(-1)
        liveRef.current = null
        setFileName(event.name)
        if (!sameName(pickRef.current.active, event.name)) {
          const listed = namesRef.current.some((item) => sameName(item, event.name))
          commitPick(listed
            ? { selected: [event.name], active: event.name, anchor: event.name }
            : { selected: [], active: event.name, anchor: event.name })
        }
        stepTarget.current = null
        fileListRef.current?.release()
        if (aliasStepTarget.current == null)
          aliasListRef.current?.release()
        if (event.missing) {
          loadingFile.current = null
          pictureCache.current.delete(event.name)
          pictureName.current = ""
          noteRef.current = "このファイルは存在しません"
          setPicture(null)
          pictureRef.current = null
          rangeRef.current = { t0: 0, t1: 0 }
          pendingFocus.current = null
          focusRef.current = -1
          setFocusIndex(-1)
          liveRef.current = null
          draftRef.current = null
          modelRef.current = viewModel()
          redraw()
        } else {
          if (!sameName(pictureName.current, event.name) || pictureRef.current == null)
            showFilePending(event.name)
          loadingFile.current = null
        }
        window.clearTimeout(previewTimer.current)
        syncRecIndex(event.name)
        break
      }
      case "preview": {
        if (!acceptFileEcho(event.file))
          break
        if (event.name !== "" && !sameName(event.name, fileNameRef.current)) {
          fileNameRef.current = event.name
          setFileName(event.name)
          loadingFile.current = null
          stepTarget.current = null
          wheeling.current = false
        }
        missingRef.current = false
        const sameFile = pictureName.current !== "" && pictureName.current === fileNameRef.current
        const sameLength = pictureRef.current == null || event.duration === 0 || event.duration === pictureRef.current.duration
        const keepSpec = sameFile && sameLength
        const next = mergePreview(pictureRef.current, event, keepSpec)
        if (next.specColumns > 0 && next.indices.length > 0)
          noteRef.current = ""
        pictureName.current = fileNameRef.current
        const cacheName = event.name || fileNameRef.current
        if (cacheName)
          rememberPicture(pictureCache.current, cacheName, next, previewAsk.current.columns)
        setPicture(next)
        pictureRef.current = next
        if (event.lo.length > 0)
          rangeRef.current = { t0: event.waveT0, t1: event.waveT1 }
        modelRef.current = viewModel()
        redraw()
        break
      }
      case "capture":
        bus.show(event)
        break
      case "guide":
        setGuidePlaying(event.playing)
        break
      case "guideFile": {
        const snap = snapRef.current ?? emptySnapshot()
        const previous = snap.guide
        const picked = guidePick.current
        guidePick.current = false
        snapRef.current = { ...snap, guide: { manual: event.manual, path: event.path } }
        if (picked && (previous.manual !== event.manual || previous.path !== event.path)) {
          const undo: PageCommand[] = []
          const redo: PageCommand[] = []
          if (previous.manual !== event.manual) {
            undo.push({ type: "guideFile", manual: previous.manual })
            redo.push({ type: "guideFile", manual: event.manual })
          }
          if (previous.path !== event.path) {
            undo.push({ type: "guideFile", path: previous.path })
            redo.push({ type: "guideFile", path: event.path })
          }
          historyRef.current = pushStep(historyRef.current, { key: "guide.pick", coalesce: false, at: Date.now(), undo, redo })
          setCanUndo(historyRef.current.undo.length > 0)
          setCanRedo(historyRef.current.redo.length > 0)
        }
        setGuideFile({ manual: event.manual, path: event.path, label: event.label, recent: event.recent })
        break
      }
      case "take":
        setTakePlay({ playing: event.playing, position: event.position, duration: event.duration })
        break
      case "takeWave":
        setTakeWave(event)
        break
      case "noiseWave":
        setNoiseWave(event.file ? event : null)
        break
      case "recent":
        setRecentFolders(event.folders)
        break
      case "projectPlace":
        if (event.which === "existing") {
          setExistingPlace(event.path)
          setExistingName(event.name)
        } else
          setRecordPlace(event.path)
        setCreateError("")
        break
      case "projectName":
        if (event.found && existingPlaceRef.current.trim() === event.path)
          setExistingName(event.name)
        break
      case "templates":
        setTemplates(event.items)
        break
      case "presetLists":
        setPresetLists((current) => {
          const next = { ...current }
          for (const group of event.groups)
            next[group.id] = group.items
          return next
        })
        break
      case "appearance":
        snapRef.current = {
          ...(snapRef.current ?? emptySnapshot()),
          appearance: { theme: event.theme, accent: event.accent, scale: event.scale, lockPanels: event.lockPanels },
        }
        setTheme(event.theme)
        setScale(event.scale)
        applyPageScale(event.scale)
        setLockPanels(event.lockPanels)
        applyPanelsLocked(event.lockPanels)
        if (event.accent) {
          accentCustom.current = true
          setAccent(event.accent)
        } else {
          accentCustom.current = false
          setAccent(null)
        }
        break
      case "update":
        setUpdatePrompt({ phase: event.phase, title: event.title, body: event.body })
        break
      case "saved":
        setNotice({ message: `${event.path} を書きました。`, tone: "success" })
        advanceAfterSave()
        break
      case "failed":
        setCreating(false)
        if (createOpenRef.current) {
          setCreateError(event.message)
          break
        }
        setNotice({ message: event.message, tone: "error" })
        break
      case "notice":
        setNotice({ message: event.message, tone: noticeTone(event.message) })
        break
      case "status":
        setStatus(event.message)
        break
      case "recordWait":
        setWaiting(event.waiting)
        break
      case "recordSession":
        setGuideSession(event.on)
        break
      case "recordCue": {
        const lines = recListRef.current?.lines ?? []
        const index = lines.findIndex((line) => line.sing === event.sing)
        const line = lines[index]
        if (line)
          chooseRec(index, line.wav)
        break
      }
      case "otoExists":
        setReplaceName(event.name)
        break
      case "oto": {
        const viewFresh = event.generation >= otoGenRef.current
        const rowsFresh = event.rows != null && event.rowGeneration > 0 && event.rowGeneration >= otoRowGenRef.current
        if (!viewFresh && !rowsFresh)
          break
        if (viewFresh)
          otoGenRef.current = event.generation
        if (rowsFresh)
          otoRowGenRef.current = event.rowGeneration
        const previous = otoRef.current
        const base = viewFresh || !previous ? event : previous
        const rows = rowsFresh ? event.rows ?? [] : previous?.rows ?? event.rows ?? []
        const iniMarks = viewFresh && event.fromIni
          ? iniMarksForFile(event.marks, fileNameRef.current)
          : marksRef.current
        const spans = viewFresh && event.spans !== undefined
          ? event.spans
          : spansRef.current
        const next = { ...base, rows, marks: iniMarks, spans, generation: otoGenRef.current, rowGeneration: otoRowGenRef.current }
        snapRef.current = absorbOto(snapRef.current ?? emptySnapshot(), next)
        otoRef.current = next
        marksRef.current = iniMarks
        spansRef.current = spans
        let nextFocus = focusRef.current
        const pending = pendingFocus.current
        if (pending && pendingAliasReady(pending, fileNameRef.current, next.mode)) {
          const index = markIndexForAlias(pending, next.marks, next.mode)
          if (index >= 0 && next.marks.some((mark) => mark.index === index))
            nextFocus = index
          pendingFocus.current = null
          const stepping = aliasStepTarget.current
          const stepped = stepping == null ? null : rows[stepping] ?? null
          if (stepped && sameName(stepped.file, fileNameRef.current) && stepped.index === nextFocus && (stepped.mode == null || stepped.mode === next.mode)) {
            aliasStepTarget.current = null
            aliasListRef.current?.release()
          }
        } else if (nextFocus >= 0 && !next.marks.some((mark) => mark.index === nextFocus))
          nextFocus = -1
        if (focusRef.current !== nextFocus) {
          focusRef.current = nextFocus
          setFocusIndex(nextFocus)
        }
        modelRef.current = viewModel()
        setOto(next)
        for (const band of bands.current)
          band.redraw()
        if (autoSelect.current === "aliasList" && rowsFresh) {
          const row = rows[0]
          if (pickRef.current.selected.length > 0)
            autoSelect.current = null
          else if (row && namesRef.current.some((name) => sameName(name, row.file))) {
            autoSelect.current = null
            clickAlias(aliasId(row), false, false)
          } else if (rows.length === 0) {
            autoSelect.current = null
            if (namesRef.current[0])
              focusFile(namesRef.current[0])
          }
        }
        break
      }
      case "frq":
        setFrqCount({ wavs: event.wavs, frqs: event.frqs, busy: event.busy })
        break
      case "frqView":
        setFrqView(event)
        break
      case "recList": {
        const snap = snapRef.current ?? emptySnapshot()
        const previous = snap.recListPath
        const picked = recPick.current
        recPick.current = false
        snapRef.current = { ...snap, recListPath: event.path }
        if (picked && previous !== event.path) {
          const undo: PageCommand = previous.length === 0
            ? { type: "recList", op: "none" }
            : { type: "recList", op: "open", path: previous }
          const redo: PageCommand = event.path.length === 0
            ? { type: "recList", op: "none" }
            : { type: "recList", op: "open", path: event.path }
          historyRef.current = pushStep(historyRef.current, { key: "recList.pick", coalesce: false, at: Date.now(), undo: [undo], redo: [redo] })
          setCanUndo(historyRef.current.undo.length > 0)
          setCanRedo(historyRef.current.redo.length > 0)
        }
        setRecList(event)
        const takeRec = autoSelect.current === "recList"
        if (takeRec)
          autoSelect.current = null
        setRecIndex((index) => {
          const previous = recListRef.current?.lines[index ?? -1]
          if (!previous)
            return index != null && index < event.lines.length ? index : null
          const next = event.lines.findIndex((line) => sameName(line.wav, previous.wav))
          return next >= 0 ? next : null
        })
        if (takeRec && pickRef.current.selected.length === 0) {
          const hit = firstRecRow(event.lines, event.outside, recFilterRef.current)
          if (hit)
            chooseRec(hit.index, hit.wav)
          else if (namesRef.current[0])
            focusFile(namesRef.current[0])
        }
        break
      }
      case "bank":
        snapRef.current = absorbBank(snapRef.current ?? emptySnapshot(), event)
        setBank(event)
        break
      case "prefix":
        snapRef.current = absorbPrefix(snapRef.current ?? emptySnapshot(), event)
        setPrefixMap(event)
        break
      case "effects":
        snapRef.current = absorbEffects(snapRef.current ?? emptySnapshot(), event)
        setEffects(event)
        break
      case "recSettings":
        if (recTouched.current)
          break
        snapRef.current = {
          ...(snapRef.current ?? emptySnapshot()),
          rec: {
            note: event.note,
            semitones: event.semitones,
            speed: event.speed,
            volume: event.volume,
            countBeats: event.countBeats,
            countBeatsAfter: event.countBeatsAfter,
            bpm: event.bpm,
            moras: event.moras,
            moraBeats: event.moraBeats,
            advance: event.advance,
            useGuide: event.useGuide,
            recStartAfter: event.recStartAfter,
            recEndBefore: event.recEndBefore,
          },
        }
        setNote(event.note)
        setSemitones(event.semitones)
        setSpeed(event.speed)
        setVolume(event.volume)
        setCountBeats(event.countBeats)
        setCountBeatsAfter(event.countBeatsAfter)
        setBpm(event.bpm)
        setMoras(event.moras)
        setMoraBeats(event.moraBeats)
        setRecStartAfter(event.recStartAfter)
        setRecEndBefore(event.recEndBefore)
        setAdvance(event.advance)
        setUseGuide(event.useGuide)
        break
      case "layout":
        if (acceptLayout.current)
          acceptLayout.current = false
        else if (layoutTouched.current)
          break
        keepRatios.current = event.keepRatios
        setLayout(event.root ?? createDefault())
        break
      case "plugins":
        registerPlugins(event.items.map((item) => ({ id: pluginPaneId(item.id), title: item.title })))
        setPlugins(event.items)
        setLayout((current) => current ? parseLayout(current) ?? current : current)
        break
      case "plugin":
        pluginPorts.current.get(event.id)?.(event)
        break
    }
  }
  applyRef.current = applyHost

  function commitLayout(next: LayoutNode | null, keep = keepRatios.current) {
    layoutTouched.current = true
    keepRatios.current = keep
    setLayout(next)
    sendRef.current({ type: "layout", root: next, keepRatios: keep })
  }

  function sendCatalog(group: string, command: { op: "rename"; name: string; to: string } | { op: "delete"; name: string } | { op: "move"; name: string; to: "up" | "down" }) {
    if (group === "layout") {
      if (command.op === "rename")
        sendRef.current({ type: "template", op: "rename", name: command.name, to: command.to })
      else if (command.op === "move")
        sendRef.current({ type: "template", op: "move", name: command.name, to: command.to })
      else
        sendRef.current({ type: "template", op: "delete", name: command.name })
      return
    }
    if (group !== "oto" && group !== "cvvc" && group !== "effects")
      return
    if (command.op === "rename")
      sendRef.current({ type: "presetList", group, op: "rename", name: command.name, to: command.to })
    else if (command.op === "move")
      sendRef.current({ type: "presetList", group, op: "move", name: command.name, to: command.to })
    else
      sendRef.current({ type: "presetList", group, op: "delete", name: command.name })
  }

  function applyTemplate(name: string) {
    acceptLayout.current = true
    sendRef.current({ type: "template", op: "apply", name })
  }

  function saveTemplate() {
    setTemplateName("")
    setTemplateOpen(true)
  }

  function sendAppearance(nextTheme: ThemeChoice, nextAccent: string | null, nextScale = scale, nextLock = lockPanels) {
    sendRef.current({ type: "appearance", theme: nextTheme, accent: nextAccent, scale: nextScale, lockPanels: nextLock })
  }

  function chooseTheme(choice: ThemeChoice) {
    setTheme(choice)
    sendAppearance(choice, accentCustom.current ? accent : null)
  }

  function chooseAccent(value: string) {
    accentCustom.current = true
    setAccent(value)
    sendAppearance(theme, value)
  }

  function chooseScale(value: number) {
    const next = uiScale(value)
    setScale(next)
    applyPageScale(next)
    sendAppearance(theme, accentCustom.current ? accent : null, next)
  }

  function chooseLock(value: boolean) {
    setLockPanels(value)
    applyPanelsLocked(value)
    sendAppearance(theme, accentCustom.current ? accent : null, scale, value)
  }

  function togglePane(id: string) {
    commitLayout(contains(layout, id) ? hidePane(layout, id) : showPane(layout, id, boxes.current))
  }

  function touchRec<T>(apply: (value: T) => void) {
    return (value: T) => {
      recTouched.current = true
      apply(value)
    }
  }

  function chooseRec(index: number | null, wav: string) {
    setRecIndex(index)
    if (wav)
      focusFile(wav)
  }

  function syncRecIndex(wav: string) {
    const lines = recListRef.current?.lines ?? []
    const index = lines.findIndex((line) => sameName(line.wav, wav))
    setRecIndex(index >= 0 ? index : null)
  }

  function nextUnrecorded(from: number) {
    const lines = recListRef.current?.lines ?? []
    for (let i = from + 1; i < lines.length; i++) {
      const line = lines[i]
      if (line && !line.error && !line.recorded)
        return i
    }
    for (let i = 0; i < from; i++) {
      const line = lines[i]
      if (line && !line.error && !line.recorded)
        return i
    }
    return -1
  }

  function nextShown(from: number) {
    const lines = recListRef.current?.lines ?? []
    const filter = recFilterRef.current
    for (let i = from + 1; i < lines.length; i++) {
      const line = lines[i]
      if (!line || line.error)
        continue
      if (filter === "todo" && line.recorded)
        continue
      if (filter === "done" && !line.recorded)
        continue
      if (filter === "extra")
        return -1
      return i
    }
    return -1
  }

  function advanceAfterSave() {
    const name = recordNameRef.current
    recordNameRef.current = null
    if (!advanceRef.current || !name)
      return
    const lines = recListRef.current?.lines ?? []
    const index = lines.findIndex((line) => line.sing === name)
    const next = nextShown(index)
    const line = lines[next]
    if (!line)
      return
    recordNameRef.current = line.sing
    chooseRec(next, line.wav)
  }

  function sendRecord(name?: string) {
    recordNameRef.current = name ?? null
    sendRef.current({
      type: "record",
      name,
      countBeats,
      countBeatsAfter,
      bpm,
      moras,
      moraBeats,
      volume,
      note,
      semitones,
      speed,
      recStartAfter,
      recEndBefore,
      useGuide: useGuideRef.current,
      advance: advanceRef.current,
      filter: recFilterRef.current,
    })
  }

  function moveRec(direction: number) {
    const lines = recListRef.current?.lines ?? []
    if (lines.length === 0)
      return
    const current = recIndexRef.current ?? (direction > 0 ? -1 : lines.length)
    const next = Math.min(lines.length - 1, Math.max(0, current + direction))
    const line = lines[next]
    if (line)
      chooseRec(next, line.wav)
  }

  function moveMissing() {
    const next = nextUnrecorded(recIndexRef.current ?? -1)
    const line = recListRef.current?.lines[next]
    if (line)
      chooseRec(next, line.wav)
  }

  function startRecord(stop: boolean) {
    if (stop) {
      recordNameRef.current = null
      sendRef.current({ type: "recordStop" })
      return
    }
    const line = recIndexRef.current == null ? null : recListRef.current?.lines[recIndexRef.current] ?? null
    if (line?.error) {
      setNotice({ message: line.error, tone: "error" })
      return
    }
    if (line?.recorded) {
      setOverwriteWav(line.wav)
      return
    }
    sendRecord(line?.sing)
  }

  function rememberFlags() {
    setCanUndo(historyRef.current.undo.length > 0)
    setCanRedo(historyRef.current.redo.length > 0)
  }

  function flushBatch() {
    batchQueued.current = false
    const edits = batchRef.current
    batchRef.current = []
    const step = groupEdits(edits, Date.now())
    if (!step)
      return
    historyRef.current = pushStep(historyRef.current, step)
    rememberFlags()
    stampActiveText()
  }

  function queueBatch() {
    if (batchQueued.current)
      return
    batchQueued.current = true
    queueMicrotask(flushBatch)
  }

  function track(command: PageCommand) {
    if (clearsHistory(command)) {
      batchRef.current = []
      batchQueued.current = false
      historyRef.current = emptyHistory()
      guidePick.current = false
      recPick.current = false
      rememberFlags()
      rawSend.current(command)
      return
    }
    if (command.type === "guideFile")
      guidePick.current = command.pick === true
    if (command.type === "recList")
      recPick.current = command.op === "pick"
    const snap = snapRef.current ?? emptySnapshot()
    if (replaying.current)
      snapRef.current = applySnapshot(snap, command)
    else {
      const edit = describeEdit(command, snap)
      if (edit) {
        batchRef.current.push(edit)
        snapRef.current = applySnapshot(snap, command)
        queueBatch()
      }
    }
    rawSend.current(command)
  }

  function publishEdit(commands: PageCommand[]) {
    const snap = snapRef.current ?? emptySnapshot()
    if (commands.some((command) => command.type === "oto") && snap.oto) {
      otoRef.current = snap.oto
      marksRef.current = snap.marks
      spansRef.current = snap.spans
      setOto(snap.oto)
      modelRef.current = viewModel()
      redraw()
    }
    if (commands.some((command) => command.type === "effects") && snap.effects)
      setEffects(snap.effects)
    if (commands.some((command) => command.type === "bank") && snap.bank)
      setBank((current) => current ? { ...current, ...snap.bank, type: "bank" } : current)
    if (commands.some((command) => command.type === "prefix" || command.type === "prefixColor"))
      setPrefixMap({ type: "prefix", colors: snap.prefix.map((color) => ({ name: color.name, rows: color.rows.map((row) => ({ ...row })) })) })
    if (commands.some((command) => command.type === "appearance")) {
      const next = snap.appearance
      setTheme(next.theme)
      setScale(next.scale)
      applyPageScale(next.scale)
      setLockPanels(next.lockPanels)
      applyPanelsLocked(next.lockPanels)
      accentCustom.current = next.accent != null
      setAccent(next.accent)
    }
    if (commands.some((command) => command.type === "setDevices")) {
      setInputId(snap.devices.inputId)
      setOutputId(snap.devices.outputId)
    }
    if (commands.some((command) => command.type === "monitor"))
      setMonitor(snap.monitor)
    if (commands.some((command) => command.type === "recSettings")) {
      const rec = snap.rec
      const changed = note !== rec.note
        || semitones !== rec.semitones
        || speed !== rec.speed
        || volume !== rec.volume
        || countBeats !== rec.countBeats
        || countBeatsAfter !== rec.countBeatsAfter
        || bpm !== rec.bpm
        || moras !== rec.moras
        || moraBeats !== rec.moraBeats
        || advance !== rec.advance
        || useGuide !== rec.useGuide
      if (changed) {
        suppressRec.current = true
        setNote(rec.note)
        setSemitones(rec.semitones)
        setSpeed(rec.speed)
        setVolume(rec.volume)
        setCountBeats(rec.countBeats)
        setCountBeatsAfter(rec.countBeatsAfter)
        setBpm(rec.bpm)
        setMoras(rec.moras)
        setMoraBeats(rec.moraBeats)
        setAdvance(rec.advance)
        setUseGuide(rec.useGuide)
      }
    }
    if (commands.some((command) => command.type === "guideFile"))
      setGuideFile((current) => ({ ...current, manual: snap.guide.manual, path: snap.guide.path }))
    if (commands.some((command) => command.type === "recList"))
      setRecList((current) => current ? { ...current, path: snap.recListPath } : current)
  }

  function replay(direction: "undo" | "redo") {
    if (batchQueued.current)
      flushBatch()
    const result = direction === "undo" ? undoHistory(historyRef.current) : redoHistory(historyRef.current)
    if (!result)
      return
    historyRef.current = result.history
    rememberFlags()
    const commands = direction === "undo" ? result.step.undo : result.step.redo
    const radios = direction === "undo" ? result.step.undoFrq : result.step.redoFrq
    replaying.current = true
    for (const command of commands)
      track(command)
    replaying.current = false
    if (radios) {
      setFrqMode(radios.mode)
      setFrqPreutter(radios.preutter)
    }
    publishEdit(commands)
    window.requestAnimationFrame(stampActiveText)
  }

  function changeFrq(next: FrqRadios) {
    const step = frqStep({ mode: frqMode, preutter: frqPreutter }, next, Date.now())
    if (!step)
      return
    setFrqMode(next.mode)
    setFrqPreutter(next.preutter)
    if (batchQueued.current)
      flushBatch()
    historyRef.current = pushStep(historyRef.current, step)
    rememberFlags()
  }

  sendRef.current = track
  replayRef.current = replay

  const recLine = recIndex == null ? null : recList?.lines[recIndex] ?? null
  const selectedNames = names.filter((name) => pick.selected.some((item) => sameName(item, name)))
  const aliasRows = oto?.rows ?? []
  const aliasSelected = selectedAliasIds(aliasRows, pick.selected)
  const aliasCurrent = shownAliasId(aliasRows, pick.active, focusIndex, oto?.mode, pinnedAlias, aliasStepTarget.current)
  const takeName = useRef("")
  useEffect(() => {
    if (takeName.current && !sameName(takeName.current, fileName))
      sendRef.current({ type: "take", op: "stop" })
    takeName.current = fileName
    if (!fileName || missingRef.current) {
      setTakeWave(null)
      return
    }
    sendRef.current({ type: "take", op: "wave", name: fileName })
  }, [fileName, names])
  const recNext = recLine && recIndex != null ? recList?.lines[nextShown(recIndex)]?.sing ?? "" : ""
  const recOutside = !recLine && (recList?.outside.some((name) => sameName(name, fileName)) ?? false) ? fileName : ""
  const appearance = `${resolved}-${accentPaint.fill}-${scale}`
  const layoutTemplates = templates ?? [
    { name: "初期配置", builtIn: true },
    { name: "録音", builtIn: true },
  ]

  return (
    <div className="flex h-full min-h-0 flex-col bg-[var(--bg)] text-[var(--text)]">
      <MenuBar
        layout={layout}
        canEdit={folder.length > 0}
        canWrite={Boolean(oto?.analyzed && !oto.busy)}
        onOpenFolder={() => sendRef.current({ type: "openFolder" })}
        onLeaveFolder={() => sendRef.current({ type: "leaveFolder" })}
        onRevealFolder={() => sendRef.current({ type: "revealFolder" })}
        onSaveSettings={() => {
          setSaveName("")
          setSaveOpen(true)
        }}
        onLoadSettings={() => setLoadOpen(true)}
        onWrite={() => sendRef.current({ type: "oto", op: "write" })}
        canUndo={canUndo}
        canRedo={canRedo}
        onUndo={() => replay("undo")}
        onRedo={() => replay("redo")}
        onSettings={() => setSettings(true)}
        onClose={() => sendRef.current({ type: "close" })}
        onToggle={togglePane}
        templates={layoutTemplates}
        onTemplate={applyTemplate}
        onSaveTemplate={saveTemplate}
        onCheckUpdate={() => sendRef.current({ type: "update", op: "check" })}
        onLoadEngine={() => sendRef.current({ type: "update", op: "file" })}
        plugins={plugins}
      />
      {folder ? (
        <div className="min-h-0 min-w-0 flex-1 overflow-hidden">
          <PaneSlots
            ids={layout ? idsOf(layout) : []}
            render={(id) => {
              if (id === "explorer")
                return (
                  <Explorer
                    folder={folder}
                    voice={voice}
                    tree={tree}
                    current={pick.active}
                    onFile={openExplorerFile}
                  />
                )
              if (id === "file")
                return (
                  <FileList
                    ref={fileListRef}
                    folder={folder}
                    names={names}
                    selected={pick.selected}
                    current={pick.active}
                    onSelect={clickFile}
                    onSelectAll={selectAllFiles}
                  />
                )
              if (id === "aliasList")
                return (
                  <AliasList
                    ref={aliasListRef}
                    folder={folder}
                    rows={aliasRows}
                    selected={aliasSelected}
                    current={aliasCurrent}
                    onSelect={clickAlias}
                    onSelectAll={selectAllFiles}
                  />
                )
              if (id in graphKinds)
                return (
                  <GraphBand
                    kind={graphKinds[id]!}
                    model={modelRef}
                    appearance={appearance}
                    pointerBus={pointerBus}
                    register={register}
                    onRange={onRange}
                    onFileStep={stepGraph}
                    onTune={(index, point, time) => {
                      const key = (["offset", "overlap", "preutter", "consonant", "blank"] as const)[point]
                      if (key)
                        marksRef.current = marksRef.current.map((mark) => mark.index === index ? { ...mark, [key]: time } : mark)
                      liveRef.current = null
                      modelRef.current = viewModel()
                      redraw()
                      sendRef.current({ type: "oto", op: "tune", file: fileNameRef.current, index, point, time })
                    }}
                    onFocus={setFocus}
                    onLive={(live) => {
                      liveRef.current = live
                      modelRef.current = viewModel()
                      redraw()
                    }}
                    onDraft={(spans) => {
                      draftRef.current = spans
                      modelRef.current = viewModel()
                      redraw()
                    }}
                    onSpans={(spans) => {
                      spansRef.current = spans
                      draftRef.current = null
                      modelRef.current = viewModel()
                      redraw()
                      sendRef.current({
                        type: "oto",
                        op: "spans",
                        file: fileNameRef.current,
                        spans: spans.map((span) => ({ start: span.start, end: span.end })),
                      })
                    }}
                  />
                )
              if (id === "rec")
                return (
                  <RecPanel
                    bus={bus}
                    waiting={waiting}
                    session={guideSession}
                    advance={advance}
                    setAdvance={touchRec(setAdvance)}
                    useGuide={useGuide}
                    setUseGuide={touchRec(setUseGuide)}
                    onPrev={() => moveRec(-1)}
                    onNext={() => moveRec(1)}
                    onNextMissing={moveMissing}
                    onRecord={startRecord}
                    blocked={Boolean(recLine?.error)}
                    monitor={monitor}
                    setMonitor={setMonitor}
                    send={(command) => sendRef.current(command)}
                  />
                )
              if (id === "guide")
                return (
                  <GuidePanel
                    guide={guideFile}
                    note={note}
                    semitones={semitones}
                    speed={speed}
                    volume={volume}
                    countBeats={countBeats}
                    countBeatsAfter={countBeatsAfter}
                    bpm={bpm}
                    moras={moras}
                    moraBeats={moraBeats}
                    recStartAfter={recStartAfter}
                    recEndBefore={recEndBefore}
                    playing={guidePlaying}
                    setNote={touchRec(setNote)}
                    setSemitones={touchRec(setSemitones)}
                    setSpeed={touchRec(setSpeed)}
                    setVolume={touchRec(setVolume)}
                    setCountBeats={touchRec(setCountBeats)}
                    setCountBeatsAfter={touchRec(setCountBeatsAfter)}
                    setBpm={touchRec(setBpm)}
                    setMoras={touchRec(setMoras)}
                    setMoraBeats={touchRec(setMoraBeats)}
                    setRecStartAfter={touchRec(setRecStartAfter)}
                    setRecEndBefore={touchRec(setRecEndBefore)}
                    send={(command) => sendRef.current(command)}
                  />
                )
              if (id === "recList")
                return (
                  <RecListPanel
                    list={recList}
                    filter={recFilter}
                    selected={recIndex}
                    setFilter={setRecFilter}
                    onChoose={() => sendRef.current({ type: "recList", op: "none" })}
                    onPick={() => sendRef.current({ type: "recList", op: "pick" })}
                    onOpen={(path) => sendRef.current({ type: "recList", op: "open", path })}
                    onSelect={chooseRec}
                    activeWav={fileName}
                  />
                )
              if (id === "recScript")
                return <RecScriptPanel line={recLine} next={recNext} outside={recOutside} />
              if (id === "frq")
                return (
                  <FrqPanel
                    wavs={frqCount.wavs}
                    busy={Boolean(oto?.busy) || frqCount.busy}
                    hasFile={selectedNames.length > 0}
                    selectedNames={selectedNames}
                    mode={frqMode}
                    preutter={frqPreutter}
                    onMode={(mode) => changeFrq({ mode, preutter: frqPreutter })}
                    onPreutter={(preutter) => changeFrq({ mode: frqMode, preutter })}
                    send={(command) => sendRef.current(command)}
                  />
                )
              if (id === "frqEdit")
                return <FrqEditor view={frqView} appearance={appearance} send={(command) => sendRef.current(command)} />
              if (id === "otoParams")
                return <OtoTable rows={oto?.rows ?? []} send={(command) => sendRef.current(command)} />
              if (id === "level")
                return <LevelPanel bus={bus} />
              if (id === "monitor")
                return (
                  <MonitorPanel
                    bus={bus}
                    appearance={appearance}
                    unrecorded={Boolean(recLine && !recLine.recorded && !recLine.error)}
                    wave={takeWave && sameName(takeWave.name, fileName) ? takeWave : null}
                    name={fileName}
                    playing={takePlay.playing && Boolean(takeWave && sameName(takeWave.name, fileName))}
                    position={takePlay.position}
                    send={(command) => sendRef.current(command)}
                  />
                )
              if (id === "source")
                return <EffectsPanel effects={effects} wave={noiseWave} appearance={appearance} busy={Boolean(oto?.busy)} send={(command) => sendRef.current(command)} />
              if (id === "bank")
                return <BankPanel bank={bank} send={(command) => sendRef.current(command)} />
              if (id === "map")
                return <MapPanel map={prefixMap} send={(command) => sendRef.current(command)} />
              if (id === "analyze")
                return (
                  <AnalyzePanel
                    busy={Boolean(oto?.busy)}
                    hasSelection={selectedNames.length > 0}
                    onAll={() => setReanalyzeOpen(true)}
                    onSelected={() => setOneOpen(true)}
                    onOtoAll={() => setOtoAllOpen(true)}
                    onOtoSelected={() => setOtoOneOpen(true)}
                  />
                )
              if (id === "oto")
                return <OtoSettings oto={oto} send={(command) => sendRef.current(command)} />
              if (id === "otoIni")
                return <OtoIni oto={oto} send={(command) => sendRef.current(command)} />
              if (id.startsWith("plugin.")) {
                const plugin = plugins.find((item) => pluginPaneId(item.id) === id)
                if (!plugin)
                  return null
                const pluginContext: PluginContext = {
                  theme: resolved,
                  accent: accentPaint.fill,
                  scale,
                  file: fileName,
                  selected: selectedNames,
                }
                return (
                  <PluginFrame
                    item={plugin}
                    context={pluginContext}
                    onCall={(command) => sendRef.current(command)}
                    bind={bindPlugin}
                  />
                )
              }
              return null
            }}
          >
            <Dock
              layout={layout}
              locked={lockPanels}
              boxes={boxes}
              onChange={(next, persist) => {
                if (persist)
                  commitLayout(next)
                else
                  setLayout(next)
              }}
              onRatio={(next) => commitLayout(next, true)}
              onResizing={(holding) => {
                for (const band of bands.current)
                  band.holdLayout(holding)
                if (!holding)
                  sendPreview(rangeRef.current)
              }}
            />
          </PaneSlots>
        </div>
      ) : (
        <main className="flex flex-1 flex-col items-center justify-center gap-2 px-6 text-center">
          <h1 className="text-2xl font-semibold">オトアソビ</h1>
          <p className="text-sm text-[var(--muted)]">OTOasobi</p>
          <div className="mt-2 flex flex-col gap-2">
            <button
              type="button"
              className="accent-button min-w-64"
              onClick={() => {
                setCreateMode("record")
                setRecordName("")
                setRecordPlace("")
                setExistingName("")
                setExistingPlace("")
                setCreateError("")
                setCreating(false)
                setCreateOpen(true)
              }}
            >
              新しいプロジェクトを作成する
            </button>
            <button type="button" className="accent-button min-w-64" onClick={() => sendRef.current({ type: "openFolder" })}>
              既存のプロジェクトファイルを開く
            </button>
          </div>
          <div className="mt-4 w-full max-w-md text-left text-sm">
            <p className="mb-1 text-[var(--muted)]">最近開いたプロジェクト</p>
            {recentFolders.map((item) => (
              <button
                key={item.path}
                type="button"
                className="block w-full truncate rounded px-2 py-1 text-left hover:bg-[var(--line)]"
                title={item.path}
                onClick={() => sendRef.current({ type: "openRecent", path: item.path })}
              >
                {item.name}
              </button>
            ))}
          </div>
          {!connected && <p className="text-sm text-[var(--muted)]">ホストに接続していません</p>}
        </main>
      )}
      <LogBar message={notice?.message ?? status} tone={notice?.tone ?? "info"} />
      {createOpen && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/40 p-6">
          <form
            className="w-full max-w-md rounded-md border border-[var(--line)] bg-[var(--panel)] p-4 text-left"
            onSubmit={(event) => {
              event.preventDefault()
              const place = (createMode === "record" ? recordPlace : existingPlace).trim()
              const name = (createMode === "record" ? recordName : existingName).trim()
              if (creating || name.length === 0 || place.length === 0)
                return
              if (!connected) {
                setCreateError("ホストに接続していません")
                return
              }
              setCreateError("")
              setCreating(true)
              sendRef.current({ type: "createProject", mode: createMode, parent: place, name })
            }}
          >
            <h2 className="text-base font-semibold">新しいプロジェクト</h2>
            <div className="mt-3">
              <Segmented
                label="開始方法"
                value={createMode}
                options={[["record", "録音から開始"], ["existing", "既存フォルダから開始"]]}
                onChange={(mode) => {
                  setCreateMode(mode)
                  setCreateError("")
                }}
              />
            </div>
            <label className="mt-3 block text-sm" htmlFor="project-place">フォルダ</label>
            <div className="mt-1 flex gap-2">
              <input
                id="project-place"
                className="field min-w-0 flex-1"
                value={createMode === "record" ? recordPlace : existingPlace}
                placeholder="フォルダのパス"
                onChange={(event) => {
                  if (createMode === "record")
                    setRecordPlace(event.target.value)
                  else {
                    setExistingPlace(event.target.value)
                    setExistingName("")
                  }
                }}
                onBlur={(event) => {
                  if (createMode !== "existing")
                    return
                  const path = event.currentTarget.value.trim()
                  if (path !== event.currentTarget.value)
                    setExistingPlace(path)
                  if (path.length > 0)
                    sendRef.current({ type: "readProjectName", parent: path })
                }}
              />
              <button
                type="button"
                className="ghost-button shrink-0"
                onClick={() => sendRef.current({ type: "pickProjectPlace", which: createMode })}
              >
                フォルダを選ぶ
              </button>
            </div>
            <label className="mt-3 block text-sm" htmlFor="project-name">音源の名前</label>
            <input
              id="project-name"
              className="field mt-1 w-full"
              value={createMode === "record" ? recordName : existingName}
              placeholder="音源の名前"
              onChange={(event) => {
                if (createMode === "record")
                  setRecordName(event.target.value)
                else
                  setExistingName(event.target.value)
              }}
            />
            {createError && <ToneRow tone="error">{createError}</ToneRow>}
            <div className="mt-4 flex gap-2">
              <button
                type="button"
                className="ghost-button flex-1"
                onClick={() => {
                  setCreating(false)
                  setCreateOpen(false)
                }}
              >
                キャンセル
              </button>
              <button
                type="submit"
                className="accent-button flex-1"
                disabled={creating || (createMode === "record" ? recordName : existingName).trim().length === 0 || (createMode === "record" ? recordPlace : existingPlace).trim().length === 0}
              >
                作成
              </button>
            </div>
          </form>
        </div>
      )}
      {templateOpen && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/40 p-6">
          <form
            role="dialog"
            aria-modal="true"
            aria-label="配置テンプレートを保存"
            className="w-full max-w-md rounded-md border border-[var(--line)] bg-[var(--panel)] p-4"
            onSubmit={(event) => {
              event.preventDefault()
              const name = templateName.trim()
              if (!name)
                return
              sendRef.current({ type: "template", op: "save", name })
              setTemplateOpen(false)
            }}
          >
            <h2 className="text-base font-semibold">配置テンプレートを保存</h2>
            <input
              className="field mt-3 w-full"
              value={templateName}
              placeholder="名前"
              autoFocus
              onChange={(event) => setTemplateName(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Escape") {
                  event.preventDefault()
                  setTemplateOpen(false)
                }
              }}
            />
            <div className="mt-4 flex gap-2">
              <button type="button" className="ghost-button flex-1" onClick={() => setTemplateOpen(false)}>キャンセル</button>
              <button type="submit" className="accent-button flex-1" disabled={templateName.trim().length === 0}>保存</button>
            </div>
          </form>
        </div>
      )}
      {saveOpen && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/40 p-6">
          <form
            className="w-full max-w-md rounded-md border border-[var(--line)] bg-[var(--panel)] p-4"
            onSubmit={(event) => {
              event.preventDefault()
              sendRef.current({ type: "saveSettings", name: saveName, replace: false })
              setSaveOpen(false)
            }}
          >
            <h2 className="text-base font-semibold">設定を保存</h2>
            <input className="field mt-3 w-full" value={saveName} placeholder="設定名" onChange={(event) => setSaveName(event.target.value)} />
            <div className="mt-4 flex gap-2">
              <button type="button" className="ghost-button flex-1" onClick={() => setSaveOpen(false)}>キャンセル</button>
              <button type="submit" className="accent-button flex-1">保存</button>
            </div>
          </form>
        </div>
      )}
      {replaceName && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/40 p-6">
          <div className="w-full max-w-md rounded-md border border-[var(--line)] bg-[var(--panel)] p-4">
            <h2 className="text-base font-semibold">設定を上書きしますか？</h2>
            <p className="mt-2 text-sm">「{replaceName}」は既にあります。いまの設定で置き換えます。</p>
            <div className="mt-4 flex gap-2">
              <button type="button" className="ghost-button flex-1" onClick={() => setReplaceName(null)}>キャンセル</button>
              <button
                type="button"
                className="accent-button flex-1"
                onClick={() => {
                  sendRef.current({ type: "saveSettings", name: replaceName, replace: true })
                  setReplaceName(null)
                }}
              >
                上書きする
              </button>
            </div>
          </div>
        </div>
      )}
      {loadOpen && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/40 p-6">
          <div className="w-full max-w-md rounded-md border border-[var(--line)] bg-[var(--panel)] p-4">
            <h2 className="text-base font-semibold">設定を読み込む</h2>
            {oto && oto.saves.length > 0 ? (
              <div className="mt-3 grid max-h-64 gap-1 overflow-auto">
                {oto.saves.map((item) => (
                  <button
                    key={item.name}
                    type="button"
                    className="ghost-button text-left"
                    onClick={() => {
                      sendRef.current({ type: "loadSettings", name: item.name })
                      setLoadOpen(false)
                    }}
                  >
                    {item.name}　{item.mode}
                  </button>
                ))}
              </div>
            ) : null}
            <button type="button" className="ghost-button mt-4 w-full" onClick={() => setLoadOpen(false)}>閉じる</button>
          </div>
        </div>
      )}
      {reanalyzeOpen && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/40 p-6">
          <div className="w-full max-w-md rounded-md border border-[var(--line)] bg-[var(--panel)] p-4">
            <h2 className="text-base font-semibold">すべてのデータを解析します</h2>
            <p className="mt-2 text-sm">フォルダ内の WAV をすべて解析します。</p>
            <div className="mt-4 flex gap-2">
              <button type="button" className="ghost-button flex-1" onClick={() => setReanalyzeOpen(false)}>いいえ</button>
              <button
                type="button"
                className="accent-button flex-1"
                onClick={() => {
                  sendRef.current({ type: "oto", op: "analyze", force: true })
                  setReanalyzeOpen(false)
                }}
              >
                はい
              </button>
            </div>
          </div>
        </div>
      )}
      {oneOpen && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/40 p-6">
          <div className="w-full max-w-md rounded-md border border-[var(--line)] bg-[var(--panel)] p-4">
            <h2 className="text-base font-semibold">選択した音声だけを解析します</h2>
            <p className="mt-2 text-sm">
              {selectedNames.length > 1
                ? `${selectedNames.length} 件を解析し、いまの結果へ足します。`
                : `${selectedNames[0] ?? fileName} を解析し、いまの結果へ足します。`}
            </p>
            <div className="mt-4 flex gap-2">
              <button type="button" className="ghost-button flex-1" onClick={() => setOneOpen(false)}>いいえ</button>
              <button
                type="button"
                className="accent-button flex-1"
                onClick={() => {
                  sendRef.current({
                    type: "oto",
                    op: "analyzeFile",
                    names: selectedNames,
                  })
                  setOneOpen(false)
                }}
              >
                はい
              </button>
            </div>
          </div>
        </div>
      )}
      {otoAllOpen && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/40 p-6">
          <div className="w-full max-w-md rounded-md border border-[var(--line)] bg-[var(--panel)] p-4">
            <h2 className="text-base font-semibold">すべてのファイルの区間を oto.ini から作ります</h2>
            <p className="mt-2 text-sm">フォルダの oto.ini から区間を作ります。</p>
            <div className="mt-4 flex gap-2">
              <button type="button" className="ghost-button flex-1" onClick={() => setOtoAllOpen(false)}>いいえ</button>
              <button
                type="button"
                className="accent-button flex-1"
                onClick={() => {
                  sendRef.current({ type: "oto", op: "otoSpans" })
                  setOtoAllOpen(false)
                }}
              >
                はい
              </button>
            </div>
          </div>
        </div>
      )}
      {otoOneOpen && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/40 p-6">
          <div className="w-full max-w-md rounded-md border border-[var(--line)] bg-[var(--panel)] p-4">
            <h2 className="text-base font-semibold">選択したファイルの区間を oto.ini から作ります</h2>
            <p className="mt-2 text-sm">
              {selectedNames.length > 1
                ? `${selectedNames.length} 件の区間を oto.ini から作り、いまの結果へ足します。`
                : `${selectedNames[0] ?? fileName} の区間を oto.ini から作り、いまの結果へ足します。`}
            </p>
            <div className="mt-4 flex gap-2">
              <button type="button" className="ghost-button flex-1" onClick={() => setOtoOneOpen(false)}>いいえ</button>
              <button
                type="button"
                className="accent-button flex-1"
                onClick={() => {
                  sendRef.current({
                    type: "oto",
                    op: "otoSpansFile",
                    names: selectedNames,
                  })
                  setOtoOneOpen(false)
                }}
              >
                はい
              </button>
            </div>
          </div>
        </div>
      )}
      {overwriteWav && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/40 p-6">
          <div className="w-full max-w-md rounded-md border border-[var(--line)] bg-[var(--panel)] p-4">
            <h2 className="text-base font-semibold">録音を上書きしますか？</h2>
            <p className="mt-2 text-sm">{overwriteWav} は既にあります。</p>
            <div className="mt-4 flex gap-2">
              <button type="button" className="ghost-button flex-1" onClick={() => setOverwriteWav(null)}>キャンセル</button>
              <button
                type="button"
                className="accent-button flex-1"
                onClick={() => {
                  const line = recIndexRef.current == null ? null : recListRef.current?.lines[recIndexRef.current]
                  setOverwriteWav(null)
                  if (line)
                    sendRecord(line.sing)
                }}
              >
                上書きする
              </button>
            </div>
          </div>
        </div>
      )}
      {settings && (
        <SettingsDialog
          tabs={settingsTabs(
            {
              theme,
              accent: accent ?? defaultAccent(resolved),
              scale,
              lockPanels,
              onTheme: chooseTheme,
              onAccent: chooseAccent,
              onScale: chooseScale,
              onLockPanels: chooseLock,
              onSystemAccent: () => {
                accentCustom.current = false
                setAccent(null)
                sendAppearance(theme, null)
              },
            },
            {
              inputs,
              outputs,
              inputId,
              outputId,
              onInput: (id) => {
                setInputId(id)
                sendRef.current({ type: "setDevices", inputId: id, outputId })
              },
              onOutput: (id) => {
                setOutputId(id)
                sendRef.current({ type: "setDevices", inputId, outputId: id })
              },
            },
            {
              groups: templateGroups(layoutTemplates, presetLists),
              onRename: (group, name, to) => sendCatalog(group, { op: "rename", name, to }),
              onDelete: (group, name) => sendCatalog(group, { op: "delete", name }),
              onMove: (group, name, to) => sendCatalog(group, { op: "move", name, to }),
            },
          )}
          onClose={() => setSettings(false)}
        />
      )}
      {updatePrompt && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/40 p-6">
          <div className="w-full max-w-md rounded-md border border-[var(--line)] bg-[var(--panel)] p-4">
            <h2 className="text-base font-semibold">{updatePrompt.title}</h2>
            <p className="mt-2 whitespace-pre-wrap text-sm">{updatePrompt.body}</p>
            <div className="mt-4 flex gap-2">
              <button type="button" className="ghost-button flex-1" onClick={() => setUpdatePrompt(null)}>閉じる</button>
              {updatePrompt.phase === "prompt" && (
                <button
                  type="button"
                  className="accent-button flex-1"
                  onClick={() => sendRef.current({ type: "update", op: "apply" })}
                >
                  更新する
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

