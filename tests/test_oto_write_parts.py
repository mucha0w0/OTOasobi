"""選んだエイリアスを、1 つの oto.ini に順へ足す。"""

from __future__ import annotations

import locale
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from otoasobi.analyze import export_folder
from otoasobi.wavs import AnalyzedFile
from otoasobi.oto import (
    OtoSettings,
    leading_hyphen_alias,
    merge_existing_aliases,
    mono_oto_lines,
    renzoku_oto_lines,
)
from otoasobi.segment import Span


def _aliases(text: str) -> list[str]:
    return [line.split("=", 1)[1].split(",", 1)[0] for line in text.splitlines() if line]


class WritePartsTests(unittest.TestCase):
    def test_parts_append_per_file(self) -> None:
        spans = [Span(0.0, 0.2, "k", "k"), Span(0.2, 0.6, "a", "あ")]
        item = AnalyzedFile("a.wav", 0.8, spans)
        mono = OtoSettings(mode="mono")
        renzoku = OtoSettings(mode="renzoku")
        expected = mono_oto_lines("a.wav", spans, 0.8, mono) + renzoku_oto_lines(
            "a.wav", spans, 0.8, renzoku
        )
        with tempfile.TemporaryDirectory() as tmp:
            path = export_folder(tmp, [item], parts=[(mono, []), (renzoku, [])])
            text = path.read_text(encoding=locale.getpreferredencoding(False))
        self.assertEqual([line for line in text.splitlines() if line], expected)

    def test_renzoku_cvvc_writes_leading_hyphen_once(self) -> None:
        spans = [Span(0.0, 0.2, "a", "あ"), Span(0.2, 0.5, "k", "い")]
        item = AnalyzedFile("あい.wav", 0.8, spans)
        renzoku = OtoSettings(mode="renzoku")
        cvvc = OtoSettings(mode="cvvc")
        with tempfile.TemporaryDirectory() as tmp:
            path = export_folder(tmp, [item], parts=[(renzoku, []), (cvvc, [])])
            text = path.read_text(encoding=locale.getpreferredencoding(False))
        lines = [line for line in text.splitlines() if line]
        leading = [line for line in lines if leading_hyphen_alias(line)]
        self.assertEqual(len(leading), 1)

    def test_merge_keeps_missing_and_replaces_overlap(self) -> None:
        existing = ["a.wav=あ,1,2,3,4,5", "b.wav=か,1,2,3,4,5"]
        generated = ["a.wav=あ,9,9,9,9,9", "c.wav=さ,1,2,3,4,5"]
        self.assertEqual(
            merge_existing_aliases(existing, generated, "missing"),
            ["a.wav=あ,1,2,3,4,5", "b.wav=か,1,2,3,4,5", "c.wav=さ,1,2,3,4,5"],
        )
        self.assertEqual(
            merge_existing_aliases(existing, generated, "overlap"),
            ["a.wav=あ,9,9,9,9,9", "b.wav=か,1,2,3,4,5"],
        )
        self.assertEqual(merge_existing_aliases(existing, generated, "all"), generated)

    def test_sync_skips_batch_logs(self) -> None:
        spans = [Span(0.0, 0.2, "k", "k"), Span(0.2, 0.6, "a", "あ")]
        item = AnalyzedFile("a.wav", 0.8, spans)
        with tempfile.TemporaryDirectory() as tmp:
            folder = Path(tmp)
            export_folder(folder, [item], OtoSettings(mode="mono"), logs=False)
            self.assertTrue((folder / "oto.ini").is_file())
            self.assertFalse((folder / "OTOasobi_log.txt").exists())
            self.assertFalse((folder / "OTOasobi_out.txt").exists())

    def test_export_missing_keeps_the_previous_line(self) -> None:
        spans = [Span(0.0, 0.2, "k", "k"), Span(0.2, 0.6, "a", "あ")]
        item = AnalyzedFile("a.wav", 0.8, spans)
        encoding = locale.getpreferredencoding(False)
        with tempfile.TemporaryDirectory() as tmp:
            folder = Path(tmp)
            previous = folder / "oto.ini"
            previous.write_text("a.wav=あ,1.000,2.000,3.000,4.000,5.000\r\n", encoding=encoding)
            export_folder(folder, [item], OtoSettings(mode="mono"), scope="missing")
            text = (folder / "oto.ini").read_text(encoding=encoding)
            log = (folder / "oto.log.ini").read_text(encoding=encoding)
        lines = [line for line in text.splitlines() if line]
        self.assertTrue(lines[0].startswith("a.wav=あ,1.000,"))
        self.assertEqual(log.strip(), "a.wav=あ,1.000,2.000,3.000,4.000,5.000")
        self.assertEqual(len(lines), 1)

    def test_first_duplicate_drops_later_numbering(self) -> None:
        spans = [Span(0.0, 0.2, "k", "k"), Span(0.2, 0.6, "a", "あ")]
        files = [AnalyzedFile("a.wav", 0.8, spans), AnalyzedFile("b.wav", 0.8, spans)]
        with tempfile.TemporaryDirectory() as tmp:
            folder = Path(tmp)
            export_folder(folder, files, OtoSettings(mode="mono"), duplicates="first", logs=False)
            text = (folder / "oto.ini").read_text(encoding=locale.getpreferredencoding(False))
        aliases = [line.split("=", 1)[1].split(",", 1)[0] for line in text.splitlines() if line]
        self.assertEqual(aliases, ["あ"])

    def test_prefix_map_adds_the_pitch_affix(self) -> None:
        spans = [Span(0.0, 0.2, "k", "k"), Span(0.2, 0.6, "a", "あ")]
        files = [AnalyzedFile("a.wav", 0.8, spans), AnalyzedFile("b.wav", 0.8, spans)]
        encoding = locale.getpreferredencoding(False)
        with tempfile.TemporaryDirectory() as tmp:
            bank = Path(tmp)
            folder = bank / "C4"
            folder.mkdir()
            (bank / "prefix.map").write_bytes("C4\t強\t_C4\r\nD4\t\t_D4\r\n".encode("cp932"))
            export_folder(folder, files, OtoSettings(mode="mono"), prefix_map=True, logs=False)
            aliased = _aliases((folder / "oto.ini").read_text(encoding=encoding))
            export_folder(folder, files, OtoSettings(mode="mono"), duplicates="first", prefix_map=True, logs=False)
            first = _aliases((folder / "oto.ini").read_text(encoding=encoding))
            plain = bank / "plain"
            plain.mkdir()
            export_folder(plain, files, OtoSettings(mode="mono"), logs=False)
            without = _aliases((plain / "oto.ini").read_text(encoding=encoding))
        self.assertEqual(aliased, ["強あ_C4", "強あ2_C4"])
        self.assertEqual(first, ["強あ_C4"])
        self.assertEqual(without, ["あ", "あ2"])

    def test_prefix_map_keeps_each_filename_pitch(self) -> None:
        spans = [Span(0.0, 0.2, "k", "k"), Span(0.2, 0.6, "a", "あ")]
        files = [AnalyzedFile("あ_C4.wav", 0.8, spans), AnalyzedFile("あ_D4.wav", 0.8, spans)]
        with tempfile.TemporaryDirectory() as tmp:
            folder = Path(tmp)
            (folder / "prefix.map").write_bytes("C4\t強\t_C4\r\nD4\t\t_D4\r\n".encode("cp932"))
            export_folder(folder, files, OtoSettings(mode="mono"), prefix_map=True, logs=False)
            aliases = _aliases((folder / "oto.ini").read_text(encoding=locale.getpreferredencoding(False)))
        self.assertEqual(aliases, ["強あ_C4", "あ_D4"])

    def test_subbank_color_is_another_alias(self) -> None:
        spans = [Span(0.0, 0.2, "k", "k"), Span(0.2, 0.6, "a", "あ")]
        files = [AnalyzedFile("a.wav", 0.8, spans), AnalyzedFile("b.wav", 0.8, spans)]
        yaml = (
            "subbanks:\n"
            "- color: \"#\"\n"
            "  prefix: \"\"\n"
            "  suffix: \"#\"\n"
            "  tone_ranges:\n"
            "  - \"C1-B7\"\n"
            "- color: \"強\"\n"
            "  prefix: \"\"\n"
            "  suffix: \"_C4強\"\n"
            "  tone_ranges:\n"
            "  - \"C4\"\n"
        )
        with tempfile.TemporaryDirectory() as tmp:
            bank = Path(tmp)
            folder = bank / "C4"
            folder.mkdir()
            (bank / "prefix.map").write_bytes("C4\t\t_C4\r\n".encode("cp932"))
            (bank / "character.yaml").write_text(yaml, encoding="utf-8")
            export_folder(folder, files, OtoSettings(mode="mono"), prefix_map=True, logs=False)
            aliases = _aliases((folder / "oto.ini").read_text(encoding=locale.getpreferredencoding(False)))
        self.assertEqual(aliases, ["あ_C4", "あ_C4#", "あ_C4強", "あ2_C4", "あ2_C4#", "あ2_C4強"])


if __name__ == "__main__":
    unittest.main()
