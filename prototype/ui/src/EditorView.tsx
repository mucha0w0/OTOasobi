import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react"
import wordmark from "../../../packaging/brand/wordmark-en.svg"
import { BankPanel } from "./BankPanel"
import { MapPanel } from "./MapPanel"
import { PackPanel } from "./PackPanel"
import { Dock, type DockApi } from "./Dock"
import { EffectsPanel } from "./EffectsPanel"
import { Explorer, type VoiceTree } from "./Explorer"
import { AliasList, FileList, type FileListHandle } from "./FileList"
import { sameName, type FilePick } from "./filePick"
import { FrqEditor } from "./FrqEditor"
import { FrqPanel } from "./FrqPanel"
import { GraphBand, type BandHandle, type BandKind, type GraphModel, type LiveTune } from "./GraphBand"
import { idsOf, pluginPaneId, type LayoutNode, type PaneBox } from "./layout"
import { setLayoutHold } from "./layoutHold"
import type { LiveBus } from "./live"
import { MenuBar } from "./MenuBar"
import { OtoTable } from "./OtoTable"
import { AnalyzePanel, OtoIni, OtoSettings } from "./OtoPanels"
import { PluginFrame, type PluginContext } from "./PluginFrame"
import type { PresetLists } from "./previewKeep"
import type { BankEvent, EffectAudition, EffectsEvent, ExplorerFileKind, FrqSpecEvent, FrqViewEvent, LayoutTemplateItem, NoiseWaveEvent, OtoMark, OtoState, PageCommand, PluginItem, PluginReply, PrefixEvent, RecListEvent, RecLineInfo, StartupPanels } from "./protocol"
import { RecListPanel, RecScriptPanel } from "./RecPanels"
import { LogBar, ToneRow, type NoticeTone } from "./notice"
import type { PointerBus } from "./ruler"
import { Segmented } from "./Segmented"
import { openPaneIds, PaneSlots } from "./paneSlots"
import { SettingsDialog, settingsTabs, type TemplateGroup } from "./settings"
import { GuidePanel, LevelPanel, MonitorPanel, RecPanel, type GuideFileState } from "./SidePanels"
import type { PhoneSpan } from "./spans"
import { defaultAccent, type ChromeKey, type ThemeChoice, type ThemeColors } from "./theme"
import type { Range } from "./viewport"
import type { FrqRadios } from "./history"

const graphKinds: Record<string, BandKind> = {
  wave: "wave",
  spec: "spec",
  loud: "loud",
  otoBand: "oto",
}

function keptRows(files: { path: string; label: string }[]): TemplateGroup["items"] {
  return files.map((item) => ({ name: item.path, label: item.label, hint: item.path }))
}

function templateGroups(layout: LayoutTemplateItem[], presets: PresetLists, kept: { lists: { path: string; label: string }[]; guides: { path: string; label: string }[] }): TemplateGroup[] {
  return [
    { id: "layout", title: "配置", items: layout },
    { id: "oto", title: "単独音", items: presets.oto },
    { id: "cvvc", title: "CVVC", items: presets.cvvc },
    { id: "effects", title: "エフェクター", items: presets.effects },
    { id: "recLists", title: "録音リスト", items: keptRows(kept.lists), rename: false },
    { id: "guides", title: "ガイドBGM", items: keptRows(kept.guides), rename: false },
  ]
}

export type EditorProps = {
  layout: LayoutNode | null
  folder: string
  oto: OtoState | null
  sendRef: { current: (command: PageCommand) => void }
  canUndo: boolean
  canRedo: boolean
  replay: (direction: "undo" | "redo") => void
  setSettings: Dispatch<SetStateAction<boolean>>
  togglePane: (id: string) => void
  layoutTemplates: LayoutTemplateItem[]
  applyTemplate: (name: string) => void
  saveTemplate: () => void
  plugins: PluginItem[]
  voice: string
  tree: VoiceTree[]
  pick: FilePick
  openExplorerFile: (voiceName: string, file: string) => void
  fileListRef: { current: FileListHandle | null }
  names: string[]
  clickFile: (name: string, shift: boolean, ctrl: boolean) => void
  selectAllFiles: () => void
  aliasListRef: { current: FileListHandle | null }
  aliasRows: OtoMark[]
  aliasCurrent: string
  clickAlias: (id: string, shift: boolean, ctrl: boolean) => void
  modelRef: { current: GraphModel }
  appearance: string
  pointerBus: PointerBus
  register: (handle: BandHandle) => () => void
  onRange: (range: Range, commit: boolean) => void
  stepGraph: (direction: number) => void
  marksRef: { current: OtoMark[] }
  fileNameRef: { current: string }
  liveRef: { current: LiveTune | null }
  viewModel: (over?: Partial<GraphModel>) => GraphModel
  redraw: () => void
  setFocus: (index: number) => void
  draftRef: { current: PhoneSpan[] | null }
  spansRef: { current: PhoneSpan[] }
  bus: LiveBus
  waiting: boolean
  guideSession: boolean
  advance: boolean
  touchRec: <T>(apply: (value: T) => void) => (value: T) => void
  setAdvance: Dispatch<SetStateAction<boolean>>
  useGuide: boolean
  setUseGuide: Dispatch<SetStateAction<boolean>>
  analyzeAfter: boolean
  setAnalyzeAfter: Dispatch<SetStateAction<boolean>>
  moveRec: (direction: number) => void
  moveMissing: () => void
  startRecord: (stop: boolean) => void
  recLine: RecLineInfo | null
  monitor: boolean
  setMonitor: Dispatch<SetStateAction<boolean>>
  guideFile: GuideFileState
  note: string
  semitones: number
  speed: number
  volume: number
  countBeats: number
  countBeatsAfter: number
  bpm: number
  moras: number
  moraBeats: number
  recStartAfter: number
  recEndBefore: number
  guidePlaying: boolean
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
  recList: RecListEvent | null
  recFilter: "all" | "todo" | "done" | "extra"
  recIndex: number | null
  setRecFilter: Dispatch<SetStateAction<"all" | "todo" | "done" | "extra">>
  chooseRec: (index: number | null, wav: string) => void
  fileName: string
  recNext: string
  recOutside: string
  frqCount: { wavs: number; frqs: number; busy: boolean }
  selectedNames: string[]
  frqMode: FrqRadios["mode"]
  frqPreutter: FrqRadios["preutter"]
  frqCalibrate: boolean
  changeFrq: (next: FrqRadios) => void
  frqView: FrqViewEvent | null
  frqSpec: FrqSpecEvent | null
  takeWave: { name: string; lo: number[]; hi: number[]; duration: number } | null
  takePlay: { playing: boolean; position: number; duration: number }
  effects: EffectsEvent | null
  effectAudition: EffectAudition
  noiseWave: NoiseWaveEvent | null
  bank: BankEvent | null
  prefixMap: PrefixEvent | null
  packBusy: boolean
  setReanalyzeOpen: Dispatch<SetStateAction<boolean>>
  setOneOpen: Dispatch<SetStateAction<boolean>>
  setOtoAllOpen: Dispatch<SetStateAction<boolean>>
  setOtoOneOpen: Dispatch<SetStateAction<boolean>>
  resolved: "light" | "dark"
  accentPaint: { fill: string; ink: string }
  scale: number
  bindPlugin: (id: string, send: ((reply: PluginReply) => void) | null) => void
  lockPanels: boolean
  showWav: boolean
  explorerFiles: ExplorerFileKind[]
  specPalette: string
  startupPanels: StartupPanels
  startupTemplate: string
  chooseStartup: (mode: StartupPanels, template?: string) => void
  boxes: { current: Record<string, PaneBox> }
  heldPane: { current: string | null }
  commitLayout: (next: LayoutNode | null, keep?: boolean) => void
  menu: "full" | "view"
  paneOpen: (id: string) => boolean
  hasPanes: boolean
  onOpenSub: () => void
  onClosePanes: () => void
  dockApi: { current: DockApi | null }
  hostDrag: boolean
  dragAway: boolean
  incoming: { pane: string; x: number; y: number; width: number; height: number } | null
  onDragStart: (id: string, size: PaneBox) => void
  onHide: (id: string) => void
  setLayout: Dispatch<SetStateAction<LayoutNode | null>>
  bands: { current: Set<BandHandle> }
  sendPreview: (range: Range) => void
  rangeRef: { current: Range }
  connected: boolean
  setCreateMode: Dispatch<SetStateAction<"record" | "existing">>
  setRecordName: Dispatch<SetStateAction<string>>
  setRecordPlace: Dispatch<SetStateAction<string>>
  setExistingName: Dispatch<SetStateAction<string>>
  setExistingPlace: Dispatch<SetStateAction<string>>
  setCreateError: Dispatch<SetStateAction<string>>
  createError: string
  setAccent: Dispatch<SetStateAction<string | null>>
  setCreating: Dispatch<SetStateAction<boolean>>
  setCreateOpen: Dispatch<SetStateAction<boolean>>
  recentFolders: { path: string; name: string }[]
  notice: { message: string; tone: NoticeTone } | null
  sheetPulse: number
  onWarn: (message: string) => void
  status: string
  analyzingFile: string
  createOpen: boolean
  createMode: "record" | "existing"
  recordPlace: string
  existingPlace: string
  recordName: string
  existingName: string
  creating: boolean
  templateOpen: boolean
  setTemplateOpen: Dispatch<SetStateAction<boolean>>
  templateName: string
  setTemplateName: Dispatch<SetStateAction<string>>
  reanalyzeOpen: boolean
  oneOpen: boolean
  otoAllOpen: boolean
  otoOneOpen: boolean
  overwriteWav: string | null
  setOverwriteWav: Dispatch<SetStateAction<string | null>>
  recIndexRef: { current: number | null }
  recListRef: { current: RecListEvent | null }
  sendRecord: (name?: string) => void
  settings: boolean
  theme: ThemeChoice
  tone: "light" | "dark"
  accent: string | null
  chrome: ThemeColors
  chooseTheme: (choice: ThemeChoice) => void
  chooseAccent: (value: string) => void
  chooseChrome: (key: ChromeKey, hex: string) => void
  resetChrome: (key: ChromeKey) => void
  resetColors: () => void
  chooseScale: (value: number) => void
  chooseLock: (value: boolean) => void
  chooseShowWav: (on: boolean) => void
  chooseExplorerFiles: (next: ExplorerFileKind[]) => void
  chooseSpecPalette: (id: string) => void
  accentCustom: { current: boolean }
  sendAppearance: (nextTheme: ThemeChoice, nextAccent: string | null, nextScale?: number, nextLock?: boolean) => void
  inputs: import("./protocol").DeviceInfo[]
  outputs: import("./protocol").DeviceInfo[]
  inputId: string
  outputId: string
  setInputId: Dispatch<SetStateAction<string>>
  setOutputId: Dispatch<SetStateAction<string>>
  wavConvert: import("./protocol").WavConvert
  setWavConvert: Dispatch<SetStateAction<import("./protocol").WavConvert>>
  presetLists: PresetLists
  keptFiles: { lists: { path: string; label: string }[]; guides: { path: string; label: string }[] }
  savedThemes: { path: string; label: string }[]
  themePick: string
  setThemePick: Dispatch<SetStateAction<string>>
  sendCatalog: (group: string, command: { op: "rename"; name: string; to: string } | { op: "delete"; name: string } | { op: "move"; name: string; to: "up" | "down" }) => void
  updatePrompt: { phase: string; title: string; body: string } | null
  setUpdatePrompt: Dispatch<SetStateAction<{ phase: string; title: string; body: string } | null>>
  pluginPrompt: { phase: "replace" | "failed" | "clear"; title: string; body: string } | null
  setPluginPrompt: Dispatch<SetStateAction<{ phase: "replace" | "failed" | "clear"; title: string; body: string } | null>>
  about: { version: string; engine: string } | null
  setAbout: Dispatch<SetStateAction<{ version: string; engine: string } | null>>
}

export function EditorView(props: EditorProps) {
  const {
    layout,
    folder,
    oto,
    sendRef,
    canUndo,
    canRedo,
    replay,
    setSettings,
    togglePane,
    layoutTemplates,
    applyTemplate,
    saveTemplate,
    plugins,
    voice,
    tree,
    pick,
    openExplorerFile,
    fileListRef,
    names,
    clickFile,
    selectAllFiles,
    aliasListRef,
    aliasRows,
    aliasCurrent,
    clickAlias,
    modelRef,
    appearance,
    pointerBus,
    register,
    onRange,
    stepGraph,
    marksRef,
    fileNameRef,
    liveRef,
    viewModel,
    redraw,
    setFocus,
    draftRef,
    spansRef,
    bus,
    waiting,
    guideSession,
    advance,
    touchRec,
    setAdvance,
    useGuide,
    setUseGuide,
    analyzeAfter,
    setAnalyzeAfter,
    moveRec,
    moveMissing,
    startRecord,
    recLine,
    monitor,
    setMonitor,
    guideFile,
    note,
    semitones,
    speed,
    volume,
    countBeats,
    countBeatsAfter,
    bpm,
    moras,
    moraBeats,
    recStartAfter,
    recEndBefore,
    guidePlaying,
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
    recList,
    recFilter,
    recIndex,
    setRecFilter,
    chooseRec,
    fileName,
    recNext,
    recOutside,
    frqCount,
    selectedNames,
    frqMode,
    frqPreutter,
    frqCalibrate,
    changeFrq,
    frqView,
    frqSpec,
    takeWave,
    takePlay,
    effects,
    effectAudition,
    noiseWave,
    bank,
    prefixMap,
    packBusy,
    setReanalyzeOpen,
    setOneOpen,
    setOtoAllOpen,
    setOtoOneOpen,
    resolved,
    accentPaint,
    scale,
    bindPlugin,
    lockPanels,
    showWav,
    explorerFiles,
    specPalette,
    startupPanels,
    startupTemplate,
    chooseStartup,
    boxes,
    heldPane,
    commitLayout,
    menu,
    paneOpen,
    hasPanes,
    onOpenSub,
    onClosePanes,
    dockApi,
    hostDrag,
    dragAway,
    incoming,
    onDragStart,
    onHide,
    setLayout,
    bands,
    sendPreview,
    rangeRef,
    connected,
    setCreateMode,
    setRecordName,
    setRecordPlace,
    setExistingName,
    setExistingPlace,
    setCreateError,
    createError,
    setAccent,
    setCreating,
    setCreateOpen,
    recentFolders,
    notice,
    sheetPulse,
    onWarn,
    status,
    analyzingFile,
    createOpen,
    createMode,
    recordPlace,
    existingPlace,
    recordName,
    existingName,
    creating,
    templateOpen,
    setTemplateOpen,
    templateName,
    setTemplateName,
    reanalyzeOpen,
    oneOpen,
    otoAllOpen,
    otoOneOpen,
    overwriteWav,
    setOverwriteWav,
    recIndexRef,
    recListRef,
    sendRecord,
    settings,
    theme,
    tone,
    accent,
    chrome,
    chooseTheme,
    chooseAccent,
    chooseChrome,
    resetChrome,
    resetColors,
    chooseScale,
    chooseLock,
    chooseShowWav,
    chooseExplorerFiles,
    chooseSpecPalette,
    accentCustom,
    sendAppearance,
    inputs,
    outputs,
    inputId,
    outputId,
    setInputId,
    setOutputId,
    wavConvert,
    setWavConvert,
    presetLists,
    keptFiles,
    savedThemes,
    themePick,
    setThemePick,
    sendCatalog,
    updatePrompt,
    setUpdatePrompt,
    pluginPrompt,
    setPluginPrompt,
    about,
    setAbout,
  } = props
  const [analyzeWarn, setAnalyzeWarn] = useState(false)
  const sharpenRef = useRef(0)
  useEffect(() => () => window.cancelAnimationFrame(sharpenRef.current), [])
  function releaseGraphs() {
    window.cancelAnimationFrame(sharpenRef.current)
    const queue = [...bands.current]
    for (const band of queue) band.holdLayout(false)
    sendPreview(rangeRef.current)
    let index = 0
    const step = () => {
      sharpenRef.current = 0
      while (index < queue.length && !bands.current.has(queue[index]!)) index += 1
      const band = queue[index++]
      if (!band) return
      band.sharpen()
      if (index < queue.length) sharpenRef.current = window.requestAnimationFrame(step)
    }
    sharpenRef.current = window.requestAnimationFrame(() => {
      sharpenRef.current = window.requestAnimationFrame(step)
    })
  }
  return (
    <div className="flex h-full min-h-0 flex-col bg-[var(--bg)] text-[var(--text)]">
      <MenuBar
        variant={menu === "view" ? "view" : "app"}
        paneOpen={paneOpen}
        hasPanes={hasPanes}
        onOpenSub={onOpenSub}
        canEdit={folder.length > 0}
        onOpenFolder={() => sendRef.current({ type: "openFolder" })}
        onLeaveFolder={() => sendRef.current({ type: "leaveFolder" })}
        onRevealFolder={() => sendRef.current({ type: "revealFolder" })}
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
        onClosePanes={onClosePanes}
        onAbout={() => sendRef.current({ type: "about" })}
        onLoadEngine={() => sendRef.current({ type: "update", op: "file" })}
        onLoadPlugin={() => sendRef.current({ type: "pluginInstall", op: "file" })}
        plugins={plugins}
      />
      {folder || menu === "view" ? (
        <div className="min-h-0 min-w-0 flex-1 overflow-hidden">
          <PaneSlots
            ids={openPaneIds(layout ? idsOf(layout) : [], heldPane.current)}
            render={(id) => {
              if (id === "explorer") return <Explorer folder={folder} voice={voice} tree={tree} shown={explorerFiles} current={pick.active} onFile={openExplorerFile} onSelect={(name) => sendRef.current({ type: "voice", name })} />
              if (id === "file") return <FileList ref={fileListRef} folder={folder} names={names} selected={pick.selected} current={pick.active} onSelect={clickFile} onSelectAll={selectAllFiles} showWav={showWav} />
              if (id === "aliasList") return <AliasList ref={aliasListRef} folder={folder} rows={aliasRows} selected={pick.selected} current={aliasCurrent} onSelect={clickAlias} onSelectAll={selectAllFiles} />
              if (id in graphKinds)
                return (
                  <GraphBand
                    kind={graphKinds[id]!}
                    model={modelRef}
                    held={Boolean(analyzingFile) && sameName(analyzingFile, fileName)}
                    appearance={appearance}
                    pointerBus={pointerBus}
                    register={register}
                    onRange={onRange}
                    onFileStep={stepGraph}
                    onTune={(index, point, time) => {
                      if (analyzingFile && sameName(analyzingFile, fileNameRef.current)) return
                      const key = (["offset", "overlap", "preutter", "consonant", "blank"] as const)[point]
                      if (key) marksRef.current = marksRef.current.map((mark) => (mark.index === index ? { ...mark, [key]: time } : mark))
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
                    iniMissing={id === "otoBand" && oto != null && !oto.hasIni}
                    onCreateFile={() => sendRef.current({ type: "oto", op: "create" })}
                    onSpans={(spans) => {
                      if (analyzingFile && sameName(analyzingFile, fileNameRef.current)) return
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
                    analyzeAfter={analyzeAfter}
                    setAnalyzeAfter={touchRec(setAnalyzeAfter)}
                    onWarnAnalyze={() => setAnalyzeWarn(true)}
                    onPrev={() => moveRec(-1)}
                    onNext={() => moveRec(1)}
                    onNextMissing={moveMissing}
                    onRecord={startRecord}
                    blocked={Boolean(recLine?.error)}
                    monitor={monitor}
                    setMonitor={setMonitor}
                    voice={voice}
                    folders={tree.flatMap((row) => (row.name === "" ? [] : [row.name]))}
                    onVoice={(name) => sendRef.current({ type: "voice", name })}
                    onCreateFolder={(name) => sendRef.current({ type: "voice", op: "create", name })}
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
              if (id === "recScript") return <RecScriptPanel line={recLine} next={recNext} outside={recOutside} />
              if (id === "frq")
                return (
                  <FrqPanel
                    wavs={frqCount.wavs}
                    busy={Boolean(oto?.busy) || frqCount.busy}
                    hasFile={selectedNames.length > 0}
                    selectedNames={selectedNames}
                    mode={frqMode}
                    preutter={frqPreutter}
                    calibrate={frqCalibrate}
                    onMode={(mode) => changeFrq({ mode, preutter: frqPreutter, calibrate: frqCalibrate })}
                    onPreutter={(preutter) => changeFrq({ mode: frqMode, preutter, calibrate: frqCalibrate })}
                    onCalibrate={(calibrate) => changeFrq({ mode: frqMode, preutter: frqPreutter, calibrate })}
                    send={(command) => sendRef.current(command)}
                  />
                )
              if (id === "frqEdit") return <FrqEditor view={frqView} spec={frqSpec} fileName={fileName} folder={folder} appearance={appearance} send={(command) => sendRef.current(command)} />
              if (id === "otoParams") return <OtoTable rows={oto?.rows ?? []} lockedFile={analyzingFile} pulse={sheetPulse} missing={oto != null && !oto.hasIni} warn={onWarn} send={(command) => sendRef.current(command)} />
              if (id === "level") return <LevelPanel bus={bus} />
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
              if (id === "source") return <EffectsPanel effects={effects} folder={folder} voice={voice} files={names} audition={effectAudition} wave={noiseWave} appearance={appearance} busy={Boolean(oto?.busy)} send={(command) => sendRef.current(command)} />
              if (id === "bank") return <BankPanel bank={bank} send={(command) => sendRef.current(command)} />
              if (id === "map") return <MapPanel map={prefixMap} send={(command) => sendRef.current(command)} />
              if (id === "pack") return <PackPanel folder={folder} busy={packBusy} send={(command) => sendRef.current(command)} />
              if (id === "analyze") return <AnalyzePanel busy={Boolean(oto?.busy)} hasSelection={selectedNames.length > 0} onAll={() => setReanalyzeOpen(true)} onSelected={() => setOneOpen(true)} onOtoAll={() => setOtoAllOpen(true)} onOtoSelected={() => setOtoOneOpen(true)} />
              if (id === "oto") return <OtoSettings oto={oto} send={(command) => sendRef.current(command)} />
              if (id === "otoIni") return <OtoIni oto={oto} send={(command) => sendRef.current(command)} />
              if (id.startsWith("plugin.")) {
                const plugin = plugins.find((item) => pluginPaneId(item.id) === id)
                if (!plugin) return null
                const pluginContext: PluginContext = {
                  theme: resolved,
                  accent: accentPaint.fill,
                  scale,
                  file: fileName,
                  selected: selectedNames,
                }
                return <PluginFrame item={plugin} context={pluginContext} onCall={(command) => sendRef.current(command)} bind={bindPlugin} />
              }
              return null
            }}
          >
            <Dock
              layout={layout}
              locked={lockPanels}
              boxes={boxes}
              heldPane={heldPane}
              hostDrag={hostDrag}
              away={dragAway}
              incoming={incoming}
              onDragStart={onDragStart}
              onHide={onHide}
              apiRef={dockApi}
              onChange={(next, persist) => {
                if (persist) commitLayout(next)
                else setLayout(next)
              }}
              onRatio={(next) => commitLayout(next, true)}
              onResizing={(holding) => {
                setLayoutHold(holding)
                if (holding) {
                  window.cancelAnimationFrame(sharpenRef.current)
                  sharpenRef.current = 0
                  for (const band of bands.current) band.holdLayout(true)
                  return
                }
                releaseGraphs()
              }}
            />
          </PaneSlots>
        </div>
      ) : (
        <main className="flex flex-1 flex-col items-center justify-center gap-2 px-6 text-center">
          <img src={wordmark} alt="オトセトラ" className="mb-2 h-auto w-full max-w-sm" />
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
              <button key={item.path} type="button" className="block w-full truncate rounded px-2 py-1 text-left hover:bg-[var(--hover)] active:bg-[var(--pressed)]" title={item.path} onClick={() => sendRef.current({ type: "openRecent", path: item.path })}>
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
              if (creating || name.length === 0 || place.length === 0) return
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
                options={[
                  ["record", "録音から開始"],
                  ["existing", "既存フォルダから開始"],
                ]}
                onChange={(mode) => {
                  setCreateMode(mode)
                  setCreateError("")
                }}
              />
            </div>
            <label className="mt-3 block text-sm" htmlFor="project-place">
              フォルダ
            </label>
            <div className="mt-1 flex gap-2">
              <input
                id="project-place"
                className="field min-w-0 flex-1"
                value={createMode === "record" ? recordPlace : existingPlace}
                placeholder="フォルダのパス"
                onChange={(event) => {
                  if (createMode === "record") setRecordPlace(event.target.value)
                  else {
                    setExistingPlace(event.target.value)
                    setExistingName("")
                  }
                }}
                onBlur={(event) => {
                  if (createMode !== "existing") return
                  const path = event.currentTarget.value.trim()
                  if (path !== event.currentTarget.value) setExistingPlace(path)
                  if (path.length > 0) sendRef.current({ type: "readProjectName", parent: path })
                }}
              />
              <button type="button" className="ghost-button shrink-0" onClick={() => sendRef.current({ type: "pickProjectPlace", which: createMode })}>
                フォルダを選ぶ
              </button>
            </div>
            <label className="mt-3 block text-sm" htmlFor="project-name">
              音源の名前
            </label>
            <input
              id="project-name"
              className="field mt-1 w-full"
              value={createMode === "record" ? recordName : existingName}
              placeholder="音源の名前"
              onChange={(event) => {
                if (createMode === "record") setRecordName(event.target.value)
                else setExistingName(event.target.value)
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
              <button type="submit" className="accent-button flex-1" disabled={creating || (createMode === "record" ? recordName : existingName).trim().length === 0 || (createMode === "record" ? recordPlace : existingPlace).trim().length === 0}>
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
              if (!name) return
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
              <button type="button" className="ghost-button flex-1" onClick={() => setTemplateOpen(false)}>
                キャンセル
              </button>
              <button type="submit" className="accent-button flex-1" disabled={templateName.trim().length === 0}>
                保存
              </button>
            </div>
          </form>
        </div>
      )}
      {analyzeWarn && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/40 p-6">
          <div className="w-full max-w-md rounded-md border border-[var(--line)] bg-[var(--panel)] p-4" role="dialog" aria-modal="true" aria-labelledby="analyze-after-title">
            <h2 id="analyze-after-title" className="text-base font-semibold">
              処理が重くなります
            </h2>
            <p className="mt-2 text-sm">録音が終わるたびに音素解析が始まり、処理が重くなります。</p>
            <div className="mt-4 flex gap-2">
              <button type="button" className="ghost-button flex-1" onClick={() => setAnalyzeWarn(false)}>
                キャンセル
              </button>
              <button
                type="button"
                className="accent-button flex-1"
                onClick={() => {
                  touchRec(setAnalyzeAfter)(true)
                  setAnalyzeWarn(false)
                }}
              >
                オンにする
              </button>
            </div>
          </div>
        </div>
      )}
      {reanalyzeOpen && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/40 p-6">
          <div className="w-full max-w-md rounded-md border border-[var(--line)] bg-[var(--panel)] p-4">
            <h2 className="text-base font-semibold">すべてのデータを解析します</h2>
            <p className="mt-2 text-sm">フォルダ内の WAV をすべて解析します。</p>
            <div className="mt-4 flex gap-2">
              <button type="button" className="ghost-button flex-1" onClick={() => setReanalyzeOpen(false)}>
                いいえ
              </button>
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
            <p className="mt-2 text-sm">{selectedNames.length > 1 ? `${selectedNames.length} 件を解析し、いまの結果へ足します。` : `${selectedNames[0] ?? fileName} を解析し、いまの結果へ足します。`}</p>
            <div className="mt-4 flex gap-2">
              <button type="button" className="ghost-button flex-1" onClick={() => setOneOpen(false)}>
                いいえ
              </button>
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
              <button type="button" className="ghost-button flex-1" onClick={() => setOtoAllOpen(false)}>
                いいえ
              </button>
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
            <p className="mt-2 text-sm">{selectedNames.length > 1 ? `${selectedNames.length} 件の区間を oto.ini から作り、いまの結果へ足します。` : `${selectedNames[0] ?? fileName} の区間を oto.ini から作り、いまの結果へ足します。`}</p>
            <div className="mt-4 flex gap-2">
              <button type="button" className="ghost-button flex-1" onClick={() => setOtoOneOpen(false)}>
                いいえ
              </button>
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
              <button type="button" className="ghost-button flex-1" onClick={() => setOverwriteWav(null)}>
                キャンセル
              </button>
              <button
                type="button"
                className="accent-button flex-1"
                onClick={() => {
                  const line = recIndexRef.current == null ? null : recListRef.current?.lines[recIndexRef.current]
                  setOverwriteWav(null)
                  if (line) sendRecord(line.sing)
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
              tone,
              accent: accent ?? defaultAccent(resolved),
              accentCustom: accent != null,
              colors: chrome,
              scale,
              lockPanels,
              startupPanels,
              startupTemplate,
              templates: layoutTemplates,
              savedThemes,
              themePick,
              onTheme: chooseTheme,
              onAccent: chooseAccent,
              onChrome: chooseChrome,
              onResetChrome: resetChrome,
              onResetColors: resetColors,
              onSaveTheme: () => sendRef.current({ type: "themeFile", op: "save" }),
              onLoadTheme: () => sendRef.current({ type: "themeFile", op: "load" }),
              onApplyTheme: (path) => {
                setThemePick(path)
                sendRef.current({ type: "themeFile", op: "apply", path })
              },
              onScale: chooseScale,
              onLockPanels: chooseLock,
              onStartup: chooseStartup,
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
              wav: wavConvert,
              onWav: (next) => {
                setWavConvert(next)
                sendRef.current({ type: "wavConvert", ...next })
              },
            },
            {
              groups: templateGroups(layoutTemplates, presetLists, keptFiles),
              onRename: (group, name, to) => sendCatalog(group, { op: "rename", name, to }),
              onDelete: (group, name) => sendCatalog(group, { op: "delete", name }),
              onMove: (group, name, to) => sendCatalog(group, { op: "move", name, to }),
              onSave: (group, picked) => sendRef.current(picked ? { type: "templateFile", op: "save", group, names: picked.names, fileName: picked.fileName } : { type: "templateFile", op: "save", group }),
              onLoad: (group) => sendRef.current({ type: "templateFile", op: "load", group }),
            },
            { showWav, onShowWav: chooseShowWav, explorerFiles, onExplorerFiles: chooseExplorerFiles, specPalette, onSpecPalette: chooseSpecPalette },
          )}
          onClose={() => setSettings(false)}
        />
      )}
      {about && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/40 p-6">
          <div
            role="dialog"
            aria-modal="true"
            aria-label="バージョン情報"
            className="w-full max-w-md rounded-md border border-[var(--line)] bg-[var(--panel)] p-4"
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                event.preventDefault()
                setAbout(null)
              }
            }}
          >
            <h2 className="text-base font-semibold">バージョン情報</h2>
            <dl className="mt-3 text-sm">
              <div className="flex gap-4 py-1">
                <dt className="w-24 shrink-0 text-[var(--muted)]">バージョン</dt>
                <dd>{about.version}</dd>
              </div>
              <div className="flex gap-4 py-1">
                <dt className="w-24 shrink-0 text-[var(--muted)]">エンジン</dt>
                <dd>{about.engine}</dd>
              </div>
            </dl>
            <div className="mt-4 flex justify-end">
              <button type="button" className="accent-button" autoFocus onClick={() => setAbout(null)}>
                閉じる
              </button>
            </div>
          </div>
        </div>
      )}
      {pluginPrompt?.phase === "replace" && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/40 p-6">
          <div
            role="dialog"
            aria-modal="true"
            aria-label={pluginPrompt.title}
            className="w-full max-w-md rounded-md border border-[var(--line)] bg-[var(--panel)] p-4"
            onKeyDown={(event) => {
              if (event.key !== "Escape") return
              event.preventDefault()
              setPluginPrompt(null)
              sendRef.current({ type: "pluginInstall", op: "cancel" })
            }}
          >
            <h2 className="text-base font-semibold">{pluginPrompt.title}</h2>
            <p className="mt-2 text-sm">同じプラグインを置き換えます。</p>
            <div className="mt-4 flex gap-2">
              <button
                type="button"
                className="ghost-button flex-1"
                onClick={() => {
                  setPluginPrompt(null)
                  sendRef.current({ type: "pluginInstall", op: "cancel" })
                }}
              >
                キャンセル
              </button>
              <button
                type="button"
                className="accent-button flex-1"
                onClick={() => {
                  setPluginPrompt(null)
                  sendRef.current({ type: "pluginInstall", op: "replace" })
                }}
              >
                置き換える
              </button>
            </div>
          </div>
        </div>
      )}
      {pluginPrompt?.phase === "failed" && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/40 p-6">
          <div
            role="dialog"
            aria-modal="true"
            aria-label={pluginPrompt.title}
            className="w-full max-w-md rounded-md border border-[var(--line)] bg-[var(--panel)] p-4"
            onKeyDown={(event) => {
              if (event.key !== "Escape") return
              event.preventDefault()
              setPluginPrompt(null)
            }}
          >
            <h2 className="text-base font-semibold">{pluginPrompt.title}</h2>
            <p className="mt-2 whitespace-pre-wrap text-sm">{pluginPrompt.body}</p>
            <div className="mt-4 flex justify-end">
              <button type="button" className="ghost-button" onClick={() => setPluginPrompt(null)}>
                閉じる
              </button>
            </div>
          </div>
        </div>
      )}
      {updatePrompt && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/40 p-6">
          <div className="w-full max-w-md rounded-md border border-[var(--line)] bg-[var(--panel)] p-4">
            <h2 className="text-base font-semibold">{updatePrompt.title}</h2>
            <p className="mt-2 whitespace-pre-wrap text-sm">{updatePrompt.body}</p>
            <div className="mt-4 flex justify-end">
              <button type="button" className="ghost-button" onClick={() => setUpdatePrompt(null)}>
                閉じる
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
