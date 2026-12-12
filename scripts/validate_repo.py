#!/usr/bin/env python3
"""Static CI validator for AtlasBench² data files, Harbor candidate pool, and OpenReview audit records."""
import argparse
import json
import hashlib
from collections import Counter
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
MAX_FILE_BYTES = 50 * 1024 * 1024  # 50 MB guard against accidental large datasets

VALID_TRACKS = {"ai_track", "science_track"}
VALID_QUADRANTS = {"Q1", "Q2", "Q3", "Q4", "pending", None}
VALID_PACKAGE_STATUS = {"upstream_only", "harbor_ready"}
VALID_BASIC_VALIDITY = {"untested", "passed", "failed", "pending_evidence"}
VALID_WORKFLOW_STAGE = {"candidate", "selected", "running", "in_review", "decided"}
VALID_CERT_DECISION = {None, "certified", "revision", "pending_evidence", "rejected"}
VALID_BLIND_STAGE = {"expert_review", "revealed"}
VALID_FINDING_CAT = {"spec_test_alignment", "grader_exploit", "scientific_method", "trajectory_audit"}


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


def validate_manifest(manifest: dict, valid_ids: set[str], label: str) -> list[str]:
    modules = manifest.get("modules", {})
    errs = validate_modules(modules, valid_ids, label)
    if errs or manifest.get("schema_version") != "atlasbench2-task-v0.3":
        return errs
    if not identity(manifest.get("submitter")) or manifest.get("track") not in VALID_TRACKS:
        errs.append(f"{label}: submitter and track are required")
    for key in ("m1_science", "m2_data_license", "m3_eval_env", "m4_artifacts"):
        if modules[key].get("confirmed") is not True:
            errs.append(f"{label}: unconfirmed {key}")
    if not identity(modules["m1_science"].get("task_title")):
        errs.append(f"{label}: missing title")
    sha = modules["m2_data_license"].get("manifest_sha256")
    if sha and not re.fullmatch("[0-9a-fA-F]{64}", str(sha)):
        errs.append(f"{label}: invalid dataset manifest SHA-256")
    artifacts = modules["m4_artifacts"]
    for key in ("hardware", "timeout_budget", "network_policy", "harbor_version"):
        module = artifacts if key == "harbor_version" else modules["m3_eval_env"]
        value = module.get(key)
        if not identity(value) or value != manifest.get("run_contract", {}).get(key):
            errs.append(f"{label}: missing or inconsistent {key}")
    required = {"instruction.md", "task.toml", "environment/Dockerfile", "tests/test.sh"}
    if not required.issubset(artifacts.get("files", [])):
        errs.append(f"{label}: incomplete Harbor file list")
    lineage = manifest.get("lineage", {})
    repo = lineage.get("upstream_repo", "")
    commit = lineage.get("upstream_commit", "")
    path = lineage.get("task_path", "")
    expected = f"{repo}/tree/{commit}" + (f"/{path}" if path else "")
    if (not re.fullmatch(r"https://github[.]com/[\w.-]+/[\w.-]+", repo)
            or not re.fullmatch("[a-fA-F0-9]{40}", commit)
            or re.search(r"[?#\s]", path) or artifacts.get("package_url", "").rstrip("/") != expected):
        errs.append(f"{label}: package URL must match the pinned GitHub directory")
    if artifacts.get("external_dataset_url"):
        errs.append(f"{label}: omit private dataset URLs from the public manifest")
    return errs


def validate_harbor_tasks(tasks: list, valid_ids: set[str]) -> list[str]:
    errs = []
    if not isinstance(tasks, list):
        return ["harbor_tasks.json: root must be a JSON array"]
    seen_uids = set()
    for idx, t in enumerate(tasks):
        lbl = f"harbor_tasks.json[{idx}:{t.get('task_id', '?')}]"
        src_id = str(t.get("source_benchmark_id", ""))
        src_name = str(t.get("source_benchmark", "")).lower()
        if src_id == "HB-26" or "mle-bench" in src_name:
            errs.append(f"{lbl}: ordinary MLE-bench is excluded under AtlasBench² v0.1 admission policy")
        uid = t.get("task_uid")
        if not uid:
            errs.append(f"{lbl}: missing task_uid")
        elif uid in seen_uids:
            errs.append(f"{lbl}: duplicate task_uid '{uid}'")
        seen_uids.add(uid)
        if t.get("track") not in VALID_TRACKS:
            errs.append(f"{lbl}: invalid track '{t.get('track')}'")
        if t.get("ai_quadrant") not in VALID_QUADRANTS:
            errs.append(f"{lbl}: invalid ai_quadrant '{t.get('ai_quadrant')}'")
        if t.get("package_status") not in VALID_PACKAGE_STATUS:
            errs.append(f"{lbl}: invalid package_status '{t.get('package_status')}'")
        if t.get("basic_validity") not in VALID_BASIC_VALIDITY:
            errs.append(f"{lbl}: invalid basic_validity '{t.get('basic_validity')}'")
        if t.get("workflow_stage") not in VALID_WORKFLOW_STAGE:
            errs.append(f"{lbl}: invalid workflow_stage '{t.get('workflow_stage')}'")
        if t.get("certification_decision") not in VALID_CERT_DECISION:
            errs.append(f"{lbl}: invalid certification_decision '{t.get('certification_decision')}'")
        nids = t.get("node_ids", [])
        if not isinstance(nids, list):
            errs.append(f"{lbl}: node_ids must be a list")
        else:
            for nid in nids:
                if nid not in valid_ids:
                    errs.append(f"{lbl}: invalid node_id '{nid}'")
            if t.get("mapping_status") == "unmapped" and len(nids) > 0:
                errs.append(f"{lbl}: mapping_status is 'unmapped' but node_ids is non-empty")
            if t.get("mapping_status") == "mapped" and len(nids) == 0:
                errs.append(f"{lbl}: mapping_status is 'mapped' but node_ids is empty")
        url = str(t.get("url", ""))
        if not url.startswith("https://"):
            errs.append(f"{lbl}: url must be https:// (got '{url}')")
    return errs


def identity(value) -> str:
    return " ".join(value.split()).casefold() if isinstance(value, str) else ""


def validate_submission_record(item: dict, valid_ids: set[str], label: str) -> list[str]:
    errs = []
    if item.get("node_id") not in valid_ids:
        errs.append(f"{label}: node_id '{item.get('node_id')}' not in atlas_base.json")
    errs.extend(validate_modules(item.get("modules", {}), valid_ids, label))

    # Dual-track & orthogonal statuses
    if item.get("track") not in VALID_TRACKS:
        errs.append(f"{label}: invalid track '{item.get('track')}'")
    if item.get("ai_quadrant") not in VALID_QUADRANTS:
        errs.append(f"{label}: invalid ai_quadrant '{item.get('ai_quadrant')}'")
    if item.get("package_status") not in VALID_PACKAGE_STATUS:
        errs.append(f"{label}: invalid package_status '{item.get('package_status')}'")
    if item.get("basic_validity") not in VALID_BASIC_VALIDITY:
        errs.append(f"{label}: invalid basic_validity '{item.get('basic_validity')}'")
    if item.get("workflow_stage") not in VALID_WORKFLOW_STAGE:
        errs.append(f"{label}: invalid workflow_stage '{item.get('workflow_stage')}'")
    cert = item.get("certification_decision")
    if cert not in VALID_CERT_DECISION:
        errs.append(f"{label}: invalid certification_decision '{cert}'")

    is_demo = item.get("is_demo")
    if type(is_demo) is not bool:
        errs.append(f"{label}: is_demo must be a boolean")
    decision = item.get("decision") or {}
    if decision.get("verdict") != cert:
        errs.append(f"{label}: decision.verdict must match certification_decision")
    if (item.get("workflow_stage") == "decided") != (cert is not None):
        errs.append(f"{label}: only decided records may have a final decision")
    if not cert and decision.get("decided_at"):
        errs.append(f"{label}: undecided record has a decision date")
    if is_demo:
        if cert is not None:
            errs.append(f"{label}: demo records MUST NOT have a real certification_decision (got '{cert}')")
        if item.get("verified_repro_cmd"):
            errs.append(f"{label}: demo records MUST NOT claim a verified_repro_cmd")

    # AI audit & blind-stage enforcement
    ai = item.get("ai_audit") or {}
    if ai:
        bs = ai.get("blind_stage")
        if bs not in VALID_BLIND_STAGE:
            errs.append(f"{label}: invalid ai_audit.blind_stage '{bs}'")
        if bs == "expert_review" and ai.get("ai_scores") is not None:
            errs.append(f"{label}: BLIND LEAKAGE VIOLATION — ai_scores must be null during 'expert_review'")
        for f in ai.get("findings", []):
            fid = f.get("finding_id", "?")
            if f.get("category") not in VALID_FINDING_CAT:
                errs.append(f"{label}[{fid}]: invalid finding category '{f.get('category')}'")
            sev = f.get("severity")
            if not isinstance(sev, int) or sev < 0 or sev > 3:
                errs.append(f"{label}[{fid}]: severity must be integer 0..3 (got {sev})")
            if sev == 3:
                if not f.get("anchor") or not f.get("validation_run_id"):
                    errs.append(
                        f"{label}[{fid}]: AI severity 3 requires both code/step anchor AND sandbox validation_run_id"
                    )

    # Human expert OpenReview consistency (Appendix C)
    reviews = item.get("human_reviews", [])
    revealed = ai.get("blind_stage") == "revealed"
    if not revealed:
        if reviews or ai.get("revealed_at") or item.get("rebuttals") or cert:
            errs.append(f"{label}: unpublished reviews, rebuttals and decisions must remain private")
        if not is_demo and any(decision.get(k) for k in ("meta_reviewer", "rationale")):
            errs.append(f"{label}: no public initial reviewer or rationale before reveal")
    elif len(reviews) < 2 or not ai.get("revealed_at"):
        errs.append(f"{label}: reveal requires two frozen reviews and a reveal date")
    if item.get("workflow_stage") in {"in_review", "decided"} and not ai.get("blind_stage"):
        errs.append(f"{label}: review stage requires explicit blind_stage")
    reviewer_ids = set()
    names = set()
    unresolved_blocking = [
        f for f in (ai.get("findings", []) if ai else [])
        if f.get("blocking") and f.get("status") != "resolved"
    ]
    for idx, rev in enumerate(reviews):
        rlbl = f"{label}.human_reviews[{idx}]"
        name = identity(rev.get("reviewer"))
        rid = name if is_demo else identity(rev.get("reviewer_id"))
        if not name or not rid or rid in reviewer_ids or name in names:
            errs.append(f"{rlbl}: missing or duplicate reviewer identity")
        reviewer_ids.add(rid)
        names.add(name)
        if not is_demo and rev.get("coi_clear") is not True:
            errs.append(f"{rlbl}: explicit no-conflict declaration required")
        if rev.get("frozen") is not True or not item.get("revision_id") or rev.get("revision_id") != item["revision_id"]:
            errs.append(f"{rlbl}: review must be frozen for this revision")
        scores = rev.get("scores", {})
        rating = rev.get("rating")
        conf = rev.get("confidence")
        for dim in ("S", "V", "M", "R"):
            v = scores.get(dim)
            if not isinstance(v, int) or v < 1 or v > 5:
                errs.append(f"{rlbl}: score {dim} must be integer 1..5 (got {v})")
        if not isinstance(rating, int) or rating < 1 or rating > 5:
            errs.append(f"{rlbl}: rating must be integer 1..5 (got {rating})")
        if not isinstance(conf, int) or conf < 1 or conf > 5:
            errs.append(f"{rlbl}: confidence must be integer 1..5 (got {conf})")
        if isinstance(rating, int) and rating >= 4:
            if any(isinstance(scores.get(d), int) and scores[d] < 3 for d in ("S", "V", "M", "R")):
                errs.append(f"{rlbl}: Rating >= 4 requires all S/V/M/R scores >= 3")
            if unresolved_blocking:
                errs.append(f"{rlbl}: Rating >= 4 forbidden while unresolved blocking findings exist")

    if cert:
        meta = identity(decision.get("meta_reviewer"))
        meta_id = identity(decision.get("meta_reviewer_id"))
        if not meta or not meta_id or meta_id in reviewer_ids or meta in names:
            errs.append(f"{label}: an independent Meta-Reviewer is required")
        if not decision.get("decided_at") or not identity(decision.get("rationale")):
            errs.append(f"{label}: decision date and rationale required")
    # Official certification gate
    if cert == "certified":
        if item.get("basic_validity") != "passed":
            errs.append(f"{label}: certified task must have basic_validity == 'passed'")
        report = item.get("eval_report") or {}
        if report.get("invalid_run") is not False or not report.get("run_id"):
            errs.append(f"{label}: certification requires a valid sandbox run")
        if unresolved_blocking or decision.get("unresolved_blocking_ids"):
            errs.append(f"{label}: certified task cannot have unresolved blocking findings")

    return errs


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--manifest", type=Path, help="Optional single manifest JSON to validate")
    args = parser.parse_args()

    errors: list[str] = []

    base = load_json(ROOT / "data" / "atlas_base.json")
    index = load_json(ROOT / "data" / "atlas_nodes_index.json")
    subs = load_json(ROOT / "data" / "submissions.json")
    subs_en = load_json(ROOT / "data" / "submissions_en.json")
    harbor_tasks = load_json(ROOT / "data" / "harbor_tasks.json")
    load_json(ROOT / "schemas" / "task_manifest.schema.json")
    load_json(ROOT / "schemas" / "audit_record.schema.json")

    valid_ids = collect_base_node_ids(base)
    index_ids = {n["id"] for n in index}
    if valid_ids != index_ids:
        errors.append(
            f"atlas_nodes_index.json mismatch: missing={sorted(valid_ids - index_ids)}, "
            f"extra={sorted(index_ids - valid_ids)}"
        )

    errors.extend(validate_harbor_tasks(harbor_tasks, valid_ids))

    # Collection integrity: every published synopsis is tied to the exact public
    # instruction that was read; registry counts must match expanded records.
    registry_path = ROOT / "data" / "harbor_collection_registry.json"
    if registry_path.exists():
        registry = load_json(registry_path)
        evidence = load_json(ROOT / "data" / "harbor_task_evidence.json")
        editorial = load_json(ROOT / "data" / "harbor_task_editorial.json")
        by_uid = {r["source_benchmark_id"] + "::" + r["task_id"]: r for r in evidence}
        counts = Counter(t["source_benchmark_id"] for t in harbor_tasks)
        if len(by_uid) != len(evidence) or not ({t["task_uid"] for t in harbor_tasks} <= set(by_uid)):
            errors.append("Collection evidence/task UID mismatch or duplicate evidence")
        b_group_ids = {"HB-08", "HB-12", "HB-17", "HB-19", "HB-28", "HB-38", "HB-40"}
        for task in harbor_tasks:
            uid = task["task_uid"]
            if task.get("source_benchmark_id") in b_group_ids:
                errors.append(f"{uid}: B-group static QA/formal/SR source excluded under Option 1")
            if not task.get("node_ids") or task.get("mapping_status") != "mapped":
                errors.append(f"{uid}: active pool must only contain tasks mounted to 93 Atlas nodes")
            row = by_uid.get(uid)
            ed = editorial.get(uid, {})
            if not row:
                continue
            for field in ("instruction", "config"):
                if hashlib.sha256(row[field].encode()).hexdigest() != row[field + "_sha256"]:
                    errors.append(f"{uid}: {field} evidence hash mismatch")
            if ed.get("instruction_sha256") != row["instruction_sha256"]:
                errors.append(f"{uid}: stale editorial evidence")
            for field in ("summary_en", "summary_zh"):
                value = task.get(field, "")
                if not value or value != ed.get(field) or "Harbor 任务（路径" in value or "Harbor task from" in value:
                    errors.append(f"{uid}: missing, stale or source/path-template {field}")
                if "**" in value or value.count("`") % 2 == 1:
                    errors.append(f"{uid}: raw markdown artifact in {field}")
            if task.get("basic_validity") != "untested" or task.get("workflow_stage") != "candidate" or task.get("certification_decision") is not None:
                errors.append(f"{uid}: collection must not claim execution/certification")
        source_ids = set()
        for source in registry["sources"]:
            sid = source["source_id"]
            if sid in source_ids:
                errors.append(f"Registry duplicate source {sid}")
            source_ids.add(sid)
            if source["extracted_task_count"] != counts[sid]:
                errors.append(f"Registry count mismatch: {sid}")
            if source["admission_conclusion"] != "included_tasks" and counts[sid]:
                errors.append(f"Registry non-admitted source contains tasks: {sid}")
        if set(counts) - source_ids:
            errors.append("Tasks reference sources missing from collection registry")
    fallback = (ROOT / "data" / "fallback_bundle.js").read_text()
    bundle = json.loads(fallback[fallback.index("{"):].strip().removesuffix(";"))
    if bundle.get("harbor_tasks") != harbor_tasks:
        errors.append("Offline Harbor fallback differs from harbor_tasks.json")

    public_states = []
    for fname, data in [("submissions.json", subs), ("submissions_en.json", subs_en)]:
        if bundle.get(Path(fname).stem) != data:
            errors.append(f"Offline review data differs from {fname}")
        states = {}
        seen_tasks = set()
        for item in data.get("items", []):
            tid = item.get("id")
            uid = item.get("task_uid")
            if not tid or tid in states or not uid or uid in seen_tasks:
                errors.append(f"{fname}: missing or duplicate record ID or task_uid: {tid}")
            seen_tasks.add(uid)
            errors.extend(validate_submission_record(item, valid_ids, f"{fname}[{tid}]"))
            ai = item.get("ai_audit") or {}
            states[tid] = (uid, item.get("is_demo"), item.get("revision_id"), item.get("node_id"),
                           item.get("basic_validity"), item.get("workflow_stage"), item.get("certification_decision"),
                           ai.get("blind_stage"), [(ai.get("ai_scores") or {}).get(k) for k in "SVMR"],
                           {r.get("reviewer_id") for r in item.get("human_reviews", [])})
        public_states.append(states)
    if public_states[0] != public_states[1]:
        errors.append("Chinese and English public review states differ")

    if args.manifest:
        m = load_json(args.manifest)
        errors.extend(validate_manifest(m, valid_ids, str(args.manifest)))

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

    real_subs = [x for x in subs.get("items", []) if not x.get("is_demo")]
    demo_subs = [x for x in subs.get("items", []) if x.get("is_demo")]
    print(
        f"[OK] Validated {len(valid_ids)} atlas nodes, {len(harbor_tasks)} pure-science Harbor tasks, "
        f"{len(real_subs)} real + {len(demo_subs)} demo audit records, schemas & CI rules."
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
