import { describe, expect, it } from "vitest"
import { parseHostEvent, previewStillCovers, requestsPreview, requestsPreviewAfter, shownInputRate, timeAt, uiScale, xAt } from "./protocol"
import { decodeBase64 } from "./specTone"

describe("プレビューを頼む操作", () => {
  it("境界のドラッグとリサイズの途中では頼まない", () => {
    expect(requestsPreview("boundary")).toBe(false)
    expect(requestsPreview("resize")).toBe(false)
    expect(requestsPreviewAfter("boundary")).toBe(false)
  })

  it("パンは離したときに頼む", () => {
    expect(requestsPreview("pan")).toBe(true)
    expect(requestsPreview("zoom")).toBe(false)
  })

  it("拡大縮小は止めたあと、リサイズは離したあとに頼む", () => {
    expect(requestsPreviewAfter("resize")).toBe(true)
    expect(requestsPreviewAfter("pan")).toBe(true)
    expect(requestsPreviewAfter("zoom")).toBe(true)
  })
})

describe("時刻と幅", () => {
  it("幅が変わっても同じ時刻は同じ位置の割合になる", () => {
    const time = 1.25
    const t0 = 0
    const t1 = 4
    expect(timeAt(xAt(time, 400, t0, t1), 400, t0, t1)).toBeCloseTo(time)
    expect(timeAt(xAt(time, 800, t0, t1), 800, t0, t1)).toBeCloseTo(time)
  })
})

describe("入力レート", () => {
  it("capture が伝えたレートだけを表示する", () => {
    expect(shownInputRate({ rate: 48000 })).toBe(48000)
    expect(shownInputRate(null)).toBeNull()
    expect(shownInputRate({ rate: 0 })).toBeNull()
  })
})

describe("ホストのメッセージ", () => {
  it("ファイル一覧は名前だけを足す", () => {
    expect(parseHostEvent({ type: "files", folder: "C:/voice", names: ["あ.wav", 1, "い.wav"] })).toEqual({
      type: "files",
      folder: "C:/voice",
      voice: "",
      voices: [],
      names: ["あ.wav", "い.wav"],
      tree: [],
      file: 0,
    })
    expect(parseHostEvent({ type: "files", folder: "C:/voice", voice: "D4", voices: ["D4", "G3"], names: [], tree: [{ name: "", files: ["あ.wav"] }, { name: "D4" }, { name: "G3", files: ["い.wav", 1] }], file: 2 })).toEqual({
      type: "files",
      folder: "C:/voice",
      voice: "D4",
      voices: ["D4", "G3"],
      names: [],
      tree: [
        { name: "", files: ["あ.wav"] },
        { name: "G3", files: ["い.wav"] },
      ],
      file: 2,
    })
  })

  it("preview と saved の形は変えない", () => {
    const preview = parseHostEvent({
      type: "preview",
      duration: 2,
      lo: [0],
      hi: [1],
      png: "abc",
      specT0: 0,
      specT1: 2,
      waveT0: 0,
      waveT1: 2,
      sampleRate: 44100,
    })
    expect(preview && preview.type === "preview" && [...preview.indices]).toEqual([])
    expect(preview).toMatchObject({ type: "preview", name: "", png: "abc", sampleRate: 44100, loudness: [], file: 0 })

    const indexed = parseHostEvent({
      type: "preview",
      duration: 2,
      lo: [0],
      hi: [1],
      spec: "qqo=",
      specColumns: 2,
      specRows: 1,
      waveT0: 0,
      waveT1: 2,
    })
    expect(indexed && indexed.type === "preview" && [...indexed.indices]).toEqual([...decodeBase64("qqo=")])
    expect(indexed).toMatchObject({ type: "preview", name: "", png: "", specColumns: 2, specRows: 1 })
    expect(preview && "names" in preview).toBe(false)

    expect(
      parseHostEvent({
        type: "saved",
        path: "take.wav",
        inputRate: 48000,
        headerRate: 44100,
        bits: 16,
        channels: 1,
        seconds: 1,
        elapsed: 1.2,
      }),
    ).toEqual({
      type: "saved",
      path: "take.wav",
      inputRate: 48000,
      headerRate: 44100,
      bits: 16,
      channels: 1,
      seconds: 1,
      elapsed: 1.2,
    })
  })

  it("oto の区間を読み、壊れた計算方法は捨てる", () => {
    expect(parseHostEvent({ type: "oto", mode: "other", scope: "all" })).toBeNull()
    expect(
      parseHostEvent({
        type: "oto",
        mode: "mono",
        scope: "all",
        marks: [{ alias: "あ", offset: 0.1, overlap: 0.2, preutter: 0.3, consonant: 0.4, blank: 0.5 }],
        spans: [{ label: "a", token: "あ", start: 0.2, end: 0.4 }],
      }),
    ).toMatchObject({
      type: "oto",
      marks: [{ alias: "あ", offset: 0.1, blank: 0.5 }],
      spans: [{ label: "a", token: "あ", start: 0.2, end: 0.4 }],
    })
    expect(parseHostEvent({ type: "oto", mode: "mono", scope: "all", generation: 4 })).toMatchObject({
      generation: 4,
      rows: null,
    })
    expect(parseHostEvent({ type: "oto", mode: "mono", scope: "all", marks: null, spans: null, rows: [] })).toMatchObject({
      marks: undefined,
      spans: undefined,
      rows: [],
    })
    expect(
      parseHostEvent({
        type: "oto",
        mode: "mono",
        scope: "all",
        rowPatch: true,
        rows: [{ alias: "あ", file: "a.wav", index: 2, offset: 0.25 }],
      }),
    ).toMatchObject({
      rowPatch: true,
      rows: [{ alias: "あ", file: "a.wav", index: 2, offset: 0.25 }],
    })
    const named = parseHostEvent({
      type: "preview",
      name: "あ.wav",
      duration: 1,
      lo: [0],
      hi: [1],
      spec: "qqo=",
      specColumns: 2,
      specRows: 1,
      specT0: 0,
      specT1: 1,
      waveT0: 0,
      waveT1: 1,
    })
    expect(named && named.type === "preview" && [...named.indices]).toEqual([...decodeBase64("qqo=")])
  })

  it("同じ範囲と列数の絵は取り直さない", () => {
    const picture = { indices: decodeBase64("qqo="), specColumns: 2, specRows: 1, specT0: 0, specT1: 1, waveT0: 0, waveT1: 1 }
    expect(previewStillCovers(picture, 800, { t0: 0, t1: 1 }, 800)).toBe(true)
    expect(previewStillCovers(picture, 800, { t0: 0, t1: 1 }, 900)).toBe(false)
    expect(previewStillCovers(picture, 800, { t0: 0.2, t1: 0.4 }, 800)).toBe(false)
    expect(previewStillCovers({ ...picture, indices: new Uint8Array() }, 800, { t0: 0, t1: 1 }, 800)).toBe(false)
  })

  it("解析の進み具合と .frq と録音リストを読む", () => {
    expect(parseHostEvent({ type: "status", message: "解析しています　1 / 3 ファイル" })).toEqual({
      type: "status",
      message: "解析しています　1 / 3 ファイル",
    })
    expect(parseHostEvent({ type: "analyzing", name: "あ.wav" })).toEqual({ type: "analyzing", name: "あ.wav" })
    expect(parseHostEvent({ type: "pack", busy: true })).toEqual({ type: "pack", busy: true })
    expect(parseHostEvent({ type: "prefix", missing: true, colors: [{ name: "", rows: [{ note: "C4", prefix: "前", suffix: "" }] }] })).toMatchObject({
      type: "prefix",
      missing: true,
      colors: [{ name: "", rows: [{ note: "C4", prefix: "前", suffix: "" }] }],
    })
    expect(parseHostEvent({ type: "prefix", colors: [{ name: "", rows: [{ note: "C4", prefix: "", suffix: "" }] }] })).toMatchObject({ missing: false })
    expect(parseHostEvent({ type: "analyzing" })).toEqual({ type: "analyzing", name: "" })
    expect(
      parseHostEvent({
        type: "frqView",
        missing: false,
        name: "あ",
        hop: 256,
        sampleRate: 44100,
        frequency: [440, 0],
      }),
    ).toMatchObject({ type: "frqView", frequency: [440, 0], error: null, edit: 0 })
    expect(
      parseHostEvent({
        type: "frqView",
        missing: false,
        name: "あ",
        hop: 256,
        sampleRate: 44100,
        frequency: [440],
        edit: 3,
      }),
    ).toMatchObject({ edit: 3 })
    const frqSpec = parseHostEvent({
      type: "frqSpec",
      name: "あ",
      spec: "qqo=",
      specColumns: 2,
      specRows: 1,
      specT0: 0,
      specT1: 1.2,
      sampleRate: 44100,
      fmin: 40,
      fmax: 8000,
    })
    expect(frqSpec && frqSpec.type === "frqSpec" && [...frqSpec.indices]).toEqual([...decodeBase64("qqo=")])
    expect(frqSpec).toMatchObject({ name: "あ", specColumns: 2, specRows: 1, fmin: 40, fmax: 8000 })
    expect(
      parseHostEvent({
        type: "templates",
        items: [{ name: "初期配置", builtIn: true }, { name: "原音", builtIn: false }, { name: 1 }],
      }),
    ).toEqual({
      type: "templates",
      items: [
        { name: "初期配置", builtIn: true },
        { name: "原音", builtIn: false },
      ],
    })
    expect(
      parseHostEvent({
        type: "presetLists",
        groups: [
          { id: "oto", items: [{ name: "初期値", builtIn: true }, { name: "やわらか" }] },
          { id: "other", items: [] },
        ],
      }),
    ).toEqual({
      type: "presetLists",
      groups: [
        {
          id: "oto",
          items: [
            { name: "初期値", builtIn: true },
            { name: "やわらか", builtIn: false },
          ],
        },
      ],
    })
    expect(parseHostEvent({ type: "themes", current: "C:/a/海.otctm", items: [{ path: "C:/a/海.otctm", label: "海" }, { path: 1 }] })).toEqual({
      type: "themes",
      current: "C:/a/海.otctm",
      items: [{ path: "C:/a/海.otctm", label: "海" }],
    })
    expect(parseHostEvent({ type: "themes" })).toEqual({ type: "themes", current: "", items: [] })
    expect(
      parseHostEvent({
        type: "keptFiles",
        lists: [{ path: "C:/a/リスト.txt", label: "リスト.txt" }, { path: 1 }],
        guides: [{ path: "C:/g/song.wav" }],
      }),
    ).toEqual({
      type: "keptFiles",
      lists: [{ path: "C:/a/リスト.txt", label: "リスト.txt" }],
      guides: [{ path: "C:/g/song.wav", label: "C:/g/song.wav" }],
    })
    expect(parseHostEvent({ type: "projectPlace", path: "C:/voice" })).toEqual({
      type: "projectPlace",
      which: "record",
      path: "C:/voice",
      name: "",
    })
    expect(parseHostEvent({ type: "projectPlace", which: "existing", path: "C:/bank", name: "試し" })).toEqual({
      type: "projectPlace",
      which: "existing",
      path: "C:/bank",
      name: "試し",
    })
    expect(parseHostEvent({ type: "projectName", path: "C:/bank", found: true, name: "試し" })).toEqual({
      type: "projectName",
      path: "C:/bank",
      found: true,
      name: "試し",
    })
    expect(parseHostEvent({ type: "opened", name: "あ.wav", missing: true, file: 3 })).toEqual({
      type: "opened",
      name: "あ.wav",
      missing: true,
      file: 3,
    })
    expect(
      parseHostEvent({
        type: "bank",
        generation: 2,
        name: "音",
        encoding: "utf-8",
        profile: [{ label: "年齢", value: "16" }],
        locales: [{ code: "ja", name: "音" }],
      }),
    ).toMatchObject({ type: "bank", generation: 2, name: "音", encoding: "utf-8" })
    expect(
      parseHostEvent({
        type: "effects",
        preset: "標準",
        presets: ["標準"],
        gains: [0, 0, 0, 0, 0, 0, 0, 0],
        noiseNote: "ノイズサプレッサーは、選んだ 0.50秒の無音で抑えます。",
        noiseMessage: "もう少し長く選んでください。",
      }),
    ).toMatchObject({ type: "effects", preset: "標準", noiseNote: "ノイズサプレッサーは、選んだ 0.50秒の無音で抑えます。", noiseMessage: "もう少し長く選んでください。" })
    expect(parseHostEvent({ type: "effectAudition", which: "after", file: "あ.wav", playing: true })).toEqual({
      type: "effectAudition",
      which: "after",
      file: "あ.wav",
      playing: true,
    })
    expect(parseHostEvent({ type: "effectAudition", which: "other", playing: false })).toEqual({
      type: "effectAudition",
      which: "",
      file: "",
      playing: false,
    })
    expect(
      parseHostEvent({
        type: "noiseWave",
        file: "あ.wav",
        lo: [0, -0.2],
        hi: [0.1, 0.4],
        duration: 1.5,
        viewStart: 0.2,
        viewLength: 1,
      }),
    ).toEqual({
      type: "noiseWave",
      file: "あ.wav",
      lo: [0, -0.2],
      hi: [0.1, 0.4],
      duration: 1.5,
      viewStart: 0.2,
      viewLength: 1,
    })
    expect(parseHostEvent({ type: "wavConvert", mono: false, rate: true, bits: false, dc: true })).toEqual({
      type: "wavConvert",
      mono: false,
      rate: true,
      bits: false,
      dc: true,
    })
    expect(parseHostEvent({ type: "wavConvert" })).toEqual({ type: "wavConvert", mono: true, rate: true, bits: true, dc: false })
    expect(parseHostEvent({ type: "appearance", theme: "dark", accent: "#112233", scale: 1.25, lockPanels: true })).toEqual({
      type: "appearance",
      theme: "dark",
      accent: "#112233",
      scale: 1.3,
      lockPanels: true,
      startupPanels: "none",
      startupTemplate: "",
      showWav: true,
      explorerFiles: ["wav"],
      specPalette: "flame",
      colors: { light: {}, dark: {} },
    })
    expect(parseHostEvent({ type: "appearance", theme: "light", accent: null, colors: { light: { bg: "#ABCDEF", nope: "#111111", hover: "red" }, dark: { panel: "222226" } } })).toMatchObject({
      colors: { light: { bg: "#abcdef" }, dark: { panel: "#222226" } },
    })
    expect(parseHostEvent({ type: "themeFile", path: "C:/a/海.otctm", accent: "#ABCDEF", colors: { light: { bg: "#112233" }, dark: { nope: "red" } } })).toEqual({
      type: "themeFile",
      path: "C:/a/海.otctm",
      accent: "#abcdef",
      colors: { light: { bg: "#112233" }, dark: {} },
    })
    expect(parseHostEvent({ type: "themeFile" })).toEqual({ type: "themeFile", path: "", accent: null, colors: { light: {}, dark: {} } })
    expect(parseHostEvent({ type: "appearance", theme: "system", accent: null })).toMatchObject({ scale: 1, lockPanels: false, startupPanels: "none", startupTemplate: "", showWav: true, explorerFiles: ["wav"] })
    expect(parseHostEvent({ type: "appearance", theme: "light", accent: null, showWav: false })).toMatchObject({ showWav: false })
    expect(parseHostEvent({ type: "appearance", theme: "light", accent: null, specPalette: "SEA" })).toMatchObject({ specPalette: "sea" })
    expect(parseHostEvent({ type: "appearance", theme: "light", accent: null, specPalette: "nope" })).toMatchObject({ specPalette: "flame" })
    expect(parseHostEvent({ type: "appearance", theme: "light", accent: null, explorerFiles: [".FRQ", "wav", "exe", "txt"] })).toMatchObject({ explorerFiles: ["wav", "frq", "txt"] })
    expect(parseHostEvent({ type: "appearance", theme: "light", accent: null, explorerFiles: [] })).toMatchObject({ explorerFiles: [] })
    expect(parseHostEvent({ type: "appearance", theme: "light", accent: null, startupPanels: "template", startupTemplate: "録音" })).toMatchObject({
      startupPanels: "template",
      startupTemplate: "録音",
    })
    expect(parseHostEvent({ type: "layout", root: null, keepRatios: false, force: true })).toEqual({ type: "layout", root: null, windows: [], keepRatios: false, force: true })
    expect(
      parseHostEvent({
        type: "plugins",
        items: [
          { id: "sample", title: "見本", origin: "https://sample.plugins.otocetera.assets", entry: "index.html" },
          { id: "Bad", title: "外", origin: "https://otocetera.assets", entry: "../index.html" },
        ],
      }),
    ).toEqual({
      type: "plugins",
      items: [{ id: "sample", title: "見本", origin: "https://sample.plugins.otocetera.assets", entry: "index.html" }],
    })
    expect(
      parseHostEvent({
        type: "plugins",
        items: [{ id: "sample", title: "見本", origin: "https://sample.plugins.otocetera.assets", entry: "index.html", rev: 10 }],
      }),
    ).toEqual({
      type: "plugins",
      items: [{ id: "sample", title: "見本", origin: "https://sample.plugins.otocetera.assets", entry: "index.html", rev: 10 }],
    })
    expect(parseHostEvent({ type: "pluginInstall", phase: "replace", title: "見本" })).toEqual({
      type: "pluginInstall",
      phase: "replace",
      title: "見本",
      body: "",
    })
    expect(parseHostEvent({ type: "pluginInstall", phase: "failed", title: "追加できませんでした。", body: "読めませんでした。" })).toEqual({
      type: "pluginInstall",
      phase: "failed",
      title: "追加できませんでした。",
      body: "読めませんでした。",
    })
    expect(parseHostEvent({ type: "pluginInstall", phase: "clear" })).toEqual({ type: "pluginInstall", phase: "clear", title: "", body: "" })
    expect(parseHostEvent({ type: "pluginInstall", phase: "nope" })).toBeNull()
    expect(parseHostEvent({ type: "paneDrag", op: "release", gen: 3, from: "main" })).toEqual({
      type: "paneDrag",
      op: "release",
      x: 0,
      y: 0,
      gen: 3,
      from: "main",
    })
    expect(parseHostEvent({ type: "plugin", id: "sample", request: "1", ok: false, error: "フォルダを開いていません。" })).toEqual({
      type: "plugin",
      id: "sample",
      request: "1",
      ok: false,
      result: null,
      error: "フォルダを開いていません。",
    })
  })
})

describe("画面の倍率", () => {
  it("50% から 200% の 10% 刻みに収める", () => {
    expect(uiScale(1)).toBe(1)
    expect(uiScale(1.25)).toBe(1.3)
    expect(uiScale(0.1)).toBe(0.5)
    expect(uiScale(4)).toBe(2)
    expect(uiScale("150")).toBe(1)
  })
})
