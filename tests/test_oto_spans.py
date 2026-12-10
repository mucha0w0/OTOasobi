"""oto.ini の行から音素区間を戻す。"""

from __future__ import annotations

import sys
import tempfile
import unittest
import wave
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from otocetera.oto_spans import alias_affixes, oto_span_files, spans_from_oto
from otocetera.phones import SILENCE_LABEL


def _shown(
    lines: list[str],
    duration: float = 1.0,
    filename: str = "あ.wav",
    prefixes: tuple[str, ...] = (),
    suffixes: tuple[str, ...] = (),
):
    spans = spans_from_oto(lines, filename, duration, prefixes, suffixes)
    return [(round(span.start, 6), round(span.end, 6), span.label, span.token) for span in spans]


def _wav(path: Path, seconds: float = 1.0) -> None:
    frames = int(44100 * seconds)
    with wave.open(str(path), "w") as handle:
        handle.setnchannels(1)
        handle.setsampwidth(2)
        handle.setframerate(44100)
        handle.writeframes(b"\x00\x00" * frames)


class OtoSpanTests(unittest.TestCase):
    def test_consonant_and_vowel(self) -> None:
        shown = _shown(["あ.wav=か,100.000,200.000,-500.000,50.000,20.000"])
        self.assertEqual(
            shown,
            [
                (0.0, 0.12, SILENCE_LABEL, ""),
                (0.12, 0.15, "k", "か"),
                (0.15, 0.6, "a", "か"),
                (0.6, 1.0, SILENCE_LABEL, ""),
            ],
        )

    def test_vowel_only_keeps_the_offset_silent(self) -> None:
        shown = _shown(["あ.wav=あ,100.000,200.000,-400.000,80.000,10.000"])
        self.assertEqual(
            shown,
            [
                (0.0, 0.18, SILENCE_LABEL, ""),
                (0.18, 0.5, "a", "あ"),
                (0.5, 1.0, SILENCE_LABEL, ""),
            ],
        )

    def test_vowel_runs_to_the_next_consonant_not_the_next_offset(self) -> None:
        shown = _shown(
            [
                "あ.wav=か,100.000,200.000,-900.000,150.000,80.000",
                "あ.wav=き,700.000,200.000,-200.000,120.000,60.000",
            ]
        )
        self.assertEqual(
            shown,
            [
                (0.0, 0.18, SILENCE_LABEL, ""),
                (0.18, 0.25, "k", "か"),
                (0.25, 0.76, "a", "か"),
                (0.76, 0.82, "k", "き"),
                (0.82, 0.9, "i", "き"),
                (0.9, 1.0, SILENCE_LABEL, ""),
            ],
        )

    def test_zero_overlap_still_uses_the_offset(self) -> None:
        shown = _shown(
            [
                "あ.wav=か,0.000,200.000,-400.000,100.000,0.000",
                "あ.wav=き,300.000,200.000,-200.000,50.000,0.000",
            ]
        )
        self.assertEqual(
            shown,
            [
                (0.0, 0.1, "k", "か"),
                (0.1, 0.3, "a", "か"),
                (0.3, 0.35, "k", "き"),
                (0.35, 0.5, "i", "き"),
                (0.5, 1.0, SILENCE_LABEL, ""),
            ],
        )

    def test_vc_alias_is_skipped(self) -> None:
        shown = _shown(
            [
                "あ.wav=a sh,0.000,10.000,-20.000,10.000,0.000",
                "あ.wav=- k,0.000,10.000,-20.000,10.000,0.000",
                "あ.wav=さ,100.000,200.000,-500.000,80.000,40.000",
            ],
            filename="あ.wav",
        )
        self.assertEqual(
            shown,
            [
                (0.0, 0.14, SILENCE_LABEL, ""),
                (0.14, 0.18, "s", "さ"),
                (0.18, 0.6, "a", "さ"),
                (0.6, 1.0, SILENCE_LABEL, ""),
            ],
        )

    def test_prefix_star_and_duplicate_number(self) -> None:
        shown = _shown(["かい.wav=- か2*,0.000,200.000,-400.000,100.000,0.000"], filename="かい.wav")
        self.assertEqual(shown[0], (0.0, 0.1, "k", "か"))
        self.assertEqual(shown[1], (0.1, 0.4, "a", "か"))

    def test_stop_has_no_vowel(self) -> None:
        shown = _shown(["あ.wav=っ,50.000,10.000,-200.000,0.000,0.000"])
        self.assertEqual(
            shown,
            [
                (0.0, 0.05, SILENCE_LABEL, ""),
                (0.05, 0.25, "cl", "っ"),
                (0.25, 1.0, SILENCE_LABEL, ""),
            ],
        )

    def test_several_moras_use_the_first_consonant_and_the_last_vowel(self) -> None:
        shown = _shown(["あ.wav=かき,0.000,100.000,-600.000,100.000,0.000"])
        self.assertEqual(
            shown,
            [
                (0.0, 0.1, "k", "か"),
                (0.1, 0.6, "i", "き"),
                (0.6, 1.0, SILENCE_LABEL, ""),
            ],
        )

    def test_pitch_and_color_suffix_leave_the_kana(self) -> None:
        shown = _shown(
            ["い.wav=a い_C4#,0.000,200.000,-400.000,100.000,0.000"],
            filename="い.wav",
            suffixes=("_C4", "#"),
        )
        self.assertEqual(shown[0], (0.0, 0.1, SILENCE_LABEL, ""))
        self.assertEqual(shown[1], (0.1, 0.4, "i", "い"))

    def test_plain_alias_stays_when_a_suffix_matches_its_kana(self) -> None:
        shown = _shown(
            ["あ.wav=あ,100.000,200.000,-400.000,80.000,10.000"],
            suffixes=("あ", "#"),
        )
        self.assertEqual(shown[1], (0.18, 0.5, "a", "あ"))

    def test_bank_map_and_subbank_adjust_the_alias(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            bank = Path(tmp)
            folder = bank / "C4"
            folder.mkdir()
            _wav(folder / "い.wav")
            (folder / "oto.ini").write_bytes("い.wav=a い_C4#,0.000,200.000,-400.000,100.000,0.000\n".encode("cp932"))
            (bank / "prefix.map").write_bytes("C4\t\t_C4\r\n".encode("cp932"))
            (bank / "character.yaml").write_text(
                'subbanks:\n- color: "#"\n  prefix: ""\n  suffix: "#"\n  tone_ranges:\n  - "C1-B7"\n',
                encoding="utf-8",
            )
            prefixes, suffixes = alias_affixes(folder, bank)
            self.assertIn("_C4", suffixes)
            self.assertIn("#", suffixes)
            files, skipped, cancelled = oto_span_files(folder, bank=bank)
            self.assertFalse(cancelled)
            self.assertEqual(skipped, [])
            vowel = next(span for span in files[0].spans if span.token == "い")
            self.assertEqual(vowel.label, "i")
            self.assertEqual(round(vowel.start, 6), 0.1)

    def test_folder_keeps_files_without_a_line(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            folder = Path(tmp)
            _wav(folder / "か.wav")
            _wav(folder / "あ.wav")
            (folder / "oto.ini").write_text(
                "か.wav=か,0.000,200.000,-400.000,100.000,50.000\n",
                encoding="cp932",
            )
            files, skipped, cancelled = oto_span_files(folder)
            self.assertEqual([item.name for item in files], ["か.wav"])
            self.assertEqual(files[0].engine, "oto")
            self.assertEqual(skipped, [])
            self.assertFalse(cancelled)
            picked, missing, _cancelled = oto_span_files(
                folder, [folder / "か.wav", folder / "あ.wav"], missing_line=True
            )
            self.assertEqual([item.name for item in picked], ["か.wav"])
            self.assertEqual(missing, ["あ.wav（oto.iniに行がありません）"])


if __name__ == "__main__":
    unittest.main()
