import type { RecListEvent } from "./protocol"

type RecNav = {
  recListRef: { current: RecListEvent | null }
  recFilterRef: { current: "all" | "todo" | "done" | "extra" }
  recIndexRef: { current: number | null }
  recordNameRef: { current: string | null }
  advanceRef: { current: boolean }
  chooseRec: (index: number | null, wav: string) => void
}

export function useRecNav(nav: RecNav) {
  function nextUnrecorded(from: number) {
    const lines = nav.recListRef.current?.lines ?? []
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
    const lines = nav.recListRef.current?.lines ?? []
    const filter = nav.recFilterRef.current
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
    const name = nav.recordNameRef.current
    nav.recordNameRef.current = null
    if (!nav.advanceRef.current || !name)
      return
    const lines = nav.recListRef.current?.lines ?? []
    const index = lines.findIndex((line) => line.sing === name)
    const next = nextShown(index)
    const line = lines[next]
    if (!line)
      return
    nav.recordNameRef.current = line.sing
    nav.chooseRec(next, line.wav)
  }

  function moveRec(direction: number) {
    const lines = nav.recListRef.current?.lines ?? []
    if (lines.length === 0)
      return
    const current = nav.recIndexRef.current ?? (direction > 0 ? -1 : lines.length)
    const next = Math.min(lines.length - 1, Math.max(0, current + direction))
    const line = lines[next]
    if (line)
      nav.chooseRec(next, line.wav)
  }

  function moveMissing() {
    const next = nextUnrecorded(nav.recIndexRef.current ?? -1)
    const line = nav.recListRef.current?.lines[next]
    if (line)
      nav.chooseRec(next, line.wav)
  }

  return { nextUnrecorded, nextShown, advanceAfterSave, moveRec, moveMissing }
}
