/** 既定の下限。領域がこの 2 倍より狭いときは、その軸の 8% まで下げる。 */
export const minPane = 160

export type PaneMin = { width: number; height: number }

// ここに書いた軸だけ既定を置き換える。書いていない軸は minPane。
const paneMins: Record<string, Partial<PaneMin>> = {
  level: { width: 36 },
}

export function paneMin(id: string): PaneMin {
  const custom = paneMins[id]
  return {
    width: custom?.width ?? minPane,
    height: custom?.height ?? minPane,
  }
}

export function paneLimit(span: number): number {
  return span <= minPane * 2 ? Math.max(1, span * 0.08) : minPane
}

export function axisFloor(id: string, axis: "h" | "v", span: number): number {
  const configured = axis === "h" ? paneMin(id).width : paneMin(id).height
  return Math.min(paneLimit(span), configured)
}
