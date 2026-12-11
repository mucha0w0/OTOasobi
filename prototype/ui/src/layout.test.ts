import { describe, expect, it } from "vitest"
import {
  clearSpanBeforeFull,
  commitMove,
  contains,
  createDefault,
  createRecording,
  dragSize,
  forestContains,
  forestHasPanes,
  hideInForest,
  togglePaneIn,
  hidePane,
  idsOf,
  insertPane,
  liftPane,
  moveAcross,
  movePane,
  noteDockBoxes,
  paneTitle,
  paneTitles,
  parseForest,
  parseLayout,
  previewOwner,
  registerPlugins,
  showPane,
  viewFolders,
  withLocalRoot,
  type LayoutNode,
  type PaneBox,
} from "./layout"

describe("表示メニュー", () => {
  it("フォルダは既知のパネルだけで、どのパネルも一度は出る", () => {
    const ids = viewFolders.flatMap((folder) => folder.ids)
    for (const id of ids) expect(paneTitles[id], id).toBeTruthy()
    for (const id of Object.keys(paneTitles)) expect(ids, id).toContain(id)
    for (const folder of viewFolders) expect(new Set(folder.ids).size, folder.title).toBe(folder.ids.length)
  })

  it("スペクトログラムは推定と原音設定にあり、id は一つ", () => {
    const titles = viewFolders.filter((folder) => folder.ids.includes("spec")).map((folder) => folder.title)
    expect(titles).toEqual(["原音設定の推定", "原音設定"])
    expect(paneTitles.spec).toBe("スペクトログラム")
  })

  it("エイリアスリストは推定と原音設定から開く", () => {
    const titles = viewFolders.filter((folder) => folder.ids.includes("aliasList")).map((folder) => folder.title)
    expect(titles).toEqual(["原音設定の推定", "原音設定"])
  })
})

describe("初期配置", () => {
  const root = createDefault()

  it("製品の初期パネルだけを開く", () => {
    for (const id of ["explorer", "file", "wave", "spec", "loud", "otoBand", "oto", "otoIni"]) expect(contains(root, id)).toBe(true)
    expect(paneTitles.explorer).toBe("エクスプローラー")
    expect(contains(root, "rec")).toBe(false)
    expect(contains(root, "level")).toBe(false)
    expect(contains(root, "monitor")).toBe(false)
    expect(contains(root, "analyze")).toBe(false)
    expect(contains(root, "aliasList")).toBe(false)
    expect(paneTitles.aliasList).toBe("エイリアスリスト")
    expect(paneTitles.map).toBe("mapエディター")
    expect(contains(root, "map")).toBe(false)
    expect(paneTitles.pack).toBe("パッケージ化して出力")
    expect(contains(root, "pack")).toBe(false)
    expect(viewFolders.find((folder) => folder.title === "パッケージ化")?.ids).toContain("pack")
  })

  it("隠すと残り、足すと既存の葉を割る", () => {
    const hidden = hidePane(root, "otoIni")
    expect(contains(hidden, "otoIni")).toBe(false)
    expect(contains(hidden, "oto")).toBe(true)
    const shown = showPane(hidden, "monitor", { oto: { width: 400, height: 200 } })
    expect(contains(shown, "monitor")).toBe(true)
    expect(contains(shown, "file")).toBe(true)
  })
})

describe("録音の配置", () => {
  it("製品の録音テンプレートと同じパネルを開く", () => {
    const root = createRecording()
    for (const id of ["recList", "recScript", "rec", "guide", "level", "monitor", "explorer", "file", "wave"]) expect(contains(root, id)).toBe(true)
    expect(contains(root, "spec")).toBe(false)
  })

  it("以前のマイクモニターはレベルメーターと波形モニターに分かれる", () => {
    expect(parseLayout({ id: "mic" })).toEqual({
      axis: "h",
      ratio: 0.28,
      first: { id: "level" },
      second: { id: "monitor" },
    })
  })
})

describe("パネルの移動", () => {
  const row: LayoutNode = {
    axis: "h",
    ratio: 0.4,
    first: { id: "file" },
    second: { id: "wave" },
  }

  it("左と右は横に半分で入れる", () => {
    expect(movePane(row, "wave", ["file"], "left")).toEqual({
      axis: "h",
      ratio: 0.5,
      first: { id: "wave" },
      second: { id: "file" },
    })
    expect(movePane(row, "file", ["wave"], "right")).toEqual({
      axis: "h",
      ratio: 0.5,
      first: { id: "wave" },
      second: { id: "file" },
    })
  })

  it("上と下は縦に半分で入れる", () => {
    expect(movePane(row, "wave", ["file"], "top")).toEqual({
      axis: "v",
      ratio: 0.5,
      first: { id: "wave" },
      second: { id: "file" },
    })
    expect(movePane(row, "wave", ["file"], "bottom")).toEqual({
      axis: "v",
      ratio: 0.5,
      first: { id: "file" },
      second: { id: "wave" },
    })
  })

  it("相手が自分だけのときと、離す場所が無いときは元の木のまま", () => {
    expect(movePane(row, "file", ["file"], "left")).toBe(row)
    expect(commitMove(row, "file", null, null)).toBe(row)
    expect(commitMove(row, "file", ["wave"], null)).toBe(row)
  })

  it("まとまりの端ではその枝を割る", () => {
    const tree: LayoutNode = {
      axis: "h",
      ratio: 0.3,
      first: { id: "file" },
      second: { axis: "v", ratio: 0.6, first: { id: "wave" }, second: { id: "spec" } },
    }
    expect(movePane(tree, "file", ["wave", "spec"], "right")).toEqual({
      axis: "h",
      ratio: 0.5,
      first: { axis: "v", ratio: 0.6, first: { id: "wave" }, second: { id: "spec" } },
      second: { id: "file" },
    })
  })

  it("接していないパネルの幅と高さは、持ち上げても残る", () => {
    const tree = v(0.2, leaf("wave"), v(0.4, leaf("spec"), v(0.5, leaf("loud"), leaf("otoBand"))))
    const before = boxes(tree, 800, 1000)
    const lifted = liftPane(tree, "wave", { width: 800, height: 1000 })
    const after = boxes(lifted!, 800, 1000)
    expect(after.loud.height).toBeCloseTo(before.loud.height, 4)
    expect(after.otoBand.height).toBeCloseTo(before.otoBand.height, 4)
    expect(after.spec.height).toBeCloseTo(before.spec.height + before.wave.height, 4)
    expect(after.loud.width).toBeCloseTo(before.loud.width, 4)
  })

  it("間にあるパネルの向こうは、持ち上げても幅を残す", () => {
    const tree = h(0.25, leaf("file"), v(0.5, h(0.5, leaf("wave"), leaf("spec")), leaf("loud")))
    const before = boxes(tree, 1000, 800)
    const lifted = liftPane(tree, "file", { width: 1000, height: 800 })
    const after = boxes(lifted!, 1000, 800)
    expect(after.spec.width).toBeCloseTo(before.spec.width, 4)
    expect(after.wave.width).toBeCloseTo(before.wave.width + before.file.width, 4)
    expect(after.loud.width).toBeCloseTo(before.loud.width + before.file.width, 4)
    expect(after.spec.height).toBeCloseTo(before.spec.height, 4)
    expect(after.loud.height).toBeCloseTo(before.loud.height, 4)
  })

  it("下限より狭いパネルだけ、空いた側から下限まで受け取る", () => {
    const tree = v(0.2, leaf("wave"), v(0.25, leaf("spec"), v(0.2, leaf("loud"), leaf("otoBand"))))
    const before = boxes(tree, 800, 1000)
    expect(before.loud.height).toBeCloseTo(120, 4)
    expect(before.otoBand.height).toBeCloseTo(480, 4)
    const lifted = liftPane(tree, "wave", { width: 800, height: 1000 })
    const after = boxes(lifted!, 800, 1000)
    expect(after.otoBand.height).toBeCloseTo(before.otoBand.height, 4)
    expect(after.loud.height).toBeCloseTo(160, 4)
    expect(after.spec.height).toBeCloseTo(before.spec.height + before.wave.height - 40, 4)
  })

  it("レベルメーターの幅は、160 より狭くても下限まで受け取らない", () => {
    const tree = h(0.2, leaf("wave"), h(0.25, leaf("spec"), h(0.8, leaf("monitor"), leaf("level"))))
    const before = boxes(tree, 1000, 800)
    expect(before.level.width).toBeCloseTo(120, 4)
    const lifted = liftPane(tree, "wave", { width: 1000, height: 800 })
    const after = boxes(lifted!, 1000, 800)
    expect(after.level.width).toBeCloseTo(120, 4)
    expect(after.monitor.width).toBeCloseTo(before.monitor.width, 4)
    expect(after.spec.width).toBeCloseTo(before.spec.width + before.wave.width, 4)
  })

  it("レベルメーターの幅がメーターより狭いときだけ、36 まで受け取る", () => {
    const tree = h(0.2, leaf("wave"), h(0.25, leaf("spec"), h(0.97, leaf("monitor"), leaf("level"))))
    const before = boxes(tree, 1000, 800)
    expect(before.level.width).toBeCloseTo(18, 4)
    const lifted = liftPane(tree, "wave", { width: 1000, height: 800 })
    const after = boxes(lifted!, 1000, 800)
    expect(after.level.width).toBeCloseTo(36, 4)
    expect(after.monitor.width).toBeCloseTo(before.monitor.width, 4)
    expect(after.spec.width).toBeCloseTo(before.spec.width + before.wave.width - 18, 4)
  })

  it("横に挿入しても、並んでいたパネルの幅は残る", () => {
    const tree = h(0.3, leaf("file"), v(0.6, leaf("wave"), leaf("spec")))
    const before = boxes(tree, 1000, 800)
    const moved = movePane(tree, "file", ["wave", "spec"], "right", { width: 1000, height: 800 })
    const after = boxes(moved!, 1000, 800)
    expect(after.file.width).toBeCloseTo(before.file.width, 3)
    expect(after.wave.width).toBeCloseTo(before.wave.width, 3)
    expect(after.spec.width).toBeCloseTo(before.spec.width, 3)
  })

  it("複数パネルの端へ入れるパネルは、半分より大きくしない", () => {
    const tree = h(0.25, h(0.6, leaf("wave"), leaf("spec")), leaf("loud"))
    const before = boxes(tree, 1000, 800)
    const moved = movePane(tree, "loud", ["wave", "spec"], "left", { width: 1000, height: 800 })
    const after = boxes(moved!, 1000, 800)
    expect(after.loud.width).toBeLessThanOrEqual(before.loud.width / 2)
    expect(after.loud.height).toBeCloseTo(800, 3)
    expect(after.loud.width + after.wave.width + after.spec.width).toBeCloseTo(1000, 3)
  })

  it("全体の下へ入れても、重なっていた列の幅に収まる", () => {
    const tree = h(0.7, v(0.5, leaf("wave"), leaf("spec")), v(0.6, leaf("oto"), leaf("otoIni")))
    const before = boxes(tree, 1000, 900)
    const moved = movePane(tree, "oto", ["wave", "spec", "otoIni"], "bottom", { width: 1000, height: 900 })
    const after = boxes(moved!, 1000, 900)
    expect(after.oto.width).toBeCloseTo(1000, 3)
    expect(after.oto.height).toBeLessThanOrEqual(before.oto.height + 0.5)
    expect(after.oto.height).toBeLessThanOrEqual(450.5)
  })

  it("縦に並んだパネルの右へ入れても、全体の高さには伸ばさない", () => {
    const tree = v(0.25, leaf("wave"), v(0.5, leaf("spec"), leaf("loud")))
    const moved = movePane(tree, "spec", ["wave", "loud"], "right", { width: 800, height: 1000 })
    const after = boxes(moved!, 800, 1000)
    expect(after.spec.width).toBeLessThanOrEqual(400.5)
    expect(after.spec.height).toBeCloseTo(1000, 3)
  })

  it("高さいっぱいのパネルを上に重ねても、重ねた列の幅は残る", () => {
    const tree = h(0.3, leaf("file"), h(0.5, leaf("wave"), leaf("spec")))
    const before = boxes(tree, 1000, 800)
    const moved = movePane(tree, "file", ["wave"], "top", { width: 1000, height: 800 })
    const after = boxes(moved!, 1000, 800)
    expect(after.wave.width).toBeCloseTo(before.wave.width + before.file.width, 3)
    expect(after.file.width).toBeCloseTo(before.wave.width + before.file.width, 3)
    expect(after.spec.width).toBeCloseTo(before.spec.width, 3)
  })

  it("高さいっぱいのパネルを下に重ねても、重ねた列の幅は残る", () => {
    const tree = h(0.2, leaf("file"), h(0.6, leaf("wave"), leaf("spec")))
    const before = boxes(tree, 1000, 800)
    const moved = movePane(tree, "file", ["spec"], "bottom", { width: 1000, height: 800 })
    const after = boxes(moved!, 1000, 800)
    expect(after.spec.width).toBeCloseTo(before.spec.width, 3)
    expect(after.file.width).toBeCloseTo(before.spec.width, 3)
    expect(after.wave.width).toBeCloseTo(before.wave.width + before.file.width, 3)
  })

  it("全幅になる前の幅で、次の割り込みを決める", () => {
    clearSpanBeforeFull()
    noteDockBoxes({ file: { width: 200, height: 400 } }, { width: 1000, height: 800 })
    noteDockBoxes({ file: { width: 1000, height: 400 } }, { width: 1000, height: 800 })
    const tree = v(0.5, leaf("file"), leaf("wave"))
    const moved = movePane(tree, "file", ["wave"], "left", { width: 1000, height: 800 })
    const after = boxes(moved!, 1000, 800)
    expect(after.file.width).toBeCloseTo(200, 0)
    clearSpanBeforeFull()
  })

  it("全幅の前の値が無いときは、左右を半分に割る", () => {
    clearSpanBeforeFull()
    const tree = v(0.5, leaf("file"), leaf("wave"))
    const moved = movePane(tree, "file", ["wave"], "left", { width: 1000, height: 800 })
    const after = boxes(moved!, 1000, 800)
    expect(after.file.width).toBeCloseTo(500, 0)
    expect(after.wave.width).toBeCloseTo(500, 0)
  })

  it("全高になる前の高さで、複数パネルの上への割り込みを決める", () => {
    clearSpanBeforeFull()
    noteDockBoxes({ spec: { width: 250, height: 180 } }, { width: 1000, height: 800 })
    const tree = h(0.25, leaf("spec"), h(0.5, leaf("wave"), leaf("loud")))
    const moved = movePane(tree, "spec", ["wave", "loud"], "top", { width: 1000, height: 800 })
    const after = boxes(moved!, 1000, 800)
    expect(after.spec.height).toBeCloseTo(180, 0)
    clearSpanBeforeFull()
  })

  it("全高の前の値が無いときは、上下を半分に割る", () => {
    clearSpanBeforeFull()
    const tree = h(0.25, leaf("spec"), h(0.5, leaf("wave"), leaf("loud")))
    const moved = movePane(tree, "spec", ["wave", "loud"], "top", { width: 1000, height: 800 })
    const after = boxes(moved!, 1000, 800)
    expect(after.spec.height).toBeCloseTo(400, 0)
  })

  it("別の窓へ渡す寸法も、全幅の前の値を使う", () => {
    clearSpanBeforeFull()
    noteDockBoxes({ file: { width: 200, height: 400 } }, { width: 1000, height: 800 })
    const carried = dragSize("file", { width: 1000, height: 400 }, { width: 1000, height: 800 })
    expect(carried).toEqual({ width: 200, height: 400 })
    const placed = insertPane({ id: "wave" }, "file", ["wave"], "left", { width: 1000, height: 800 }, carried)
    expect(boxes(placed, 1000, 800).file.width).toBeCloseTo(200, 0)
    const fresh = dragSize("wave", { width: 1000, height: 800 }, { width: 1000, height: 800 })
    expect(fresh.width).toBeGreaterThan(1e8)
    expect(fresh.height).toBeGreaterThan(1e8)
    clearSpanBeforeFull()
  })

  it("離したあとも、接していないパネルの大きさを保つ", () => {
    const tree = h(0.2, leaf("file"), h(0.5, leaf("wave"), leaf("spec")))
    const before = boxes(tree, 1000, 600)
    const moved = movePane(tree, "file", ["wave"], "left", { width: 1000, height: 600 })
    const after = boxes(moved!, 1000, 600)
    expect(after.spec.width).toBeCloseTo(before.spec.width, 4)
  })

  it("知らない id や壊れた木は読み込まない", () => {
    expect(parseLayout(createDefault())).toEqual(createDefault())
    expect(parseLayout({ id: "missing" })).toBeNull()
    expect(parseLayout({ axis: "h", ratio: 0.5, first: { id: "file" }, second: { id: "file" } })).toBeNull()
    expect(parseLayout({ axis: "h", ratio: 0.5, first: { id: "file" }, second: { id: "missing" } })).toBeNull()
  })

  it("登録した外部パネルは開けて、無い外部パネルだけ外れる", () => {
    registerPlugins([{ id: "plugin.sample", title: "見本" }])
    try {
      const shown = showPane({ id: "file" }, "plugin.sample", { file: { width: 300, height: 200 } })
      expect(contains(shown, "plugin.sample")).toBe(true)
      expect(parseLayout(shown)).toEqual(shown)
      expect(paneTitle("plugin.sample")).toBe("見本")
      registerPlugins([])
      expect(
        parseLayout({
          axis: "h",
          ratio: 0.4,
          first: { id: "file" },
          second: {
            axis: "v",
            ratio: 0.5,
            first: { id: "plugin.sample" },
            second: { id: "wave" },
          },
        }),
      ).toEqual({
        axis: "h",
        ratio: 0.4,
        first: { id: "file" },
        second: { id: "wave" },
      })
      expect(parseLayout({ id: "plugin.sample" })).toBeNull()
      expect(
        parseLayout({
          axis: "h",
          ratio: 0.5,
          first: { id: "plugin.a" },
          second: { id: "plugin.b" },
        }),
      ).toBeNull()
      expect(showPane({ id: "file" }, "plugin.sample", {})).toEqual({ id: "file" })
    } finally {
      registerPlugins([])
    }
  })
})

describe("サブウィンドウの配置", () => {
  it("古い木は窓の無い森として読む", () => {
    const forest = parseForest({ id: "file" }, undefined)
    expect(forest).toEqual({ root: { id: "file" }, windows: [] })
    expect(forestContains(forest!, "file")).toBe(true)
    expect(forestHasPanes(forest!)).toBe(true)
  })

  it("同じパネルを2つの窓に置かない", () => {
    expect(parseForest({ id: "file" }, [{ id: "s1", root: { id: "file" } }])).toBeNull()
    expect(parseForest({ id: "file" }, [{ id: "s0", root: null }])).toBeNull()
    expect(parseForest({ id: "file" }, [{ id: "s1", root: null }])).toEqual({ root: { id: "file" }, windows: [{ id: "s1", root: null }] })
  })

  it("閉じた窓のパネルは森から外れる", () => {
    const next = hideInForest({ root: { id: "wave" }, windows: [{ id: "s1", root: { id: "file" } }] }, "file")
    expect(next.windows[0]?.root).toBeNull()
    expect(forestContains(next, "file")).toBe(false)
    expect(forestContains(next, "wave")).toBe(true)
  })

  it("無いパネルは、その窓へ足す", () => {
    const next = togglePaneIn({ root: { id: "wave" }, windows: [{ id: "s1", root: null }] }, "s1", "spec", {})
    expect(next.root).toEqual({ id: "wave" })
    expect(next.windows[0]?.root).toEqual({ id: "spec" })
    const main = togglePaneIn({ root: { id: "wave" }, windows: [{ id: "s1", root: { id: "loud" } }] }, "main", "spec", { wave: { width: 400, height: 200 } })
    expect(contains(main.root, "spec")).toBe(true)
    expect(contains(main.root, "wave")).toBe(true)
    expect(main.windows[0]?.root).toEqual({ id: "loud" })
  })

  it("すでにあるパネルは、どの窓からでも外す", () => {
    const next = togglePaneIn({ root: { id: "wave" }, windows: [{ id: "s1", root: null }] }, "s1", "wave", {})
    expect(next.root).toBeNull()
    expect(forestContains(next, "wave")).toBe(false)
  })

  it("無い窓の id でも、入れたパネルをその窓へ置く", () => {
    const next = withLocalRoot({ root: { id: "wave" }, windows: [] }, "s1", { id: "file" })
    expect(next.windows).toEqual([{ id: "s1", root: { id: "file" } }])
    expect(contains(next.root, "file")).toBe(false)
  })

  it("サブからメインの端へ移す", () => {
    const next = moveAcross({ root: { id: "wave" }, windows: [{ id: "s1", root: { id: "file" } }] }, "s1", "main", "file", ["wave"], "left", { width: 400, height: 200 }, { width: 120, height: 200 })
    expect(contains(next?.windows[0]?.root ?? null, "file")).toBe(false)
    expect(contains(next?.root ?? null, "file")).toBe(true)
    expect(contains(next?.root ?? null, "wave")).toBe(true)
  })

  it("どの窓から閉じても、そのパネルは森から外れる", () => {
    const next = hideInForest({ root: { id: "wave" }, windows: [{ id: "s1", root: { axis: "h", ratio: 0.5, first: { id: "file" }, second: { id: "spec" } } }] }, "file")
    expect(forestContains(next, "file")).toBe(false)
    expect(forestContains(next, "spec")).toBe(true)
    expect(forestContains(next, "wave")).toBe(true)
    expect(next.windows[0]?.root).toEqual({ id: "spec" })
  })

  it("空の窓へ入れるとそのパネルだけになる", () => {
    const next = moveAcross({ root: { id: "file" }, windows: [{ id: "s1", root: null }] }, "main", "s1", "file", [], null, undefined, undefined, true)
    expect(next).toEqual({ root: null, windows: [{ id: "s1", root: { id: "file" } }] })
  })

  it("両方の木にあっても、移した先に1枚だけ残る", () => {
    const next = moveAcross({ root: { id: "file" }, windows: [{ id: "s1", root: { axis: "h", ratio: 0.5, first: { id: "file" }, second: { id: "wave" } } }] }, "main", "s1", "file", ["wave"], "left", { width: 400, height: 200 }, { width: 120, height: 200 })
    expect(contains(next?.root ?? null, "file")).toBe(false)
    const placed = next?.windows[0]?.root
    expect(placed ? idsOf(placed).filter((id) => id === "file") : []).toEqual(["file"])
    expect(placed ? idsOf(placed).filter((id) => id === "wave") : []).toEqual(["wave"])
  })

  it("別の木の端へ入れると元の半分を超えない", () => {
    const placed = insertPane({ id: "wave" }, "file", ["wave"], "left", { width: 400, height: 200 }, { width: 300, height: 200 })
    expect(placed).toEqual({ axis: "h", ratio: 0.5, first: { id: "file" }, second: { id: "wave" } })
    const next = moveAcross({ root: { id: "file" }, windows: [{ id: "s1", root: { id: "wave" } }] }, "main", "s1", "file", ["wave"], "left", { width: 400, height: 200 }, { width: 120, height: 200 })
    expect(contains(next?.root ?? null, "file")).toBe(false)
    expect(contains(next?.windows[0]?.root ?? null, "file")).toBe(true)
    expect(contains(next?.windows[0]?.root ?? null, "wave")).toBe(true)
  })

  it("プレビューはスペクトログラムのある窓が送る", () => {
    const forest = { root: { id: "wave" }, windows: [{ id: "s1", root: { id: "spec" } }] }
    expect(previewOwner(forest)).toBe("s1")
    expect(previewOwner({ root: { id: "loud" }, windows: [] })).toBe("main")
    expect(previewOwner({ root: null, windows: [] })).toBeNull()
  })
})

function boxes(node: LayoutNode, width: number, height: number): Record<string, PaneBox> {
  const found: Record<string, PaneBox> = {}
  const walk = (current: LayoutNode, w: number, h: number) => {
    if ("id" in current) {
      found[current.id] = { width: w, height: h }
      return
    }
    const span = current.axis === "h" ? w : h
    const size = span * current.ratio
    if (current.axis === "h") {
      walk(current.first, size, h)
      walk(current.second, w - size, h)
      return
    }
    walk(current.first, w, size)
    walk(current.second, w, h - size)
  }
  walk(node, width, height)
  return found
}

function leaf(id: string): LayoutNode {
  return { id }
}

function h(ratio: number, first: LayoutNode, second: LayoutNode): LayoutNode {
  return { axis: "h", ratio, first, second }
}

function v(ratio: number, first: LayoutNode, second: LayoutNode): LayoutNode {
  return { axis: "v", ratio, first, second }
}
