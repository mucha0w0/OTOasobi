export type DragGate = { gen: number; closed: boolean }

export function openDrag(gate: DragGate): DragGate {
  return { gen: gate.gen + 1, closed: false }
}

export function closeDrag(gate: DragGate, gen: number): DragGate {
  if (gen !== gate.gen) return gate
  return { gen: gate.gen, closed: true }
}

// 終了した世代と、今のドラッグ以外は捨てる。
export function dragOpen(gate: DragGate, gen: number): boolean {
  return gate.gen > 0 && !gate.closed && gen === gate.gen
}
