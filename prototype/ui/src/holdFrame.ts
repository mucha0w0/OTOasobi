// ドラッグ中はキャンバスを作り直さず、掴んだときの絵を枠の大きさへ引き伸ばす。
export function pinHoldFrame(inner: HTMLDivElement, width: number, height: number) {
  inner.style.position = "absolute"
  inner.style.left = "0"
  inner.style.top = "0"
  inner.style.width = `${width}px`
  inner.style.height = `${height}px`
  inner.style.transformOrigin = "0 0"
}

export function scaleHoldFrame(outer: HTMLDivElement, inner: HTMLDivElement, width: number, height: number) {
  const nextWidth = outer.clientWidth
  const nextHeight = outer.clientHeight
  if (nextWidth <= 0 || nextHeight <= 0 || width <= 0 || height <= 0)
    return
  inner.style.transform = `scale(${nextWidth / width}, ${nextHeight / height})`
}

export function clearHoldFrame(inner: HTMLDivElement) {
  inner.style.position = ""
  inner.style.left = ""
  inner.style.top = ""
  inner.style.width = ""
  inner.style.height = ""
  inner.style.transform = ""
  inner.style.transformOrigin = ""
}
