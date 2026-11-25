#!/usr/bin/env python3
"""Deterministic checks for the M0 archive directory.

Does not connect to a database, run SQL, or execute files inside archives.
`--seal` rewrites count markers, CHECKSUM-RUN.log, FILE-TREE.txt,
MANIFEST.json, and SHA256SUMS, then checks the sealed tree.
`--check` only reads and exits non-zero on mismatch.
"""

from __future__ import annotations

import hashlib
import io
import json
import re
import sys
import tarfile
import zipfile
from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parent
LIST_NAMES = {"FILE-TREE.txt", "MANIFEST.json", "SHA256SUMS", "CHECKSUM-RUN.log"}
TOKEN_PATHS = {
    "evidence/current/github-migration-directory.json",
    "evidence/current/github-migration-directory-raw.txt",
}
BCRYPT = re.compile(rb"\$2[aby]\$\d{2}\$[./A-Za-z0-9]{20,}")
MARKERS = ("@@CONTENT@@", "@@MANIFEST_N@@", "@@SUMS_N@@", "@@DIR_N@@")


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    digest.update(path.read_bytes())
    return digest.hexdigest()


def rel_files() -> list[str]:
    return sorted(
        p.relative_to(ROOT).as_posix()
        for p in ROOT.rglob("*")
        if p.is_file()
    )


def beijing_now() -> str:
    return datetime.now(ZoneInfo("Asia/Shanghai")).isoformat(timespec="seconds")


def content_without_lists() -> list[str]:
    return [rel for rel in rel_files() if rel not in LIST_NAMES]


def fill_counts() -> dict[str, int]:
    content = len(content_without_lists()) + 1  # CHECKSUM-RUN.log is added next
    counts = {
        "@@CONTENT@@": content,
        "@@MANIFEST_N@@": content + 1,
        "@@SUMS_N@@": content + 2,
        "@@DIR_N@@": content + 3,
    }
    # Only the three prose files carry count markers. This script names those
    # markers and must not rewrite itself.
    targets = ("ARCHIVE-NOTE.md", "M0-COMPLETION-REPORT.md", "README.md")
    for name in targets:
        path = ROOT / name
        text = path.read_text(encoding="utf-8")
        if "@@CONTENT@@" not in text:
            continue
        new = text
        for key, value in counts.items():
            new = new.replace(key, str(value))
        if "@@" in new:
            raise SystemExit(f"unreplaced marker in {name}")
        path.write_text(new, encoding="utf-8")
    return {key.strip("@"): value for key, value in counts.items()}


def write_log(counts: dict[str, int], started: str) -> None:
    body = "\n".join(
        [
            "# M0 archive checksum log",
            f"beijing_time: {started}",
            "role: written before FILE-TREE.txt, MANIFEST.json, and SHA256SUMS.",
            "this_file_is_covered_by_SHA256SUMS: yes",
            "this_file_does_not_store_its_own_sha256: yes",
            "process_exit_rule: verify-archive.py exits 0 only after the sealed tree matches SHA256SUMS.",
            f"content_files_including_this_log: {counts['CONTENT']}",
            f"manifest_entries: {counts['MANIFEST_N']}",
            f"sha256sums_lines: {counts['SUMS_N']}",
            f"directory_files: {counts['DIR_N']}",
            "checks_required_after_seal:",
            "- every MANIFEST path exists and its size and sha256 match",
            "- FILE-TREE paths and sizes match MANIFEST except FILE-TREE itself",
            "- SHA256SUMS matches every file except itself",
            "- no duplicate paths",
            "- EXCLUSIONS.json paths are absent",
            "- two download_url token files are absent",
            "- bcrypt pattern count in delivery bytes, including tar and zip members, is 0",
            "- delivered tar name contains REDACTED and is not called the original backup",
            "sql_or_app_tests: not run",
            "",
        ]
    )
    (ROOT / "CHECKSUM-RUN.log").write_text(body, encoding="utf-8")


def write_lists() -> None:
    content = [rel for rel in rel_files() if rel not in {"FILE-TREE.txt", "MANIFEST.json", "SHA256SUMS"}]
    tree_lines = [
        "# 内容文件路径与字节数。不含哈希。",
        "# 不含本文件、MANIFEST.json、SHA256SUMS。",
        f"# count {len(content)}",
    ]
    for rel in content:
        tree_lines.append(f"{rel}\t{(ROOT / rel).stat().st_size}")
    (ROOT / "FILE-TREE.txt").write_text("\n".join(tree_lines) + "\n", encoding="utf-8")

    files = []
    for rel in content + ["FILE-TREE.txt"]:
        data = (ROOT / rel).read_bytes()
        files.append(
            {
                "path": rel,
                "bytes": len(data),
                "sha256": hashlib.sha256(data).hexdigest(),
            }
        )
    manifest = {
        "document": "final-delivery-manifest",
        "revised_beijing": "2026-11-25",
        "verdict": "BLOCKED",
        "convention": {
            "FILE-TREE.txt": "只列内容文件的路径与字节数，不含哈希，不列自身、MANIFEST.json、SHA256SUMS",
            "MANIFEST.json": "列出内容文件与 FILE-TREE.txt 的路径、字节数和 SHA-256；不列自身，不列 SHA256SUMS",
            "SHA256SUMS": "覆盖除自身以外的每个实际文件，包括 MANIFEST.json 和 CHECKSUM-RUN.log；不校验自身",
        },
        "not_in_self_reference": ["MANIFEST.json", "SHA256SUMS"],
        "historical_input_zip": {
            "label": "historical input only, not this revised safe delivery",
            "sha256": "57dc4da2fce311ef86ba736acc45d1068ccc3076db5589c5c606cd31c7b190fc",
            "note": "该输入包含后来排除的两份 download_url 文件。不要把这个 hash 当作本目录的交付 hash。",
        },
        "exclusions_record": "EXCLUSIONS.json",
        "counts": {
            "content_files": len(content),
            "manifest_files": len(files),
            "sha256sums_lines": len(content) + 2,
            "directory_files": len(content) + 3,
        },
        "files": files,
    }
    (ROOT / "MANIFEST.json").write_text(
        json.dumps(manifest, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    sum_paths = [rel for rel in rel_files() if rel != "SHA256SUMS"]
    lines = [f"{sha256(ROOT / rel)}  {rel}" for rel in sum_paths]
    (ROOT / "SHA256SUMS").write_text("\n".join(lines) + "\n", encoding="utf-8")


def parse_tree() -> list[tuple[str, int]]:
    rows = []
    for line in (ROOT / "FILE-TREE.txt").read_text(encoding="utf-8").splitlines():
        if not line or line.startswith("#"):
            continue
        path, size = line.split("\t", 1)
        rows.append((path, int(size)))
    return rows


def parse_sums() -> list[tuple[str, str]]:
    rows = []
    for line in (ROOT / "SHA256SUMS").read_text(encoding="utf-8").splitlines():
        if not line.strip():
            continue
        digest, path = line.split("  ", 1)
        rows.append((digest, path))
    return rows


def bcrypt_count() -> list[str]:
    hits: list[str] = []

    def note(label: str, blob: bytes) -> None:
        if BCRYPT.search(blob):
            hits.append(label)

    def walk_zip(label: str, blob: bytes, depth: int) -> None:
        if depth > 3:
            hits.append(f"DEPTH {label}")
            return
        try:
            zf = zipfile.ZipFile(io.BytesIO(blob))
        except zipfile.BadZipFile:
            return
        for info in zf.infolist():
            name = info.filename.replace("\\", "/")
            if name.startswith("/") or ".." in name.split("/"):
                hits.append(f"UNSAFE {label}")
                continue
            if info.is_dir():
                continue
            inner = zf.read(info)
            child = f"{label}!/{name}"
            note(child, inner)
            if name.lower().endswith(".zip"):
                walk_zip(child, inner, depth + 1)
            if name.lower().endswith((".tar", ".tgz", ".tar.gz")):
                walk_tar(child, inner)

    def walk_tar(label: str, blob: bytes) -> None:
        try:
            tf = tarfile.open(fileobj=io.BytesIO(blob), mode="r:*")
        except tarfile.TarError:
            return
        for member in tf.getmembers():
            name = member.name.replace("\\", "/")
            if name.startswith("/") or ".." in name.split("/"):
                hits.append(f"UNSAFE {label}")
                continue
            if not member.isfile():
                continue
            extracted = tf.extractfile(member)
            inner = extracted.read() if extracted else b""
            child = f"{label}!/{name}"
            note(child, inner)
            if name.lower().endswith(".zip"):
                walk_zip(child, inner, 1)

    for rel in rel_files():
        blob = (ROOT / rel).read_bytes()
        note(rel, blob)
        lower = rel.lower()
        if lower.endswith(".zip"):
            walk_zip(rel, blob, 0)
        if lower.endswith((".tar", ".tgz", ".tar.gz")):
            walk_tar(rel, blob)
    return hits


def check() -> int:
    started = beijing_now()
    problems: list[str] = []
    files = rel_files()
    if len(files) != len(set(files)):
        problems.append("duplicate filesystem paths")

    manifest = json.loads((ROOT / "MANIFEST.json").read_text(encoding="utf-8"))
    manifest_rows = manifest["files"]
    manifest_paths = [row["path"] for row in manifest_rows]
    if len(manifest_paths) != len(set(manifest_paths)):
        problems.append("duplicate MANIFEST paths")
    for row in manifest_rows:
        path = ROOT / row["path"]
        if not path.is_file():
            problems.append(f"MANIFEST missing {row['path']}")
            continue
        if path.stat().st_size != row["bytes"]:
            problems.append(f"MANIFEST size {row['path']}")
        if sha256(path) != row["sha256"]:
            problems.append(f"MANIFEST hash {row['path']}")

    tree = parse_tree()
    tree_paths = [path for path, _ in tree]
    if len(tree_paths) != len(set(tree_paths)):
        problems.append("duplicate FILE-TREE paths")
    manifest_by_path = {row["path"]: row for row in manifest_rows}
    if "FILE-TREE.txt" not in manifest_by_path:
        problems.append("MANIFEST omits FILE-TREE.txt")
    if "MANIFEST.json" in manifest_by_path or "SHA256SUMS" in manifest_by_path:
        problems.append("MANIFEST lists itself or SHA256SUMS")
    if any(path in {"FILE-TREE.txt", "MANIFEST.json", "SHA256SUMS"} for path in tree_paths):
        problems.append("FILE-TREE lists a self-reference file")
    expected_tree = [path for path in manifest_paths if path != "FILE-TREE.txt"]
    if tree_paths != expected_tree:
        problems.append("FILE-TREE paths differ from MANIFEST content paths")
    for path, size in tree:
        row = manifest_by_path.get(path)
        if row is None or row["bytes"] != size:
            problems.append(f"FILE-TREE size differs {path}")

    sums = parse_sums()
    sum_paths = [path for _, path in sums]
    if len(sum_paths) != len(set(sum_paths)):
        problems.append("duplicate SHA256SUMS paths")
    if "SHA256SUMS" in sum_paths:
        problems.append("SHA256SUMS lists itself")
    expected_sums = [rel for rel in files if rel != "SHA256SUMS"]
    if sum_paths != expected_sums:
        problems.append("SHA256SUMS paths differ from directory files except itself")
    for digest, path in sums:
        file_path = ROOT / path
        if not file_path.is_file() or sha256(file_path) != digest:
            problems.append(f"SHA256SUMS mismatch {path}")

    exclusions = json.loads((ROOT / "EXCLUSIONS.json").read_text(encoding="utf-8"))
    excluded = [item["path"] for item in exclusions["items"]]
    for path in excluded + sorted(TOKEN_PATHS):
        if path in manifest_paths or path in tree_paths or path in sum_paths or path in files:
            problems.append(f"excluded path present {path}")
        if (ROOT / path).exists():
            problems.append(f"excluded file exists {path}")

    for rel in files:
        name = Path(rel).name
        if name == "staging-20261124-181427.tar":
            problems.append(f"original backup name present {rel}")
    redacted = "backup-redacted/staging-20261124-181427.REDACTED.tar"
    if redacted not in files:
        problems.append("redacted tar absent")

    bcrypt_hits = bcrypt_count()
    if bcrypt_hits:
        problems.append(f"bcrypt pattern files {len(bcrypt_hits)}")

    print(f"beijing_time {started}")
    print(f"directory_files {len(files)}")
    print(f"manifest_entries {len(manifest_paths)}")
    print(f"file_tree_entries {len(tree_paths)}")
    print(f"sha256sums_lines {len(sum_paths)}")
    print(f"sha256sums_matched {len(sum_paths) - sum(1 for item in problems if item.startswith('SHA256SUMS mismatch'))}")
    print("self_reference FILE-TREE=content MANIFEST=content+FILE-TREE SHA256SUMS=all_except_itself")
    print(f"exclusions {len(excluded)} absent")
    print("token_files_absent 2")
    print(f"bcrypt_pattern_hits {len(bcrypt_hits)}")
    print("redacted_tar_not_named_original yes" if redacted in files else "redacted_tar_not_named_original no")
    print("sql_or_app_tests not_run")
    if problems:
        print(f"exit_code 1 problems {len(problems)}")
        for item in problems:
            print(f"PROBLEM {item}")
        return 1
    print("exit_code 0")
    return 0


def seal() -> int:
    started = beijing_now()
    counts = fill_counts()
    write_log(counts, started)
    write_lists()
    return check()


def main() -> int:
    mode = sys.argv[1] if len(sys.argv) > 1 else "--check"
    if mode == "--seal":
        return seal()
    if mode == "--check":
        return check()
    print("usage: verify-archive.py --seal|--check", file=sys.stderr)
    return 2


if __name__ == "__main__":
    sys.exit(main())
