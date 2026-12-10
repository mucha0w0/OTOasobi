"""配布画面の波形と、ファイル単位のメル。"""

from __future__ import annotations

import sys
import unittest
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from otocetera import preview as preview_module  # noqa: E402
from otocetera.preview import (  # noqa: E402
    _LUT,
    FILM_KEEP,
    INDEX_COLUMNS,
    FilmSkipped,
    film_for,
    film_ready,
    frq_spectrogram,
    index_wave,
    render_index,
    render_preview,
    spectrogram_only,
    waveform_view,
)


class PreviewTests(unittest.TestCase):
    def test_waveform_bins_match_minmax(self) -> None:
        y = np.linspace(-1.0, 1.0, 12)
        lo, hi, t0, t1, samples = waveform_view(y, 12, 0.0, 1.0, 4)
        self.assertFalse(samples)
        self.assertEqual(t0, 0.0)
        self.assertEqual(t1, 1.0)
        self.assertEqual(len(lo), 4)
        for index in range(4):
            chunk = y[index * 3 : (index + 1) * 3]
            self.assertAlmostEqual(float(lo[index]), float(chunk.min()))
            self.assertAlmostEqual(float(hi[index]), float(chunk.max()))

    def test_short_waveform_keeps_samples(self) -> None:
        y = np.array([0.2, -0.5, 0.1])
        lo, hi, _t0, _t1, samples = waveform_view(y, 3, 0.0, 1.0, 8)
        self.assertTrue(samples)
        self.assertEqual(lo.tolist(), y.tolist())
        self.assertEqual(hi.tolist(), y.tolist())

    def test_index_slices_without_recomputing(self) -> None:
        sr = 16000
        y = np.sin(2 * np.pi * 220 * np.arange(sr) / sr).astype(np.float64)
        self.assertFalse(film_ready(y, sr))
        early = index_wave(y, sr, 0.0, 1.0, 4000)
        self.assertFalse(film_ready(y, sr))
        self.assertLessEqual(len(early.wave_lo), INDEX_COLUMNS)
        first = render_index(y, sr, 0.0, 1.0, 4000)
        self.assertTrue(film_ready(y, sr))
        self.assertLessEqual(first.spec_columns, INDEX_COLUMNS)
        self.assertGreater(first.spec_rows, 16)
        self.assertEqual(len(first.spec), first.spec_columns * first.spec_rows)
        zoomed = render_index(y, sr, 0.25, 0.5, 80)
        self.assertLessEqual(zoomed.spec_columns, 80)
        self.assertEqual(zoomed.spec_rows, first.spec_rows)
        self.assertTrue(zoomed.spec_t0 < zoomed.spec_t1)
        self.assertEqual(zoomed.loudness, first.loudness)
        window = spectrogram_only(y, sr, 0.25, 0.5, 80)
        self.assertEqual(window.loudness, first.loudness)

    def test_png_preview_still_encodes(self) -> None:
        y = np.zeros(1600, dtype=np.float64)
        preview = render_preview(y, 16000, 0.0, 0.1, 32, 32)
        self.assertTrue(preview.png.startswith(b"\x89PNG"))

    def test_cancelled_film_is_not_cached(self) -> None:
        preview_module._films.clear()
        y = np.zeros(16000 * 2, dtype=np.float64)
        with self.assertRaises(FilmSkipped):
            film_for(y, 16000, lambda: True)
        self.assertFalse(film_ready(y, 16000))

    def test_same_key_reuses_film_and_loudness(self) -> None:
        preview_module._films.clear()
        key = ("あ.wav", 1, 2)
        a = np.sin(np.linspace(0, 40, 8000)).astype(np.float64)
        b = a.copy()
        first = spectrogram_only(a, 8000, 0.0, 1.0, 32, key=key)
        self.assertGreater(len(first.loudness), 0)
        stored = preview_module._films[key][3]
        calls = {"n": 0}

        def stop() -> bool:
            calls["n"] += 1
            return False

        film_for(b, 8000, stop, key)
        self.assertEqual(calls["n"], 0)
        again = spectrogram_only(b, 8000, 0.0, 1.0, 32, key=key)
        self.assertIs(preview_module._films[key][3], stored)
        self.assertEqual(again.loudness, first.loudness)
        self.assertEqual(again.spec_rows, first.spec_rows)

    def test_oldest_film_is_dropped(self) -> None:
        preview_module._films.clear()
        for index in range(FILM_KEEP + 1):
            film_for(np.zeros(3000, dtype=np.float64), 8000, key=("n", index))
        self.assertNotIn(("n", 0), preview_module._films)
        self.assertIn(("n", FILM_KEEP), preview_module._films)

    def test_frq_spectrogram_covers_the_file(self) -> None:
        y = np.zeros(1600, dtype=np.float64)
        spec, columns, rows, t0, t1, fmin, fmax = frq_spectrogram(y, 8000)
        self.assertEqual(t0, 0.0)
        self.assertEqual(columns, int(np.ceil(1600 / 256)))
        self.assertAlmostEqual(t1, columns * 256 / 8000, places=6)
        self.assertGreater(rows, 0)
        self.assertEqual(len(spec), columns * rows)
        self.assertLess(fmin, fmax)
        self.assertLessEqual(fmax, 4000.0)

    def test_frq_spectrogram_peak_sits_on_the_note(self) -> None:
        sr = 44100
        f0 = 220.0
        t = np.arange(sr) / sr
        y = np.sin(2.0 * np.pi * f0 * t)
        spec, columns, rows, _t0, _t1, fmin, fmax = frq_spectrogram(y, sr)
        img = np.frombuffer(spec, dtype=np.uint8).reshape(rows, columns)
        peak = int(np.argmax(img[:, columns // 2]))
        top = 69.0 + 12.0 * np.log2(fmax / 440.0)
        bottom = 69.0 + 12.0 * np.log2(fmin / 440.0)
        found = top - peak * (top - bottom) / (rows - 1)
        target = 69.0 + 12.0 * np.log2(f0 / 440.0)
        self.assertAlmostEqual(found, target, delta=0.5)

    def test_frq_spectrogram_fundamental_is_the_strong_band(self) -> None:
        sr = 44100
        f0 = 180.0
        t = np.arange(sr) / sr
        y = np.zeros_like(t)
        for partial, amp in enumerate((1.0, 0.75, 0.55, 0.4, 0.28, 0.2, 0.14, 0.1), start=1):
            y += amp * np.sin(2.0 * np.pi * f0 * partial * t)
        spec, columns, rows, _t0, _t1, fmin, fmax = frq_spectrogram(y, sr)
        img = np.frombuffer(spec, dtype=np.uint8).reshape(rows, columns)
        peak = int(np.argmax(img[:, columns // 3]))
        top = 69.0 + 12.0 * np.log2(fmax / 440.0)
        bottom = 69.0 + 12.0 * np.log2(fmin / 440.0)
        found = top - peak * (top - bottom) / (rows - 1)
        target = 69.0 + 12.0 * np.log2(f0 / 440.0)
        self.assertLess(abs(found - target), 1.0)

    def test_lut_ends(self) -> None:
        self.assertEqual(_LUT[0].tolist(), [0, 0, 4])
        self.assertEqual(_LUT[255].tolist(), [252, 253, 191])


if __name__ == "__main__":
    unittest.main()
