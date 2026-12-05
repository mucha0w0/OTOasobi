import { createContext, useCallback, useContext, useLayoutEffect, useMemo, useRef, type ReactNode } from "react"
import { createPortal } from "react-dom"

type Size = { width: number; height: number }

type Slots = {
  claim: (id: string, host: HTMLElement) => void
  release: (id: string, host: HTMLElement) => void
  remember: (id: string, width: number, height: number) => void
}

const SlotContext = createContext<Slots | null>(null)

export function usePaneSlots() {
  return useContext(SlotContext)
}

// 木から外れても、手の中のパネルは開いたままにする。
export function openPaneIds(ids: readonly string[], held: string | null): string[] {
  if (!held || ids.includes(held))
    return ids as string[]
  return [...ids, held]
}

// ドックの枠は配置のたびに作り直る。中身の節は id に残し、枠のあいだを移す。ポータル先を付け替えると、古い枠が外れた瞬間に中身が消える。
export function PaneSlots({ ids, render, children }: { ids: string[]; render: (id: string) => ReactNode; children: ReactNode }) {
  const parkRef = useRef<HTMLDivElement>(null)
  const bodies = useRef(new Map<string, HTMLDivElement>())
  const sizes = useRef(new Map<string, Size>())
  const slots = useMemo<Slots>(() => ({
    remember(id, width, height) {
      if (width >= 1 && height >= 1)
        sizes.current.set(id, { width, height })
    },
    claim(id, host) {
      const body = bodies.current.get(id)
      if (!body || body.parentElement === host)
        return
      body.style.width = ""
      body.style.height = ""
      host.appendChild(body)
    },
    release(id, host) {
      const body = bodies.current.get(id)
      const park = parkRef.current
      if (!body || !park || body.parentElement !== host)
        return
      const size = sizes.current.get(id)
      if (size) {
        body.style.width = `${size.width}px`
        body.style.height = `${size.height}px`
      }
      park.appendChild(body)
    },
  }), [])
  const ensure = useCallback((id: string) => {
    const found = bodies.current.get(id)
    if (found)
      return found
    const body = document.createElement("div")
    body.className = "h-full min-h-0 min-w-0"
    body.dataset.paneBody = id
    bodies.current.set(id, body)
    return body
  }, [])
  useLayoutEffect(() => {
    const park = parkRef.current
    if (!park)
      return
    const open = new Set(ids)
    for (const id of ids) {
      const body = bodies.current.get(id)
      if (body && !body.parentElement)
        park.appendChild(body)
    }
    for (const [id, body] of bodies.current) {
      if (open.has(id))
        continue
      body.remove()
      bodies.current.delete(id)
      sizes.current.delete(id)
    }
  })
  return (
    <SlotContext.Provider value={slots}>
      {children}
      <div ref={parkRef} aria-hidden className="pointer-events-none fixed top-0 -left-[10000px] h-0 w-0 overflow-visible" />
      {ids.map((id) => (
        <PanePortal key={id} element={ensure(id)} render={render} id={id} />
      ))}
    </SlotContext.Provider>
  )
}

function PanePortal({ element, render, id }: { element: HTMLElement; render: (id: string) => ReactNode; id: string }) {
  return createPortal(render(id), element)
}

export function PaneHost({ id }: { id: string }) {
  const slots = usePaneSlots()
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const host = ref.current
    if (!host || !slots)
      return
    slots.claim(id, host)
    return () => slots.release(id, host)
  }, [id, slots])
  return <div ref={ref} data-pane-host={id} className="min-h-0 min-w-0 flex-1" />
}
