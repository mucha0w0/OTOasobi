import { contains, type LayoutNode } from "./layout"

export type PanelWatch = { mic: boolean; frq: boolean; oto: boolean }

// 持ち上げ中の id は閉じたとみなさない。木の形だけが変わっても、監視は変えない。
export function panelWatch(layout: LayoutNode | null, held: string | null): PanelWatch {
  const open = (id: string) => held === id || contains(layout, id)
  return {
    mic: open("rec") || open("level") || open("monitor"),
    frq: open("frqEdit"),
    oto: open("otoParams") || open("aliasList"),
  }
}

export function sameWatch(left: PanelWatch, right: PanelWatch) {
  return left.mic === right.mic && left.frq === right.frq && left.oto === right.oto
}
