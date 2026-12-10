import json
import tempfile
import unittest
from pathlib import Path

from otocetera.cache import PROJECT_NAME, merge_cache, save_cache
from otocetera.segment import Span
from otocetera.wavs import AnalyzedFile


def _file(name: str, start: float, end: float) -> AnalyzedFile:
    return AnalyzedFile(
        name=name,
        duration=end,
        spans=[Span(start=start, end=end, label="a", token="a")],
        engine="acoustic",
    )


class CacheMergeTest(unittest.TestCase):
    def test_merge_keeps_other_files(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            folder = Path(tmp)
            save_cache(folder, [_file("あ.wav", 0.0, 1.0), _file("い.wav", 0.0, 1.0)])
            merge_cache(folder, [_file("あ.wav", 0.1, 0.9)])
            raw = json.loads((folder / PROJECT_NAME).read_text(encoding="utf-8"))
            by_name = {item["name"]: item for item in raw["cache"]["files"]}
            self.assertEqual(len(by_name), 2)
            self.assertAlmostEqual(by_name["あ.wav"]["spans"][0]["start"], 0.1)
            self.assertAlmostEqual(by_name["い.wav"]["spans"][0]["start"], 0.0)

    def test_merge_appends_new(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            folder = Path(tmp)
            save_cache(folder, [_file("あ.wav", 0.0, 1.0)])
            merge_cache(folder, [_file("い.wav", 0.0, 1.0)])
            raw = json.loads((folder / PROJECT_NAME).read_text(encoding="utf-8"))
            names = [item["name"] for item in raw["cache"]["files"]]
            self.assertEqual(names, ["あ.wav", "い.wav"])

    def test_pitch_folder_cache_stays_apart_from_the_root(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            child = root / "G3"
            child.mkdir()
            project = root / "v.otocetera"
            save_cache(root, [_file("あ.wav", 0.0, 1.0)], str(project))
            save_cache(child, [_file("あ.wav", 0.2, 0.8)], str(project))
            raw = json.loads(project.read_text(encoding="utf-8"))
            self.assertAlmostEqual(raw["cache"]["files"][0]["spans"][0]["start"], 0.0)
            self.assertAlmostEqual(raw["voices"]["G3"]["cache"]["files"][0]["spans"][0]["start"], 0.2)

    def test_wav_without_cache_is_not_a_notice(self) -> None:
        from otocetera.cache import read_cache

        with tempfile.TemporaryDirectory() as tmp:
            folder = Path(tmp)
            save_cache(folder, [_file("あ.wav", 0.0, 1.0)])
            (folder / "あ.wav").write_bytes(b"")
            (folder / "い.wav").write_bytes(b"")
            loaded = read_cache(folder)
            assert loaded is not None
            self.assertIsNone(loaded.notice)
            self.assertEqual([item.name for item in loaded.files], ["あ.wav"])


if __name__ == "__main__":
    unittest.main()
