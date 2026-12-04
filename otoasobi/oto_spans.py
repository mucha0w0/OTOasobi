"""既存の oto.ini から音素区間を作る。音響解析はしない。

母音の開始は、オフセットに先行発声を足した時刻です。
子音があるときは、子音の開始はオフセットにオーバーラップを足した時刻で、母音より前のときだけ使います。
オフセットからそこまでは無音です。母音の終わりは次の音素の開始、最後だけブランクの位置です。
子音部は使いません。`a sh` のような子音音素の行は飛ばします。
"""

from __future__ import annotations

import re
from pathlib import Path

import soundfile as sf

from otoasobi.oto import _split_oto_alias, _split_oto_values, read_oto_ini_lines
from otoasobi.parser import FilenameError, Token, parse_stem
from otoasobi.phones import SILENCE_LABEL, phone_name
from otoasobi.segment import Span
from otoasobi.wavs import AnalyzedFile, list_wavs

_VC_ALIAS = re.compile(r"^(?:-|[a-z])\s+[a-z][a-z0-9]*$")
_PREFIX = re.compile(r"^(?:-|[a-z])\s+(.+)$")
_TRAILING_DIGITS = re.compile(r"\d+$")
_MIN_SPAN = 1e-4


def spans_from_oto(
    lines: list[str],
    filename: str,
    duration: float,
    prefixes: tuple[str, ...] = (),
    suffixes: tuple[str, ...] = (),
) -> list[Span]:
    """1 ファイル分の行を、無音・子音・母音の区間にする。作れないときは空。"""
    if duration <= 0:
        return []
    notes = _notes(lines, filename, duration, prefixes, suffixes)
    if not notes:
        return []
    notes.sort(key=lambda note: (note[0], note[1], note[2]))
    spans: list[Span] = []
    cursor = 0.0
    for index, (start_at, vowel, right, consonant, vowel_token) in enumerate(notes):
        if index + 1 < len(notes):
            end = notes[index + 1][0]
        elif right > max(vowel, start_at):
            end = right
        else:
            end = duration
        end = min(end, duration)
        for start, stop, label, token in _pieces(start_at, vowel, end, consonant, vowel_token):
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
    bank: str | Path | None = None,
    on_progress=None,
    stop=None,
) -> tuple[list[AnalyzedFile], list[str], bool]:
    """WAV ごとの区間と、飛ばしたファイル。3 つ目は、途中で止めたとき真。wavs が無いときはフォルダ直下の全部。行が無いファイルは、missing_line のときだけ知らせる。"""
    folder = Path(folder)
    if not folder.is_dir():
        raise RuntimeError("フォルダが見つかりません。")
    targets = list(wavs) if wavs is not None else list_wavs(folder)
    prefixes, suffixes = alias_affixes(folder, bank)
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
        spans = spans_from_oto(rows, wav.name, duration, prefixes, suffixes)
        if not spans:
            skipped.append(f"{wav.name}（区間を作れませんでした）")
            continue
        files.append(AnalyzedFile(name=wav.name, duration=duration, spans=spans, engine="oto"))
    if on_progress is not None and not cancelled:
        on_progress(total, total)
    return files, skipped, cancelled


def alias_affixes(*folders: str | Path | None) -> tuple[tuple[str, ...], tuple[str, ...]]:
    """prefix.map と subbanks にある、空でない前と後。"""
    prefixes: set[str] = set()
    suffixes: set[str] = set()
    seen: set[Path] = set()
    for folder in folders:
        if folder is None:
            continue
        root = Path(folder)
        if not root.is_dir():
            continue
        try:
            key = root.resolve()
        except OSError:
            key = root
        if key in seen:
            continue
        seen.add(key)
        _read_prefix_map(root / "prefix.map", prefixes, suffixes)
        _read_subbanks(root / "character.yaml", prefixes, suffixes)
    return tuple(prefixes), tuple(suffixes)


def _notes(
    lines: list[str],
    filename: str,
    duration: float,
    prefixes: tuple[str, ...] = (),
    suffixes: tuple[str, ...] = (),
) -> list[tuple[float, float, float, Token | None, Token | None]]:
    key = Path(filename).name.casefold()
    notes: list[tuple[float, float, float, Token | None, Token | None]] = []
    for line in lines:
        parsed = _split_oto_values(line)
        if parsed is None:
            continue
        name, alias, offset_ms, _consonant, blank_ms, preutter_ms, overlap_ms = parsed
        if Path(name.strip()).name.casefold() != key:
            continue
        kana = _kana(alias, prefixes, suffixes)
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
        offset = _clamp(offset_ms / 1000.0, duration)
        vowel_at = _clamp((offset_ms + preutter_ms) / 1000.0, duration)
        overlap_at = _clamp((offset_ms + overlap_ms) / 1000.0, duration)
        right = _clamp((offset_ms - blank_ms) / 1000.0, duration)
        if consonant is not None and overlap_at + _MIN_SPAN < vowel_at:
            start = overlap_at
        elif consonant is not None and offset + _MIN_SPAN < vowel_at:
            start = offset
        elif consonant is not None and vowel is None:
            start = min(offset, overlap_at)
        else:
            start = vowel_at
        notes.append((start, vowel_at, right, consonant, vowel))
    return notes


def _clamp(seconds: float, duration: float) -> float:
    return min(max(seconds, 0.0), duration)


def _pieces(
    start: float,
    vowel: float,
    end: float,
    consonant: Token | None,
    vowel_token: Token | None,
) -> list[tuple[float, float, str, str]]:
    """1 行の中身。終わりは、次の音素の開始か、最後の行のブランク。"""
    if end - start < _MIN_SPAN:
        return []
    if consonant is not None and vowel_token is None:
        return [(start, end, phone_name(consonant, "C"), consonant.text)]
    cut = min(max(vowel, start), end)
    pieces: list[tuple[float, float, str, str]] = []
    if consonant is not None and cut - start >= _MIN_SPAN:
        pieces.append((start, cut, phone_name(consonant, "C"), consonant.text))
    elif consonant is None and cut - start >= _MIN_SPAN:
        pieces.append((start, cut, SILENCE_LABEL, ""))
    if vowel_token is not None and end - cut >= _MIN_SPAN:
        pieces.append((cut, end, phone_name(vowel_token, "V"), vowel_token.text))
    return pieces


def _kana(alias: str, prefixes: tuple[str, ...] = (), suffixes: tuple[str, ...] = ()) -> str | None:
    """かなだけにする。prefix.map と subbanks の前と後は、端から外す。"""
    text = alias.replace("*", "").strip()
    if not text:
        return None
    plain = _usable(text)
    if plain is not None:
        return plain
    best: tuple[int, str] | None = None
    seen = {text}
    queue = [(text, 0)]
    while queue:
        current, removed = queue.pop(0)
        if removed >= 48:
            continue
        for end, affix in _matching_affixes(current, prefixes, suffixes):
            nxt = (current[: -len(affix)] if end else current[len(affix) :]).strip()
            if not nxt or nxt in seen:
                continue
            seen.add(nxt)
            taken = removed + len(affix)
            usable = _usable(nxt)
            if usable is not None and (best is None or taken > best[0]):
                best = (taken, usable)
            queue.append((nxt, taken))
    return None if best is None else best[1]


def _usable(text: str) -> str | None:
    bare = _bare(text)
    if bare is None:
        return None
    try:
        tokens = [token for token in parse_stem(bare) if token.kind in {"CV", "V", "N", "Q"}]
    except FilenameError:
        return None
    if not tokens:
        return None
    return bare


def _bare(text: str) -> str | None:
    text = text.strip()
    if not text or _VC_ALIAS.fullmatch(text):
        return None
    prefixed = _PREFIX.fullmatch(text)
    if prefixed:
        text = prefixed.group(1).strip()
    text = _TRAILING_DIGITS.sub("", text).strip()
    return text or None


def _matching_affixes(text: str, prefixes: tuple[str, ...], suffixes: tuple[str, ...]):
    for affix in suffixes:
        if affix and len(affix) < len(text) and text.endswith(affix):
            yield True, affix
    for affix in prefixes:
        if affix and len(affix) < len(text) and text.startswith(affix):
            yield False, affix


_NOTE = re.compile(r"(?<![A-Za-z])([A-Ga-g])(#?)([1-7])(?!\d)")


def canonical_note(text: str) -> str | None:
    """C4 や C#4。それ以外は None。"""
    match = _NOTE.fullmatch(text.strip())
    if match is None:
        return None
    return f"{match.group(1).upper()}{match.group(2)}{match.group(3)}"


def file_note(folder: str | Path, filename: str) -> str | None:
    """ファイル名の最後の音程。無ければフォルダ名。"""
    found = list(_NOTE.finditer(Path(filename).stem))
    if found:
        last = found[-1]
        return f"{last.group(1).upper()}{last.group(2)}{last.group(3)}"
    return canonical_note(Path(folder).name)


def prefix_map_rows(folder: str | Path, bank: str | Path | None = None) -> dict[str, tuple[str, str]]:
    """音程ごとの前と後。prefix.map が無いときは空。"""
    path = _prefix_map_file(Path(folder), None if bank is None else Path(bank))
    if path is None:
        return {}
    raw = path.read_bytes()
    try:
        text = raw.decode("utf-8-sig")
    except UnicodeDecodeError:
        text = raw.decode("cp932", errors="replace")
    rows: dict[str, tuple[str, str]] = {}
    for line in text.replace("\r\n", "\n").replace("\r", "\n").split("\n"):
        parts = line.split("\t")
        if len(parts) < 3:
            continue
        note = canonical_note(parts[0])
        if note is None:
            continue
        rows[note] = (_affix(parts[1]), _affix(parts[2]))
    return rows


def line_affixes(
    lines: list[str],
    folder: str | Path,
    bank: str | Path | None = None,
) -> list[tuple[str, str]] | None:
    """各行の前と後。足すものが無いときは None。"""
    rows = prefix_map_rows(folder, bank)
    if not rows:
        return None
    affixes: list[tuple[str, str]] = []
    used = False
    for line in lines:
        parsed = _split_oto_alias(line)
        filename = parsed[0] if parsed is not None else ""
        note = file_note(folder, filename) if filename else None
        prefix, suffix = rows.get(note, ("", "")) if note else ("", "")
        if prefix or suffix:
            used = True
        affixes.append((prefix, suffix))
    return affixes if used else None


def _prefix_map_file(folder: Path, bank: Path | None) -> Path | None:
    candidates = []
    if bank is not None:
        candidates.append(bank / "prefix.map")
    candidates.append(folder / "prefix.map")
    candidates.append(folder.parent / "prefix.map")
    for path in candidates:
        if path.is_file():
            return path
    return None


def _affix(value: str) -> str:
    text = value.strip().replace("\t", "").replace("\r", "").replace("\n", "")
    if not text or any(ch in text for ch in "=,"):
        return ""
    return text


def _read_prefix_map(path: Path, prefixes: set[str], suffixes: set[str]) -> None:
    if not path.is_file():
        return
    raw = path.read_bytes()
    try:
        text = raw.decode("utf-8-sig")
    except UnicodeDecodeError:
        text = raw.decode("cp932", errors="replace")
    for line in text.replace("\r\n", "\n").replace("\r", "\n").split("\n"):
        parts = line.split("\t")
        if len(parts) < 3:
            continue
        prefix = parts[1].strip()
        suffix = parts[2].strip()
        if prefix:
            prefixes.add(prefix)
        if suffix:
            suffixes.add(suffix)


def _read_subbanks(path: Path, prefixes: set[str], suffixes: set[str]) -> None:
    if not path.is_file():
        return
    lines = path.read_text(encoding="utf-8-sig").replace("\r\n", "\n").replace("\r", "\n").split("\n")
    start = -1
    for index, line in enumerate(lines):
        if line.startswith("subbanks:"):
            start = index + 1
            break
    if start < 0:
        return
    for line in lines[start:]:
        if line and line[0] not in " \t-#":
            break
        body = line.strip()
        if body.startswith("- "):
            body = body[2:].strip()
        field, _, value = body.partition(":")
        key = field.strip()
        if key == "prefix":
            prefix = _unquote(value.strip())
            if prefix:
                prefixes.add(prefix)
        elif key == "suffix":
            suffix = _unquote(value.strip())
            if suffix:
                suffixes.add(suffix)


def _unquote(value: str) -> str:
    if len(value) >= 2 and value[0] == value[-1] and value[0] in "\"'":
        value = value[1:-1]
    return value.replace('\\"', '"').replace("\\\\", "\\").strip()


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
