import { useCallback, useEffect, useRef, useState } from "react"
import { aliasId, aliasPanelMode, aliasStepIndex, aliasWheelIndex, findAlias, markIndexForAlias, shownAliasId } from "./aliasList"
import type { VoiceTree } from "./Explorer"
import type { FileListHandle } from "./FileList"
import { applyFileClick, emptyFilePick, sameName, type FilePick } from "./filePick"
import { activeListPane, firstRecRow, isListPane, type ListPane } from "./listSelect"
import { nextFileIndex } from "./fileStep"
import type { BandHandle, GraphModel, LiveTune } from "./GraphBand"
import { applySnapshot, clearsHistory, describeEdit, emptyHistory, emptySnapshot, frqStep, groupEdits, pushStep, redoHistory, textFieldOwnsUndo, undoHistory, type EditSnapshot, type FrqRadios, type History, type PendingEdit } from "./history"
import { closeDrag, dragOpen, openDrag, type DragGate } from "./dragGate"
import { hostToView } from "./dockHit"
import { connectHost } from "./host"
import { contains, emptyForest, forestContains, forestHasPanes, hideInForest, idsOf, localRoot, moveAcross, noteDragSize, previewOwner, togglePaneIn, withLocalRoot, type LayoutForest, type LayoutNode, type PaneBox } from "./layout"
import { pageWindow } from "./pageWindow"
import type { DockApi } from "./Dock"
import { panelWatch, sameWatch } from "./panelWatch"
import { createLiveBus, type LiveBus } from "./live"
import {
  previewColumnLimit,
  previewRowLimit,
  previewStillCovers,
  requestsPreviewAfter,
  uiScale,
  type BankEvent,
  type DeviceInfo,
  type EffectAudition,
  type EffectsEvent,
  type ExplorerFileKind,
  type FrqSpecEvent,
  type FrqViewEvent,
  type HostEvent,
  type LayoutTemplateItem,
  type NoiseWaveEvent,
  type OtoMark,
  type OtoState,
  type PageCommand,
  type PluginItem,
  type PluginReply,
  type PrefixEvent,
  type PreviewEvent,
  type RecListEvent,
  type StartupPanels,
  type WavConvert,
} from "./protocol"
import type { NoticeTone } from "./notice"
import { createPointerBus } from "./ruler"
import type { GuideFileState } from "./SidePanels"
import type { PhoneSpan } from "./spans"
import { applyHost } from "./applyHost"
import { installSpecPalette, parseSpecPalette, type SpecPaletteId } from "./specTone"
import { EditorView } from "./EditorView"
import { presetListFallback, type KeptPicture } from "./previewKeep"
import { useRecNav } from "./useRecNav"
import { applyChrome, buttonColors, captionPaint, clearChrome, correctAccent, defaultAccent, emptyThemeColors, putChrome, resolveTheme, type ChromeKey, type ThemeChoice, type ThemeColors } from "./theme"
import type { Range } from "./viewport"

function applyPageScale(scale: number) {
  document.documentElement.style.zoom = String(scale)
}

function applyPanelsLocked(locked: boolean) {
  if (locked) document.documentElement.dataset.panelsLocked = "1"
  else delete document.documentElement.dataset.panelsLocked
}

function isTextControl(target: EventTarget | null): target is HTMLInputElement | HTMLTextAreaElement {
  if (target instanceof HTMLTextAreaElement) return true
  if (!(target instanceof HTMLInputElement)) return false
  return !["button", "checkbox", "color", "file", "radio", "range", "reset", "submit"].includes(target.type)
}

function stampActiveText() {
  const target = document.activeElement
  if (!isTextControl(target)) return
  target.dataset.history = target.value
}

export function App() {
  const sendRef = useRef<(command: PageCommand) => void>(() => undefined)
  const rawSend = useRef<(command: PageCommand) => void>(() => undefined)
  const applyRef = useRef<(event: HostEvent) => void>(() => undefined)
  const bands = useRef(new Set<BandHandle>())
  const boxes = useRef<Record<string, PaneBox>>({})
  const heldPane = useRef<string | null>(null)
  const watchSent = useRef<ReturnType<typeof panelWatch> | null>(null)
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
  if (!busRef.current) busRef.current = createLiveBus()
  const bus = busRef.current

  const [connected, setConnected] = useState(false)
  const [theme, setTheme] = useState<ThemeChoice>("system")
  const [scale, setScale] = useState(() => uiScale(Number.parseFloat(document.documentElement.style.zoom)))
  const [lockPanels, setLockPanels] = useState(() => document.documentElement.dataset.panelsLocked === "1")
  const [showWav, setShowWav] = useState(true)
  const [explorerFiles, setExplorerFiles] = useState<ExplorerFileKind[]>(["wav"])
  const [specPalette, setSpecPalette] = useState<SpecPaletteId>("flame")
  const [startupPanels, setStartupPanels] = useState<StartupPanels>("none")
  const [startupTemplate, setStartupTemplate] = useState("")
  const [systemDark, setSystemDark] = useState(() => window.matchMedia("(prefers-color-scheme: dark)").matches)
  const [accent, setAccent] = useState<string | null>(null)
  const [chrome, setChrome] = useState<ThemeColors>(emptyThemeColors)
  const chromeRef = useRef(chrome)
  chromeRef.current = chrome
  const pointerState = useRef<ReturnType<typeof createPointerBus> | null>(null)
  if (!pointerState.current) pointerState.current = createPointerBus()
  const pointerBus = pointerState.current
  const [inputs, setInputs] = useState<DeviceInfo[]>([])
  const [outputs, setOutputs] = useState<DeviceInfo[]>([])
  const [inputId, setInputId] = useState("")
  const [outputId, setOutputId] = useState("")
  const [wavConvert, setWavConvert] = useState<WavConvert>({ mono: true, rate: true, bits: true, dc: false })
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
  const [analyzeAfter, setAnalyzeAfter] = useState(false)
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
  const [sheetPulse, setSheetPulse] = useState(0)
  const [settings, setSettings] = useState(false)
  const [page, setPage] = useState(pageWindow)
  const [forest, setForestState] = useState<LayoutForest>(emptyForest())
  const forestRef = useRef(forest)
  const layout = localRoot(forest, page.id)
  const layoutRef = useRef(layout)
  const applyingView = useRef(false)
  const viewQueued = useRef(0)
  const dockApi = useRef<DockApi | null>(null)
  const dragGate = useRef<DragGate>({ gen: 0, closed: true })
  const dragEnded = useRef(new Map<string, number>())
  const dragging = useRef(false)
  const [dragAway, setDragAway] = useState(false)
  const [incoming, setIncoming] = useState<{ pane: string; x: number; y: number; width: number; height: number } | null>(null)
  const activeListRef = useRef<ListPane | null>(null)
  const autoSelect = useRef<ListPane | null>(null)
  const [oto, setOto] = useState<OtoState | null>(null)
  const [reanalyzeOpen, setReanalyzeOpen] = useState(false)
  const [oneOpen, setOneOpen] = useState(false)
  const [otoAllOpen, setOtoAllOpen] = useState(false)
  const [otoOneOpen, setOtoOneOpen] = useState(false)
  const [status, setStatus] = useState("")
  const [analyzingFile, setAnalyzingFile] = useState("")
  const analyzingRef = useRef("")
  const [waiting, setWaiting] = useState(false)
  const [frqCount, setFrqCount] = useState({ wavs: 0, frqs: 0, busy: false })
  const [packBusy, setPackBusy] = useState(false)
  const [frqView, setFrqView] = useState<FrqViewEvent | null>(null)
  const [frqSpec, setFrqSpec] = useState<FrqSpecEvent | null>(null)
  const [recList, setRecList] = useState<RecListEvent | null>(null)
  const [recIndex, setRecIndex] = useState<number | null>(null)
  const [recFilter, setRecFilter] = useState<"all" | "todo" | "done" | "extra">("all")
  const [overwriteWav, setOverwriteWav] = useState<string | null>(null)
  const [bank, setBank] = useState<BankEvent | null>(null)
  const [prefixMap, setPrefixMap] = useState<PrefixEvent | null>(null)
  const [effects, setEffects] = useState<EffectsEvent | null>(null)
  const [effectAudition, setEffectAudition] = useState<EffectAudition>({ which: "", file: "", playing: false })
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
  const [keptFiles, setKeptFiles] = useState<{ lists: { path: string; label: string }[]; guides: { path: string; label: string }[] }>({ lists: [], guides: [] })
  const [savedThemes, setSavedThemes] = useState<{ path: string; label: string }[]>([
    { path: "light", label: "ライト" },
    { path: "dark", label: "ダーク" },
  ])
  const [themePick, setThemePick] = useState("")
  const [templateOpen, setTemplateOpen] = useState(false)
  const [templateName, setTemplateName] = useState("")
  const [plugins, setPlugins] = useState<PluginItem[]>([])
  const pluginPorts = useRef(new Map<string, (reply: PluginReply) => void>())
  const bindPlugin = useCallback((id: string, send: ((reply: PluginReply) => void) | null) => {
    if (send) pluginPorts.current.set(id, send)
    else pluginPorts.current.delete(id)
  }, [])
  const [updatePrompt, setUpdatePrompt] = useState<{ phase: string; title: string; body: string } | null>(null)
  const [pluginPrompt, setPluginPrompt] = useState<{ phase: "replace" | "failed" | "clear"; title: string; body: string } | null>(null)
  const [about, setAbout] = useState<{ version: string; engine: string } | null>(null)
  const [frqMode, setFrqMode] = useState<FrqRadios["mode"]>("all")
  const [frqPreutter, setFrqPreutter] = useState<FrqRadios["preutter"]>("keep")
  const [frqCalibrate, setFrqCalibrate] = useState(true)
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
      appearance: { theme, accent: null, scale, lockPanels, startupPanels, startupTemplate, showWav, explorerFiles, specPalette, colors: emptyThemeColors() },
      monitor,
      rec: { note, semitones, speed, volume, countBeats, countBeatsAfter, bpm, moras, moraBeats, advance, useGuide, analyzeAfter, recStartAfter, recEndBefore },
    }
  }
  const resolved = resolveTheme(theme, systemDark)
  const accentPaint = buttonColors(correctAccent(accent ?? defaultAccent(resolved), resolved), resolved)
  const paint = captionPaint(resolved, chrome)
  document.documentElement.dataset.theme = resolved
  applyChrome(resolved, chrome)
  document.documentElement.style.setProperty("--accent", accentPaint.fill)
  document.documentElement.style.setProperty("--on-accent", accentPaint.ink)
  pictureRef.current = picture
  otoRef.current = oto
  fileNameRef.current = fileName
  folderRef.current = folder
  voiceRef.current = voice
  namesRef.current = names
  layoutRef.current = layout
  forestRef.current = forest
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
    connection.send({ type: "hello", window: pageWindow().id })
    return () => {
      window.clearTimeout(previewTimer.current)
      connection.close()
    }
  }, [])

  useEffect(() => {
    const focus = (event: FocusEvent) => {
      const target = event.target
      if (!isTextControl(target) || target.dataset.history != null) return
      target.dataset.history = target.value
    }
    const markList = (event: Event) => {
      const target = event.target
      if (!(target instanceof Element)) return
      const pane = target.closest("[data-pane]")?.getAttribute("data-pane")
      if (pane && isListPane(pane)) activeListRef.current = pane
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
    sendRef.current({ type: "caption", theme: resolved, bg: paint.bg, panel: paint.panel, text: paint.text, muted: paint.muted, line: paint.line, hover: paint.hover, pressed: paint.pressed })
  }, [resolved, paint.bg, paint.panel, paint.text, paint.muted, paint.line, paint.hover, paint.pressed])

  useEffect(() => {
    const blockZoom = (event: WheelEvent) => {
      if (event.ctrlKey) event.preventDefault()
    }
    window.addEventListener("wheel", blockZoom, { capture: true, passive: false })
    return () => window.removeEventListener("wheel", blockZoom, { capture: true })
  }, [])

  useEffect(() => {
    const keys = (event: KeyboardEvent) => {
      if (event.ctrlKey && !event.altKey && !event.shiftKey && (event.key.toLowerCase() === "z" || event.key.toLowerCase() === "y")) {
        const target = event.target
        const text = isTextControl(target)
        if (textFieldOwnsUndo(text, text ? target.value : "", text ? (target.dataset.history ?? null) : null)) return
        event.preventDefault()
        replayRef.current(event.key.toLowerCase() === "z" ? "undo" : "redo")
        return
      }
      if (page.role === "main" && event.ctrlKey && event.key.toLowerCase() === "o") {
        event.preventDefault()
        sendRef.current({ type: "openFolder" })
      }
      if (event.ctrlKey && event.key.toLowerCase() === "s") {
        event.preventDefault()
        if (oto?.analyzed && !oto.busy) sendRef.current({ type: "oto", op: "write" })
      }
      if (event.key === "Escape" && focusRef.current >= 0) {
        const target = event.target
        if (target instanceof HTMLElement && target.closest("input, textarea, select")) return
        pendingFocus.current = null
        liveRef.current = null
        draftRef.current = null
        setFocus(-1)
      }
    }
    window.addEventListener("keydown", keys)
    return () => window.removeEventListener("keydown", keys)
  }, [oto, page.role])

  useEffect(() => {
    const next = panelWatch(layout, heldPane.current)
    const prev = watchSent.current
    if (prev && sameWatch(prev, next)) return
    watchSent.current = next
    sendRef.current({ type: "watchMic", on: next.mic })
    sendRef.current({ type: "watchPanels", frq: next.frq, oto: next.oto })
  }, [layout])

  useEffect(() => {
    if (!fileName || missingRef.current || stepTarget.current != null) return
    const frame = window.requestAnimationFrame(() => sendPreview(rangeRef.current))
    return () => window.cancelAnimationFrame(frame)
  }, [fileName])

  useEffect(() => {
    if (suppressRec.current) {
      suppressRec.current = false
      return
    }
    if (!recTouched.current) return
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
        analyzeAfter,
        recStartAfter,
        recEndBefore,
      })
    }, 300)
    return () => window.clearTimeout(timer)
  }, [advance, analyzeAfter, bpm, countBeats, countBeatsAfter, moraBeats, moras, note, recEndBefore, recStartAfter, semitones, speed, useGuide, volume])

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
    for (const band of bands.current) band.redraw()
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
    queueView()
  }

  function sendPreview(range: Range) {
    if (previewOwner(forestRef.current) !== page.id) return
    if (!fileNameRef.current || missingRef.current) return
    const spec = [...bands.current].find((band) => band.kind === "spec")
    const measured = spec?.pixelSize() ?? { columns: 800, rows: 256 }
    const columns = Math.min(previewColumnLimit, Math.max(32, measured.columns))
    const kept = pictureCache.current.get(fileNameRef.current)
    if (kept && previewStillCovers(kept.picture, kept.columns, range, columns)) return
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
    queueView()
    if (!requestsPreviewAfter(commit ? "pan" : "zoom")) return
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
    if (pictureRef.current == null && noteRef.current === "読み込み中") return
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
    if (!held) return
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

  function queueView() {
    if (applyingView.current) return
    window.clearTimeout(viewQueued.current)
    viewQueued.current = window.setTimeout(() => {
      if (applyingView.current) return
      const pickNow = pickRef.current
      const rangeNow = rangeRef.current
      sendRef.current({ type: "view", selected: pickNow.selected, active: pickNow.active, anchor: pickNow.anchor, focus: focusRef.current, pinnedAlias: pinnedAliasRef.current, t0: rangeNow.t0, t1: rangeNow.t1 })
    }, 0)
  }

  function setLayout(next: LayoutNode | null | ((current: LayoutNode | null) => LayoutNode | null)) {
    setForestState((current) => {
      const prev = localRoot(current, page.id)
      const resolved = typeof next === "function" ? next(prev) : next
      return withLocalRoot(current, page.id, resolved)
    })
  }

  function commitPick(next: FilePick) {
    pickRef.current = next
    setPick(next)
    queueView()
  }

  function armFile(name: string) {
    if (fileArmed.current !== "" && sameName(fileArmed.current, name)) return fileToken.current
    fileArmed.current = name
    fileToken.current += 1
    return fileToken.current
  }

  function acceptFileEcho(file: number | undefined) {
    const echoed = file ?? 0
    if (echoed < fileToken.current) return false
    if (echoed > fileToken.current) fileToken.current = echoed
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
    } else if (wheeling.current) restoreWheelHold()
    sendRef.current({ type: "selectFile", name, file })
  }

  function focusFile(name: string) {
    const listed = namesRef.current.some((item) => sameName(item, name))
    commitPick(listed ? { selected: [name], active: name, anchor: name } : { selected: [], active: name, anchor: name })
    chooseFile(name)
  }

  function pinAlias(id: string) {
    pinnedAliasRef.current = id
    setPinnedAlias(id)
    queueView()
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
    if (changed) chooseFile(next.active)
    else {
      fileListRef.current?.release()
      aliasListRef.current?.release()
    }
  }

  function selectAllFiles() {
    const list = namesRef.current
    if (list.length === 0) return
    const active = list.find((name) => sameName(name, pickRef.current.active)) ?? ""
    const anchor = list.find((name) => sameName(name, pickRef.current.anchor)) ?? active
    commitPick({ selected: [...list], active: active || list[0] || "", anchor: anchor || list[0] || "" })
    if (!active && list[0]) chooseFile(list[0])
    else {
      fileListRef.current?.release()
      aliasListRef.current?.release()
    }
  }

  function applyAlias(row: OtoMark) {
    pendingFocus.current = { file: row.file, index: row.index, alias: row.alias, autoAlias: row.autoAlias, mode: row.mode }
    const mode = aliasPanelMode(row.mode)
    const modeChanged = mode != null && mode !== otoRef.current?.mode
    if (modeChanged) sendRef.current({ type: "oto", op: "mode", mode })
    if (!sameName(row.file, fileNameRef.current) || modeChanged) return
    setFocus(markIndexForAlias(row, marksRef.current, otoRef.current?.mode))
  }

  function clickAlias(id: string, shift: boolean, ctrl: boolean) {
    const row = findAlias(otoRef.current?.rows ?? [], id)
    if (!row) return
    clickFile(row.file, shift, ctrl)
    pinAlias(id)
    aliasListRef.current?.highlight(id)
    if (!sameName(pickRef.current.active, row.file)) return
    applyAlias(row)
  }

  function stepGraph(direction: number) {
    if (contains(layout, "aliasList")) stepAlias(direction)
    else stepFile(direction)
  }

  function stepAlias(direction: number) {
    const rows = otoRef.current?.rows ?? []
    if (rows.length === 0 || direction === 0) return
    const index = aliasWheelIndex(rows, fileNameRef.current, focusRef.current, otoRef.current?.mode, pinnedAliasRef.current, aliasStepTarget.current)
    const next = nextFileIndex(index, rows.length, direction)
    if (next < 0 || next === index) return
    const row = rows[next]
    if (!row) return
    aliasStepTarget.current = next
    stepTarget.current = null
    armFile(row.file)
    const pickNow = pickRef.current
    const pickSame = sameName(pickNow.active, row.file) && pickNow.selected.length === 1 && sameName(pickNow.selected[0] ?? "", row.file)
    if (!pickSame) commitPick({ selected: [row.file], active: row.file, anchor: row.file })
    fileListRef.current?.highlight(row.file)
    aliasListRef.current?.highlight(aliasId(row))
    if (!sameName(row.file, fileNameRef.current)) showWheelLoading()
    window.clearTimeout(fileStepTimer.current)
    fileStepTimer.current = window.setTimeout(() => {
      const landed = aliasStepTarget.current
      const rowsNow = otoRef.current?.rows ?? []
      const chosen = landed == null ? null : (rowsNow[landed] ?? null)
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
      if (synced) aliasStepTarget.current = null
      if (!sameName(chosen.file, fileNameRef.current)) focusFile(chosen.file)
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
    if (list.length === 0 || direction === 0) return
    const shown = stepTarget.current == null ? fileNameRef.current : (list[stepTarget.current] ?? "")
    const index = list.findIndex((name) => sameName(name, shown))
    const next = nextFileIndex(stepTarget.current ?? index, list.length, direction)
    if (next < 0 || next === (stepTarget.current ?? index)) return
    const name = list[next]
    if (!name) return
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
      const chosen = landed == null ? "" : (namesRef.current[landed] ?? "")
      wheeling.current = false
      if (chosen && !sameName(chosen, fileNameRef.current)) focusFile(chosen)
      else {
        stepTarget.current = null
        fileListRef.current?.release()
        aliasListRef.current?.release()
        restoreWheelHold()
      }
    }, 200)
  }

  function fillEmptyPick(wait: boolean) {
    if (pickRef.current.selected.length > 0) return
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
    if (name) focusFile(name)
  }

  function commitLayout(next: LayoutNode | null, keep = keepRatios.current) {
    layoutTouched.current = true
    keepRatios.current = keep
    const updated = withLocalRoot(forestRef.current, page.id, next)
    forestRef.current = updated
    setForestState(updated)
    sendRef.current({ type: "layout", root: next, keepRatios: keep, window: page.id })
  }

  function commitForest(next: LayoutForest, keep = keepRatios.current) {
    layoutTouched.current = true
    keepRatios.current = keep
    forestRef.current = next
    setForestState(next)
    sendRef.current({ type: "layout", root: next.root, windows: next.windows, keepRatios: keep, forest: true, window: page.id })
  }

  function sendCatalog(group: string, command: { op: "rename"; name: string; to: string } | { op: "delete"; name: string } | { op: "move"; name: string; to: "up" | "down" }) {
    if (group === "layout") {
      if (command.op === "rename") sendRef.current({ type: "template", op: "rename", name: command.name, to: command.to })
      else if (command.op === "move") sendRef.current({ type: "template", op: "move", name: command.name, to: command.to })
      else sendRef.current({ type: "template", op: "delete", name: command.name })
      return
    }
    if (group === "recLists" || group === "guides") {
      if (command.op === "move") sendRef.current({ type: "recentFile", group, op: "move", path: command.name, to: command.to })
      else if (command.op === "delete") sendRef.current({ type: "recentFile", group, op: "delete", path: command.name })
      return
    }
    if (group !== "oto" && group !== "cvvc" && group !== "effects") return
    if (command.op === "rename") sendRef.current({ type: "presetList", group, op: "rename", name: command.name, to: command.to })
    else if (command.op === "move") sendRef.current({ type: "presetList", group, op: "move", name: command.name, to: command.to })
    else sendRef.current({ type: "presetList", group, op: "delete", name: command.name })
  }

  function applyTemplate(name: string) {
    acceptLayout.current = true
    sendRef.current({ type: "template", op: "apply", name })
  }

  function saveTemplate() {
    setTemplateName("")
    setTemplateOpen(true)
  }

  function sendAppearance(nextTheme: ThemeChoice, nextAccent: string | null, nextScale = scale, nextLock = lockPanels, nextStartup = startupPanels, nextTemplate = startupTemplate, nextShowWav = showWav, nextFiles = explorerFiles, nextSpec = specPalette, nextColors = chrome) {
    sendRef.current({ type: "appearance", theme: nextTheme, accent: nextAccent, scale: nextScale, lockPanels: nextLock, startupPanels: nextStartup, startupTemplate: nextTemplate, showWav: nextShowWav, explorerFiles: nextFiles, specPalette: nextSpec, colors: nextColors })
  }

  function chooseChrome(key: ChromeKey, hex: string) {
    const next = putChrome(chromeRef.current, resolved, key, hex)
    chromeRef.current = next
    setChrome(next)
    sendAppearance(theme, accentCustom.current ? accent : null, scale, lockPanels, startupPanels, startupTemplate, showWav, explorerFiles, specPalette, next)
  }

  function resetChrome(key: ChromeKey) {
    const next = clearChrome(chromeRef.current, resolved, key)
    chromeRef.current = next
    setChrome(next)
    sendAppearance(theme, accentCustom.current ? accent : null, scale, lockPanels, startupPanels, startupTemplate, showWav, explorerFiles, specPalette, next)
  }

  function resetColors() {
    const next = clearChrome(chromeRef.current, resolved)
    chromeRef.current = next
    setChrome(next)
    sendAppearance(theme, accentCustom.current ? accent : null, scale, lockPanels, startupPanels, startupTemplate, showWav, explorerFiles, specPalette, next)
  }

  function chooseStartup(mode: StartupPanels, template = startupTemplate) {
    const nextTemplate = mode === "template" && template.length === 0 ? (templates?.[0]?.name ?? "") : template
    setStartupPanels(mode)
    setStartupTemplate(nextTemplate)
    sendAppearance(theme, accentCustom.current ? accent : null, scale, lockPanels, mode, nextTemplate)
  }

  function chooseTheme(choice: ThemeChoice) {
    setTheme(choice)
    setThemePick((current) => (current !== "light" && current !== "dark" && current !== "" ? current : choice === "system" ? "" : choice))
    sendAppearance(choice, accentCustom.current ? accent : null)
  }

  function chooseAccent(value: string) {
    accentCustom.current = true
    setAccent(value)
    sendAppearance(theme, value)
  }

  function applyTheme(nextAccent: string | null, nextColors: ThemeColors) {
    accentCustom.current = nextAccent != null
    setAccent(nextAccent)
    chromeRef.current = nextColors
    setChrome(nextColors)
    sendAppearance(theme, nextAccent, scale, lockPanels, startupPanels, startupTemplate, showWav, explorerFiles, specPalette, nextColors)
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

  function chooseShowWav(value: boolean) {
    setShowWav(value)
    sendAppearance(theme, accentCustom.current ? accent : null, scale, lockPanels, startupPanels, startupTemplate, value)
  }

  function chooseExplorerFiles(next: ExplorerFileKind[]) {
    setExplorerFiles(next)
    sendAppearance(theme, accentCustom.current ? accent : null, scale, lockPanels, startupPanels, startupTemplate, showWav, next)
  }

  function chooseSpecPalette(value: string) {
    const next = parseSpecPalette(value)
    setSpecPalette(next)
    sendAppearance(theme, accentCustom.current ? accent : null, scale, lockPanels, startupPanels, startupTemplate, showWav, explorerFiles, next)
  }

  function togglePane(id: string) {
    const current = forestRef.current
    const next = togglePaneIn(current, page.id, id, boxes.current)
    if (forestContains(current, id)) commitForest(next)
    else commitLayout(localRoot(next, page.id))
  }

  function onPage(id: string) {
    setPage(id === "main" ? { role: "main", id: "main" } : { role: "sub", id })
  }

  function viewPoint(x: number, y: number) {
    const zoom = Number.parseFloat(document.documentElement.style.zoom) || 1
    return hostToView(x, y, window.devicePixelRatio || 1, zoom)
  }

  function hideOpenPane(id: string) {
    commitForest(hideInForest(forestRef.current, id))
  }

  function onDragStart(pane: string, size: PaneBox) {
    dragGate.current = openDrag(dragGate.current)
    dragging.current = true
    sendRef.current({ type: "paneDrag", op: "start", pane, width: size.width, height: size.height, gen: dragGate.current.gen, window: page.id })
  }

  function dragEndedAt(from: string) {
    return dragEnded.current.get(from) ?? 0
  }

  function onPaneHover(event: { window: string; x: number; y: number; pane: string; width: number; height: number; from: string; gen: number }) {
    if (event.gen > 0 && event.gen <= dragEndedAt(event.from)) return
    const at = viewPoint(event.x, event.y)
    if (event.from === page.id && dragging.current && dragOpen(dragGate.current, event.gen)) {
      const overHere = event.window === page.id
      setDragAway(!overHere && event.window !== "")
      setIncoming(null)
      if (overHere) dockApi.current?.follow(at.x, at.y)
      return
    }
    if (event.window === page.id && event.from !== page.id) {
      setDragAway(false)
      dockApi.current?.hoverForeign(event.pane, at.x, at.y, event.width, event.height)
      return
    }
    setIncoming(null)
    dockApi.current?.endForeign()
  }

  function onPaneDrop(event: { window: string; x: number; y: number; pane: string; width: number; height: number; from: string; gen: number }) {
    setIncoming(null)
    dockApi.current?.endForeign()
    const stale = event.gen > 0 && event.gen <= dragEndedAt(event.from)
    if (event.gen > 0) dragEnded.current.set(event.from, event.gen)
    if (stale) return
    const reply = (op: "cancel" | "placed") => sendRef.current({ type: "paneDrag", op, gen: event.gen, window: page.id })
    if (event.window !== page.id || event.from === page.id) {
      reply("cancel")
      return
    }
    const at = viewPoint(event.x, event.y)
    const aim = dockApi.current?.aimForeign(event.pane, at.x, at.y)
    const span = dockApi.current?.span() ?? undefined
    if (!aim || (!aim.fill && (aim.edge == null || aim.targetIds.length === 0))) {
      reply("cancel")
      return
    }
    if (span) noteDragSize(event.pane, { width: event.width, height: event.height }, span)
    const next = moveAcross(forestRef.current, event.from, page.id, event.pane, aim.targetIds, aim.edge, span, { width: event.width, height: event.height }, aim.fill)
    if (!next) {
      reply("cancel")
      return
    }
    commitForest(next)
    reply("placed")
  }

  function onPaneSignal(event: { op: "cancel" | "done" | "drop" | "release"; x?: number; y?: number; gen: number; from: string }) {
    if (event.op === "release") {
      if (event.from === page.id && dragOpen(dragGate.current, event.gen)) dockApi.current?.release()
      return
    }
    if (event.from && event.gen > 0 && event.gen <= dragEndedAt(event.from)) return
    const mine = event.from === page.id && dragOpen(dragGate.current, event.gen)
    if (event.from && event.gen > 0) dragEnded.current.set(event.from, event.gen)
    if (event.gen > 0) dragGate.current = closeDrag(dragGate.current, event.gen)
    setDragAway(false)
    setIncoming(null)
    dockApi.current?.endForeign()
    if (!mine) {
      if (dragging.current && dragGate.current.closed) dragging.current = false
      return
    }
    dragging.current = false
    if (event.op === "drop") {
      const at = viewPoint(event.x ?? 0, event.y ?? 0)
      dockApi.current?.finishAt(at.x, at.y)
    } else dockApi.current?.end(event.op === "cancel")
  }

  function touchRec<T>(apply: (value: T) => void) {
    return (value: T) => {
      recTouched.current = true
      apply(value)
    }
  }

  function chooseRec(index: number | null, wav: string) {
    setRecIndex(index)
    if (wav) focusFile(wav)
  }

  function syncRecIndex(wav: string) {
    const lines = recListRef.current?.lines ?? []
    const index = lines.findIndex((line) => sameName(line.wav, wav))
    setRecIndex(index >= 0 ? index : null)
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

  function startRecord(stop: boolean) {
    if (stop) {
      recordNameRef.current = null
      sendRef.current({ type: "recordStop" })
      return
    }
    const line = recIndexRef.current == null ? null : (recListRef.current?.lines[recIndexRef.current] ?? null)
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
    if (!step) return
    historyRef.current = pushStep(historyRef.current, step)
    rememberFlags()
    stampActiveText()
  }

  function queueBatch() {
    if (batchQueued.current) return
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
    if (command.type === "guideFile") guidePick.current = command.pick === true
    if (command.type === "recList") recPick.current = command.op === "pick"
    const snap = snapRef.current ?? emptySnapshot()
    if (replaying.current) snapRef.current = applySnapshot(snap, command)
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
    if (commands.some((command) => command.type === "effects") && snap.effects) setEffects(snap.effects)
    if (commands.some((command) => command.type === "bank") && snap.bank) setBank((current) => (current ? { ...current, ...snap.bank, type: "bank" } : current))
    if (commands.some((command) => command.type === "prefix" || command.type === "prefixColor")) setPrefixMap((current) => ({ type: "prefix", missing: current?.missing === true, colors: snap.prefix.map((color) => ({ name: color.name, rows: color.rows.map((row) => ({ ...row })) })) }))
    if (commands.some((command) => command.type === "appearance")) {
      const next = snap.appearance
      setTheme(next.theme)
      setScale(next.scale)
      applyPageScale(next.scale)
      setLockPanels(next.lockPanels)
      applyPanelsLocked(next.lockPanels)
      setShowWav(next.showWav)
      setExplorerFiles(next.explorerFiles)
      setSpecPalette(next.specPalette)
      setStartupPanels(next.startupPanels)
      setStartupTemplate(next.startupTemplate)
      accentCustom.current = next.accent != null
      setAccent(next.accent)
      chromeRef.current = next.colors
      setChrome(next.colors)
    }
    if (commands.some((command) => command.type === "setDevices")) {
      setInputId(snap.devices.inputId)
      setOutputId(snap.devices.outputId)
    }
    if (commands.some((command) => command.type === "wavConvert")) setWavConvert(snap.wav)
    if (commands.some((command) => command.type === "monitor")) setMonitor(snap.monitor)
    if (commands.some((command) => command.type === "recSettings")) {
      const rec = snap.rec
      const changed =
        note !== rec.note ||
        semitones !== rec.semitones ||
        speed !== rec.speed ||
        volume !== rec.volume ||
        countBeats !== rec.countBeats ||
        countBeatsAfter !== rec.countBeatsAfter ||
        bpm !== rec.bpm ||
        moras !== rec.moras ||
        moraBeats !== rec.moraBeats ||
        advance !== rec.advance ||
        useGuide !== rec.useGuide ||
        analyzeAfter !== rec.analyzeAfter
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
        setAnalyzeAfter(rec.analyzeAfter)
      }
    }
    if (commands.some((command) => command.type === "guideFile")) setGuideFile((current) => ({ ...current, manual: snap.guide.manual, path: snap.guide.path }))
    if (commands.some((command) => command.type === "recList")) setRecList((current) => (current ? { ...current, path: snap.recListPath } : current))
  }

  function replay(direction: "undo" | "redo") {
    if (batchQueued.current) flushBatch()
    const result = direction === "undo" ? undoHistory(historyRef.current) : redoHistory(historyRef.current)
    if (!result) return
    historyRef.current = result.history
    rememberFlags()
    const commands = direction === "undo" ? result.step.undo : result.step.redo
    const radios = direction === "undo" ? result.step.undoFrq : result.step.redoFrq
    replaying.current = true
    for (const command of commands) track(command)
    replaying.current = false
    if (radios) {
      setFrqMode(radios.mode)
      setFrqPreutter(radios.preutter)
      setFrqCalibrate(radios.calibrate)
    }
    publishEdit(commands)
    window.requestAnimationFrame(stampActiveText)
  }

  function changeFrq(next: FrqRadios) {
    const step = frqStep({ mode: frqMode, preutter: frqPreutter, calibrate: frqCalibrate }, next, Date.now())
    if (!step) return
    setFrqMode(next.mode)
    setFrqPreutter(next.preutter)
    setFrqCalibrate(next.calibrate)
    if (batchQueued.current) flushBatch()
    historyRef.current = pushStep(historyRef.current, step)
    rememberFlags()
  }

  sendRef.current = track
  replayRef.current = replay

  const { nextShown, moveRec, moveMissing, advanceAfterSave } = useRecNav({
    recListRef,
    recFilterRef,
    recIndexRef,
    recordNameRef,
    advanceRef,
    chooseRec,
  })
  applyRef.current = (event) =>
    applyHost(event, {
      setInputs,
      setOutputs,
      setWavConvert,
      fileNameRef,
      missingRef,
      setCreateOpen,
      setCreating,
      folderRef,
      voiceRef,
      pendingTreeFile,
      pictureCache,
      otoGenRef,
      otoRowGenRef,
      fileArmed,
      fileToken,
      batchRef,
      historyRef,
      guidePick,
      recPick,
      setCanUndo,
      setCanRedo,
      snapRef,
      setPrefixMap,
      otoRef,
      setOto,
      setFolder,
      setVoice,
      setTree,
      setNames,
      namesRef,
      commitPick: (next) => {
        const echoing = applyingView.current
        applyingView.current = true
        commitPick(next)
        applyingView.current = echoing
      },
      pickRef,
      fileStepTimer,
      wheeling,
      restoreWheelHold,
      stepTarget,
      aliasStepTarget,
      fileListRef,
      aliasListRef,
      chooseFile,
      setFileName,
      setPicture,
      pictureRef,
      rangeRef,
      noteRef,
      pendingFocus,
      focusRef,
      setFocusIndex,
      liveRef,
      draftRef,
      modelRef,
      viewModel,
      redraw,
      autoSelect,
      fillEmptyPick,
      acceptFileEcho,
      marksRef,
      showFilePending,
      pictureName,
      loadingFile,
      previewTimer,
      syncRecIndex,
      previewAsk,
      bus,
      setGuidePlaying,
      setGuideFile,
      setTakePlay,
      setTakeWave,
      setNoiseWave,
      setRecentFolders,
      existingPlaceRef,
      setExistingPlace,
      setExistingName,
      setRecordPlace,
      setCreateError,
      setTemplates,
      setPresetLists,
      setKeptFiles,
      setSavedThemes,
      setThemePick,
      setTheme,
      setScale,
      applyPageScale,
      setLockPanels,
      setShowWav,
      setExplorerFiles,
      setSpecPalette,
      applyPanelsLocked,
      setStartupPanels,
      setStartupTemplate,
      accentCustom,
      setAccent,
      setChrome,
      applyTheme,
      setUpdatePrompt,
      setPluginPrompt,
      setAbout,
      advanceAfterSave,
      createOpenRef,
      setNotice,
      bumpSheet: () => setSheetPulse((value) => value + 1),
      setStatus,
      analyzingRef,
      setAnalyzingFile,
      setWaiting,
      setGuideSession,
      recListRef,
      chooseRec,
      spansRef,
      clickAlias,
      focusFile,
      bands,
      setFrqCount,
      setPackBusy,
      setFrqView,
      setFrqSpec,
      setRecList,
      recFilterRef,
      setRecIndex,
      setBank,
      setEffects,
      setEffectAudition,
      recTouched,
      setNote,
      setSemitones,
      setSpeed,
      setVolume,
      setCountBeats,
      setCountBeatsAfter,
      setBpm,
      setMoras,
      setMoraBeats,
      setRecStartAfter,
      setRecEndBefore,
      setAdvance,
      setUseGuide,
      setAnalyzeAfter,
      acceptLayout,
      layoutTouched,
      keepRatios,
      setForest: (next) => {
        forestRef.current = next
        setForestState(next)
      },
      forestRef,
      applyingView,
      pinAlias,
      setFocus,
      schedulePreview,
      ownsPreview: () => previewOwner(forestRef.current) === page.id,
      onPage,
      onPaneHover,
      onPaneDrop,
      onPaneSignal,
      setPlugins,
      pluginPorts,
    })

  const recLine = recIndex == null ? null : (recList?.lines[recIndex] ?? null)
  const selectedNames = names.filter((name) => pick.selected.some((item) => sameName(item, name)))
  const aliasRows = oto?.rows ?? []
  const aliasCurrent = shownAliasId(aliasRows, pick.active, focusIndex, oto?.mode, pinnedAlias, aliasStepTarget.current)
  const takeName = useRef("")
  useEffect(() => {
    if (takeName.current && !sameName(takeName.current, fileName)) sendRef.current({ type: "take", op: "stop" })
    takeName.current = fileName
    if (!fileName || missingRef.current) {
      setTakeWave(null)
      return
    }
    sendRef.current({ type: "take", op: "wave", name: fileName })
  }, [fileName, names])
  const recNext = recLine && recIndex != null ? (recList?.lines[nextShown(recIndex)]?.sing ?? "") : ""
  const recOutside = !recLine && (recList?.outside.some((name) => sameName(name, fileName)) ?? false) ? fileName : ""
  installSpecPalette(specPalette)
  const appearance = `${resolved}-${accentPaint.fill}-${paint.bg}-${paint.text}-${scale}-${specPalette}`
  const layoutTemplates = templates ?? [
    { name: "録音", builtIn: true },
    { name: "原音設定の推定", builtIn: true },
    { name: "原音設定", builtIn: true },
    { name: "frq修正", builtIn: true },
    { name: "詳細設定と出力", builtIn: true },
  ]

  return (
    <EditorView
      layout={layout}
      menu={page.role === "main" ? "full" : "view"}
      paneOpen={(id) => forestContains(forest, id)}
      hasPanes={forestHasPanes(forest)}
      onOpenSub={() => sendRef.current({ type: "openSub" })}
      onClosePanes={() => {
        if (!forestHasPanes(forestRef.current)) return
        commitForest({ root: null, windows: forestRef.current.windows.map((item) => ({ id: item.id, root: null })) })
      }}
      dockApi={dockApi}
      hostDrag={connected}
      dragAway={dragAway}
      incoming={incoming}
      onDragStart={onDragStart}
      onHide={hideOpenPane}
      folder={folder}
      oto={oto}
      sendRef={sendRef}
      canUndo={canUndo}
      canRedo={canRedo}
      replay={replay}
      setSettings={setSettings}
      togglePane={togglePane}
      layoutTemplates={layoutTemplates}
      applyTemplate={applyTemplate}
      saveTemplate={saveTemplate}
      plugins={plugins}
      voice={voice}
      tree={tree}
      pick={pick}
      openExplorerFile={openExplorerFile}
      fileListRef={fileListRef}
      names={names}
      clickFile={clickFile}
      selectAllFiles={selectAllFiles}
      aliasListRef={aliasListRef}
      aliasRows={aliasRows}
      aliasCurrent={aliasCurrent}
      clickAlias={clickAlias}
      modelRef={modelRef}
      appearance={appearance}
      pointerBus={pointerBus}
      register={register}
      onRange={onRange}
      stepGraph={stepGraph}
      marksRef={marksRef}
      fileNameRef={fileNameRef}
      liveRef={liveRef}
      viewModel={viewModel}
      redraw={redraw}
      setFocus={setFocus}
      draftRef={draftRef}
      spansRef={spansRef}
      bus={bus}
      waiting={waiting}
      guideSession={guideSession}
      advance={advance}
      touchRec={touchRec}
      setAdvance={setAdvance}
      useGuide={useGuide}
      setUseGuide={setUseGuide}
      analyzeAfter={analyzeAfter}
      setAnalyzeAfter={setAnalyzeAfter}
      moveRec={moveRec}
      moveMissing={moveMissing}
      startRecord={startRecord}
      recLine={recLine}
      monitor={monitor}
      setMonitor={setMonitor}
      guideFile={guideFile}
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
      guidePlaying={guidePlaying}
      setNote={setNote}
      setSemitones={setSemitones}
      setSpeed={setSpeed}
      setVolume={setVolume}
      setCountBeats={setCountBeats}
      setCountBeatsAfter={setCountBeatsAfter}
      setBpm={setBpm}
      setMoras={setMoras}
      setMoraBeats={setMoraBeats}
      setRecStartAfter={setRecStartAfter}
      setRecEndBefore={setRecEndBefore}
      recList={recList}
      recFilter={recFilter}
      recIndex={recIndex}
      setRecFilter={setRecFilter}
      chooseRec={chooseRec}
      fileName={fileName}
      recNext={recNext}
      recOutside={recOutside}
      frqCount={frqCount}
      packBusy={packBusy}
      selectedNames={selectedNames}
      frqMode={frqMode}
      frqPreutter={frqPreutter}
      frqCalibrate={frqCalibrate}
      changeFrq={changeFrq}
      frqView={frqView}
      frqSpec={frqSpec}
      takeWave={takeWave}
      takePlay={takePlay}
      effects={effects}
      effectAudition={effectAudition}
      noiseWave={noiseWave}
      bank={bank}
      prefixMap={prefixMap}
      setReanalyzeOpen={setReanalyzeOpen}
      setOneOpen={setOneOpen}
      setOtoAllOpen={setOtoAllOpen}
      setOtoOneOpen={setOtoOneOpen}
      resolved={resolved}
      accentPaint={accentPaint}
      scale={scale}
      bindPlugin={bindPlugin}
      lockPanels={lockPanels}
      showWav={showWav}
      explorerFiles={explorerFiles}
      chooseExplorerFiles={chooseExplorerFiles}
      specPalette={specPalette}
      chooseSpecPalette={chooseSpecPalette}
      startupPanels={startupPanels}
      startupTemplate={startupTemplate}
      chooseStartup={chooseStartup}
      boxes={boxes}
      heldPane={heldPane}
      commitLayout={commitLayout}
      setLayout={setLayout}
      bands={bands}
      sendPreview={sendPreview}
      rangeRef={rangeRef}
      connected={connected}
      setCreateMode={setCreateMode}
      setRecordName={setRecordName}
      setRecordPlace={setRecordPlace}
      setExistingName={setExistingName}
      setExistingPlace={setExistingPlace}
      setCreateError={setCreateError}
      createError={createError}
      setAccent={setAccent}
      setCreating={setCreating}
      setCreateOpen={setCreateOpen}
      recentFolders={recentFolders}
      notice={notice}
      sheetPulse={sheetPulse}
      onWarn={(message) => setNotice({ message, tone: "error" })}
      status={status}
      analyzingFile={analyzingFile}
      createOpen={createOpen}
      createMode={createMode}
      recordPlace={recordPlace}
      existingPlace={existingPlace}
      recordName={recordName}
      existingName={existingName}
      creating={creating}
      templateOpen={templateOpen}
      setTemplateOpen={setTemplateOpen}
      templateName={templateName}
      setTemplateName={setTemplateName}
      reanalyzeOpen={reanalyzeOpen}
      oneOpen={oneOpen}
      otoAllOpen={otoAllOpen}
      otoOneOpen={otoOneOpen}
      overwriteWav={overwriteWav}
      setOverwriteWav={setOverwriteWav}
      recIndexRef={recIndexRef}
      recListRef={recListRef}
      sendRecord={sendRecord}
      settings={settings}
      theme={theme}
      tone={resolved}
      accent={accent}
      chrome={chrome}
      chooseTheme={chooseTheme}
      chooseAccent={chooseAccent}
      chooseChrome={chooseChrome}
      resetChrome={resetChrome}
      resetColors={resetColors}
      chooseScale={chooseScale}
      chooseLock={chooseLock}
      chooseShowWav={chooseShowWav}
      accentCustom={accentCustom}
      sendAppearance={sendAppearance}
      inputs={inputs}
      outputs={outputs}
      inputId={inputId}
      outputId={outputId}
      setInputId={setInputId}
      setOutputId={setOutputId}
      wavConvert={wavConvert}
      setWavConvert={setWavConvert}
      presetLists={presetLists}
      keptFiles={keptFiles}
      savedThemes={savedThemes}
      themePick={themePick}
      setThemePick={setThemePick}
      sendCatalog={sendCatalog}
      updatePrompt={updatePrompt}
      setUpdatePrompt={setUpdatePrompt}
      pluginPrompt={pluginPrompt}
      setPluginPrompt={setPluginPrompt}
      about={about}
      setAbout={setAbout}
    />
  )
}
