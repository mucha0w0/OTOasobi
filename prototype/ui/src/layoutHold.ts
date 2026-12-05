// 境界ドラッグとパネル移動のあいだ。グラフ以外の面も、このあいだは絵を作り直さない。
let holding = false
const listeners = new Set<(holding: boolean) => void>()

export function layoutHeld() {
  return holding
}

export function setLayoutHold(next: boolean) {
  if (holding === next)
    return
  holding = next
  for (const listener of listeners)
    listener(next)
}

export function subscribeLayoutHold(listener: (holding: boolean) => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}
