import type { Dispatch, SetStateAction } from "react"
import { aliasId, applyRowPatches, markIndexForAlias, pendingAliasReady } from "./aliasList"
import { emptyFilePick, pruneFilePick, sameName, type FilePick } from "./filePick"
import type { FileListHandle } from "./FileList"
import type { BandHandle, GraphModel, LiveTune } from "./GraphBand"
import { absorbBank, absorbEffects, absorbOto, absorbPrefix, emptyHistory, emptySnapshot, pushStep, type EditSnapshot, type History, type PendingEdit } from "./history"
import { installSpecPalette } from "./specTone"
import { insertSheetRow, withoutRows } from "./otoSheet"
import { parseLayout, pluginPaneId, registerPlugins, type LayoutForest } from "./layout"
import { firstRecRow, type ListPane } from "./listSelect"
import type { LiveBus } from "./live"
import { noticeTone, type NoticeTone } from "./notice"
import { mergePreview, rememberPicture, type KeptPicture } from "./previewKeep"
import {
  iniMarksForFile,
  type BankEvent,
  type DeviceInfo,
  type EffectAudition,
  type EffectsEvent,
  type ExplorerFileKind,
  type FrqSpecEvent,
  type FrqViewEvent,
  type HostEvent,
  type LayoutTemplateItem,
  type StartupPanels,
  type NoiseWaveEvent,
  type OtoMark,
  type OtoState,
  type PageCommand,
  type PluginItem,
  type PluginReply,
  type PrefixEvent,
  type PreviewEvent,
  type RecListEvent,
  type WavConvert,
} from "./protocol"
import type { GuideFileState } from "./SidePanels"
import type { PhoneSpan } from "./spans"
import type { ThemeChoice, ThemeColors } from "./theme"
import type { Range } from "./viewport"
import type { PresetLists } from "./previewKeep"
import type { VoiceTree } from "./Explorer"

export type HostApply = {
  setInputs: Dispatch<SetStateAction<DeviceInfo[]>>
  setOutputs: Dispatch<SetStateAction<DeviceInfo[]>>
  setWavConvert: Dispatch<SetStateAction<WavConvert>>
  fileNameRef: { current: string }
  missingRef: { current: boolean }
  setCreateOpen: Dispatch<SetStateAction<boolean>>
  setCreating: Dispatch<SetStateAction<boolean>>
  folderRef: { current: string }
  voiceRef: { current: string }
  pendingTreeFile: { current: { voice: string; file: string } | null }
  pictureCache: { current: Map<string, KeptPicture> }
  otoGenRef: { current: number }
  otoRowGenRef: { current: number }
  fileArmed: { current: string }
  fileToken: { current: number }
  batchRef: { current: PendingEdit[] }
  historyRef: { current: History }
  guidePick: { current: boolean }
  recPick: { current: boolean }
  setCanUndo: Dispatch<SetStateAction<boolean>>
  setCanRedo: Dispatch<SetStateAction<boolean>>
  snapRef: { current: EditSnapshot | null }
  setPrefixMap: Dispatch<SetStateAction<PrefixEvent | null>>
  otoRef: { current: OtoState | null }
  setOto: Dispatch<SetStateAction<OtoState | null>>
  setFolder: Dispatch<SetStateAction<string>>
  setVoice: Dispatch<SetStateAction<string>>
  setTree: Dispatch<SetStateAction<VoiceTree[]>>
  setNames: Dispatch<SetStateAction<string[]>>
  namesRef: { current: string[] }
  commitPick: (next: FilePick) => void
  pickRef: { current: FilePick }
  fileStepTimer: { current: number | undefined }
  wheeling: { current: boolean }
  restoreWheelHold: () => void
  stepTarget: { current: number | null }
  aliasStepTarget: { current: number | null }
  fileListRef: { current: FileListHandle | null }
  aliasListRef: { current: FileListHandle | null }
  chooseFile: (name: string) => void
  setFileName: Dispatch<SetStateAction<string>>
  setPicture: Dispatch<SetStateAction<PreviewEvent | null>>
  pictureRef: { current: PreviewEvent | null }
  rangeRef: { current: Range }
  noteRef: { current: string }
  pendingFocus: { current: { file: string; index: number; alias?: string; autoAlias: string; mode?: string } | null }
  focusRef: { current: number }
  setFocusIndex: Dispatch<SetStateAction<number>>
  liveRef: { current: LiveTune | null }
  draftRef: { current: PhoneSpan[] | null }
  modelRef: { current: GraphModel }
  viewModel: (over?: Partial<GraphModel>) => GraphModel
  redraw: () => void
  autoSelect: { current: ListPane | null }
  fillEmptyPick: (wait: boolean) => void
  acceptFileEcho: (file: number | undefined) => boolean
  marksRef: { current: OtoMark[] }
  showFilePending: (name: string) => void
  pictureName: { current: string }
  loadingFile: { current: string | null }
  previewTimer: { current: number | undefined }
  syncRecIndex: (wav: string) => void
  previewAsk: { current: { t0: number; t1: number; columns: number } }
  bus: LiveBus
  setGuidePlaying: Dispatch<SetStateAction<boolean>>
  setGuideFile: Dispatch<SetStateAction<GuideFileState>>
  setTakePlay: Dispatch<SetStateAction<{ playing: boolean; position: number; duration: number }>>
  setTakeWave: Dispatch<SetStateAction<{ name: string; lo: number[]; hi: number[]; duration: number } | null>>
  setNoiseWave: Dispatch<SetStateAction<NoiseWaveEvent | null>>
  setRecentFolders: Dispatch<SetStateAction<{ path: string; name: string }[]>>
  existingPlaceRef: { current: string }
  setExistingPlace: Dispatch<SetStateAction<string>>
  setExistingName: Dispatch<SetStateAction<string>>
  setRecordPlace: Dispatch<SetStateAction<string>>
  setCreateError: Dispatch<SetStateAction<string>>
  setTemplates: Dispatch<SetStateAction<LayoutTemplateItem[] | null>>
  setPresetLists: Dispatch<SetStateAction<PresetLists>>
  setKeptFiles: Dispatch<SetStateAction<{ lists: { path: string; label: string }[]; guides: { path: string; label: string }[] }>>
  setSavedThemes: Dispatch<SetStateAction<{ path: string; label: string }[]>>
  setThemePick: Dispatch<SetStateAction<string>>
  setTheme: Dispatch<SetStateAction<ThemeChoice>>
  setScale: Dispatch<SetStateAction<number>>
  applyPageScale: (scale: number) => void
  setLockPanels: Dispatch<SetStateAction<boolean>>
  setShowWav: Dispatch<SetStateAction<boolean>>
  setExplorerFiles: Dispatch<SetStateAction<ExplorerFileKind[]>>
  setSpecPalette: Dispatch<SetStateAction<import("./protocol").SpecPaletteId>>
  setStartupPanels: Dispatch<SetStateAction<StartupPanels>>
  setStartupTemplate: Dispatch<SetStateAction<string>>
  applyPanelsLocked: (locked: boolean) => void
  accentCustom: { current: boolean }
  setAccent: Dispatch<SetStateAction<string | null>>
  setChrome: Dispatch<SetStateAction<ThemeColors>>
  applyTheme: (accent: string | null, colors: ThemeColors) => void
  setUpdatePrompt: Dispatch<SetStateAction<{ phase: string; title: string; body: string } | null>>
  setPluginPrompt: Dispatch<SetStateAction<{ phase: "replace" | "failed" | "clear"; title: string; body: string } | null>>
  setAbout: Dispatch<SetStateAction<{ version: string; engine: string } | null>>
  advanceAfterSave: () => void
  createOpenRef: { current: boolean }
  setNotice: Dispatch<SetStateAction<{ message: string; tone: NoticeTone } | null>>
  bumpSheet: () => void
  setStatus: Dispatch<SetStateAction<string>>
  analyzingRef: { current: string }
  setAnalyzingFile: Dispatch<SetStateAction<string>>
  setWaiting: Dispatch<SetStateAction<boolean>>
  setGuideSession: Dispatch<SetStateAction<boolean>>
  recListRef: { current: RecListEvent | null }
  chooseRec: (index: number | null, wav: string) => void
  spansRef: { current: PhoneSpan[] }
  clickAlias: (id: string, shift: boolean, ctrl: boolean) => void
  focusFile: (name: string) => void
  bands: { current: Set<BandHandle> }
  setFrqCount: Dispatch<SetStateAction<{ wavs: number; frqs: number; busy: boolean }>>
  setPackBusy: Dispatch<SetStateAction<boolean>>
  setFrqView: Dispatch<SetStateAction<FrqViewEvent | null>>
  setFrqSpec: Dispatch<SetStateAction<FrqSpecEvent | null>>
  setRecList: Dispatch<SetStateAction<RecListEvent | null>>
  recFilterRef: { current: "all" | "todo" | "done" | "extra" }
  setRecIndex: Dispatch<SetStateAction<number | null>>
  setBank: Dispatch<SetStateAction<BankEvent | null>>
  setEffects: Dispatch<SetStateAction<EffectsEvent | null>>
  setEffectAudition: Dispatch<SetStateAction<EffectAudition>>
  recTouched: { current: boolean }
  setNote: Dispatch<SetStateAction<string>>
  setSemitones: Dispatch<SetStateAction<number>>
  setSpeed: Dispatch<SetStateAction<number>>
  setVolume: Dispatch<SetStateAction<number>>
  setCountBeats: Dispatch<SetStateAction<number>>
  setCountBeatsAfter: Dispatch<SetStateAction<number>>
  setBpm: Dispatch<SetStateAction<number>>
  setMoras: Dispatch<SetStateAction<number>>
  setMoraBeats: Dispatch<SetStateAction<number>>
  setRecStartAfter: Dispatch<SetStateAction<number>>
  setRecEndBefore: Dispatch<SetStateAction<number>>
  setAdvance: Dispatch<SetStateAction<boolean>>
  setUseGuide: Dispatch<SetStateAction<boolean>>
  setAnalyzeAfter: Dispatch<SetStateAction<boolean>>
  acceptLayout: { current: boolean }
  layoutTouched: { current: boolean }
  keepRatios: { current: boolean }
  setForest: (next: LayoutForest) => void
  forestRef: { current: LayoutForest }
  applyingView: { current: boolean }
  pinAlias: (id: string) => void
  setFocus: (index: number) => void
  schedulePreview: () => void
  ownsPreview: () => boolean
  onPage: (id: string) => void
  onPaneHover: (event: Extract<HostEvent, { type: "paneHover" }>) => void
  onPaneDrop: (event: Extract<HostEvent, { type: "paneDrop" }>) => void
  onPaneSignal: (event: Extract<HostEvent, { type: "paneDrag" }>) => void
  setPlugins: Dispatch<SetStateAction<PluginItem[]>>
  pluginPorts: { current: Map<string, (reply: PluginReply) => void> }
}

function reparseForest(forest: LayoutForest): LayoutForest {
  return {
    root: forest.root ? (parseLayout(forest.root) ?? forest.root) : null,
    windows: forest.windows.map((item) => ({ id: item.id, root: item.root ? (parseLayout(item.root) ?? item.root) : null })),
  }
}

export function applyHost(event: HostEvent, ctx: HostApply) {
  switch (event.type) {
    case "devices":
      ctx.setInputs(event.inputs)
      ctx.setOutputs(event.outputs)
      break
    case "wavConvert":
      ctx.snapRef.current = {
        ...(ctx.snapRef.current ?? emptySnapshot()),
        wav: { mono: event.mono, rate: event.rate, bits: event.bits, dc: event.dc },
      }
      ctx.setWavConvert({ mono: event.mono, rate: event.rate, bits: event.bits, dc: event.dc })
      break
    case "files": {
      if (event.names.some((name) => sameName(name, ctx.fileNameRef.current))) ctx.missingRef.current = false
      const keep = ctx.missingRef.current || event.names.some((name) => sameName(name, ctx.fileNameRef.current))
      ctx.setCreateOpen(false)
      ctx.setCreating(false)
      const projectChanged = event.folder !== ctx.folderRef.current
      const scopeChanged = projectChanged || event.voice !== ctx.voiceRef.current
      const wanted = ctx.pendingTreeFile.current
      const wantedName = wanted && !projectChanged && wanted.voice === event.voice ? (event.names.find((name) => sameName(name, wanted.file)) ?? "") : ""
      if (wanted && (projectChanged || wanted.voice === event.voice)) ctx.pendingTreeFile.current = null
      if (scopeChanged) {
        ctx.pictureCache.current.clear()
        ctx.otoGenRef.current = -1
        ctx.otoRowGenRef.current = -1
        ctx.fileArmed.current = ""
        ctx.fileToken.current = Math.max(ctx.fileToken.current + 1, event.file)
        ctx.batchRef.current = []
        ctx.historyRef.current = emptyHistory()
        ctx.guidePick.current = false
        ctx.recPick.current = false
        ctx.setCanUndo(false)
        ctx.setCanRedo(false)
        const previous = ctx.snapRef.current ?? emptySnapshot()
        ctx.snapRef.current = {
          ...previous,
          oto: null,
          marks: [],
          spans: [],
          bank: projectChanged ? null : previous.bank,
          prefix: projectChanged ? [] : previous.prefix,
          guide: { manual: true, path: "" },
          recListPath: "",
        }
        if (projectChanged) {
          ctx.setPrefixMap(null)
          ctx.setBank(null)
        }
        if (ctx.otoRef.current) {
          const cleared = { ...ctx.otoRef.current, rows: [], marks: [], spans: [] }
          ctx.otoRef.current = cleared
          ctx.setOto(cleared)
        }
      }
      ctx.setFolder(event.folder)
      ctx.setVoice(event.voice)
      ctx.setTree(event.tree)
      ctx.voiceRef.current = event.voice
      ctx.setNames(event.names)
      ctx.namesRef.current = event.names
      if (wantedName) ctx.commitPick({ selected: [wantedName], active: wantedName, anchor: wantedName })
      else if (scopeChanged) ctx.commitPick(keep ? { selected: [ctx.fileNameRef.current], active: ctx.fileNameRef.current, anchor: ctx.fileNameRef.current } : emptyFilePick)
      else if (!keep) ctx.commitPick(emptyFilePick)
      else ctx.commitPick(pruneFilePick(event.names, ctx.pickRef.current))
      window.clearTimeout(ctx.fileStepTimer.current)
      if (ctx.wheeling.current) ctx.restoreWheelHold()
      ctx.stepTarget.current = null
      if (scopeChanged) ctx.aliasStepTarget.current = null
      ctx.fileListRef.current?.release()
      if (scopeChanged || ctx.aliasStepTarget.current == null) ctx.aliasListRef.current?.release()
      if (wantedName) ctx.chooseFile(wantedName)
      else if (!keep) {
        ctx.fileNameRef.current = ""
        ctx.setFileName("")
        ctx.setPicture(null)
        ctx.pictureRef.current = null
        ctx.rangeRef.current = { t0: 0, t1: 0 }
        ctx.noteRef.current = ""
        ctx.pendingFocus.current = null
        ctx.focusRef.current = -1
        ctx.setFocusIndex(-1)
        ctx.liveRef.current = null
        ctx.draftRef.current = null
        ctx.modelRef.current = ctx.viewModel()
        ctx.redraw()
      }
      if (!event.folder) ctx.autoSelect.current = null
      else if (!wantedName && ctx.pickRef.current.selected.length === 0) ctx.fillEmptyPick(scopeChanged)
      else if (!wantedName && scopeChanged) {
        const kept = event.names.find((name) => sameName(name, ctx.fileNameRef.current))
        if (kept) ctx.chooseFile(kept)
      }
      break
    }
    case "opened": {
      if (!ctx.acceptFileEcho(event.file)) break
      ctx.fileNameRef.current = event.name
      ctx.missingRef.current = event.missing === true
      ctx.marksRef.current = []
      ctx.focusRef.current = -1
      ctx.setFocusIndex(-1)
      ctx.liveRef.current = null
      ctx.setFileName(event.name)
      if (!sameName(ctx.pickRef.current.active, event.name)) {
        const listed = ctx.namesRef.current.some((item) => sameName(item, event.name))
        ctx.commitPick(listed ? { selected: [event.name], active: event.name, anchor: event.name } : { selected: [], active: event.name, anchor: event.name })
      }
      ctx.stepTarget.current = null
      ctx.fileListRef.current?.release()
      if (ctx.aliasStepTarget.current == null) ctx.aliasListRef.current?.release()
      if (event.missing) {
        ctx.loadingFile.current = null
        ctx.pictureCache.current.delete(event.name)
        ctx.pictureName.current = ""
        ctx.noteRef.current = "このファイルは存在しません"
        ctx.setPicture(null)
        ctx.pictureRef.current = null
        ctx.rangeRef.current = { t0: 0, t1: 0 }
        ctx.pendingFocus.current = null
        ctx.focusRef.current = -1
        ctx.setFocusIndex(-1)
        ctx.liveRef.current = null
        ctx.draftRef.current = null
        ctx.modelRef.current = ctx.viewModel()
        ctx.redraw()
      } else {
        if (!sameName(ctx.pictureName.current, event.name) || ctx.pictureRef.current == null) ctx.showFilePending(event.name)
        ctx.loadingFile.current = null
      }
      window.clearTimeout(ctx.previewTimer.current)
      ctx.syncRecIndex(event.name)
      break
    }
    case "preview": {
      if (!ctx.acceptFileEcho(event.file)) break
      if (event.name !== "" && !sameName(event.name, ctx.fileNameRef.current)) {
        ctx.fileNameRef.current = event.name
        ctx.setFileName(event.name)
        ctx.loadingFile.current = null
        ctx.stepTarget.current = null
        ctx.wheeling.current = false
      }
      ctx.missingRef.current = false
      const sameFile = ctx.pictureName.current !== "" && ctx.pictureName.current === ctx.fileNameRef.current
      const sameLength = ctx.pictureRef.current == null || event.duration === 0 || event.duration === ctx.pictureRef.current.duration
      const keepSpec = sameFile && sameLength
      const next = mergePreview(ctx.pictureRef.current, event, keepSpec)
      if (next.specColumns > 0 && next.indices.length > 0) ctx.noteRef.current = ""
      ctx.pictureName.current = ctx.fileNameRef.current
      const cacheName = event.name || ctx.fileNameRef.current
      if (cacheName) rememberPicture(ctx.pictureCache.current, cacheName, next, ctx.previewAsk.current.columns)
      ctx.setPicture(next)
      ctx.pictureRef.current = next
      if (event.lo.length > 0) ctx.rangeRef.current = { t0: event.waveT0, t1: event.waveT1 }
      ctx.modelRef.current = ctx.viewModel()
      ctx.redraw()
      break
    }
    case "capture":
      ctx.bus.show(event)
      break
    case "guide":
      ctx.setGuidePlaying(event.playing)
      break
    case "guideFile": {
      const snap = ctx.snapRef.current ?? emptySnapshot()
      const previous = snap.guide
      const picked = ctx.guidePick.current
      ctx.guidePick.current = false
      ctx.snapRef.current = { ...snap, guide: { manual: event.manual, path: event.path } }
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
        ctx.historyRef.current = pushStep(ctx.historyRef.current, { key: "guide.pick", coalesce: false, at: Date.now(), undo, redo })
        ctx.setCanUndo(ctx.historyRef.current.undo.length > 0)
        ctx.setCanRedo(ctx.historyRef.current.redo.length > 0)
      }
      ctx.setGuideFile({ manual: event.manual, path: event.path, label: event.label, recent: event.recent })
      break
    }
    case "take":
      ctx.setTakePlay({ playing: event.playing, position: event.position, duration: event.duration })
      break
    case "takeWave":
      ctx.setTakeWave(event)
      break
    case "noiseWave":
      ctx.setNoiseWave(event.file ? event : null)
      break
    case "recent":
      ctx.setRecentFolders(event.folders)
      break
    case "projectPlace":
      if (event.which === "existing") {
        ctx.setExistingPlace(event.path)
        ctx.setExistingName(event.name)
      } else ctx.setRecordPlace(event.path)
      ctx.setCreateError("")
      break
    case "projectName":
      if (event.found && ctx.existingPlaceRef.current.trim() === event.path) ctx.setExistingName(event.name)
      break
    case "templates":
      ctx.setTemplates(event.items)
      break
    case "presetLists":
      ctx.setPresetLists((current) => {
        const next = { ...current }
        for (const group of event.groups) next[group.id] = group.items
        return next
      })
      break
    case "keptFiles":
      ctx.setKeptFiles({ lists: event.lists, guides: event.guides })
      break
    case "themes":
      ctx.setSavedThemes(event.items)
      if (event.current && event.current !== "light" && event.current !== "dark") ctx.setThemePick((current) => (current === "" ? event.current : current))
      break
    case "appearance":
      ctx.snapRef.current = {
        ...(ctx.snapRef.current ?? emptySnapshot()),
        appearance: {
          theme: event.theme,
          accent: event.accent,
          scale: event.scale,
          lockPanels: event.lockPanels,
          startupPanels: event.startupPanels,
          startupTemplate: event.startupTemplate,
          showWav: event.showWav,
          explorerFiles: event.explorerFiles,
          specPalette: event.specPalette,
          colors: event.colors,
        },
      }
      ctx.setTheme(event.theme)
      ctx.setScale(event.scale)
      ctx.applyPageScale(event.scale)
      ctx.setLockPanels(event.lockPanels)
      ctx.applyPanelsLocked(event.lockPanels)
      ctx.setShowWav(event.showWav)
      ctx.setExplorerFiles(event.explorerFiles)
      installSpecPalette(event.specPalette)
      ctx.setSpecPalette(event.specPalette)
      ctx.setStartupPanels(event.startupPanels)
      ctx.setStartupTemplate(event.startupTemplate)
      if (event.accent) {
        ctx.accentCustom.current = true
        ctx.setAccent(event.accent)
      } else {
        ctx.accentCustom.current = false
        ctx.setAccent(null)
      }
      ctx.setChrome(event.colors)
      break
    case "themeFile":
      if (event.path) ctx.setThemePick(event.path)
      ctx.applyTheme(event.accent, event.colors)
      break
    case "update":
      ctx.setUpdatePrompt({ phase: event.phase, title: event.title, body: event.body })
      break
    case "pluginInstall":
      ctx.setPluginPrompt(event.phase === "clear" ? null : event)
      break
    case "about":
      ctx.setAbout({ version: event.version, engine: event.engine })
      break
    case "saved":
      ctx.setNotice({ message: `${event.path} を書きました。`, tone: "success" })
      ctx.advanceAfterSave()
      break
    case "failed":
      ctx.setCreating(false)
      if (ctx.createOpenRef.current) {
        ctx.setCreateError(event.message)
        break
      }
      ctx.setNotice({ message: event.message, tone: "error" })
      ctx.bumpSheet()
      break
    case "sheet":
      ctx.bumpSheet()
      break
    case "notice":
      ctx.setNotice({ message: event.message, tone: noticeTone(event.message) })
      break
    case "status":
      ctx.setStatus(event.message)
      break
    case "analyzing":
      ctx.analyzingRef.current = event.name
      ctx.setAnalyzingFile(event.name)
      if (event.name && sameName(event.name, ctx.fileNameRef.current)) {
        ctx.liveRef.current = null
        ctx.draftRef.current = null
      }
      ctx.modelRef.current = ctx.viewModel()
      ctx.redraw()
      break
    case "recordWait":
      ctx.setWaiting(event.waiting)
      break
    case "recordSession":
      ctx.setGuideSession(event.on)
      break
    case "recordCue": {
      const lines = ctx.recListRef.current?.lines ?? []
      const index = lines.findIndex((line) => line.sing === event.sing)
      const line = lines[index]
      if (line) ctx.chooseRec(index, line.wav)
      break
    }
    case "oto": {
      const viewFresh = event.generation >= ctx.otoGenRef.current
      const rowsFresh = event.rows != null && event.rowGeneration > 0 && event.rowGeneration >= ctx.otoRowGenRef.current
      if (!viewFresh && !rowsFresh) break
      if (viewFresh) ctx.otoGenRef.current = event.generation
      if (rowsFresh) ctx.otoRowGenRef.current = event.rowGeneration
      const previous = ctx.otoRef.current
      const base = viewFresh || !previous ? event : previous
      const incoming = rowsFresh ? (event.rows ?? []) : null
      const kept = ctx.snapRef.current?.oto?.rows ?? previous?.rows ?? []
      const rows = incoming == null ? kept : event.splice === "insert" && event.spliceAt != null && event.spliceAt >= 0 && incoming[0] ? insertSheetRow(kept, event.spliceAt, incoming[0]) : event.splice === "delete" ? withoutRows(kept, incoming) : event.rowPatch ? applyRowPatches(kept, incoming) : incoming
      const iniMarks = viewFresh && event.fromIni ? iniMarksForFile(event.marks, ctx.fileNameRef.current) : ctx.marksRef.current
      const spans = viewFresh && event.spans !== undefined ? event.spans : ctx.spansRef.current
      const draft = { ...base, rows, marks: iniMarks, spans, generation: ctx.otoGenRef.current, rowGeneration: ctx.otoRowGenRef.current, rowPatch: rowsFresh && event.rowPatch === true }
      const absorbed = absorbOto(ctx.snapRef.current ?? emptySnapshot(), draft)
      const stored = absorbed.oto ? { ...absorbed, oto: { ...absorbed.oto, rowPatch: false } } : absorbed
      ctx.snapRef.current = stored
      const liveRows = stored.oto?.rows ?? rows
      const next = { ...draft, rows: liveRows, rowPatch: false }
      ctx.otoRef.current = next
      ctx.marksRef.current = iniMarks
      ctx.spansRef.current = spans
      let nextFocus = ctx.focusRef.current
      const pending = ctx.pendingFocus.current
      if (pending && pendingAliasReady(pending, ctx.fileNameRef.current, next.mode)) {
        const index = markIndexForAlias(pending, next.marks, next.mode)
        if (index >= 0 && next.marks.some((mark) => mark.index === index)) nextFocus = index
        ctx.pendingFocus.current = null
        const stepping = ctx.aliasStepTarget.current
        const stepped = stepping == null ? null : (rows[stepping] ?? null)
        if (stepped && sameName(stepped.file, ctx.fileNameRef.current) && stepped.index === nextFocus && (stepped.mode == null || stepped.mode === next.mode)) {
          ctx.aliasStepTarget.current = null
          ctx.aliasListRef.current?.release()
        }
      } else if (nextFocus >= 0 && !next.marks.some((mark) => mark.index === nextFocus)) nextFocus = -1
      if (ctx.focusRef.current !== nextFocus) {
        ctx.focusRef.current = nextFocus
        ctx.setFocusIndex(nextFocus)
      }
      ctx.modelRef.current = ctx.viewModel()
      ctx.setOto(next)
      if (viewFresh) {
        for (const band of ctx.bands.current) band.redraw()
      }
      if (ctx.autoSelect.current === "aliasList" && rowsFresh && !event.rowPatch) {
        const row = rows[0]
        if (ctx.pickRef.current.selected.length > 0) ctx.autoSelect.current = null
        else if (row && ctx.namesRef.current.some((name) => sameName(name, row.file))) {
          ctx.autoSelect.current = null
          ctx.clickAlias(aliasId(row), false, false)
        } else if (rows.length === 0) {
          ctx.autoSelect.current = null
          if (ctx.namesRef.current[0]) ctx.focusFile(ctx.namesRef.current[0])
        }
      }
      break
    }
    case "frq":
      ctx.setFrqCount({ wavs: event.wavs, frqs: event.frqs, busy: event.busy })
      break
    case "pack":
      ctx.setPackBusy(event.busy)
      break
    case "frqView": {
      ctx.setFrqView(event)
      const name = ctx.fileNameRef.current
      const stem = name.replace(/\.wav$/i, "")
      if (!name || (event.name && stem.localeCompare(event.name, undefined, { sensitivity: "accent" }) !== 0)) break
      const snap = ctx.snapRef.current ?? emptySnapshot()
      ctx.snapRef.current = { ...snap, frq: { name, hz: event.frequency.slice() } }
      break
    }
    case "frqSpec":
      ctx.setFrqSpec(event)
      break
    case "recList": {
      const snap = ctx.snapRef.current ?? emptySnapshot()
      const previous = snap.recListPath
      const picked = ctx.recPick.current
      ctx.recPick.current = false
      ctx.snapRef.current = { ...snap, recListPath: event.path }
      if (picked && previous !== event.path) {
        const undo: PageCommand = previous.length === 0 ? { type: "recList", op: "none" } : { type: "recList", op: "open", path: previous }
        const redo: PageCommand = event.path.length === 0 ? { type: "recList", op: "none" } : { type: "recList", op: "open", path: event.path }
        ctx.historyRef.current = pushStep(ctx.historyRef.current, { key: "recList.pick", coalesce: false, at: Date.now(), undo: [undo], redo: [redo] })
        ctx.setCanUndo(ctx.historyRef.current.undo.length > 0)
        ctx.setCanRedo(ctx.historyRef.current.redo.length > 0)
      }
      ctx.setRecList(event)
      const takeRec = ctx.autoSelect.current === "recList"
      if (takeRec) ctx.autoSelect.current = null
      ctx.setRecIndex((index) => {
        const previous = ctx.recListRef.current?.lines[index ?? -1]
        if (!previous) return index != null && index < event.lines.length ? index : null
        const next = event.lines.findIndex((line) => sameName(line.wav, previous.wav))
        return next >= 0 ? next : null
      })
      if (takeRec && ctx.pickRef.current.selected.length === 0) {
        const hit = firstRecRow(event.lines, event.outside, ctx.recFilterRef.current)
        if (hit) ctx.chooseRec(hit.index, hit.wav)
        else if (ctx.namesRef.current[0]) ctx.focusFile(ctx.namesRef.current[0])
      }
      break
    }
    case "bank":
      ctx.snapRef.current = absorbBank(ctx.snapRef.current ?? emptySnapshot(), event)
      ctx.setBank(event)
      break
    case "prefix":
      ctx.snapRef.current = absorbPrefix(ctx.snapRef.current ?? emptySnapshot(), event)
      ctx.setPrefixMap(event)
      break
    case "effects":
      ctx.snapRef.current = absorbEffects(ctx.snapRef.current ?? emptySnapshot(), event)
      ctx.setEffects(event)
      break
    case "effectAudition":
      ctx.setEffectAudition({ which: event.which, file: event.file, playing: event.playing })
      break
    case "recSettings":
      if (ctx.recTouched.current) break
      ctx.snapRef.current = {
        ...(ctx.snapRef.current ?? emptySnapshot()),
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
          analyzeAfter: event.analyzeAfter,
          recStartAfter: event.recStartAfter,
          recEndBefore: event.recEndBefore,
        },
      }
      ctx.setNote(event.note)
      ctx.setSemitones(event.semitones)
      ctx.setSpeed(event.speed)
      ctx.setVolume(event.volume)
      ctx.setCountBeats(event.countBeats)
      ctx.setCountBeatsAfter(event.countBeatsAfter)
      ctx.setBpm(event.bpm)
      ctx.setMoras(event.moras)
      ctx.setMoraBeats(event.moraBeats)
      ctx.setRecStartAfter(event.recStartAfter)
      ctx.setRecEndBefore(event.recEndBefore)
      ctx.setAdvance(event.advance)
      ctx.setUseGuide(event.useGuide)
      ctx.setAnalyzeAfter(event.analyzeAfter)
      break
    case "page":
      ctx.onPage(event.id)
      break
    case "layout":
      if (event.force) ctx.acceptLayout.current = false
      else if (ctx.acceptLayout.current) ctx.acceptLayout.current = false
      else if (ctx.layoutTouched.current) break
      ctx.keepRatios.current = event.keepRatios
      ctx.setForest({ root: event.root, windows: event.windows })
      break
    case "view":
      ctx.applyingView.current = true
      ctx.commitPick({ selected: event.selected, active: event.active, anchor: event.anchor })
      ctx.pinAlias(event.pinnedAlias)
      ctx.setFocus(event.focus)
      if (event.t1 > event.t0) {
        ctx.rangeRef.current = { t0: event.t0, t1: event.t1 }
        ctx.modelRef.current = ctx.viewModel()
        ctx.redraw()
      }
      ctx.applyingView.current = false
      if (ctx.ownsPreview()) ctx.schedulePreview()
      break
    case "paneHover":
      ctx.onPaneHover(event)
      break
    case "paneDrop":
      ctx.onPaneDrop(event)
      break
    case "paneDrag":
      ctx.onPaneSignal(event)
      break
    case "plugins":
      registerPlugins(event.items.map((item) => ({ id: pluginPaneId(item.id), title: item.title })))
      ctx.setPlugins(event.items)
      ctx.setForest(reparseForest(ctx.forestRef.current))
      break
    case "plugin":
      ctx.pluginPorts.current.get(event.id)?.(event)
      break
  }
}
