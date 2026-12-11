#!/usr/bin/env python3
"""Build data/harbor_tasks.json from verified public scientific Harbor task repositories.

AtlasBench² v0.1 Admission Policy:
- Natural-science tasks only (AI Track & Science Track).
- Ordinary general-ML / Kaggle benchmarks (e.g. MLE-bench) are excluded from the v0.1 pool;
  individual scientific tasks from such sources require standalone scientific admission.
- All task_ids, paths, and pinned commit SHAs are fetched directly from official public git
  repositories (zero fabricated IDs, zero silent fallback to TG-CS-01, zero inferred runtime
  validity).
"""
import json
import re
import subprocess
import tempfile
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
ATLAS_BASE = ROOT / "data" / "atlas_base.json"
OUT_PATH = ROOT / "data" / "harbor_tasks.json"


def fetch_git_tree(repo: str) -> tuple[str, list[str]]:
    """Return (head_commit_sha, file_paths) via blobless shallow git clone (immune to API limits)."""
    url = f"https://github.com/{repo}.git"
    with tempfile.TemporaryDirectory(prefix="ab2_tree_") as tmp:
        try:
            subprocess.run(
                ["git", "clone", "--depth=1", "--filter=blob:none", "--no-checkout", url, tmp],
                check=True,
                capture_output=True,
                text=True,
                timeout=90,
            )
            sha = subprocess.check_output(
                ["git", "-C", tmp, "rev-parse", "HEAD"], text=True, timeout=15
            ).strip()
            files = subprocess.check_output(
                ["git", "-C", tmp, "ls-tree", "-r", "--name-only", "HEAD"], text=True, timeout=30
            ).splitlines()
            return sha, files
        except Exception as exc:
            print(f"[WARN] Failed to clone tree for {repo}: {exc}")
            return "", []


def humanize_slug(slug: str) -> str:
    s = re.sub(r"[-_]+", " ", slug).strip()
    words = s.split()
    acronyms = {
        "rna", "dna", "mrna", "scrna", "pde", "ode", "dft", "md", "ml", "ai", "llm",
        "qsar", "admet", "ehr", "fhir", "mri", "ct", "ecg", "eeg", "gpu", "cpu", "hpc",
        "gnn", "cnn", "pinn", "vae", "gan", "rl", "nlp", "cv", "api", "sql", "pdb",
        "cryo", "em", "nmr", "xrd", "xps", "sem", "tem", "afm", "sars", "hiv", "covid",
        "gwas", "atac", "chip", "hi-c", "qc", "pca", "umap", "mcmc", "qft", "qcd",
        "sat", "tsp", "svm", "xgb", "lgbm", "rf", "mlp", "vit", "esm", "dms", "go",
        "ic50", "kd", "ki", "pk", "pd", "pkpd", "smiles", "mol", "ase", "vasp", "lammps",
        "ood", "bpb", "mlip", "neb", "oer", "her", "co2", "reid",
    }
    out = []
    for w in words:
        wl = w.lower()
        if wl in acronyms:
            out.append(w.upper())
        elif re.match(r"^[a-z]\d+$", wl):
            out.append(w.upper())
        else:
            out.append(w.capitalize())
    return " ".join(out)


# Heuristic classifier for AI Track (model R&D / training / learned surrogate / ML predictor)
# vs Science Track (scientific computing, simulation, omics/data workflow, proxy screening).
# Marked as heuristic candidate classification until per-task audit freezes final track/quadrant.
AI_TRACK_RE = re.compile(
    r"(train|finetun|fine[-_]?tun|learn|neural|model|predict|classif|regress|segment|"
    r"transfer|surrogate|gnn|pinn|qsar|admet|active[-_]?learning|embedding|foundation|"
    r"forecast|detect|diagnos|scoring|rank|mlip|deep|imput|diffusion|generat|"
    r"bandit|rl|nowcast|autoencoder|transformer|classifier|regressor)",
    re.I,
)


def classify_tbs_node(path: str, task_id: str) -> tuple[list[str], str]:
    """Map Terminal-Bench-Science / AI4Sci-Bench path & slug to valid 93-node Atlas IDs.
    Returns ([], '待映射') when no reliable discipline/node signal exists (no silent fallback).
    """
    pl = (path + " " + task_id).lower()

    # Life sciences
    if any(k in pl for k in ["protein", "betalactam", "fold", "enzyme", "ligand", "dock", "peptide", "antibody", "pdb", "structure"]):
        if any(k in pl for k in ["mutat", "fitness", "betalactam", "active-learning", "dms"]):
            return (["LF-BIO-08"], "生命科学")
        if any(k in pl for k in ["ligand", "dock", "binding", "drug"]):
            return (["LF-BIO-06"], "生命科学")
        if any(k in pl for k in ["design", "de-novo", "generat"]):
            return (["LF-BIO-11"], "生命科学")
        return (["LF-BIO-01A"], "生命科学")
    if any(k in pl for k in ["rna", "single-cell", "scrna", "cell", "lineage", "transcript", "spatial", "atac", "perturb", "omics"]):
        if "perturb" in pl:
            return (["LF-BIO-20A"], "生命科学")
        if "spatial" in pl:
            return (["LF-BIO-16"], "生命科学")
        if "omics" in pl or "atac" in pl:
            return (["LF-BIO-19"], "生命科学")
        if "lineage" in pl or "develop" in pl or "fate" in pl:
            return (["LF-BIO-14"], "生命科学")
        return (["LF-BIO-13"], "生命科学")
    if any(k in pl for k in ["genome", "gene", "gwas", "dna", "crispr", "seq", "phylo", "evol", "microb", "metagenom", "variant"]):
        if any(k in pl for k in ["microb", "metagenom", "gut"]):
            return (["LF-BIO-39"], "生命科学")
        if any(k in pl for k in ["crop", "plant", "soil", "agri"]):
            return (["LF-BIO-24"], "生命科学")
        return (["LF-BIO-25"], "生命科学")
    if any(k in pl for k in ["neuro", "brain", "spike", "eeg", "fmri", "synap", "cilia", "microscop"]):
        if any(k in pl for k in ["neuro", "brain", "spike", "eeg", "fmri", "synap"]):
            return (["LF-BIO-43"], "生命科学")
        return (["LF-BIO-16"], "生命科学")
    if any(k in pl for k in ["cancer", "tumor", "clinic", "patient", "disease", "medical", "drug", "tox", "immun", "pharma", "infect", "virus", "pathogen"]):
        if any(k in pl for k in ["infect", "virus", "pathogen", "vaccine", "epidemi"]):
            return (["LF-BIO-40"], "生命科学")
        return (["LF-BIO-38"], "生命科学")
    if any(k in pl for k in ["ecology", "animal-reid", "species", "biodiv", "wildlife", "population"]):
        return (["TG-EARTH-05"], "地球与气候")
    if any(k in pl for k in ["life-sciences", "biology", "biomed"]):
        return (["LF-BIO-19"], "生命科学")

    # Chemistry & Materials
    if any(k in pl for k in [
        "cataly", "adsorp", "surface", "dft", "vasp", "ase", "mlip", "interatomic",
        "phonon", "crystal", "material", "alloy", "battery", "electrolyte", "polymer",
        "chem", "molecul", "reaction", "synth", "nmr", "xrd", "organic", "inorganic"
    ]):
        if any(k in pl for k in ["crystal", "phonon", "alloy", "bandgap", "lattice", "xrd", "material"]):
            return (["TG-CHEM-01B"], "化学与材料")
        if any(k in pl for k in ["battery", "electrolyte", "electrochem"]):
            return (["TG-CHEM-03"], "化学与材料")
        if any(k in pl for k in ["co2", "carbon-capture"]):
            return (["TG-CHEM-04"], "化学与材料")
        if any(k in pl for k in ["polymer", "plastic"]):
            return (["TG-CHEM-07"], "化学与材料")
        if any(k in pl for k in ["synth", "reaction", "retrosynth", "design"]):
            return (["TG-CHEM-02"], "化学与材料")
        return (["TG-CHEM-01A"], "化学与材料")

    # Earth & Climate
    if any(k in pl for k in [
        "climate", "weather", "atmos", "ocean", "hydro", "earth", "seismic", "geo",
        "carbon", "flood", "precip", "enso", "satellite", "remote-sensing", "dust", "radar", "iod"
    ]):
        if any(k in pl for k in ["seismic", "geophys", "tecton", "mantle", "earthquake", "geomag"]):
            return (["TG-EARTH-03"], "地球与气候")
        if any(k in pl for k in ["pollut", "contamin", "air-quality", "aerosol", "water-quality"]):
            return (["TG-EARTH-04"], "地球与气候")
        if any(k in pl for k in ["weather", "atmos", "precip", "wind", "radar", "dust", "nowcast"]):
            return (["TG-EARTH-01"], "地球与气候")
        return (["TG-EARTH-02"], "地球与气候")

    # Energy & Engineering
    if any(k in pl for k in ["fusion", "tokamak", "plasma", "reactor", "grid", "solar", "wind-turbine", "energy", "power-system", "aerodyn", "airfoil"]):
        if any(k in pl for k in ["fusion", "tokamak", "plasma"]):
            return (["TG-ENG-01A"], "能源与工程")
        return (["TG-ENG-02"], "能源与工程")
    if any(k in pl for k in ["traffic", "transport", "rail", "transit"]):
        return (["TG-ENG-03"], "能源与工程")

    # Physics & Astronomy
    if any(k in pl for k in ["astro", "cosmolog", "galaxy", "star", "exoplanet", "telescope", "gravit", "black-hole", "pulsar", "jwst", "hubble"]):
        if any(k in pl for k in ["cosmolog", "inflation", "dark-energy", "hubble", "cmb"]):
            return (["TG-PHYS-04"], "物理与天文")
        if any(k in pl for k in ["exoplanet", "habita"]):
            return (["TG-PHYS-08"], "物理与天文")
        if any(k in pl for k in ["solar", "heliosph", "planet"]):
            return (["TG-PHYS-07A"], "物理与天文")
        return (["TG-PHYS-06"], "物理与天文")
    if any(k in pl for k in ["quantum", "qubit", "spin", "hamiltonian", "ising", "schrodinger", "many-body", "superconduct", "condensed"]):
        return (["TG-PHYS-10"], "物理与天文")
    if any(k in pl for k in ["neutrino", "higgs", "dark-matter", "qcd", "hadron", "collider", "particle", "nuclear"]):
        if "nuclear" in pl or "qcd" in pl or "hadron" in pl:
            return (["TG-PHYS-05B"], "物理与天文")
        return (["TG-PHYS-03"], "物理与天文")
    if any(k in pl for k in ["pde", "navier", "fluid", "turbulen", "wave", "heat", "burgers", "darcy", "finite-element", "fem", "cfd", "physics", "optic", "laser", "spectra", "spectrum"]):
        if any(k in pl for k in ["turbulen", "nonequilibrium", "transport"]):
            return (["TG-PHYS-09A"], "物理与天文")
        return (["TG-PHYS-09B"], "物理与天文")

    # Mathematics & Scientific Computing
    if any(k in pl for k in ["lean", "formal-proof", "theorem", "proof"]):
        return (["TG-MATH-06"], "数学")
    if any(k in pl for k in ["math", "algebra", "topolog", "prime", "graph-theory", "combinator", "matrix", "ode"]):
        return (["TG-MATH-05B"], "数学")
    if any(k in pl for k in ["symbolic-regression", "inverse-problem", "calibrat", "bayesian", "assimilation"]):
        return (["TG-CS-04"], "信息与计算")
    if any(k in pl for k in ["scientific-lm", "agent", "experiment", "hypothesis"]):
        return (["TG-CS-05"], "信息与计算")

    # No reliable match: explicitly leave unmapped instead of polluting TG-CS-01
    return ([], "待映射")


def classify_atomistic_node(task_id: str) -> tuple[list[str], str]:
    tl = task_id.lower()
    if any(k in tl for k in ["adsorp", "cataly", "neb", "barrier", "surface", "slab", "oer", "her", "co2"]):
        return (["TG-CHEM-01A"], "化学与材料")
    if any(k in tl for k in ["battery", "ion", "diffus", "electrolyte", "cathode", "li-", "na-"]):
        return (["TG-CHEM-03"], "化学与材料")
    if any(k in tl for k in ["design", "inverse", "generat", "screen"]):
        return (["TG-CHEM-02"], "化学与材料")
    return (["TG-CHEM-01B"], "化学与材料")


def classify_drug_node(task_id: str) -> tuple[list[str], str]:
    tl = task_id.lower()
    if any(k in tl for k in ["dock", "bind", "affinity", "pocket", "ligand", "ic50", "ki", "kd", "target", "complex"]):
        return (["LF-BIO-06"], "生命科学")
    if any(k in tl for k in ["mutat", "dms", "stability", "thermo", "fitness", "variant"]):
        return (["LF-BIO-08"], "生命科学")
    if any(k in tl for k in ["design", "generat", "de-novo", "opt", "lead", "synth", "retrosynth", "scaffold"]):
        return (["LF-BIO-11"], "生命科学")
    if any(k in tl for k in ["tox", "admet", "pk", "solub", "herg", "bbb", "clinic", "trial", "safety", "side-effect"]):
        return (["LF-BIO-38"], "生命科学")
    if any(k in tl for k in ["cell", "rna", "perturb", "gene", "pathway", "omics"]):
        return (["LF-BIO-20A"], "生命科学")
    return (["LF-BIO-06"], "生命科学")


def classify_health_node(task_id: str) -> tuple[list[str], str]:
    tl = task_id.lower()
    if any(k in tl for k in ["neuro", "alzheimer", "parkinson", "stroke", "brain", "eeg", "mri", "dementia", "psych"]):
        return (["LF-BIO-48A"], "生命科学")
    if any(k in tl for k in ["immun", "sepsis", "infect", "vaccine", "autoimmun", "inflamm"]):
        return (["LF-BIO-40"], "生命科学")
    if any(k in tl for k in ["aging", "longev", "geriat", "frailty"]):
        return (["LF-BIO-41"], "生命科学")
    return (["LF-BIO-38"], "生命科学")


def main() -> int:
    base = json.loads(ATLAS_BASE.read_text(encoding="utf-8"))
    valid_ids = {n["id"] for n in base["lifesci55"]} | {n["id"] for n in base["nonbio_nodes"]}

    tasks = []
    seen_keys = set()

    def add_task(
        *,
        task_id: str,
        title_en: str,
        title_zh: str,
        summary_en: str,
        summary_zh: str,
        source_benchmark: str,
        source_benchmark_id: str,
        upstream_repo: str,
        upstream_commit: str,
        upstream_path: str,
        node_ids: list[str],
        discipline: str,
        track: str,
        tags: list[str],
        package_status: str,
        url: str,
    ):
        key = (source_benchmark_id, task_id)
        if key in seen_keys:
            return
        seen_keys.add(key)

        # Strict node validation: NEVER silently fall back to TG-CS-01
        for nid in node_ids:
            if nid not in valid_ids:
                raise ValueError(f"Invalid node_id '{nid}' assigned to {source_benchmark_id}:{task_id}")

        mapping_status = "mapped" if node_ids else "unmapped"
        final_discipline = discipline if node_ids else "待映射"
        is_ai_track = track == "ai_track"

        tasks.append({
            "id": f"HT-{len(tasks) + 1:04d}",
            "task_uid": f"{source_benchmark_id}::{task_id}",
            "task_id": task_id,
            "revision_id": upstream_commit[:12] if upstream_commit else "unpinned",
            "title_zh": title_zh,
            "title_en": title_en,
            "summary_zh": summary_zh,
            "summary_en": summary_en,
            "source_benchmark": source_benchmark,
            "source_benchmark_id": source_benchmark_id,
            "upstream_repo": upstream_repo,
            "upstream_commit": upstream_commit,
            "upstream_path": upstream_path,
            "node_ids": node_ids,
            "mapping_status": mapping_status,
            "discipline": final_discipline,
            "track": track,
            "ai_quadrant": "pending" if is_ai_track else None,
            "involves_model_training": is_ai_track,
            # Strictly orthogonal 4-layer status fields (Proposal + Dual-Model Consensus)
            "package_status": package_status,
            "basic_validity": "untested",
            "workflow_stage": "candidate",
            "certification_decision": None,
            "harbor_ready": package_status == "harbor_ready",
            "tags": tags,
            "url": url,
        })

    # 1. Terminal-Bench-Science (HB-01) — official tasks/ only (exclude ci_checks/archive/tools)
    repo = "harbor-framework/terminal-bench-science"
    sha, files = fetch_git_tree(repo)
    tbs_tomls = sorted(p for p in files if p.startswith("tasks/") and p.endswith("/task.toml"))
    print(f"[INFO] Terminal-Bench-Science ({sha[:8]}): {len(tbs_tomls)} tasks")
    for p in tbs_tomls:
        tdir = p.rsplit("/", 1)[0]
        tid = tdir.rsplit("/", 1)[-1]
        if tid.startswith("_") or tid == "template":
            continue
        title = humanize_slug(tid)
        nodes, dom = classify_tbs_node(tdir, tid)
        track = "ai_track" if AI_TRACK_RE.search(tid) else "science_track"
        add_task(
            task_id=tid,
            title_en=title,
            title_zh=title,
            summary_en=f"Scientific Harbor task from Terminal-Bench-Science ({tdir}).",
            summary_zh=f"来自 Terminal-Bench-Science 的科学 Harbor 任务（路径：{tdir}）。",
            source_benchmark="Terminal-Bench-Science",
            source_benchmark_id="HB-01",
            upstream_repo=repo,
            upstream_commit=sha,
            upstream_path=tdir,
            node_ids=nodes,
            discipline=dom,
            track=track,
            tags=["AI4Sci", "Harbor", "AI Track" if track == "ai_track" else "Science Track"],
            package_status="harbor_ready",
            url=f"https://github.com/{repo}/tree/{sha}/{tdir}",
        )

    # 2. AtomisticSkillsBenchmark (HB-06)
    repo = "learningmatter-mit/AtomisticSkillsBenchmark"
    sha, files = fetch_git_tree(repo)
    atom_tomls = sorted(p for p in files if p.startswith("tasks/") and p.endswith("/task.toml"))
    print(f"[INFO] AtomisticSkillsBenchmark ({sha[:8]}): {len(atom_tomls)} tasks")
    for p in atom_tomls:
        tdir = p.rsplit("/", 1)[0]
        tid = tdir.rsplit("/", 1)[-1]
        if tid.startswith("_") or tid == "template":
            continue
        title = humanize_slug(tid)
        if "drug-discovery" in tdir:
            nodes, dom = (["LF-BIO-06"], "生命科学")
        elif "machine-learning" in tdir:
            nodes, dom = (["TG-CHEM-01A"], "化学与材料")
        else:
            nodes, dom = classify_atomistic_node(tid)
        is_ai = "machine-learning" in tdir or bool(AI_TRACK_RE.search(tid)) or any(
            k in tid.lower() for k in ["mlip", "mace", "chgnet", "potential", "fit"]
        )
        track = "ai_track" if is_ai else "science_track"
        add_task(
            task_id=tid,
            title_en=title,
            title_zh=title,
            summary_en=f"Atomistic simulation & computational chemistry Harbor task from MIT AtomisticSkillsBenchmark ({tdir}).",
            summary_zh=f"来自 MIT AtomisticSkillsBenchmark 的原子尺度模拟与计算化学 Harbor 任务（路径：{tdir}）。",
            source_benchmark="AtomisticSkillsBenchmark (MIT)",
            source_benchmark_id="HB-06",
            upstream_repo=repo,
            upstream_commit=sha,
            upstream_path=tdir,
            node_ids=nodes,
            discipline=dom,
            track=track,
            tags=["AI4Sci", "Atomistic", "Harbor", "AI Track" if track == "ai_track" else "Science Track"],
            package_status="harbor_ready",
            url=f"https://github.com/{repo}/tree/{sha}/{tdir}",
        )

    # 3. AI4Sci-Bench (HB-02)
    repo = "scaleapi/ai4sci-benchmark-public"
    sha, files = fetch_git_tree(repo)
    ai4_tomls = sorted(
        p for p in files
        if (p.endswith("/task.toml") or p.endswith("/task.yaml")) and not p.startswith(".")
    )
    print(f"[INFO] AI4Sci-Bench public ({sha[:8]}): {len(ai4_tomls)} tasks")
    for p in ai4_tomls:
        tdir = p.rsplit("/", 1)[0]
        tid = tdir.rsplit("/", 1)[-1]
        if tid.startswith("_") or tid == "template":
            continue
        title = humanize_slug(tid)
        nodes, dom = classify_tbs_node(tdir, tid)
        track = "ai_track" if AI_TRACK_RE.search(tid) else "science_track"
        add_task(
            task_id=tid,
            title_en=title,
            title_zh=title,
            summary_en=f"Public scientific research Harbor task from Scale Labs AI4Sci-Bench ({tdir}).",
            summary_zh=f"来自 Scale Labs AI4Sci-Bench 公开仓的科研 Harbor 任务（路径：{tdir}）。",
            source_benchmark="AI4Sci-Bench (Scale Labs)",
            source_benchmark_id="HB-02",
            upstream_repo=repo,
            upstream_commit=sha,
            upstream_path=tdir,
            node_ids=nodes,
            discipline=dom,
            track=track,
            tags=["AI4Sci", "Harbor", "AI Track" if track == "ai_track" else "Science Track"],
            package_status="harbor_ready",
            url=f"https://github.com/{repo}/tree/{sha}/{tdir}",
        )

    # 4. DrugDiscoveryBench (HB-04)
    repo = "scaleapi/DrugDiscoveryBench"
    sha, files = fetch_git_tree(repo)
    ddb_tomls = sorted(
        p for p in files
        if (p.endswith("/task.toml") or p.endswith("/task.yaml")) and "_template" not in p
    )
    print(f"[INFO] DrugDiscoveryBench ({sha[:8]}): {len(ddb_tomls)} tasks")
    for p in ddb_tomls:
        tdir = p.rsplit("/", 1)[0]
        tid = tdir.rsplit("/", 1)[-1]
        if tid.startswith("_") or tid == "template":
            continue
        title = humanize_slug(tid)
        nodes, dom = classify_drug_node(tid)
        track = "ai_track" if AI_TRACK_RE.search(tid) else "science_track"
        add_task(
            task_id=tid,
            title_en=title,
            title_zh=title,
            summary_en=f"Drug discovery & biomedical Harbor task from DrugDiscoveryBench ({tdir}).",
            summary_zh=f"来自 DrugDiscoveryBench 的药物研发与生物医学 Harbor 任务（路径：{tdir}）。",
            source_benchmark="DrugDiscoveryBench",
            source_benchmark_id="HB-04",
            upstream_repo=repo,
            upstream_commit=sha,
            upstream_path=tdir,
            node_ids=nodes,
            discipline=dom,
            track=track,
            tags=["AI4Sci", "Drug Discovery", "Harbor", "AI Track" if track == "ai_track" else "Science Track"],
            package_status="harbor_ready",
            url=f"https://github.com/{repo}/tree/{sha}/{tdir}",
        )

    # 5. HealthAgentBench (HB-10)
    repo = "microsoft/HealthAgentBench"
    sha, files = fetch_git_tree(repo)
    hab_tomls = sorted(
        p for p in files
        if (p.endswith("/task.toml") or p.endswith("/task.yaml")) and "_template" not in p
    )
    print(f"[INFO] HealthAgentBench ({sha[:8]}): {len(hab_tomls)} tasks")
    for p in hab_tomls:
        tdir = p.rsplit("/", 1)[0]
        tid = tdir.rsplit("/", 1)[-1]
        if tid.startswith("_") or tid == "template":
            continue
        title = humanize_slug(tid)
        nodes, dom = classify_health_node(tid)
        track = "ai_track" if AI_TRACK_RE.search(tid) else "science_track"
        add_task(
            task_id=tid,
            title_en=title,
            title_zh=title,
            summary_en=f"Clinical & biomedical Harbor task from Microsoft HealthAgentBench ({tdir}).",
            summary_zh=f"来自 Microsoft HealthAgentBench 的临床与生物医学 Harbor 任务（路径：{tdir}）。",
            source_benchmark="HealthAgentBench (Microsoft)",
            source_benchmark_id="HB-10",
            upstream_repo=repo,
            upstream_commit=sha,
            upstream_path=tdir,
            node_ids=nodes,
            discipline=dom,
            track=track,
            tags=["AI4Sci", "Biomedical", "Harbor", "AI Track" if track == "ai_track" else "Science Track"],
            package_status="harbor_ready",
            url=f"https://github.com/{repo}/tree/{sha}/{tdir}",
        )

    # NOTE: Ordinary MLE-bench (HB-26) is explicitly excluded under AtlasBench² v0.1 admission policy.
    # Individual scientific tasks may only enter after standalone scientific scope & data audit.

    OUT_PATH.write_text(json.dumps(tasks, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    # Summary stats
    by_src = Counter(t["source_benchmark"] for t in tasks)
    by_dom = Counter(t["discipline"] for t in tasks)
    by_track = Counter(t["track"] for t in tasks)
    unmapped_cnt = sum(1 for t in tasks if t["mapping_status"] == "unmapped")
    cov_nodes = len({nid for t in tasks for nid in t["node_ids"]})
    print(f"\n[OK] Wrote {len(tasks)} pure-science Harbor candidate tasks to {OUT_PATH}")
    print(f"     Tracks: {dict(by_track)} | Covered Atlas nodes: {cov_nodes}/{len(valid_ids)} | Unmapped: {unmapped_cnt}")
    print("     By source:", dict(by_src))
    print("     By discipline:", dict(by_dom))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
