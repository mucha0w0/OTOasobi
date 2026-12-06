import { useCallback, useEffect, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react"
import { bitmapRatio, canvasContext } from "./bitmap"
import { layoutHeld, subscribeLayoutHold } from "./layoutHold"
import { IconButton, IconCursor, IconGraph, IconPen } from "./IconButton"
import { clampFrqPixels, dropFrames, fillSpecSheet, frqChanges, frqClampScroll, frqPan, frqPixelLimit, frqPixelMin, frqRow, frqRowMax, frqRowMin, frqRuler, frqScrollToKeepPitch, frqScrollToKeepPoint, frqSelectionStale, frqUnvoiced, frqWheelGesture, frqZoomStep, isBlack, midiOf, noteName, pitchSpan, specX, strokeFrames, strokeFrq } from "./frqRoll"
import type { FrqSpecEvent, FrqViewEvent, PageCommand } from "./protocol"
import { specImage, specSensitivity } from "./specTone"

function localFrame(origin: HTMLDivElement, clientX: number, scrollLeft: number, pixels: number, length: number) {
  const rect = origin.getBoundingClientRect()
  const x = clientX - rect.left + scrollLeft
  return Math.max(0, Math.min(length - 1, Math.floor(x / pixels)))
}

function keyColor(midi: number, dark: boolean) {
  if (dark)
    return isBlack(midi) ? "#141416" : "#3a3a40"
  return isBlack(midi) ? "#e5e7eb" : "#fafafa"
}

// ファイルやフォルダを替えても残す。配置と履歴には入れない。
const frqSession = {
  row: frqRow,
  scale: 1,
  scrollX: 0,
  scrollY: 0,
  placed: false,
  specLevel: 0.5,
  specOpacity: 1,
}

function rememberFrqScroll(x: number, y: number) {
  frqSession.scrollX = x
  frqSession.scrollY = y
  frqSession.placed = true
}

export function FrqEditor({
  view,
  spec,
  fileName,
  folder,
  send,
  appearance,
}: {
  view: FrqViewEvent | null
  spec: FrqSpecEvent | null
  fileName: string
  folder: string
  send: (command: PageCommand) => void
  appearance: string
}) {
  const pianoRef = useRef<HTMLCanvasElement>(null)
  const laneRef = useRef<HTMLCanvasElement>(null)
  const xScrollRef = useRef<HTMLDivElement>(null)
  const yScrollRef = useRef<HTMLDivElement>(null)
  const laneBoxRef = useRef<HTMLDivElement>(null)
  const scrollXRef = useRef(frqSession.scrollX)
  const scrollRef = useRef({ x: frqSession.scrollX, y: frqSession.scrollY })
  const pendingScroll = useRef<{ x: number; y: number } | null>(null)
  const rootRef = useRef<HTMLDivElement>(null)
  const onWheelRef = useRef<(event: WheelEvent) => void>(() => {})
  const bindPiano = useCallback((node: HTMLCanvasElement | null) => {
    pianoRef.current = node
    if (node)
      canvasContext(node)
  }, [])
  const bindLane = useCallback((node: HTMLCanvasElement | null) => {
    laneRef.current = node
    if (node)
      canvasContext(node)
  }, [])
  const [pen, setPen] = useState(false)
  const [marquee, setMarquee] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(null)
  const [showSpec, setShowSpec] = useState(false)
  const [specLevel, setSpecLevel] = useState(frqSession.specLevel)
  const [specOpacity, setSpecOpacity] = useState(frqSession.specOpacity)
  const sendRef = useRef(send)
  sendRef.current = send
  const specSheet = useRef<{ key: string; canvas: HTMLCanvasElement } | null>(null)
  const [selected, setSelected] = useState<number[]>([])
  const [scrollX, setScrollX] = useState(frqSession.scrollX)
  const [scrollY, setScrollY] = useState(frqSession.scrollY)
  const [trackWidth, setTrackWidth] = useState(0)
  const [ink, setInk] = useState<number[] | null>(null)
  const inkFor = useRef("")
  const inkBuf = useRef<number[] | null>(null)
  const paint = useRef(0)
  type PenPoint = { frame: number; midi: number; unvoiced: boolean }
  type Drag = { x: number; y: number; pen: boolean; file: string; base: number[]; points: PenPoint[] }
  const dragRef = useRef<Drag | null>(null)
  const spanRef = useRef({ name: "", high: 0 })
  const [zoom, setZoomState] = useState({ row: frqSession.row, scale: frqSession.scale })
  const setZoom = (next: { row: number; scale: number }) => {
    frqSession.row = next.row
    frqSession.scale = next.scale
    setZoomState(next)
  }
  const row = zoom.row
  const pixelScale = zoom.scale
  const zoomRef = useRef(zoom)
  zoomRef.current = zoom
  const stored = view?.frequency ?? []
  const frequency = ink && inkFor.current === fileName ? ink : stored
  const basePixels = frequency.length === 0 ? 4 : Math.max(2, Math.min(4, 3600 / frequency.length))
  const pixels = clampFrqPixels(basePixels * pixelScale, frequency.length, basePixels)
  const span = pitchSpan(frequency)
  const width = Math.max(1, frequency.length) * pixels
  const pianoHeight = frqRuler + (span.high - span.low + 1) * row
  const cNotes: number[] = []
  for (let midi = Math.ceil(span.low / 12) * 12; midi <= span.high; midi += 12)
    cNotes.push(midi)

  const seenFile = useRef(fileName)
  const editSeq = useRef(0)
  const ownEdits = useRef(new Set<number>())
  const seenFreq = useRef<number[] | null>(null)
  const nextEdit = () => {
    const edit = editSeq.current + 1
    editSeq.current = edit
    ownEdits.current.add(edit)
    return edit
  }
  const commitRef = useRef<(name: string, base: number[], hz: number[]) => void>(() => {})
  commitRef.current = (name, base, hz) => {
    const change = frqChanges(base, hz)
    if (!change || !name)
      return
    sendRef.current({ type: "frq", op: "samples", name, frames: change.frames, hz: change.hz, previous: change.previous, edit: nextEdit() })
  }

  useLayoutEffect(() => {
    if (seenFile.current === fileName)
      return
    const drag = dragRef.current
    seenFile.current = fileName
    dragRef.current = null
    setMarquee(null)
    if (paint.current) {
      window.cancelAnimationFrame(paint.current)
      paint.current = 0
    }
    if (drag?.pen && drag.file !== fileName && inkBuf.current)
      commitRef.current(drag.file, drag.base, inkBuf.current)
    inkBuf.current = null
    inkFor.current = ""
    setInk(null)
  }, [fileName])

  useEffect(() => {
    if (dragRef.current?.pen)
      return
    inkBuf.current = null
    inkFor.current = ""
    setInk(null)
  }, [view?.frequency])

  useEffect(() => () => {
    const drag = dragRef.current
    dragRef.current = null
    if (paint.current)
      window.cancelAnimationFrame(paint.current)
    if (drag?.pen && inkBuf.current)
      commitRef.current(drag.file, drag.base, inkBuf.current)
  }, [])

  useEffect(() => {
    setSelected([])
  }, [view?.name])

  useEffect(() => {
    const next = view?.frequency ?? null
    const before = seenFreq.current
    seenFreq.current = next
    const edit = view?.edit ?? 0
    const own = edit > 0 && ownEdits.current.delete(edit)
    if (frqSelectionStale(before, next, own))
      setSelected((current) => current.length === 0 ? current : [])
  }, [view])

  useEffect(() => {
    if (!showSpec || !view?.name || (view.frequency?.length ?? 0) === 0)
      return
    sendRef.current({ type: "frq", op: "spec" })
  }, [showSpec, view?.name, view?.frequency?.length])

  useLayoutEffect(() => {
    const yScroll = yScrollRef.current
    const xScroll = xScrollRef.current
    if (!yScroll || !view?.name || frequency.length === 0)
      return
    const spanKey = `${folder}\0${view.name}`
    if (spanRef.current.name !== spanKey) {
      const place = !frqSession.placed
      const wantedX = place ? 0 : frqSession.scrollX
      const wantedY = place ? null : frqSession.scrollY
      const centerPitch = frqRuler + (span.high - span.center) * row + row / 2
      spanRef.current = { name: spanKey, high: span.high }
      const align = () => {
        if (!yScroll.isConnected)
          return
        const viewH = yScroll.clientHeight
        const viewW = yScroll.clientWidth
        if (viewH <= 0)
          return
        const top = frqClampScroll(wantedY ?? Math.max(0, centerPitch - viewH / 2), pianoHeight, viewH)
        yScroll.scrollTop = top
        let left = wantedX
        if (xScroll) {
          const track = width + Math.max(0, xScroll.clientWidth - viewW)
          const inner = xScroll.firstElementChild
          if (inner instanceof HTMLElement)
            inner.style.width = `${track}px`
          left = frqClampScroll(wantedX, track, xScroll.clientWidth)
          xScroll.scrollLeft = left
        }
        const nextLeft = xScroll?.scrollLeft ?? left
        const nextTop = yScroll.scrollTop
        scrollXRef.current = nextLeft
        scrollRef.current = { x: nextLeft, y: nextTop }
        rememberFrqScroll(nextLeft, nextTop)
        setScrollX((current) => current === nextLeft ? current : nextLeft)
        setScrollY((current) => current === nextTop ? current : nextTop)
      }
      align()
      const frame = requestAnimationFrame(align)
      return () => cancelAnimationFrame(frame)
    }
    const grown = span.high - spanRef.current.high
    spanRef.current.high = span.high
    if (grown === 0)
      return
    yScroll.scrollTop += grown * row
    scrollRef.current.y = yScroll.scrollTop
    rememberFrqScroll(scrollRef.current.x, yScroll.scrollTop)
    setScrollY(yScroll.scrollTop)
  }, [folder, frequency.length, pianoHeight, row, span.center, span.high, view?.name, width])

  useEffect(() => {
    const yScroll = yScrollRef.current
    const xScroll = xScrollRef.current
    if (!yScroll || !xScroll)
      return
    let frameId = 0
    let pending = 0
    const publish = (next: number) => {
      setTrackWidth((current) => current === next ? current : next)
    }
    const sync = () => {
      pending = width + Math.max(0, xScroll.clientWidth - yScroll.clientWidth)
      if (layoutHeld() || frameId !== 0)
        return
      frameId = window.requestAnimationFrame(() => {
        frameId = 0
        if (layoutHeld())
          return
        publish(pending)
      })
    }
    const stop = subscribeLayoutHold((next) => {
      if (next)
        return
      if (frameId !== 0) {
        window.cancelAnimationFrame(frameId)
        frameId = 0
      }
      publish(pending)
    })
    sync()
    const observer = new ResizeObserver(sync)
    observer.observe(yScroll)
    observer.observe(xScroll)
    return () => {
      stop()
      if (frameId !== 0)
        window.cancelAnimationFrame(frameId)
      observer.disconnect()
    }
  }, [width])

  useEffect(() => {
    const node = rootRef.current
    if (!node)
      return
    const wheel = (event: WheelEvent) => onWheelRef.current(event)
    node.addEventListener("wheel", wheel, { passive: false })
    return () => node.removeEventListener("wheel", wheel)
  }, [])

  useLayoutEffect(() => {
    const pending = pendingScroll.current
    if (!pending)
      return
    pendingScroll.current = null
    const yScroll = yScrollRef.current
    const xScroll = xScrollRef.current
    if (!yScroll || !xScroll)
      return
    const track = width + Math.max(0, xScroll.clientWidth - yScroll.clientWidth)
    const inner = xScroll.firstElementChild
    if (inner instanceof HTMLElement)
      inner.style.width = `${track}px`
    yScroll.scrollTop = pending.y
    xScroll.scrollLeft = pending.x
    const left = xScroll.scrollLeft
    const top = yScroll.scrollTop
    scrollXRef.current = left
    scrollRef.current = { x: left, y: top }
    rememberFrqScroll(left, top)
    setScrollX((current) => current === left ? current : left)
    setScrollY((current) => current === top ? current : top)
    setTrackWidth((current) => current === track ? current : track)
  }, [pianoHeight, width])

  useLayoutEffect(() => {
    const canvas = pianoRef.current
    if (!canvas || frequency.length === 0)
      return
    const ratio = bitmapRatio()
    canvas.width = Math.floor(width * ratio)
    canvas.height = Math.floor(pianoHeight * ratio)
    const ctx = canvasContext(canvas)
    if (!ctx)
      return
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
    const dark = document.documentElement.dataset.theme === "dark"
    ctx.fillStyle = dark ? "#161616" : "#f4f4f5"
    ctx.fillRect(0, 0, width, pianoHeight)
    const chosen = new Set(selected)
    for (let midi = span.low; midi <= span.high; midi++) {
      const y = frqRuler + (span.high - midi) * row
      ctx.fillStyle = keyColor(midi, dark)
      ctx.fillRect(0, y, width, row)
    }
    const background = showSpec && spec && view?.name && spec.name === view.name ? spec : null
    if (background) {
      const band = specX(background.specT0, background.specT1, view?.hop ?? 0, view?.sampleRate ?? 0, frequency.length, width)
      const placed = band && background.specColumns > 0 && Math.abs(band.x) < 1 && Math.abs(band.w - background.specColumns * pixels) < 1
        ? { x: 0, w: background.specColumns * pixels }
        : band
      const sheet = placed ? specSheetFor(background, span.high, placed.w) : null
      if (sheet && placed) {
        ctx.save()
        ctx.imageSmoothingEnabled = false
        ctx.globalAlpha = specOpacity
        ctx.drawImage(sheet, placed.x, frqRuler)
        ctx.globalAlpha = 1
        ctx.beginPath()
        ctx.rect(placed.x, frqRuler, sheet.width, sheet.height)
        ctx.clip()
        const wash = (dark ? 0.28 : 0.16) * specOpacity
        ctx.fillStyle = `rgba(0, 0, 0, ${wash})`
        for (let midi = span.low; midi <= span.high; midi++) {
          if (!isBlack(midi))
            continue
          const y = frqRuler + (span.high - midi) * row
          ctx.fillRect(0, y, width, row)
        }
        ctx.restore()
      }
    }
    const accent = getComputedStyle(document.documentElement).getPropertyValue("--accent").trim() || "#0f766e"
    frequency.forEach((hz, frame) => {
      if (!(hz > 0) || !Number.isFinite(hz))
        return
      const x = frame * pixels
      const y = frqRuler + (span.high - midiOf(hz)) * row
      const dotH = Math.min(6, Math.max(2, row - 2))
      const dotW = pixels >= 2 ? Math.max(2, pixels - 1) : 1
      ctx.fillStyle = chosen.has(frame) ? accent : "#fb923c"
      ctx.fillRect(x, y + (row - dotH) / 2, dotW, dotH)
    })
  }, [appearance, frequency, pianoHeight, pixels, selected, showSpec, spec, specLevel, specOpacity, span.high, span.low, view?.hop, view?.name, view?.sampleRate, width])

  function specSheetFor(background: FrqSpecEvent, high: number, displayWidth: number) {
    const keyHeight = (high - span.low + 1) * row
    const sheetWidth = Math.max(1, Math.round(displayWidth))
    const sensitivity = specSensitivity(specLevel)
    const key = `${background.name}:${background.specColumns}:${background.specRows}:${span.low}:${high}:${background.fmin}:${background.fmax}:${keyHeight}:${sheetWidth}:${sensitivity}`
    const cached = specSheet.current
    if (cached?.key === key)
      return cached.canvas
    const image = specImage(background.indices, background.specColumns, background.specRows, sensitivity)
    if (!image)
      return null
    const canvas = document.createElement("canvas")
    canvas.width = sheetWidth
    canvas.height = keyHeight
    const ctx = canvas.getContext("2d")
    if (!ctx)
      return null
    const out = ctx.createImageData(sheetWidth, keyHeight)
    fillSpecSheet(image.data, image.width, image.height, out.data, sheetWidth, keyHeight, high, background.fmin, background.fmax, row)
    ctx.putImageData(out, 0, 0)
    specSheet.current = { key, canvas }
    return canvas
  }

  useLayoutEffect(() => {
    const canvas = laneRef.current
    if (!canvas || frequency.length === 0)
      return
    const ratio = bitmapRatio()
    canvas.width = Math.floor(width * ratio)
    canvas.height = Math.floor(frqUnvoiced * ratio)
    const ctx = canvasContext(canvas)
    if (!ctx)
      return
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
    const dark = document.documentElement.dataset.theme === "dark"
    ctx.fillStyle = dark ? "#111827" : "#f3f4f6"
    ctx.fillRect(0, 0, width, frqUnvoiced)
    const chosen = new Set(selected)
    const accent = getComputedStyle(document.documentElement).getPropertyValue("--accent").trim() || "#0f766e"
    frequency.forEach((hz, frame) => {
      if (hz > 0 && Number.isFinite(hz))
        return
      const dotW = pixels >= 2 ? Math.max(2, pixels - 1) : 1
      ctx.fillStyle = chosen.has(frame) ? accent : "#9ca3af"
      ctx.fillRect(frame * pixels, (frqUnvoiced - 6) / 2, dotW, 6)
    })
  }, [appearance, frequency, pixels, selected, width])

  function at(clientX: number, clientY: number) {
    const yScroll = yScrollRef.current
    const lane = laneBoxRef.current
    if (!yScroll || frequency.length === 0)
      return { frame: 0, midi: span.low, unvoiced: false }
    const frame = localFrame(yScroll, clientX, scrollXRef.current, pixels, frequency.length)
    if (lane) {
      const box = lane.getBoundingClientRect()
      if (clientY >= box.top && clientY <= box.bottom)
        return { frame, midi: 0, unvoiced: true }
    }
    const rect = yScroll.getBoundingClientRect()
    const y = clientY - rect.top + yScroll.scrollTop
    const midi = Math.max(span.low, Math.min(span.high, span.high - (y - frqRuler) / row))
    return { frame, midi, unvoiced: false }
  }

  function framesIn(x0: number, y0: number, x1: number, y1: number) {
    const yScroll = yScrollRef.current
    if (!yScroll)
      return []
    const yRect = yScroll.getBoundingClientRect()
    const lane = laneBoxRef.current?.getBoundingClientRect()
    const left = Math.min(x0, x1)
    const right = Math.max(x0, x1)
    const top = Math.min(y0, y1)
    const bottom = Math.max(y0, y1)
    const frames: number[] = []
    frequency.forEach((hz, frame) => {
      const x = yRect.left - scrollXRef.current + (frame + 0.5) * pixels
      const voiced = hz > 0 && Number.isFinite(hz)
      const y = voiced
        ? yRect.top - yScroll.scrollTop + frqRuler + (span.high - midiOf(hz) + 0.5) * row
        : lane
          ? (lane.top + lane.bottom) / 2
          : -1
      if (x >= left && x <= right && y >= top && y <= bottom)
        frames.push(frame)
    })
    return frames
  }

  function showInk() {
    if (paint.current)
      return
    paint.current = window.requestAnimationFrame(() => {
      paint.current = 0
      const hz = inkBuf.current
      const drag = dragRef.current
      if (!hz || !drag?.pen)
        return
      inkFor.current = drag.file
      setInk(hz.slice())
    })
  }

  function drawTo(point: PenPoint) {
    const drag = dragRef.current
    const hz = inkBuf.current
    if (!drag?.pen || !hz)
      return
    const last = drag.points[drag.points.length - 1]
    if (last && last.frame === point.frame && last.unvoiced === point.unvoiced && Math.abs(last.midi - point.midi) <= 0.01)
      return
    if (last)
      strokeFrq(hz, last.frame, last.midi, last.unvoiced, point.frame, point.midi, point.unvoiced)
    else
      strokeFrq(hz, point.frame, point.midi, point.unvoiced, point.frame, point.midi, point.unvoiced)
    const from = last ? last.frame : point.frame
    const written = strokeFrames(hz.length, from, point.frame)
    if (written.length > 0) {
      setSelected((current) => {
        const next = dropFrames(current, written)
        return next.length === current.length ? current : next
      })
    }
    drag.points.push(point)
    showInk()
  }

  function pointIn(node: HTMLDivElement, clientX: number, clientY: number) {
    const rect = node.getBoundingClientRect()
    return { x: clientX - rect.left, y: clientY - rect.top }
  }

  function onPointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    if (event.button !== 0 || event.target === xScrollRef.current || event.target === yScrollRef.current)
      return
    const point = at(event.clientX, event.clientY)
    if (pen && frequency.length > 0 && fileName) {
      const base = frequency.slice()
      inkBuf.current = base.slice()
      inkFor.current = fileName
      dragRef.current = { x: event.clientX, y: event.clientY, pen: true, file: fileName, base, points: [] }
      drawTo(point)
      setInk(inkBuf.current.slice())
      event.currentTarget.setPointerCapture(event.pointerId)
      return
    }
    const origin = pointIn(event.currentTarget, event.clientX, event.clientY)
    dragRef.current = { x: event.clientX, y: event.clientY, pen: false, file: fileName, base: [], points: [] }
    setMarquee({ x0: origin.x, y0: origin.y, x1: origin.x, y1: origin.y })
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  function onPointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    const drag = dragRef.current
    if (!drag)
      return
    if (drag.pen) {
      drawTo(at(event.clientX, event.clientY))
      return
    }
    const origin = pointIn(event.currentTarget, event.clientX, event.clientY)
    setMarquee((current) => current ? { ...current, x1: origin.x, y1: origin.y } : current)
  }

  function onPointerUp(event: ReactPointerEvent<HTMLDivElement>) {
    if (paint.current) {
      window.cancelAnimationFrame(paint.current)
      paint.current = 0
    }
    const drag = dragRef.current
    dragRef.current = null
    setMarquee(null)
    if (!drag)
      return
    if (drag.pen) {
      const hz = inkBuf.current
      if (hz) {
        inkFor.current = drag.file
        setInk(hz.slice())
        commitRef.current(drag.file, drag.base, hz)
      }
      return
    }
    setSelected(framesIn(drag.x, drag.y, event.clientX, event.clientY))
  }

  onWheelRef.current = (event: WheelEvent) => {
    if (event.target instanceof Element && event.target.closest(".frq-spec-control")) {
      event.preventDefault()
      return
    }
    if (frequency.length === 0)
      return
    const yScroll = yScrollRef.current
    const xScroll = xScrollRef.current
    if (!yScroll || !xScroll)
      return
    event.preventDefault()
    const gesture = frqWheelGesture(event.deltaX, event.deltaY, event.deltaMode, event.shiftKey, event.ctrlKey)
    const viewH = yScroll.clientHeight
    const viewW = yScroll.clientWidth
    const current = zoomRef.current
    const rowNow = current.row
    const pixelsNow = clampFrqPixels(basePixels * current.scale, frequency.length, basePixels)
    const contentH = frqRuler + (span.high - span.low + 1) * rowNow
    const contentW = Math.max(1, frequency.length) * pixelsNow
    if (gesture.kind === "pan") {
      const top = gesture.y === 0 ? scrollRef.current.y : frqPan(scrollRef.current.y, gesture.y, viewH, contentH)
      const left = gesture.x === 0 ? scrollRef.current.x : frqPan(scrollRef.current.x, gesture.x, viewW, contentW)
      scrollRef.current = { x: left, y: top }
      rememberFrqScroll(left, top)
      if (pendingScroll.current) {
        pendingScroll.current = { x: left, y: top }
        return
      }
      if (gesture.y !== 0)
        yScroll.scrollTop = top
      if (gesture.x !== 0)
        xScroll.scrollLeft = left
      return
    }
    const rect = yScroll.getBoundingClientRect()
    if (gesture.kind === "zoomY") {
      const nextRow = frqZoomStep(rowNow, gesture.notches, frqRowMin, frqRowMax)
      if (nextRow === rowNow)
        return
      const pointerY = event.clientY - rect.top
      const anchored = pointerY >= 0 && pointerY <= rect.height ? pointerY : viewH / 2
      const top = frqClampScroll(
        frqScrollToKeepPitch(scrollRef.current.y, anchored, rowNow, nextRow, frqRuler),
        frqRuler + (span.high - span.low + 1) * nextRow,
        viewH,
      )
      scrollRef.current = { ...scrollRef.current, y: top }
      pendingScroll.current = { ...scrollRef.current }
      rememberFrqScroll(scrollRef.current.x, top)
      const next = { ...current, row: nextRow }
      zoomRef.current = next
      setZoom(next)
      return
    }
    const nextPixels = frqZoomStep(pixelsNow, gesture.notches, frqPixelMin, frqPixelLimit(frequency.length, basePixels))
    if (nextPixels === pixelsNow || !(basePixels > 0))
      return
    const pointerX = Math.min(viewW, Math.max(0, event.clientX - rect.left))
    const left = frqClampScroll(
      frqScrollToKeepPoint(scrollRef.current.x, pointerX, pixelsNow, nextPixels),
      contentW * (nextPixels / pixelsNow),
      viewW,
    )
    scrollRef.current = { ...scrollRef.current, x: left }
    pendingScroll.current = { ...scrollRef.current }
    rememberFrqScroll(left, scrollRef.current.y)
    const next = { ...current, scale: nextPixels / basePixels }
    zoomRef.current = next
    setZoom(next)
  }

  const message = !view
    ? ""
    : view.error
      ? view.error
      : view.missing
        ? "このファイルの .frq はありません。"
        : ""
  const dark = document.documentElement.dataset.theme === "dark"
  const laneColor = dark ? "#111827" : "#f3f4f6"

  return (
    <div ref={rootRef} className="relative flex h-full min-h-0 flex-col text-sm">
      <div className="frq-tools">
        <IconButton label="選択" accent={!pen} onClick={() => setPen(false)}>
          <IconCursor />
        </IconButton>
        <IconButton label="ペン" accent={pen} onClick={() => setPen(true)}>
          <IconPen />
        </IconButton>
        <IconButton label="スペクトログラム" accent={showSpec} onClick={() => setShowSpec((value) => !value)}>
          <IconGraph />
        </IconButton>
        {showSpec && (
          <>
            <label className="frq-spec-control">
              <span>強度</span>
              <input
                type="range"
                min={0}
                max={1}
                step={0.01}
                value={specLevel}
                aria-label="強度"
                title="強度"
                onChange={(event) => {
                  const value = Number(event.target.value)
                  frqSession.specLevel = value
                  setSpecLevel(value)
                }}
              />
            </label>
            <label className="frq-spec-control">
              <span>透明度</span>
              <input
                type="range"
                min={0}
                max={1}
                step={0.01}
                value={specOpacity}
                aria-label="透明度"
                title="透明度"
                onChange={(event) => {
                  const value = Number(event.target.value)
                  frqSession.specOpacity = value
                  setSpecOpacity(value)
                }}
              />
            </label>
          </>
        )}
        <button type="button" className="ghost-button" disabled={selected.length === 0} onClick={() => send({ type: "frq", op: "octave", frames: selected, octaves: 1, edit: nextEdit() })}>
          +12
        </button>
        <button type="button" className="ghost-button" disabled={selected.length === 0} onClick={() => send({ type: "frq", op: "octave", frames: selected, octaves: -1, edit: nextEdit() })}>
          -12
        </button>
        <button type="button" className="ghost-button" disabled={selected.length === 0} onClick={() => send({ type: "frq", op: "clear", frames: selected, edit: nextEdit() })}>
          −
        </button>
      </div>
      {message && <p className="p-3 pt-12 text-[var(--muted)]">{message}</p>}
      {frequency.length > 0 && (
        <div
          className={`${pen ? "frq-pen" : "frq-select"} relative flex min-h-0 flex-1 flex-col touch-none overflow-hidden`}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
        >
          <div className="relative min-h-0 flex-1">
            <div
              ref={yScrollRef}
              className="h-full overflow-x-hidden overflow-y-auto"
              onScroll={(event) => {
                const top = event.currentTarget.scrollTop
                scrollRef.current.y = top
                rememberFrqScroll(scrollRef.current.x, top)
                setScrollY(top)
              }}
            >
              <div style={{ width, height: pianoHeight, transform: `translateX(${-scrollX}px)` }}>
                <canvas ref={bindPiano} style={{ width, height: pianoHeight }} />
              </div>
            </div>
            <div className="pointer-events-none absolute inset-0 overflow-hidden">
              <div className="relative" style={{ height: pianoHeight, transform: `translateY(${-scrollY}px)` }}>
                {cNotes.map((midi) => (
                  <span
                    key={midi}
                    className="absolute left-1.5 text-[11px] leading-[14px] text-[var(--text)]"
                    style={{ top: frqRuler + (span.high - midi) * row }}
                  >
                    {noteName(midi)}
                  </span>
                ))}
              </div>
            </div>
          </div>
          <div ref={laneBoxRef} className="relative shrink-0 overflow-hidden border-t border-[var(--line)]" style={{ height: frqUnvoiced, background: laneColor }}>
            <canvas
              ref={bindLane}
              className="absolute top-0 left-0"
              style={{ width, height: frqUnvoiced, transform: `translateX(${-scrollX}px)` }}
            />
            <span
              className="pointer-events-none absolute inset-y-0 left-0 z-10 flex items-center px-2 text-[11px] text-[var(--text)]"
              style={{ background: laneColor }}
            >
              なし
            </span>
          </div>
          <div
            ref={xScrollRef}
            className="shrink-0 overflow-x-auto overflow-y-hidden"
            onScroll={(event) => {
              const left = event.currentTarget.scrollLeft
              scrollXRef.current = left
              scrollRef.current.x = left
              rememberFrqScroll(left, scrollRef.current.y)
              setScrollX(left)
            }}
          >
            <div style={{ width: trackWidth, height: 1 }} />
          </div>
          {marquee && (marquee.x0 !== marquee.x1 || marquee.y0 !== marquee.y1) && (
            <div
              className="frq-marquee"
              style={{
                left: Math.min(marquee.x0, marquee.x1),
                top: Math.min(marquee.y0, marquee.y1),
                width: Math.abs(marquee.x1 - marquee.x0),
                height: Math.abs(marquee.y1 - marquee.y0),
              }}
            />
          )}
        </div>
      )}
    </div>
  )
}
