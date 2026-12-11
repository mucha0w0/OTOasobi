import { describe, expect, it } from "vitest"
import { closeDrag, dragOpen, openDrag, type DragGate } from "./dragGate"

describe("ドラッグの世代", () => {
  it("終了した世代の hover は受けない", () => {
    let gate: DragGate = { gen: 0, closed: true }
    gate = openDrag(gate)
    expect(dragOpen(gate, gate.gen)).toBe(true)
    gate = closeDrag(gate, gate.gen)
    expect(dragOpen(gate, gate.gen)).toBe(false)
    const next = openDrag(gate)
    expect(dragOpen(next, next.gen)).toBe(true)
    expect(dragOpen(next, gate.gen)).toBe(false)
  })

  it("別の世代の終了では、今のドラッグを閉じない", () => {
    const gate = openDrag({ gen: 3, closed: true })
    expect(closeDrag(gate, gate.gen - 1)).toEqual(gate)
    expect(dragOpen(gate, gate.gen)).toBe(true)
  })
})
