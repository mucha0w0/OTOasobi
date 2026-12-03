"""既存の oto.ini から音素区間を作る。音響解析はしない。

子音の開始はオフセット、母音の開始はオフセットに先行発声を足した時刻、
母音の終わりはブランクの位置（オフセットから、ブランクの符号を戻した時刻）です。
子音部とオーバーラップは使いません。`a sh` のような子音音素の行は飛ばします。
"""

from __future__ import annotations

import re
from pathlib import Path

import soundfile as sf

from otoasobi.oto import _split_oto_values, read_oto_ini_lines
from otoasobi.parser import FilenameError, Token, parse_stem
from otoasobi.phones import SILENCE_LABEL, phone_name
from otoasobi.segment import Span
from otoasobi.wavs import AnalyzedFile, list_wavs

_VC_ALIAS = re.compile(r"^(?:-|[a-z])\s+[a-z][a-z0-9]*$")
_PREFIX = re.compile(r"^(?:-|[a-z])\s+(.+)$")
_TRAILING_DIGITS = re.compile(r"\d+$")
_MIN_SPAN = 1e-4


def spans_from_oto(lines: list[str], filename: str, duration: float) -> list[Span]:
    """1 ファイル分の行を、無音・子音・母音の区間にする。作れないときは空。"""
    if duration <= 0:
        return []
    notes = _notes(lines, filename, duration)
    if not notes:
        return []
    notes.sort(key=lambda note: (note[0], note[1], note[2]))
    spans: list[Span] = []
    cursor = 0.0
    for index, (offset, vowel, end, consonant, vowel_token) in enumerate(notes):
        limit = duration
        if index + 1 < len(notes):
            limit = min(limit, notes[index + 1][0])
        end = min(end, limit)
        for start, stop, label, token in _pieces(offset, vowel, end, consonant, vowel_token):
            start = max(start, cursor)
            if stop - start < _MIN_SPAN:
                continue
            if start - cursor >= _MIN_SPAN:
                _append(spans, cursor, start, SILENCE_LABEL, "")
            _append(spans, start, stop, label, token)
            cursor = stop
    if duration - cursor >= _MIN_SPAN:
        _append(spans, cursor, duration, SILENCE_LABEL, "")
    return spans


def oto_span_files(
    folder: str | Path,
    wavs: list[Path] | None = None,
    *,
    missing_line: bool = False,
    on_progress=None,
    stop=None,
) -> tuple[list[AnalyzedFile], list[str], bool]:
    """WAV ごとの区間と、飛ばしたファイル。3 つ目は、途中で止めたとき真。wavs が無いときはフォルダ直下の全部。行が無いファイルは、missing_line のときだけ知らせる。"""
    folder = Path(folder)
    if not folder.is_dir():
        raise RuntimeError("フォルダが見つかりません。")
    targets = list(wavs) if wavs is not None else list_wavs(folder)
    grouped = _group_lines(read_oto_ini_lines(folder / "oto.ini"))
    files: list[AnalyzedFile] = []
    skipped: list[str] = []
    cancelled = False
    total = len(targets)
    for index, wav in enumerate(targets):
        if stop is not None and stop():
            cancelled = True
            break
        if on_progress is not None:
            on_progress(index, total)
        key = wav.name.casefold()
        rows = grouped.get(key, [])
        if not rows:
            if missing_line:
                skipped.append(f"{wav.name}（oto.iniに行がありません）")
            continue
        try:
            duration = float(sf.info(str(wav)).duration)
        except Exception as exc:
            skipped.append(f"{wav.name}（{exc}）")
            continue
        spans = spans_from_oto(rows, wav.name, duration)
        if not spans:
            skipped.append(f"{wav.name}（区間を作れませんでした）")
            continue
        files.append(AnalyzedFile(name=wav.name, duration=duration, spans=spans, engine="oto"))
    if on_progress is not None and not cancelled:
        on_progress(total, total)
    return files, skipped, cancelled


def _notes(
    lines: list[str],
    filename: str,
    duration: float,
) -> list[tuple[float, float, float, Token | None, Token | None]]:
    key = Path(filename).name.casefold()
    notes: list[tuple[float, float, float, Token | None, Token | None]] = []
    for line in lines:
        parsed = _split_oto_values(line)
        if parsed is None:
            continue
        name, alias, offset_ms, _consonant, blank_ms, preutter_ms, _overlap = parsed
        if Path(name.strip()).name.casefold() != key:
            continue
        kana = _kana(alias)
        if kana is None:
            continue
        try:
            tokens = [token for token in parse_stem(kana) if token.kind in {"CV", "V", "N", "Q"}]
        except FilenameError:
            continue
        if not tokens:
            continue
        consonant = tokens[0] if tokens[0].kind in {"CV", "Q"} else None
        vowel = next((token for token in reversed(tokens) if token.kind in {"CV", "V", "N"}), None)
        offset = offset_ms / 1000.0
        vowel_at = (offset_ms + preutter_ms) / 1000.0
        end = (offset_ms - blank_ms) / 1000.0
        offset = min(max(offset, 0.0), duration)
        vowel_at = min(max(vowel_at, 0.0), duration)
        end = min(max(end, 0.0), duration)
        if end - offset < _MIN_SPAN:
            continue
        notes.append((offset, vowel_at, end, consonant, vowel))
    return notes


def _pieces(
    offset: float,
    vowel: float,
    end: float,
    consonant: Token | None,
    vowel_token: Token | None,
) -> list[tuple[float, float, str, str]]:
    """1 行の中身。終わりは、次の行の開始まで縮めた時刻。"""
    if end - offset < _MIN_SPAN:
        return []
    if consonant is not None and vowel_token is None:
        return [(offset, end, phone_name(consonant, "C"), consonant.text)]
    cut = min(max(vowel, offset), end)
    pieces: list[tuple[float, float, str, str]] = []
    if consonant is not None and cut - offset >= _MIN_SPAN:
        pieces.append((offset, cut, phone_name(consonant, "C"), consonant.text))
    elif consonant is None and cut - offset >= _MIN_SPAN:
        pieces.append((offset, cut, SILENCE_LABEL, ""))
    if vowel_token is not None and end - cut >= _MIN_SPAN:
        pieces.append((cut, end, phone_name(vowel_token, "V"), vowel_token.text))
    return pieces


def _kana(alias: str) -> str | None:
    text = alias.replace("*", "").strip()
    if not text or _VC_ALIAS.fullmatch(text):
        return None
    prefixed = _PREFIX.fullmatch(text)
    if prefixed:
        text = prefixed.group(1).strip()
    text = _TRAILING_DIGITS.sub("", text).strip()
    return text or None


def _group_lines(lines: list[str]) -> dict[str, list[str]]:
    grouped: dict[str, list[str]] = {}
    for line in lines:
        parsed = _split_oto_values(line)
        if parsed is None:
            continue
        key = Path(parsed[0].strip()).name.casefold()
        if key:
            grouped.setdefault(key, []).append(line)
    return grouped


def _append(spans: list[Span], start: float, end: float, label: str, token: str) -> None:
    if end - start < _MIN_SPAN:
        return
    if (
        spans
        and label == SILENCE_LABEL
        and spans[-1].label == SILENCE_LABEL
        and abs(spans[-1].end - start) < _MIN_SPAN
    ):
        previous = spans[-1]
        spans[-1] = Span(previous.start, end, SILENCE_LABEL, previous.token)
        return
    spans.append(Span(start, end, label, token))
