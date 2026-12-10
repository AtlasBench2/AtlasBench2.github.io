#!/usr/bin/env python3
"""Regenerate data/atlas_nodes_index.json from the single source data/atlas_base.json."""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
BASE_PATH = ROOT / "data" / "atlas_base.json"
INDEX_PATH = ROOT / "data" / "atlas_nodes_index.json"


def build_index() -> list[dict]:
    base = json.loads(BASE_PATH.read_text(encoding="utf-8"))
    nodes = []
    for n in base.get("lifesci55", []):
        nodes.append({
            "id": n["id"],
            "dom": "生命科学",
            "short": n.get("short", ""),
            "title": n.get("title", ""),
            "layer": n.get("layer", ""),
            "status": n.get("status", ""),
            "prio": n.get("prio", ""),
            "review_status": n.get("review_status", ""),
            "what": n.get("what", ""),
        })
    for n in base.get("nonbio_nodes", []):
        nodes.append({
            "id": n["id"],
            "dom": n.get("dom", ""),
            "short": n.get("short", ""),
            "title": n.get("title", ""),
            "layer": n.get("layer", ""),
            "status": n.get("status", ""),
            "prio": n.get("prio", ""),
            "review_status": n.get("review_status", ""),
            "what": n.get("what", ""),
        })
    return nodes


if __name__ == "__main__":
    idx = build_index()
    INDEX_PATH.write_text(json.dumps(idx, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"[OK] Wrote {len(idx)} nodes to {INDEX_PATH}")
