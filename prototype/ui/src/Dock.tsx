import { memo, useEffect, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type RefObject } from "react"
import { aimKey, armBox, foreignPreview, hitDrop, type DropAim, type HitLeaf, type HitRegion, type ScreenBox } from "./dockHit"
import { pickTitleResize, type TitleEdge } from "./dockSplit"
import { commitMove, dragSize, idsOf, insertedForeignRect, insertedRect, layoutHits, liftPane, noteDockBoxes, paneTitle, type DockEdge, type LayoutNode, type PaneBox, type PaneRect } from "./layout"
import { IconDown, IconNext, IconPrev, IconUp } from "./IconButton"
import { PaneHost, usePaneSlots } from "./paneSlots"
import { measureFloors, measureSplitters, moveSplitter } from "./splitter"

export type ForeignAim = { edge: DockEdge | null; targetIds: string[]; fill: boolean }

export type DockApi = {
  aimForeign: (pane: string, x: number, y: number) => ForeignAim | null
  span: () => { width: number; height: number } | null
  finishAt: (x: number, y: number) => void
  end: (restore: boolean) => void
  release: () => void
  follow: (x: number, y: number) => void
  hoverForeign: (pane: string, x: number, y: number, width: number, height: number) => void
  endForeign: () => void
}

type IncomingDrag = { pane: string; x: number; y: number; width: number; height: number }

type Props = {
  layout: LayoutNode | null
  locked: boolean
  boxes: { current: Record<string, PaneBox> }
  heldPane: { current: string | null }
  onChange: (next: LayoutNode | null, persist: boolean) => void
  onRatio: (next: LayoutNode) => void
  onResizing: (holding: boolean) => void
  hostDrag?: boolean
  away?: boolean
  incoming?: IncomingDrag | null
  onDragStart?: (id: string, size: PaneBox) => void
  onHide: (id: string) => void
  apiRef?: { current: DockApi | null }
}

type NodeProps = Omit<Props, "layout" | "onChange" | "heldPane" | "boxes" | "onHide"> & {
  layout: LayoutNode
  node: LayoutNode
  path: number[]
  gesture: { current: Gesture }
  onTitleDown: (event: ReactPointerEvent<HTMLDivElement>, id: string) => void
  onClose: (id: string) => void
}

type DragSession = {
  id: string
  title: string
  origin: LayoutNode
  startX: number
  startY: number
  moving: boolean
  hits: [HitLeaf[], HitRegion[]] | null
  dock: DOMRect | null
  aimKey: string
  drop: DropAim | null
  rects: Map<string, PaneRect>
  quiet: boolean
  stop: (() => void) | null
}

type Gesture = {
  splitter: boolean
  frame: HTMLElement | null
  live: LayoutNode | null
}

export function Dock({ layout, locked, boxes, heldPane, onChange, onRatio, onResizing, hostDrag, away, incoming, onDragStart, onHide, apiRef }: Props) {
  const hostDragRef = useRef(hostDrag)
  hostDragRef.current = hostDrag
  const rootRef = useRef<HTMLDivElement>(null)
  const ghostRef = useRef<HTMLDivElement>(null)
  const ghostAt = useRef(0)
  const foreignLive = useRef(false)
  const foreignKey = useRef("")
  const foreignPoint = useRef<{ pane: string; x: number; y: number; width: number; height: number } | null>(null)
  const foreignFrame = useRef(0)
  const originRef = useRef<DOMRect | null>(null)
  const dragRef = useRef<DragSession | null>(null)
  const gesture = useRef<Gesture>({ splitter: false, frame: null, live: null })
  const slots = usePaneSlots()
  const awayRef = useRef(away)
  awayRef.current = away
  const [localAim, setLocalAim] = useState<DropAim | null>(null)
  const [foreignAim, setForeignAim] = useState<DropAim | null>(null)

  useLayoutEffect(() => {
    const current = gesture.current
    if (current.splitter && current.frame && current.live) applyLayout(current.frame, current.live)
    if (current.splitter) return
    const root = rootRef.current
    if (!root) return
    const seen: Record<string, PaneBox> = {}
    for (const section of root.querySelectorAll<HTMLElement>("[data-pane]")) {
      const id = section.dataset.pane
      if (!id) continue
      const box = { width: section.clientWidth, height: section.clientHeight }
      boxes.current[id] = box
      seen[id] = box
      const host = section.querySelector<HTMLElement>("[data-pane-host]")
      if (host) slots?.remember(id, host.clientWidth, host.clientHeight)
    }
    const dock = root.getBoundingClientRect()
    if (!heldPane.current && dock.width >= 1 && dock.height >= 1) noteDockBoxes(seen, { width: dock.width, height: dock.height })
  })

  function onTitleDown(event: ReactPointerEvent<HTMLDivElement>, id: string) {
    if (locked || event.button !== 0 || !layout) return
    const session: DragSession = {
      id,
      title: paneTitle(id),
      origin: layout,
      startX: event.clientX,
      startY: event.clientY,
      moving: false,
      hits: null,
      dock: null,
      aimKey: "",
      drop: null,
      rects: new Map(),
      quiet: false,
      stop: null,
    }
    dragRef.current = session
    const title = event.currentTarget
    const pointerId = event.pointerId
    title.setPointerCapture(pointerId)
    let point: { x: number; y: number } | null = null
    let frameId = 0
    let stopListen = () => {}
    const flush = () => {
      frameId = 0
      const current = dragRef.current
      const at = point
      if (!current || !at || current.quiet) return
      if (!current.moving) {
        const dx = at.x - current.startX
        const dy = at.y - current.startY
        if (dx * dx + dy * dy < 16) return
        const root = rootRef.current
        const dock = root?.getBoundingClientRect() ?? null
        const span = dock && dock.width >= 1 && dock.height >= 1 ? { width: dock.width, height: dock.height } : undefined
        const lifted = liftPane(current.origin, current.id, span)
        current.moving = true
        current.dock = dock
        current.hits = lifted && dock ? filledHits(lifted, dock) : null
        originRef.current = dock
        heldPane.current = current.id
        showGhost(at.x, at.y, current.title)
        document.documentElement.classList.add("dragging")
        onResizing(true)
        onChange(lifted, false)
        const box = boxes.current[current.id] ?? { width: 160, height: 160 }
        const dockBox = current.dock
        onDragStart?.(current.id, dockBox && dockBox.width >= 1 && dockBox.height >= 1 ? dragSize(current.id, box, { width: dockBox.width, height: dockBox.height }) : box)
      }
      paintAt(current, at)
    }
    const move = (ev: PointerEvent) => {
      point = { x: ev.clientX, y: ev.clientY }
      if (frameId === 0) frameId = window.requestAnimationFrame(flush)
    }
    const up = (ev: PointerEvent) => {
      point = { x: ev.clientX, y: ev.clientY }
      flush()
      const current = dragRef.current
      stopListen()
      if (current?.quiet) {
        clearChrome()
        return
      }
      // ボタンが押されたまま窓をまたぐと pointerup が先に来ることがある。ホストが離すまで名前は残す。
      if (hostDragRef.current && current?.moving) return
      clearChrome()
      dragRef.current = null
      if (!current?.moving) {
        heldPane.current = null
        onResizing(false)
        return
      }
      const hit = current.drop
      const span = current.dock && current.dock.width >= 1 && current.dock.height >= 1 ? { width: current.dock.width, height: current.dock.height } : undefined
      const next = commitMove(current.origin, current.id, hit?.edge && hit.targetIds.length ? hit.targetIds : null, hit?.edge ?? null, span)
      heldPane.current = null
      onChange(next, true)
      window.requestAnimationFrame(() => window.requestAnimationFrame(() => onResizing(false)))
    }
    stopListen = () => {
      window.removeEventListener("pointermove", move)
      window.removeEventListener("pointerup", up)
      if (title.hasPointerCapture(pointerId)) title.releasePointerCapture(pointerId)
      if (frameId !== 0) window.cancelAnimationFrame(frameId)
      frameId = 0
    }
    session.stop = () => stopListen()
    window.addEventListener("pointermove", move)
    window.addEventListener("pointerup", up)
  }

  function clearChrome() {
    document.documentElement.classList.remove("dragging")
    dismissGhost()
    setLocalAim(null)
  }

  function showGhost(x: number, y: number, title: string) {
    ghostAt.current = performance.now()
    placeGhost(ghostRef.current, x, y, title)
  }

  function dismissGhost() {
    ghostAt.current = 0
    hideGhost(ghostRef.current)
  }

  function paintAt(current: DragSession, at: { x: number; y: number }, force = false) {
    if (current.quiet) return
    if (!force && awayRef.current) {
      dismissGhost()
      if (current.aimKey !== "") {
        current.aimKey = ""
        current.drop = null
        setLocalAim(null)
      }
      return
    }
    showGhost(at.x, at.y, current.title)
    const hit = current.hits ? hitDrop(current.hits[0], current.hits[1], current.id, at.x, at.y) : null
    const shown = hit ? withInsert(current, hit) : null
    current.drop = shown
    const key = aimKey(shown)
    if (key === current.aimKey) return
    current.aimKey = key
    setLocalAim(shown)
  }

  // ポインタが窓の外で切れたあとも、カーソルがこの窓に戻ったら名前を追従させる。
  function follow(x: number, y: number) {
    const current = dragRef.current
    if (!current?.moving || current.quiet) return
    if (performance.now() - ghostAt.current < 40) return
    paintAt(current, { x, y }, true)
  }

  function end(restore: boolean) {
    const current = dragRef.current
    current?.stop?.()
    dragRef.current = null
    clearChrome()
    heldPane.current = null
    onResizing(false)
    if (restore && current?.moving) onChange(current.origin, false)
  }

  function release() {
    const current = dragRef.current
    if (current) current.quiet = true
    current?.stop?.()
    clearChrome()
  }

  function finishAt(x: number, y: number) {
    const current = dragRef.current
    current?.stop?.()
    dragRef.current = null
    clearChrome()
    if (!current?.moving) {
      heldPane.current = null
      onResizing(false)
      return
    }
    const hit = current.hits ? hitDrop(current.hits[0], current.hits[1], current.id, x, y) : null
    const shown = hit ? withInsert(current, hit) : null
    const span = current.dock && current.dock.width >= 1 && current.dock.height >= 1 ? { width: current.dock.width, height: current.dock.height } : undefined
    const next = commitMove(current.origin, current.id, shown?.edge && shown.targetIds.length ? shown.targetIds : null, shown?.edge ?? null, span)
    heldPane.current = null
    onChange(next, true)
    window.requestAnimationFrame(() => window.requestAnimationFrame(() => onResizing(false)))
  }

  function span() {
    const dock = rootRef.current?.getBoundingClientRect()
    if (!dock || dock.width < 1 || dock.height < 1) return null
    return { width: dock.width, height: dock.height }
  }

  function aimForeign(pane: string, x: number, y: number): ForeignAim | null {
    const dock = rootRef.current?.getBoundingClientRect()
    if (!dock) return null
    const inside = x >= dock.left && y >= dock.top && x <= dock.right && y <= dock.bottom
    if (!inside) return null
    if (!layout) return { edge: null, targetIds: [], fill: true }
    const hits = filledHits(layout, dock)
    const hit = hitDrop(hits[0], hits[1], pane, x, y)
    if (!hit?.edge || hit.targetIds.length === 0) return null
    return { edge: hit.edge, targetIds: hit.targetIds, fill: false }
  }

  // 名前は描画フレームに合わせる。予告の再描画は、当たりが変わったときだけ。
  function hoverForeign(pane: string, x: number, y: number, width: number, height: number) {
    foreignPoint.current = { pane, x, y, width, height }
    if (foreignFrame.current !== 0) return
    foreignFrame.current = window.requestAnimationFrame(flushForeign)
  }

  function flushForeign() {
    foreignFrame.current = 0
    const point = foreignPoint.current
    if (!point) return
    showGhost(point.x, point.y, paneTitle(point.pane))
    const dock = rootRef.current?.getBoundingClientRect()
    if (!dock) return
    originRef.current = dock
    const aim = foreignAimAt(dock, point, false)
    const key = aimKey(aim)
    if (foreignLive.current && key === foreignKey.current) return
    const placed = foreignAimAt(dock, point, true)
    foreignLive.current = true
    foreignKey.current = key
    setForeignAim(placed)
  }

  function foreignAimAt(dock: DOMRect, point: { pane: string; x: number; y: number; width: number; height: number }, place: boolean): DropAim | null {
    if (!layout) {
      const inside = point.x >= dock.left && point.y >= dock.top && point.x <= dock.right && point.y <= dock.bottom
      return inside ? { edge: null, targetIds: [], highlight: { x: dock.left, y: dock.top, width: dock.width, height: dock.height }, arms: null, hot: true } : null
    }
    const hits = filledHits(layout, dock)
    const hit = foreignPreview(hitDrop(hits[0], hits[1], point.pane, point.x, point.y))
    if (!place || !hit?.edge) return hit
    const rect = insertedForeignRect(layout, point.pane, hit.targetIds, hit.edge, { width: dock.width, height: dock.height }, { width: point.width, height: point.height })
    const highlight = rect ? { x: dock.left + rect.x, y: dock.top + rect.y, width: rect.width, height: rect.height } : hit.highlight
    return { ...hit, highlight }
  }

  function endForeign() {
    if (foreignFrame.current !== 0) window.cancelAnimationFrame(foreignFrame.current)
    foreignFrame.current = 0
    foreignPoint.current = null
    if (!foreignLive.current) return
    foreignLive.current = false
    foreignKey.current = ""
    if (!dragRef.current?.moving) dismissGhost()
    setForeignAim(null)
  }

  if (apiRef) apiRef.current = { aimForeign, span, finishAt, end, release, follow, hoverForeign, endForeign }

  useLayoutEffect(() => {
    if (foreignLive.current && !away) return
    if (away) {
      dismissGhost()
      const current = dragRef.current
      if (current && current.aimKey !== "") {
        current.aimKey = ""
        current.drop = null
        setLocalAim(null)
      }
      return
    }
    if (!dragRef.current?.moving) dismissGhost()
  }, [away, incoming])

  useEffect(() => {
    if (foreignLive.current) return
    if (away || !incoming) {
      setForeignAim(null)
      return
    }
    const dock = rootRef.current?.getBoundingClientRect()
    if (!dock) return
    originRef.current = dock
    if (!layout) {
      const inside = incoming.x >= dock.left && incoming.y >= dock.top && incoming.x <= dock.right && incoming.y <= dock.bottom
      setForeignAim(inside ? { edge: null, targetIds: [], highlight: { x: dock.left, y: dock.top, width: dock.width, height: dock.height }, arms: null, hot: true } : null)
      return
    }
    const hits = filledHits(layout, dock)
    const hit = foreignPreview(hitDrop(hits[0], hits[1], incoming.pane, incoming.x, incoming.y))
    if (!hit?.edge) {
      setForeignAim(hit)
      return
    }
    const rect = insertedForeignRect(layout, incoming.pane, hit.targetIds, hit.edge, { width: dock.width, height: dock.height }, { width: incoming.width, height: incoming.height })
    const highlight = rect ? { x: dock.left + rect.x, y: dock.top + rect.y, width: rect.width, height: rect.height } : hit.highlight
    setForeignAim({ ...hit, highlight })
  }, [incoming, away, layout])

  const preview = away ? null : (foreignAim ?? localAim)
  const origin = originRef.current
  return (
    <div ref={rootRef} data-dock-root="" className="relative h-full min-h-0 min-w-0 overflow-hidden bg-[var(--bg)]">
      {layout ? (
        <Node layout={layout} node={layout} path={[]} locked={locked} gesture={gesture} onRatio={onRatio} onResizing={onResizing} onTitleDown={onTitleDown} onClose={onHide} />
      ) : (
        <p className="pointer-events-none absolute inset-0 grid place-items-center text-xs text-[var(--muted)]">パネルが表示されていません</p>
      )}
      {preview?.highlight && origin && <Shade box={preview.highlight} origin={origin} />}
      {preview?.arms && origin && <Arms rect={preview.arms} hot={preview.hot ? preview.edge : null} origin={origin} />}
      <Ghost ghostRef={ghostRef} />
    </div>
  )
}

const Ghost = memo(function Ghost({ ghostRef }: { ghostRef: RefObject<HTMLDivElement | null> }) {
  return <div ref={ghostRef} className="pointer-events-none invisible fixed top-0 left-0 z-50 rounded border border-[var(--line)] bg-[var(--panel)] px-2 py-1 text-xs text-[var(--text)] shadow" />
})

function Shade({ box, origin }: { box: ScreenBox; origin: DOMRect }) {
  return <div className="pointer-events-none absolute z-20 border border-[var(--accent)] bg-[var(--accent)]/25" style={placed(box, origin)} />
}

function Arms({ rect, hot, origin }: { rect: ScreenBox; hot: DropAim["edge"]; origin: DOMRect }) {
  return (
    <>
      {(["left", "right", "top", "bottom"] as const).map((edge) => {
        const box = armBox(rect, edge)
        return (
          <div key={edge} className={`pointer-events-none absolute z-30 grid place-items-center rounded border ${hot === edge ? "border-[var(--accent)] bg-[var(--panel)] text-[var(--text)]" : "border-[var(--line)] bg-[var(--panel)] text-[var(--muted)]"}`} style={placed(box, origin)}>
            {edge === "left" ? <IconPrev /> : edge === "right" ? <IconNext /> : edge === "top" ? <IconUp /> : <IconDown />}
          </div>
        )
      })}
    </>
  )
}

function placed(box: ScreenBox, origin: DOMRect) {
  return {
    left: box.x - origin.left,
    top: box.y - origin.top,
    width: box.width,
    height: box.height,
  }
}

function withInsert(session: DragSession, aim: DropAim): DropAim {
  const dock = session.dock
  if (!aim.highlight || !aim.edge || !dock || dock.width < 1 || dock.height < 1) return aim
  const cacheKey = `${aim.edge}|${aim.targetIds.join("\0")}`
  let rect = session.rects.get(cacheKey)
  if (!rect) {
    const found = insertedRect(session.origin, session.id, aim.targetIds, aim.edge, { width: dock.width, height: dock.height })
    if (!found) return aim
    session.rects.set(cacheKey, found)
    rect = found
  }
  return { ...aim, highlight: { x: dock.left + rect.x, y: dock.top + rect.y, width: rect.width, height: rect.height } }
}

function placeGhost(node: HTMLDivElement | null, x: number, y: number, title: string) {
  if (!node) return
  node.style.visibility = "visible"
  node.style.transform = `translate(${x + 14}px, ${y + 14}px)`
  if (node.textContent !== title) node.textContent = title
}

function hideGhost(node: HTMLDivElement | null) {
  if (!node) return
  node.style.visibility = ""
  node.style.transform = ""
}

function filledHits(node: LayoutNode, dock: DOMRect): [HitLeaf[], HitRegion[]] {
  const model = layoutHits(node, { width: dock.width, height: dock.height })
  const shift = (rect: { x: number; y: number; width: number; height: number }) => ({
    x: dock.left + rect.x,
    y: dock.top + rect.y,
    width: rect.width,
    height: rect.height,
  })
  return [model.leaves.map((leaf) => ({ id: leaf.id, rect: shift(leaf.rect) })), model.regions.map((region) => ({ ids: region.ids, rect: shift(region.rect) }))]
}

function nodeKey(node: LayoutNode, path: number[]) {
  return "id" in node ? node.id : path.join(".")
}

function Node({ layout, node, path, locked, gesture, onRatio, onResizing, onTitleDown, onClose }: NodeProps) {
  const ids = idsOf(node).join(",")
  if ("id" in node) {
    const title = paneTitle(node.id)
    return (
      <section key={node.id} data-dock-node="" data-ids={ids} data-pane={node.id} className="flex h-full min-h-0 min-w-0 flex-col overflow-hidden bg-[var(--panel)]">
        {!locked && (
          <div
            className="drag-handle relative z-10 flex h-[18px] shrink-0 items-center border-b border-[var(--line)] bg-[var(--title)] select-none"
            onPointerMove={(event) => hoverTitle(event.currentTarget, event.clientX, event.clientY, event.target)}
            onPointerLeave={(event) => {
              clearSplitHot(event.currentTarget)
              event.currentTarget.style.cursor = ""
            }}
            onPointerDown={(event) => {
              if (event.button !== 0) return
              const split = titleSplit(event.currentTarget, event.clientX, event.clientY, event.target)
              if (!split) return onTitleDown(event, node.id)
              clearSplitHot(event.currentTarget)
              event.currentTarget.style.cursor = ""
              beginResize(event, split, layout, gesture, onRatio, onResizing)
            }}
          >
            <span className="min-w-0 flex-1 truncate px-2 text-xs leading-none text-[var(--muted)]">{title}</span>
            <button
              type="button"
              className="mr-0.5 grid h-full w-[18px] place-items-center rounded text-sm leading-none text-[var(--muted)] hover:bg-[var(--hover)] active:bg-[var(--pressed)]"
              aria-label={`${title}を閉じる`}
              title="閉じます"
              onPointerDown={(event) => {
                event.stopPropagation()
                event.preventDefault()
                onClose(node.id)
              }}
            >
              ×
            </button>
          </div>
        )}
        <PaneHost id={node.id} />
      </section>
    )
  }

  const horizontal = node.axis === "h"
  return (
    <div data-dock-node="" data-ids={ids} className={`flex h-full min-h-0 min-w-0 ${horizontal ? "" : "flex-col"}`}>
      <div className="min-h-0 min-w-0" style={horizontal ? { width: `${node.ratio * 100}%` } : { height: `${node.ratio * 100}%` }}>
        <Node key={nodeKey(node.first, [...path, 0])} layout={layout} node={node.first} path={[...path, 0]} locked={locked} gesture={gesture} onRatio={onRatio} onResizing={onResizing} onTitleDown={onTitleDown} onClose={onClose} />
      </div>
      <div
        role={locked ? undefined : "separator"}
        tabIndex={locked ? -1 : 0}
        aria-orientation={locked ? undefined : horizontal ? "vertical" : "horizontal"}
        aria-label={locked ? undefined : "パネルの境界"}
        aria-hidden={locked || undefined}
        data-axis={node.axis}
        data-path={path.join(".")}
        className={horizontal ? "split-x" : "split-y"}
        onPointerDown={(event) => {
          if (!locked) beginResize(event, event.currentTarget, layout, gesture, onRatio, onResizing)
        }}
      >
        <span className="split-line" />
      </div>
      <div className="min-h-0 min-w-0 flex-1">
        <Node key={nodeKey(node.second, [...path, 1])} layout={layout} node={node.second} path={[...path, 1]} locked={locked} gesture={gesture} onRatio={onRatio} onResizing={onResizing} onTitleDown={onTitleDown} onClose={onClose} />
      </div>
    </div>
  )
}

function beginResize(event: ReactPointerEvent<HTMLDivElement>, split: HTMLElement, layout: LayoutNode, gesture: { current: Gesture }, onRatio: (next: LayoutNode) => void, onResizing: (holding: boolean) => void) {
  if (event.button !== 0 || document.documentElement.dataset.panelsLocked === "1") return
  const dock = split.closest("[data-dock-root]")
  const frame = dock?.querySelector(":scope > [data-dock-node]") as HTMLElement | null
  if (!frame) return
  event.preventDefault()
  event.stopPropagation()
  const horizontal = split.classList.contains("split-x")
  const path = (split.dataset.path ?? "").split(".").filter(Boolean).map(Number)
  const bounds = frame.getBoundingClientRect()
  const frozen = measureSplitters(layout, bounds.width, bounds.height)
  const floors = measureFloors(layout, bounds.width, bounds.height)
  let latest = layout
  let applied = layout
  let pending: number | null = null
  let frameId = 0
  gesture.current = { splitter: true, frame, live: layout }
  onResizing(true)
  document.documentElement.classList.add(horizontal ? "resizing-x" : "resizing-y")
  const line = split.querySelector(".split-line") as HTMLElement | null
  if (line) line.style.background = "var(--accent)"
  const flush = () => {
    frameId = 0
    if (pending == null) return
    const proposed = pending
    pending = null
    const next = moveSplitter(layout, path, proposed, frozen, bounds.width, bounds.height, floors)
    if (next === applied) return
    latest = next
    applied = next
    gesture.current.live = next
    applyLayout(frame, next)
  }
  const move = (ev: PointerEvent) => {
    pending = horizontal ? ev.clientX - bounds.left : ev.clientY - bounds.top
    if (frameId === 0) frameId = window.requestAnimationFrame(flush)
  }
  const up = () => {
    window.removeEventListener("pointermove", move)
    window.removeEventListener("pointerup", up)
    if (frameId !== 0) window.cancelAnimationFrame(frameId)
    flush()
    document.documentElement.classList.remove("resizing-x", "resizing-y")
    if (line) line.style.background = ""
    gesture.current = { splitter: false, frame: null, live: null }
    onResizing(false)
    if (latest !== layout) onRatio(latest)
  }
  window.addEventListener("pointermove", move)
  window.addEventListener("pointerup", up)
  const cap = event.currentTarget === split ? split : event.currentTarget
  cap.setPointerCapture(event.pointerId)
}

function applyLayout(frame: HTMLElement, node: LayoutNode) {
  if ("id" in node) return
  const horizontal = node.axis === "h"
  const firstWrap = frame.children[0] as HTMLElement | undefined
  const secondWrap = frame.children[2] as HTMLElement | undefined
  if (!firstWrap || !secondWrap) return
  if (horizontal) {
    firstWrap.style.width = `${node.ratio * 100}%`
    firstWrap.style.height = ""
  } else {
    firstWrap.style.height = `${node.ratio * 100}%`
    firstWrap.style.width = ""
  }
  const first = firstWrap.firstElementChild as HTMLElement | null
  const second = secondWrap.firstElementChild as HTMLElement | null
  if (first) applyLayout(first, node.first)
  if (second) applyLayout(second, node.second)
}

function hoverTitle(title: HTMLDivElement, clientX: number, clientY: number, target: EventTarget | null) {
  if (target instanceof Element && target.closest("button")) {
    clearSplitHot(title)
    title.style.cursor = ""
    return
  }
  const split = titleSplit(title, clientX, clientY, target)
  clearSplitHot(title)
  if (!split) {
    title.style.cursor = ""
    return
  }
  split.classList.add("is-hot")
  title.style.cursor = split.classList.contains("split-x") ? "ew-resize" : "ns-resize"
}

function titleSplit(title: HTMLDivElement, clientX: number, clientY: number, target: EventTarget | null) {
  if (target instanceof Element && target.closest("button")) return null
  const pane = title.parentElement
  if (!pane) return null
  const rect = pane.getBoundingClientRect()
  const edge = pickTitleResize(clientX - rect.left, clientY - rect.top, rect.width, {
    left: adjacentSplit(pane, "left") != null,
    right: adjacentSplit(pane, "right") != null,
    top: adjacentSplit(pane, "top") != null,
  })
  return edge ? adjacentSplit(pane, edge) : null
}

function adjacentSplit(pane: HTMLElement, edge: TitleEdge) {
  let wrapper = pane.parentElement
  while (wrapper) {
    const frame = wrapper.parentElement
    if (!frame?.hasAttribute("data-dock-node") || frame.hasAttribute("data-pane")) return null
    const split = frame.children[1] as HTMLElement | undefined
    const axis = split?.dataset.axis
    if (split && (axis === "h" || axis === "v")) {
      const inFirst = wrapper === frame.children[0]
      const inSecond = wrapper === frame.children[2]
      if (axis === "h" && ((inFirst && edge === "right") || (inSecond && edge === "left"))) return split
      if (axis === "v" && inSecond && edge === "top") return split
    }
    wrapper = frame.parentElement
  }
  return null
}

function clearSplitHot(from: HTMLElement) {
  from
    .closest("[data-dock-root]")
    ?.querySelectorAll(".is-hot")
    .forEach((element) => {
      element.classList.remove("is-hot")
    })
}
