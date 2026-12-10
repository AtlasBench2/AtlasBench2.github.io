#!/usr/bin/env python3
"""Static CI validator for SciModel data files and task manifests."""
import argparse
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
MAX_FILE_BYTES = 50 * 1024 * 1024  # 50 MB guard against accidental large datasets


def load_json(path: Path):
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except Exception as exc:
        raise SystemExit(f"[FAIL] Invalid JSON in {path}: {exc}")


def collect_base_node_ids(base: dict) -> set[str]:
    ids = {n["id"] for n in base.get("lifesci55", [])}
    ids.update(n["id"] for n in base.get("nonbio_nodes", []))
    return ids


def validate_modules(modules: dict, valid_ids: set[str], label: str) -> list[str]:
    errs = []
    for key in ("m1_science", "m2_data_license", "m3_eval_env", "m4_artifacts"):
        if key not in modules or not isinstance(modules[key], dict):
            errs.append(f"{label}: missing module '{key}'")
    if errs:
        return errs

    m1 = modules["m1_science"]
    nid = m1.get("node_id", "")
    if nid not in valid_ids:
        errs.append(f"{label}: m1_science.node_id '{nid}' does not exist in atlas_base.json")
    if not (m1.get("scope") or m1.get("coverage_scope_and_limits")):
        errs.append(f"{label}: m1_science.scope is required")

    m2 = modules["m2_data_license"]
    if not m2.get("code_license"):
        errs.append(f"{label}: m2_data_license.code_license is required")
    if not (m2.get("data_license") or m2.get("data_or_companion_license")):
        errs.append(f"{label}: m2_data_license.data_license is required")
    if not m2.get("leakage_control"):
        errs.append(f"{label}: m2_data_license.leakage_control is required")

    m3 = modules["m3_eval_env"]
    if not m3.get("io_spec") or not m3.get("primary_metric"):
        errs.append(f"{label}: m3_eval_env requires io_spec and primary_metric")

    return errs


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--manifest", type=Path, help="Optional single manifest JSON to validate")
    args = parser.parse_args()

    errors: list[str] = []

    base = load_json(ROOT / "data" / "atlas_base.json")
    index = load_json(ROOT / "data" / "atlas_nodes_index.json")
    subs = load_json(ROOT / "data" / "submissions.json")
    load_json(ROOT / "schemas" / "task_manifest.schema.json")

    valid_ids = collect_base_node_ids(base)
    index_ids = {n["id"] for n in index}
    if valid_ids != index_ids:
        errors.append(
            f"atlas_nodes_index.json mismatch: missing={sorted(valid_ids - index_ids)}, "
            f"extra={sorted(index_ids - valid_ids)}"
        )

    for item in subs.get("items", []):
        tid = item.get("id", "<unknown>")
        if item.get("node_id") not in valid_ids:
            errors.append(f"submissions.json[{tid}]: node_id '{item.get('node_id')}' not in atlas_base.json")
        errors.extend(validate_modules(item.get("modules", {}), valid_ids, f"submissions.json[{tid}]"))

    if args.manifest:
        m = load_json(args.manifest)
        errors.extend(validate_modules(m.get("modules", {}), valid_ids, str(args.manifest)))

    # Guard against accidental large binary/dataset commits (>50MB)
    for f in ROOT.rglob("*"):
        if ".git" in f.parts or not f.is_file():
            continue
        sz = f.stat().st_size
        if sz > MAX_FILE_BYTES:
            errors.append(f"Oversized file (>50MB): {f.relative_to(ROOT)} ({sz:,} bytes)")

    if errors:
        for e in errors:
            print(f"[FAIL] {e}", file=sys.stderr)
        return 1

    print(f"[OK] Validated {len(valid_ids)} atlas nodes, {len(subs.get('items', []))} submissions, schema & file sizes.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
