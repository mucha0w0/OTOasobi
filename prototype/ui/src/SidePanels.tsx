import { useCallback, useEffect, useRef, useState } from "react"
import { bitmapRatio, canvasContext, shouldReplaceBitmap } from "./bitmap"
import { IconButton, IconNext, IconPlay, IconPrev, IconRecord, IconSkip, IconStop } from "./IconButton"
import { drawPeaks } from "./drawPeaks"
import type { CaptureEvent, PageCommand } from "./protocol"
import type { LiveBus } from "./live"
import { Segmented } from "./Segmented"

const notes = ["C3", "D3", "E3", "F3", "G3", "A3", "B3", "C4", "D4", "E4", "F4", "G4", "A4", "B4", "C5", "D5", "E5", "F5", "G5", "A5", "B5", "C6"]

export function RecPanel({
  bus,
  waiting,
  session,
  advance,
  setAdvance,
  useGuide,
  setUseGuide,
  analyzeAfter,
  setAnalyzeAfter,
  onWarnAnalyze,
  onPrev,
  onNext,
  onNextMissing,
  onRecord,
  blocked,
  monitor,
  setMonitor,
  voice,
  folders,
  onVoice,
  onCreateFolder,
  send,
}: {
  bus: LiveBus
  waiting: boolean
  session: boolean
  advance: boolean
  setAdvance: (value: boolean) => void
  useGuide: boolean
  setUseGuide: (value: boolean) => void
  analyzeAfter: boolean
  setAnalyzeAfter: (value: boolean) => void
  onWarnAnalyze: () => void
  onPrev: () => void
  onNext: () => void
  onNextMissing: () => void
  onRecord: (stop: boolean) => void
  blocked?: boolean
  monitor: boolean
  setMonitor: (on: boolean) => void
  voice: string
  folders: string[]
  onVoice: (name: string) => void
  onCreateFolder: (name: string) => void
  send: (command: PageCommand) => void
}) {
  const capture = useCapture(bus)
  const recording = capture?.recording ?? false
  const [naming, setNaming] = useState(false)
  const [folderName, setFolderName] = useState("")
  const pendingFolder = useRef<string | null>(null)
  useEffect(() => {
    if (pendingFolder.current != null && voice === pendingFolder.current) {
      pendingFolder.current = null
      setNaming(false)
    }
  }, [voice])
  const known = folders.includes(voice)
  return (
    <div className="flex h-full flex-col text-sm">
      <div className="flex flex-1 flex-col gap-3 overflow-auto p-3">
        <label className="grid gap-1">
          保存場所
          <select
            className="field"
            value={voice}
            onChange={(event) => {
              const value = event.target.value
              if (value === "\u0000") {
                setNaming(true)
                setFolderName("")
                return
              }
              setNaming(false)
              pendingFolder.current = null
              if (value !== voice) onVoice(value)
            }}
          >
            <option value="">root</option>
            {folders.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
            {voice.length > 0 && !known && <option value={voice}>{voice}</option>}
            <option value={"\u0000"}>新しいフォルダ</option>
          </select>
        </label>
        {naming && (
          <form
            className="grid gap-2"
            onSubmit={(event) => {
              event.preventDefault()
              const name = folderName.trim()
              if (name.length === 0) return
              pendingFolder.current = name
              onCreateFolder(name)
            }}
          >
            <input className="field" aria-label="フォルダ名" value={folderName} autoFocus onChange={(event) => setFolderName(event.target.value)} />
            <div className="flex gap-2">
              <button
                type="button"
                className="ghost-button flex-1"
                onClick={() => {
                  pendingFolder.current = null
                  setNaming(false)
                }}
              >
                キャンセル
              </button>
              <button type="submit" className="accent-button flex-1" disabled={folderName.trim().length === 0}>
                作成
              </button>
            </div>
          </form>
        )}
        <label className="flex gap-2">
          <input type="checkbox" checked={useGuide} onChange={(event) => setUseGuide(event.target.checked)} />
          ガイドBGMを使用する
        </label>
        <label className="flex gap-2">
          <input
            type="checkbox"
            checked={monitor}
            onChange={(event) => {
              setMonitor(event.target.checked)
              send({ type: "monitor", on: event.target.checked })
            }}
          />
          入力を聴く
        </label>
        {capture?.listenError && <p className="text-[var(--danger)]">{capture.listenError}</p>}
        <label className="flex gap-2">
          <input type="checkbox" checked={advance} onChange={(event) => setAdvance(event.target.checked)} />
          自動で次の録音を開始する
        </label>
        <label className="flex gap-2">
          <input
            type="checkbox"
            checked={analyzeAfter}
            onChange={(event) => {
              if (event.target.checked) onWarnAnalyze()
              else setAnalyzeAfter(false)
            }}
          />
          録音したら解析する
        </label>
      </div>
      <div className="flex gap-2 border-t border-[var(--line)] p-3">
        <IconButton label="前へ" onClick={onPrev}>
          <IconPrev />
        </IconButton>
        <IconButton label="次へ" onClick={onNext}>
          <IconNext />
        </IconButton>
        <IconButton label="次の未録音" onClick={onNextMissing}>
          <IconSkip />
        </IconButton>
        <IconButton label={recording || waiting || session ? "停止" : "録音"} accent disabled={Boolean(blocked) && !recording && !waiting && !session} onClick={() => onRecord(recording || waiting || session)}>
          {recording || waiting || session ? <IconStop /> : <IconRecord />}
        </IconButton>
      </div>
    </div>
  )
}

export type GuideFileState = {
  manual: boolean
  path: string
  label: string
  recent: { path: string; label: string }[]
}

function formatMoraBeats(value: number): string {
  const text = Number.isInteger(value) ? String(value) : value.toFixed(2).replace(/\.?0+$/, "")
  return `${text}拍`
}

export function GuidePanel({
  guide,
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
  playing,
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
  send,
}: {
  guide: GuideFileState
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
  playing: boolean
  setNote: (value: string) => void
  setSemitones: (value: number) => void
  setSpeed: (value: number) => void
  setVolume: (value: number) => void
  setCountBeats: (value: number) => void
  setCountBeatsAfter: (value: number) => void
  setBpm: (value: number) => void
  setMoras: (value: number) => void
  setMoraBeats: (value: number) => void
  setRecStartAfter: (value: number) => void
  setRecEndBefore: (value: number) => void
  send: (command: PageCommand) => void
}) {
  const timingSliders = (
    <>
      <label className="grid gap-1">
        <span className="flex justify-between">
          録音開始位置
          <span className="num text-[var(--muted)]">{recStartAfter.toFixed(1)} s</span>
        </span>
        <input type="range" min={0} max={3} step={0.1} value={recStartAfter} onChange={(event) => setRecStartAfter(Number(event.target.value))} />
      </label>
      <label className="grid gap-1">
        <span className="flex justify-between">
          録音終了位置
          <span className="num text-[var(--muted)]">{recEndBefore.toFixed(1)} s</span>
        </span>
        <input type="range" min={0} max={3} step={0.1} value={recEndBefore} onChange={(event) => setRecEndBefore(Number(event.target.value))} />
      </label>
    </>
  )
  return (
    <div className="flex h-full flex-col text-sm">
      <div className="flex flex-1 flex-col gap-3 overflow-auto p-3">
        <label className="grid gap-1">
          <span className="flex justify-between">
            ガイドの大きさ
            <span className="num text-[var(--muted)]">{Math.round(volume * 100)}%</span>
          </span>
          <input type="range" min={0} max={1} step={0.01} value={volume} onChange={(event) => setVolume(Number(event.target.value))} />
        </label>
        <Segmented
          label="ガイドの種類"
          value={guide.manual ? "manual" : "file"}
          onChange={(value) => send({ type: "guideFile", manual: value === "manual" })}
          options={[
            ["file", "ファイルを選ぶ"],
            ["manual", "自分で設定する"],
          ]}
        />
        {guide.manual ? (
          <>
            <label className="grid gap-1">
              音程
              <select className="field" value={note} onChange={(event) => setNote(event.target.value)}>
                {notes.map((item) => (
                  <option key={item}>{item}</option>
                ))}
              </select>
            </label>
            <label className="grid gap-1">
              <span className="flex justify-between">
                モーラ数
                <span className="num text-[var(--muted)]">{moras}</span>
              </span>
              <input type="range" min={1} max={16} step={1} value={moras} onChange={(event) => setMoras(Number(event.target.value))} />
            </label>
            <label className="grid gap-1">
              <span className="flex justify-between">
                発声前のカウント数
                <span className="num text-[var(--muted)]">{countBeats}</span>
              </span>
              <input type="range" min={1} max={16} step={1} value={countBeats} onChange={(event) => setCountBeats(Number(event.target.value))} />
            </label>
            <label className="grid gap-1">
              <span className="flex justify-between">
                発声後のカウント数
                <span className="num text-[var(--muted)]">{countBeatsAfter}</span>
              </span>
              <input type="range" min={0} max={16} step={1} value={countBeatsAfter} onChange={(event) => setCountBeatsAfter(Number(event.target.value))} />
            </label>
            <label className="grid gap-1">
              <span className="flex justify-between">
                BPM
                <span className="num text-[var(--muted)]">{bpm}</span>
              </span>
              <input type="range" min={40} max={240} step={1} value={bpm} onChange={(event) => setBpm(Number(event.target.value))} />
            </label>
            <label className="grid gap-1">
              <span className="flex justify-between">
                テンポ
                <span className="num text-[var(--muted)]">{formatMoraBeats(moraBeats)}</span>
              </span>
              <input type="range" min={0.25} max={4} step={0.05} value={moraBeats} onChange={(event) => setMoraBeats(Number(event.target.value))} />
            </label>
            {timingSliders}
          </>
        ) : (
          <>
            <label className="grid gap-1">
              ファイル
              <select className="field" value={guide.path} onChange={(event) => send({ type: "guideFile", path: event.target.value })}>
                <option value="">選択しない</option>
                {guide.recent.map((item) => (
                  <option key={item.path} value={item.path}>
                    {item.label}
                  </option>
                ))}
                {guide.path && !guide.recent.some((item) => item.path === guide.path) && <option value={guide.path}>{guide.label || guide.path}</option>}
              </select>
            </label>
            <button type="button" className="ghost-button" onClick={() => send({ type: "guideFile", pick: true })}>
              ファイルから選ぶ
            </button>
            <label className="grid gap-1">
              <span className="flex justify-between">
                再生速度
                <span className="num text-[var(--muted)]">{Math.round(speed * 100)}%</span>
              </span>
              <input type="range" min={0.5} max={2} step={0.05} value={speed} onChange={(event) => setSpeed(Number(event.target.value))} />
            </label>
            <label className="grid gap-1">
              <span className="flex justify-between">
                音程
                <span className="num text-[var(--muted)]">{semitones} 半音</span>
              </span>
              <input type="range" min={-12} max={12} step={1} value={semitones} onChange={(event) => setSemitones(Number(event.target.value))} />
            </label>
            {timingSliders}
          </>
        )}
      </div>
      <div className="flex border-t border-[var(--line)] p-3">
        <IconButton label={playing ? "停止" : "ガイドを聴く"} accent onClick={() => send(playing ? { type: "guideStop" } : { type: "guide", note, semitones, speed, volume, bpm, moras, moraBeats, countBeats, countBeatsAfter })}>
          {playing ? <IconStop /> : <IconPlay />}
        </IconButton>
      </div>
    </div>
  )
}

export function LevelPanel({ bus }: { bus: LiveBus }) {
  const capture = useCapture(bus)
  return <LevelMeter peak={capture?.peak ?? 0} />
}

export function MonitorPanel({ bus, appearance, unrecorded, wave, name, playing, position, send }: { bus: LiveBus; appearance: string; unrecorded: boolean; wave: { lo: number[]; hi: number[]; duration: number } | null; name: string; playing: boolean; position: number; send: (command: PageCommand) => void }) {
  const capture = useCapture(bus)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const bindCanvas = useCallback((node: HTMLCanvasElement | null) => {
    canvasRef.current = node
    if (node) canvasContext(node)
  }, [])
  const live = capture?.recording ?? false
  const shown = live ? null : wave
  const missing = !live && shown == null && unrecorded
  const canPlay = !live && shown != null && shown.duration > 0 && shown.lo.length > 0

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const width = canvas.clientWidth
    const height = canvas.clientHeight
    if (width <= 0 || height <= 0) return
    const ratio = bitmapRatio()
    const nextWidth = Math.max(1, Math.floor(width * ratio))
    const nextHeight = Math.max(1, Math.floor(height * ratio))
    if (shouldReplaceBitmap(false, canvas.width, canvas.height, nextWidth, nextHeight)) {
      canvas.width = nextWidth
      canvas.height = nextHeight
    }
    const ctx = canvasContext(canvas)
    if (!ctx) return
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
    ctx.clearRect(0, 0, width, height)
    if (missing) return
    const peaks = live ? capture : shown
    if (peaks) drawPeaks(ctx, width, height, peaks.lo, peaks.hi, getCss("--wave"))
    if (shown && shown.duration > 0 && playing) {
      const x = Math.min(width, Math.max(0, (width * position) / shown.duration))
      ctx.fillStyle = getCss("--accent")
      ctx.fillRect(x, 0, 2, height)
    }
  }, [capture, appearance, shown, live, missing, playing, position])

  return (
    <div className="relative h-full min-h-0 bg-[var(--canvas)]">
      <canvas ref={bindCanvas} className="h-full w-full" />
      {missing && <p className="pointer-events-none absolute inset-0 flex items-center justify-center text-sm text-[var(--muted)]">録音されていません</p>}
      <div className="monitor-bar">
        <button type="button" className="ghost-button monitor-play" aria-label={playing ? "停止" : "再生"} title={playing ? "停止" : "再生"} disabled={!canPlay} onClick={() => send(playing ? { type: "take", op: "stop" } : { type: "take", op: "play", name })}>
          {playing ? <IconStop /> : <IconPlay />}
        </button>
      </div>
    </div>
  )
}

const meterMarks = [0, -3, -6, -9, -12, -15, -18, -20, -24, -30, -36, -42, -48]
const meterMinor = new Set([-3, -9, -15, -20, -30, -42])

function meterTop(db: number): number {
  if (db >= 0) return 0
  if (db <= -48) return 1
  for (let i = 0; i < meterMarks.length - 1; i++) {
    const hi = meterMarks[i]
    const lo = meterMarks[i + 1]
    if (db <= hi && db >= lo) return (i + (hi - db) / (hi - lo)) / (meterMarks.length - 1)
  }
  return 1
}

function formatMeter(db: number): { text: string; color: string } {
  if (db <= -96) return { text: "-∞", color: "#737373" }
  const text = (Math.round(db * 10) / 10).toFixed(1)
  const color = db >= -6 ? "#fca5a5" : db >= -18 ? "#fdba74" : "#86efac"
  return { text, color }
}

function LevelMeter({ peak }: { peak: number }) {
  const db = peak > 0 ? Math.max(-96, 20 * Math.log10(Math.min(1, peak))) : -96
  const level = db <= -48 ? 0 : db >= 0 ? 1 : 1 - meterTop(db)
  const red = meterTop(-6)
  const brown = meterTop(-18) - red
  const readout = formatMeter(db)
  return (
    <div className="level-meter">
      <p className="level-meter-readout num" style={{ color: readout.color }}>
        {readout.text}
        {db > -96 && <span className="level-meter-unit">dB</span>}
      </p>
      <div className="level-meter-range">
        <div className="level-meter-bar">
          <MeterBar level={level} red={red} brown={brown} />
        </div>
        <div className="level-meter-scale">
          {meterMarks.map((mark) => (
            <span key={mark} className={meterMinor.has(mark) ? "level-meter-mark is-minor" : "level-meter-mark"} style={{ top: `${meterTop(mark) * 100}%` }}>
              <span className="num">{mark === 0 ? "0" : mark}</span>
              <i className="level-meter-rule" aria-hidden="true" />
            </span>
          ))}
        </div>
      </div>
    </div>
  )
}

function MeterBar({ level, red, brown }: { level: number; red: number; brown: number }) {
  const covered = (1 - level) * 100
  return (
    <div className="absolute inset-0">
      <div className="absolute inset-0 flex flex-col">
        <div className="bg-[#991b1b]" style={{ height: `${red * 100}%` }} />
        <div className="bg-[#92400e]" style={{ height: `${brown * 100}%` }} />
        <div className="min-h-0 flex-1 bg-[#166534]" />
      </div>
      <div className="absolute inset-x-0 top-0 bg-black" style={{ height: `${covered}%` }}>
        {level > 0 && level < 1 && <div className="absolute inset-x-0 bottom-0 h-px bg-neutral-200" />}
      </div>
    </div>
  )
}

function useCapture(bus: LiveBus) {
  const [capture, setCapture] = useState<CaptureEvent | null>(null)
  useEffect(() => bus.listen(setCapture), [bus])
  return capture
}

function getCss(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || "#222"
}
