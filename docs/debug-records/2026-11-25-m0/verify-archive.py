#!/usr/bin/env python3
"""Deterministic checks for the M0 archive directory.

Does not connect to a database, run SQL, or execute files inside archives.
`--seal` fills count markers when present, writes CHECKSUM-RUN.log only if
that file is absent, regenerates FILE-TREE.txt, MANIFEST.json, and
SHA256SUMS, then checks the sealed tree. `--check` only reads.

Designed set hierarchy, with no other ignored names:
  D = every file under this directory
  M = D - {MANIFEST.json, SHA256SUMS}
  M must contain FILE-TREE.txt and must not contain MANIFEST.json or SHA256SUMS
  S = M union {MANIFEST.json} = D - {SHA256SUMS}
  T = M - {FILE-TREE.txt}
CHECKSUM-RUN.log is an ordinary archived file. It is not the post-commit
verification transcript.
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
    details: list[str] = []
    passed = 0

    def expect(name: str, ok: bool, detail: str = "") -> None:
        nonlocal passed
        if ok:
            passed += 1
            print(f"PASS {name}" + (f" {detail}" if detail else ""))
        else:
            problems.append(name if not detail else f"{name} {detail}")
            print(f"FAIL {name}" + (f" {detail}" if detail else ""))

    files = rel_files()
    directory = set(files)
    expect("directory_paths_unique", len(files) == len(directory), f"count={len(files)}")

    manifest = json.loads((ROOT / "MANIFEST.json").read_text(encoding="utf-8"))
    manifest_rows = manifest["files"]
    manifest_paths = [row["path"] for row in manifest_rows]
    manifest_set = set(manifest_paths)
    expect(
        "manifest_paths_unique",
        len(manifest_paths) == len(manifest_set),
        f"count={len(manifest_paths)}",
    )

    # The only names omitted from MANIFEST are its own file and SHA256SUMS.
    # No other directory file may be ignored.
    manifest_omitted = {"MANIFEST.json", "SHA256SUMS"}
    expect("manifest_contains_file_tree", "FILE-TREE.txt" in manifest_set)
    expect("manifest_excludes_itself", "MANIFEST.json" not in manifest_set)
    expect("manifest_excludes_sha256sums", "SHA256SUMS" not in manifest_set)
    missing_from_manifest = sorted(directory - manifest_omitted - manifest_set)
    extra_in_manifest = sorted(manifest_set - directory)
    expect(
        "manifest_equals_directory_minus_self_and_sha256sums",
        not missing_from_manifest and not extra_in_manifest,
        f"missing={missing_from_manifest} extra={extra_in_manifest}",
    )

    tree = parse_tree()
    tree_paths = [path for path, _size in tree]
    tree_set = set(tree_paths)
    expect("file_tree_paths_unique", len(tree_paths) == len(tree_set), f"count={len(tree_paths)}")
    expected_tree = manifest_set - {"FILE-TREE.txt"}
    tree_missing = sorted(expected_tree - tree_set)
    tree_extra = sorted(tree_set - expected_tree)
    expect(
        "file_tree_equals_manifest_minus_itself",
        not tree_missing and not tree_extra,
        f"missing={tree_missing} extra={tree_extra}",
    )
    expect(
        "file_tree_excludes_manifest_and_sha256sums",
        "MANIFEST.json" not in tree_set and "SHA256SUMS" not in tree_set,
    )

    sums = parse_sums()
    sum_paths = [path for _digest, path in sums]
    sum_set = set(sum_paths)
    expect("sha256sums_paths_unique", len(sum_paths) == len(sum_set), f"count={len(sum_paths)}")
    expected_sums = manifest_set | {"MANIFEST.json"}
    sums_missing = sorted(expected_sums - sum_set)
    sums_extra = sorted(sum_set - expected_sums)
    expect(
        "sha256sums_equals_manifest_plus_manifest_json",
        not sums_missing and not sums_extra,
        f"missing={sums_missing} extra={sums_extra}",
    )
    expect("sha256sums_excludes_itself", "SHA256SUMS" not in sum_set)
    uncovered = sorted(directory - sum_set - {"SHA256SUMS"})
    unexpected = sorted(sum_set - directory)
    expect(
        "directory_equals_sha256sums_plus_itself",
        not uncovered and not unexpected,
        f"uncovered={uncovered} unexpected={unexpected}",
    )

    manifest_by_path = {row["path"]: row for row in manifest_rows}
    hash_ok = 0
    hash_fail = 0
    for row in manifest_rows:
        path = ROOT / row["path"]
        if not path.is_file():
            hash_fail += 1
            problems.append(f"MANIFEST missing {row['path']}")
            continue
        size_ok = path.stat().st_size == row["bytes"]
        digest_ok = sha256(path) == row["sha256"]
        if size_ok and digest_ok:
            hash_ok += 1
        else:
            hash_fail += 1
            details.append(f"MANIFEST size_or_hash {row['path']}")
    expect("manifest_size_and_hash", hash_fail == 0, f"matched={hash_ok} failed={hash_fail}")

    tree_size_fail = 0
    for path, size in tree:
        row = manifest_by_path.get(path)
        if row is None or row["bytes"] != size or (ROOT / path).stat().st_size != size:
            tree_size_fail += 1
            details.append(f"FILE-TREE size {path}")
    expect("file_tree_sizes", tree_size_fail == 0, f"failed={tree_size_fail}")

    sums_ok = 0
    sums_fail = 0
    for digest, path in sums:
        file_path = ROOT / path
        if file_path.is_file() and sha256(file_path) == digest:
            sums_ok += 1
        else:
            sums_fail += 1
            details.append(f"SHA256SUMS mismatch {path}")
    expect("sha256sums_bytes", sums_fail == 0, f"matched={sums_ok} failed={sums_fail}")

    exclusions = json.loads((ROOT / "EXCLUSIONS.json").read_text(encoding="utf-8"))
    excluded = [item["path"] for item in exclusions["items"]]
    exclusion_hits = []
    for path in excluded + sorted(TOKEN_PATHS):
        if path in manifest_set or path in tree_set or path in sum_set or path in directory:
            exclusion_hits.append(path)
        if (ROOT / path).exists():
            exclusion_hits.append(path)
    expect("excluded_and_token_paths_absent", not exclusion_hits, f"hits={exclusion_hits}")

    original_names = [
        rel for rel in files if Path(rel).name == "staging-20261124-181427.tar"
    ]
    expect("original_backup_name_absent", not original_names, f"hits={original_names}")
    redacted = "backup-redacted/staging-20261124-181427.REDACTED.tar"
    expect("redacted_tar_present", redacted in directory)

    bcrypt_hits = bcrypt_count()
    expect("bcrypt_pattern_absent", not bcrypt_hits, f"files={len(bcrypt_hits)}")

    print(f"beijing_time {started}")
    print(f"directory_files {len(files)}")
    print(f"manifest_entries {len(manifest_paths)}")
    print(f"file_tree_entries {len(tree_paths)}")
    print(f"sha256sums_lines {len(sum_paths)}")
    print(f"sha256sums_matched {sums_ok}")
    print(f"sha256sums_failed {sums_fail}")
    print("hierarchy D=all M=D-{MANIFEST.json,SHA256SUMS} S=M+{MANIFEST.json} T=M-{FILE-TREE.txt}")
    print(f"exclusions {len(excluded)}")
    print("token_files 2")
    print("sql_or_app_tests not_run")
    print(f"passed {passed}")
    print(f"failed {len(problems)}")
    print(f"detail_problems {len(details)}")
    if problems or details:
        print("exit_code 1")
        for item in problems:
            print(f"PROBLEM {item}")
        for item in details:
            print(f"DETAIL {item}")
        return 1
    print("exit_code 0")
    return 0


def seal() -> int:
    fill_counts()
    log_path = ROOT / "CHECKSUM-RUN.log"
    if not log_path.exists():
        write_log(
            {
                "CONTENT": len(content_without_lists()) + 1,
                "MANIFEST_N": len(content_without_lists()) + 2,
                "SUMS_N": len(content_without_lists()) + 3,
                "DIR_N": len(content_without_lists()) + 4,
            },
            beijing_now(),
        )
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
