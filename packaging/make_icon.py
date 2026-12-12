"""ブランドの SVG から、exe とファビコンと拡張子の ico を作る。"""

from __future__ import annotations

import json
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent
BRAND = ROOT / "brand"
UI_PUBLIC = ROOT.parent / "prototype" / "ui" / "public"
SIZES = (16, 20, 24, 32, 40, 48, 64, 128, 256)
MARGIN = 0.06

RENDER = r"""
import { readFileSync, writeFileSync } from "node:fs";
import { Resvg } from "@resvg/resvg-js";

const jobs = JSON.parse(readFileSync(0, "utf8"));
for (const job of jobs) {
  const svg = readFileSync(job.svg);
  const resvg = new Resvg(svg, {
    fitTo: { mode: "width", value: job.width },
    background: "rgba(0,0,0,0)",
    font: { loadSystemFonts: false },
  });
  writeFileSync(job.out, resvg.render().asPng());
}
"""


def main() -> None:
    with tempfile.TemporaryDirectory(prefix="otocetera-icon-") as temp_name:
        temp = Path(temp_name)
        pngs = render_pngs(temp)
        save_ico(pngs["app"], ROOT / "app.ico", square=True)
        for name in ("otcpj", "otctp", "otctm", "otcex"):
            save_ico(pngs[name], ROOT / f"file-{name}.ico", square=False)
        UI_PUBLIC.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(BRAND / "app.svg", UI_PUBLIC / "favicon.svg")
        shutil.copyfile(ROOT / "app.ico", UI_PUBLIC / "favicon.ico")
    print(ROOT / "app.ico")


def render_pngs(temp: Path) -> dict[str, dict[int, Path]]:
    cache = temp / "render"
    cache.mkdir()
    npm = executable("npm")
    subprocess.run([npm, "init", "-y"], cwd=cache, check=True, capture_output=True)
    subprocess.run([npm, "install", "@resvg/resvg-js"], cwd=cache, check=True, capture_output=True)
    (cache / "render.mjs").write_text(RENDER, encoding="utf-8")
    jobs = []
    out: dict[str, dict[int, Path]] = {"app": {}, "otcpj": {}, "otctp": {}, "otctm": {}, "otcex": {}}
    for size in SIZES:
        app = temp / f"app-{size}.png"
        jobs.append({"svg": str(BRAND / "app.svg"), "width": size, "out": str(app)})
        out["app"][size] = app
        for name, view_w, view_h in (
            ("otcpj", 662, 851),
            ("otctp", 662, 851),
            ("otctm", 662, 851),
            ("otcex", 662, 851),
        ):
            width = contain_width(view_w, view_h, size)
            path = temp / f"{name}-{size}.png"
            jobs.append({"svg": str(BRAND / f"file-{name}.svg"), "width": width, "out": str(path)})
            out[name][size] = path
    subprocess.run(
        [executable("node"), str(cache / "render.mjs")],
        cwd=cache,
        input=json.dumps(jobs),
        text=True,
        check=True,
        capture_output=True,
    )
    return out


def executable(name: str) -> str:
    names = (f"{name}.cmd", name) if sys.platform == "win32" else (name,)
    for candidate in names:
        found = shutil.which(candidate)
        if found:
            return found
    raise SystemExit(f"{name} がありません。")


def contain_width(view_w: int, view_h: int, canvas: int) -> int:
    inner = canvas * (1 - 2 * MARGIN)
    scale = inner / max(view_w, view_h)
    return max(1, round(view_w * scale))


def save_ico(paths: dict[int, Path], dest: Path, *, square: bool) -> None:
    frames = [frame_for(paths[size], size, square=square) for size in SIZES]
    frames[-1].save(
        dest,
        format="ICO",
        sizes=[(frame.width, frame.height) for frame in frames],
        append_images=frames[:-1],
    )


def frame_for(path: Path, size: int, *, square: bool) -> Image.Image:
    image = Image.open(path).convert("RGBA")
    if square:
        if image.size != (size, size):
            image = image.resize((size, size), Image.Resampling.LANCZOS)
        return image
    canvas = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    if image.width > size or image.height > size:
        image.thumbnail((size, size), Image.Resampling.LANCZOS)
    canvas.paste(image, ((size - image.width) // 2, (size - image.height) // 2), image)
    return canvas


if __name__ == "__main__":
    main()
