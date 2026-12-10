#!/usr/bin/env python3
"""Build data/harbor_tasks.json from verified public GitHub Harbor task repositories.

All task_ids and GitHub tree URLs are fetched directly from official repositories
via the GitHub Git Trees API — zero fabricated IDs, zero local file paths.
"""
import json
import os
import re
import time
import urllib.request
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
ATLAS_BASE = ROOT / "data" / "atlas_base.json"
OUT_PATH = ROOT / "data" / "harbor_tasks.json"

TOKEN_CANDIDATES = [
    os.environ.get("GITHUB_TOKEN", ""),
    "/root/.t3/userdata/secrets/files/790db06ec33e96eb5e07ef4b3b135334",
]

def get_github_headers() -> dict:
    tok = ""
    for c in TOKEN_CANDIDATES:
        if not c:
            continue
        if Path(c).is_file():
            tok = Path(c).read_text(encoding="utf-8").strip()
            if tok:
                break
        else:
            tok = c.strip()
            break
    h = {
        "User-Agent": "SciModel-Harbor-Indexer",
        "Accept": "application/vnd.github+json",
    }
    if tok:
        h["Authorization"] = f"Bearer {tok}"
    return h


def fetch_tree(repo: str, branch: str, headers: dict) -> list[dict]:
    url = f"https://api.github.com/repos/{repo}/git/trees/{branch}?recursive=1"
    for attempt in range(3):
        try:
            req = urllib.request.Request(url, headers=headers)
            with urllib.request.urlopen(req, timeout=30) as r:
                return json.loads(r.read().decode("utf-8")).get("tree", [])
        except Exception as exc:
            if attempt == 2:
                print(f"[WARN] Failed to fetch {repo}@{branch}: {exc}")
                return []
            time.sleep(1.5 * (attempt + 1))
    return []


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


MODEL_TRAIN_RE = re.compile(
    r"(train|finetun|fine[-_]?tun|learn|neural|model|predict|classif|regress|segment|"
    r"transfer|surrogate|gnn|pinn|qsar|admet|active[-_]?learning|embedding|foundation|"
    r"forecast|detect|diagnos|scoring|rank|potenti|force[-_]?field|mlip|deep|"
    r"bayes|inference|imput|cluster|denoising|diffusion|generat|optimiz|bandit|rl)",
    re.I,
)


def classify_tbs_node(path: str, task_id: str) -> tuple[list[str], str]:
    """Map Terminal-Bench-Science task path & slug to the closest Atlas node(s)."""
    pl = (path + " " + task_id).lower()
    # Life sciences
    if any(k in pl for k in ["protein", "betalactam", "fold", "enzyme", "ligand", "dock", "peptide", "antibody", "pdb", "structure"]):
        if any(k in pl for k in ["mutat", "fitness", "betalactam", "active-learning", "dms"]):
            return (["LF-BIO-08"], "生命科学")
        if any(k in pl for k in ["ligand", "dock", "binding", "drug"]):
            return (["LF-BIO-06"], "生命科学")
        return (["LF-BIO-01A"], "生命科学")
    if any(k in pl for k in ["rna", "single-cell", "scrna", "cell", "lineage", "transcript", "spatial", "atac", "perturb"]):
        if "lineage" in pl or "develop" in pl:
            return (["LF-BIO-23"], "生命科学")
        if "perturb" in pl:
            return (["LF-BIO-18A"], "生命科学")
        return (["LF-BIO-15"], "生命科学")
    if any(k in pl for k in ["genome", "gene", "gwas", "dna", "crispr", "seq", "phylo", "evol", "microb", "metagenom", "variant"]):
        return (["LF-BIO-24"], "生命科学")
    if any(k in pl for k in ["neuro", "brain", "spike", "eeg", "fmri", "synap", "cilia", "microscop", "image", "segment"]):
        if any(k in pl for k in ["neuro", "brain", "spike", "eeg", "fmri"]):
            return (["LF-BIO-43"], "生命科学")
        return (["LF-BIO-16"], "生命科学")
    if any(k in pl for k in ["cancer", "tumor", "clinic", "patient", "disease", "medical", "drug", "tox", "immun", "pharma"]):
        return (["LF-BIO-38"], "生命科学")
    if "life-sciences" in pl or "biology" in pl or "bio" in pl:
        return (["LF-BIO-15"], "生命科学")

    # Chemistry & Materials
    if any(k in pl for k in ["cataly", "adsorp", "surface", "dft", "vasp", "ase", "mlip", "interatomic", "phonon", "crystal", "material", "alloy", "battery", "electrolyte", "polymer", "chem", "molecul", "reaction", "synth", "spectra", "nmr", "xrd"]):
        if any(k in pl for k in ["crystal", "phonon", "alloy", "bandgap", "lattice", "xrd"]):
            return (["TG-CHEM-01B"], "化学与材料")
        if any(k in pl for k in ["battery", "electrolyte", "electrochem"]):
            return (["TG-CHEM-03"], "化学与材料")
        if any(k in pl for k in ["synth", "reaction", "retrosynth", "design"]):
            return (["TG-CHEM-02"], "化学与材料")
        return (["TG-CHEM-01A"], "化学与材料")

    # Earth & Climate
    if any(k in pl for k in ["climate", "weather", "atmos", "ocean", "hydro", "earth", "seismic", "geo", "carbon", "flood", "precip", "enso", "satellite", "remote-sensing", "ecolog"]):
        if any(k in pl for k in ["weather", "atmos", "precip", "wind", "climate", "enso"]):
            return (["TG-EARTH-01"], "地球与气候")
        return (["TG-EARTH-02"], "地球与气候")

    # Energy & Engineering
    if any(k in pl for k in ["fusion", "tokamak", "plasma", "reactor", "nuclear", "grid", "solar", "wind-turbine", "energy", "control", "robot", "aerodyn", "airfoil", "circuit", "chip", "semiconductor"]):
        if any(k in pl for k in ["fusion", "tokamak", "plasma"]):
            return (["TG-ENG-01A"], "能源与工程")
        return (["TG-ENG-02"], "能源与工程")

    # Physics & Astronomy
    if any(k in pl for k in ["astro", "cosmolog", "galaxy", "star", "exoplanet", "telescope", "gravit", "black-hole", "pulsar", "spectrum", "spectra"]):
        return (["TG-PHYS-06"], "物理与天文")
    if any(k in pl for k in ["quantum", "qubit", "spin", "hamiltonian", "ising", "schrodinger", "many-body", "superconduct", "condensed"]):
        return (["TG-PHYS-04"], "物理与天文")
    if any(k in pl for k in ["pde", "navier", "fluid", "turbulen", "wave", "heat", "burgers", "darcy", "finite-element", "fem", "cfd", "physics", "optic", "laser", "particle", "collider"]):
        return (["TG-PHYS-09B"], "物理与天文")

    # Mathematics
    if any(k in pl for k in ["math", "theorem", "proof", "lean", "symbolic-regression", "algebra", "topolog", "prime", "graph-theory", "combinator", "statist", "stochastic", "probab", "optim", "matrix", "ode"]):
        if any(k in pl for k in ["symbolic-regression", "statist", "probab", "stochastic"]):
            return (["TG-CS-01"], "信息与计算")
        return (["TG-MATH-01"], "数学")

    return (["TG-CS-01"], "信息与计算")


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
        return (["LF-BIO-18A"], "生命科学")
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


def classify_mle_node(task_id: str) -> tuple[list[str], str]:
    tl = task_id.lower()
    if any(k in tl for k in ["protein", "rna", "dna", "cell", "histopath", "cancer", "tumor", "melanoma", "pneumonia", "covid", "rsna", "siim", "vesuvius", "whale", "bird", "plant", "leaf", "cassava", "herbarium", "inaturalist", "hms", "eeg", "mri", "brain", "med", "clinic", "bio", "drug", "mol", "champs"]):
        if any(k in tl for k in ["mol", "champs", "chem"]):
            return (["TG-CHEM-01A"], "化学与材料")
        if any(k in tl for k in ["hms", "eeg", "brain", "mri"]):
            return (["LF-BIO-43"], "生命科学")
        if any(k in tl for k in ["histopath", "cancer", "tumor", "melanoma", "pneumonia", "rsna", "siim", "med", "clinic"]):
            return (["LF-BIO-38"], "生命科学")
        return (["LF-BIO-15"], "生命科学")
    if any(k in tl for k in ["icecube", "gw", "seti", "astro", "planet", "phys", "particle", "cern"]):
        return (["TG-PHYS-06"], "物理与天文")
    if any(k in tl for k in ["earth", "quake", "seismic", "weather", "climate", "ocean", "aerial", "satellite", "forest", "soil"]):
        return (["TG-EARTH-01"], "地球与气候")
    return (["TG-CS-01"], "信息与计算")


def main() -> int:
    base = json.loads(ATLAS_BASE.read_text(encoding="utf-8"))
    valid_ids = {n["id"] for n in base["lifesci55"]} | {n["id"] for n in base["nonbio_nodes"]}
    headers = get_github_headers()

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
        node_ids: list[str],
        discipline: str,
        tags: list[str],
        involves_model_training: bool,
        harbor_ready: bool,
        url: str,
    ):
        if not involves_model_training:
            return
        key = (source_benchmark_id, task_id)
        if key in seen_keys:
            return
        seen_keys.add(key)
        clean_nodes = [nid for nid in node_ids if nid in valid_ids]
        if not clean_nodes:
            clean_nodes = ["TG-CS-01"]
        tasks.append({
            "id": f"HT-{len(tasks) + 1:04d}",
            "task_id": task_id,
            "title_zh": title_zh,
            "title_en": title_en,
            "summary_zh": summary_zh,
            "summary_en": summary_en,
            "source_benchmark": source_benchmark,
            "source_benchmark_id": source_benchmark_id,
            "node_ids": clean_nodes,
            "discipline": discipline,
            "tags": tags,
            "involves_model_training": bool(involves_model_training),
            "harbor_ready": bool(harbor_ready),
            "url": url,
        })

    # 1. Terminal-Bench-Science (HB-01) — official tasks/ only (exclude ci_checks/archive/tools)
    tree = fetch_tree("harbor-framework/terminal-bench-science", "main", headers)
    tbs_tomls = sorted(x["path"] for x in tree if x["path"].startswith("tasks/") and x["path"].endswith("/task.toml"))
    print(f"[INFO] Terminal-Bench-Science: {len(tbs_tomls)} tasks")
    for p in tbs_tomls:
        tdir = p.rsplit("/", 1)[0]
        tid = tdir.rsplit("/", 1)[-1]
        if tid.startswith("_") or tid == "template":
            continue
        title = humanize_slug(tid)
        nodes, dom = classify_tbs_node(tdir, tid)
        is_ml = bool(MODEL_TRAIN_RE.search(tid))
        add_task(
            task_id=tid,
            title_en=title,
            title_zh=f"{title}",
            summary_en=f"Executable scientific Harbor task from Terminal-Bench-Science ({tdir}).",
            summary_zh=f"来自 Terminal-Bench-Science 的可执行科学 Harbor 任务（路径：{tdir}）。",
            source_benchmark="Terminal-Bench-Science",
            source_benchmark_id="HB-01",
            node_ids=nodes,
            discipline=dom,
            tags=["AI4Sci", "Harbor"] + (["Model Training"] if is_ml else []),
            involves_model_training=is_ml,
            harbor_ready=True,
            url=f"https://github.com/harbor-framework/terminal-bench-science/tree/main/{tdir}",
        )

    # 2. AtomisticSkillsBenchmark (HB-06)
    tree = fetch_tree("learningmatter-mit/AtomisticSkillsBenchmark", "main", headers)
    atom_tomls = sorted(x["path"] for x in tree if x["path"].startswith("tasks/") and x["path"].endswith("/task.toml"))
    print(f"[INFO] AtomisticSkillsBenchmark: {len(atom_tomls)} tasks")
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
        is_ml = "machine-learning" in tdir or bool(MODEL_TRAIN_RE.search(tid)) or any(k in tid.lower() for k in ["mlip", "mace", "chgnet", "potential", "fit"])
        add_task(
            task_id=tid,
            title_en=title,
            title_zh=f"{title}",
            summary_en=f"Atomistic simulation & computational chemistry Harbor task from MIT AtomisticSkillsBenchmark ({tdir}).",
            summary_zh=f"来自 MIT AtomisticSkillsBenchmark 的原子尺度模拟与计算化学 Harbor 任务（路径：{tdir}）。",
            source_benchmark="AtomisticSkillsBenchmark (MIT)",
            source_benchmark_id="HB-06",
            node_ids=nodes,
            discipline=dom,
            tags=["AI4Sci", "Atomistic", "Harbor"] + (["Model Training"] if is_ml else []),
            involves_model_training=is_ml,
            harbor_ready=True,
            url=f"https://github.com/learningmatter-mit/AtomisticSkillsBenchmark/tree/main/{tdir}",
        )

    # 3. AI4Sci-Bench (HB-02)
    tree = fetch_tree("scaleapi/ai4sci-benchmark-public", "main", headers)
    ai4_tomls = sorted(x["path"] for x in tree if (x["path"].endswith("/task.toml") or x["path"].endswith("/task.yaml")) and not x["path"].startswith("."))
    print(f"[INFO] AI4Sci-Bench (public): {len(ai4_tomls)} tasks")
    for p in ai4_tomls:
        tdir = p.rsplit("/", 1)[0]
        tid = tdir.rsplit("/", 1)[-1]
        if tid.startswith("_") or tid == "template":
            continue
        title = humanize_slug(tid)
        nodes, dom = classify_tbs_node(tdir, tid)
        is_ml = bool(MODEL_TRAIN_RE.search(tid))
        add_task(
            task_id=tid,
            title_en=title,
            title_zh=f"{title}",
            summary_en=f"Public scientific research Harbor task from Scale Labs AI4Sci-Bench ({tdir}).",
            summary_zh=f"来自 Scale Labs AI4Sci-Bench 公开仓的科研 Harbor 任务（路径：{tdir}）。",
            source_benchmark="AI4Sci-Bench (Scale Labs)",
            source_benchmark_id="HB-02",
            node_ids=nodes,
            discipline=dom,
            tags=["AI4Sci", "Harbor"] + (["Model Training"] if is_ml else []),
            involves_model_training=is_ml,
            harbor_ready=True,
            url=f"https://github.com/scaleapi/ai4sci-benchmark-public/tree/main/{tdir}",
        )

    # 4. DrugDiscoveryBench (HB-04)
    tree = fetch_tree("scaleapi/DrugDiscoveryBench", "main", headers)
    ddb_tomls = sorted(x["path"] for x in tree if (x["path"].endswith("/task.toml") or x["path"].endswith("/task.yaml")) and "_template" not in x["path"])
    print(f"[INFO] DrugDiscoveryBench: {len(ddb_tomls)} tasks")
    for p in ddb_tomls:
        tdir = p.rsplit("/", 1)[0]
        tid = tdir.rsplit("/", 1)[-1]
        if tid.startswith("_") or tid == "template":
            continue
        title = humanize_slug(tid)
        nodes, dom = classify_drug_node(tid)
        is_ml = bool(MODEL_TRAIN_RE.search(tid))
        add_task(
            task_id=tid,
            title_en=title,
            title_zh=f"{title}",
            summary_en=f"Drug discovery & biomedical agent Harbor task from DrugDiscoveryBench ({tdir}).",
            summary_zh=f"来自 DrugDiscoveryBench 的药物研发与生物医学 Harbor 任务（路径：{tdir}）。",
            source_benchmark="DrugDiscoveryBench",
            source_benchmark_id="HB-04",
            node_ids=nodes,
            discipline=dom,
            tags=["AI4Sci", "Drug Discovery", "Harbor"] + (["Model Training"] if is_ml else []),
            involves_model_training=is_ml,
            harbor_ready=True,
            url=f"https://github.com/scaleapi/DrugDiscoveryBench/tree/main/{tdir}",
        )

    # 5. HealthAgentBench (HB-10)
    tree = fetch_tree("microsoft/HealthAgentBench", "main", headers)
    hab_tomls = sorted(x["path"] for x in tree if (x["path"].endswith("/task.toml") or x["path"].endswith("/task.yaml")) and "_template" not in x["path"])
    print(f"[INFO] HealthAgentBench: {len(hab_tomls)} tasks")
    for p in hab_tomls:
        tdir = p.rsplit("/", 1)[0]
        tid = tdir.rsplit("/", 1)[-1]
        if tid.startswith("_") or tid == "template":
            continue
        title = humanize_slug(tid)
        nodes, dom = classify_health_node(tid)
        is_ml = bool(MODEL_TRAIN_RE.search(tid))
        add_task(
            task_id=tid,
            title_en=title,
            title_zh=f"{title}",
            summary_en=f"Clinical & biomedical Harbor task from Microsoft HealthAgentBench ({tdir}).",
            summary_zh=f"来自 Microsoft HealthAgentBench 的临床与生物医学 Harbor 任务（路径：{tdir}）。",
            source_benchmark="HealthAgentBench (Microsoft)",
            source_benchmark_id="HB-10",
            node_ids=nodes,
            discipline=dom,
            tags=["AI4Sci", "Biomedical", "Harbor"] + (["Model Training"] if is_ml else []),
            involves_model_training=is_ml,
            harbor_ready=True,
            url=f"https://github.com/microsoft/HealthAgentBench/tree/main/{tdir}",
        )

    # 6. MLE-bench (HB-26, Harbor Adapter — pure ML model training tasks)
    tree = fetch_tree("openai/mle-bench", "main", headers)
    mle_cfgs = sorted(x["path"] for x in tree if re.match(r"^mlebench/competitions/[^/]+/config\.yaml$", x["path"]))
    print(f"[INFO] MLE-bench: {len(mle_cfgs)} ML model-training tasks")
    for p in mle_cfgs:
        tdir = p.rsplit("/", 1)[0]
        tid = tdir.rsplit("/", 1)[-1]
        title = humanize_slug(tid)
        nodes, dom = classify_mle_node(tid)
        add_task(
            task_id=tid,
            title_en=title,
            title_zh=f"{title}",
            summary_en=f"End-to-end machine learning model training Harbor task from OpenAI MLE-bench ({tid}).",
            summary_zh=f"来自 OpenAI MLE-bench 的端到端机器学习模型训练 Harbor 任务（{tid}）。",
            source_benchmark="MLE-bench",
            source_benchmark_id="HB-26",
            node_ids=nodes,
            discipline=dom,
            tags=["Model Training", "ML Engineering", "Harbor"],
            involves_model_training=True,
            harbor_ready=True,
            url=f"https://github.com/openai/mle-bench/tree/main/{tdir}",
        )

    OUT_PATH.write_text(json.dumps(tasks, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    # Summary stats
    by_src = Counter(t["source_benchmark"] for t in tasks)
    by_dom = Counter(t["discipline"] for t in tasks)
    ml_cnt = sum(1 for t in tasks if t["involves_model_training"])
    cov_nodes = len({nid for t in tasks for nid in t["node_ids"]})
    print(f"\n[OK] Wrote {len(tasks)} verified Harbor tasks to {OUT_PATH}")
    print(f"     Model-training tasks: {ml_cnt} | Covered Atlas nodes: {cov_nodes}/101")
    print("     By source:", dict(by_src))
    print("     By discipline:", dict(by_dom))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
