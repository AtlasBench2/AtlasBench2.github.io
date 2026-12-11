#!/usr/bin/env python3
"""Rebuild the AtlasBench² mounted scientific candidate catalogue (Option 1 — End-to-End Scientific Pool).

Offline (default): python3 scripts/build_harbor_tasks.py
Online audit of every pinned instruction: add --verify-links (network required).

Scope Policy (Option 1, aligned with AtlasBench² Proposal §1.1 & §2.2):
- Admits end-to-end scientific model R&D (AI Track) and scientific research workflow
  (Science Track) tasks from 20 verified scientific Harbor / adapter sources (A-group).
- Excludes 7 static QA / figure-MCQ / formal-proof / symbolic-regression / local-code
  sources (B-group: HB-08, HB-12, HB-17, HB-19, HB-28, HB-38, HB-40) from the active
  Atlas task pool while preserving them transparently in harbor_collection_registry.json.
- Excludes tasks that cannot be reliably mapped onto any of the 93 Atlas nodes (zero
  unmapped tasks published to the website; zero silent fallback to TG-CS-01).
"""
import argparse
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
import hashlib
import json
from pathlib import Path
import re
from urllib.request import urlopen, Request

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / 'data'

# B-group sources retained in registry audit trail only (excluded from active end-to-end Atlas pool)
B_GROUP_EXCLUDED = {
    'HB-08',  # COMPOSITE-STEM (STEM QA/reasoning, upstream_only)
    'HB-12',  # AutoformBench (Lean 4 formal proofs, upstream_only)
    'HB-17',  # LAB-Bench FigQA (figure MCQ)
    'HB-19',  # SciCode (local subroutine coding)
    'HB-28',  # IneqMath (standalone math inequality bounds)
    'HB-38',  # LLM-SRBench (repetitive symbolic regression instances)
    'HB-40',  # GPQA Diamond (multiple-choice science QA)
}

# Pre-compiled high-precision mapping rules grounded in the 93 Atlas nodes.
RAW_RULES = [
    ('LF-BIO-48B', r"\b(?:alzheimer(?:'s)?)\b.{0,80}\b(?:early|diagnos|preclinical|asymptomatic)\b"),
    ('LF-BIO-48A', r"\b(?:alzheimer|parkinson|neurodegenerat\w*|dementia|brain mri|hippocampal atrophy)\b"),
    ('LF-BIO-48C', r"\b(?:glymphatic)\b"),
    ('LF-BIO-46',  r"\b(?:hippocamp\w*|working memory|long[- ]term memory|memory consolidation)\b"),
    ('LF-BIO-42',  r"\b(?:spike train|neural decoding|brain[- ]computer|hodgkin[- ]huxley|fitzhugh[- ]nagumo|electrophysiolog\w*|voltage clamp|extracellular potential|silicon probe|\beeg\b|\berp\b|action potential)\b"),
    ('LF-BIO-43',  r"\b(?:synaptic plasticity|neural plasticity|learning dynamics|foraging.*cognitive|executive function|cognitive model|mdd[- ]executive)\b"),
    ('LF-BIO-44',  r"\b(?:brain model|neural circuit|connectom\w*|mri harmonization|qsm reconstruction|quantitative susceptibility)\b"),
    ('LF-BIO-40',  r"\b(?:tuberculosis|antibiotic resistance|antimicrobial resistance|vaccin\w*|infectious|pathogen|\bseirs\b|covid[- ]?19|sars[- ]cov|\bbcg\b|blood[- ]?culture|gram[- ]?stain|epidemic|viral|antimicrobial)\b"),
    ('LF-BIO-39',  r"\b(?:microbiom\w*|microbiota|metagenom\w*|microbial community|gut flora|16s rrna)\b"),
    ('LF-BIO-41',  r"\b(?:senescen\w*|aging|ageing|longevity|reproductive aging|lifespan)\b"),
    ('LF-BIO-38',  r"\b(?:cancer|tumou?r\w*|oncolog\w*|carcinoma|immun\w*|endometri?oid|figo_stage|melanoma|leukemia|lymphoma|t[- ]cell|checkpoint inhibitor|whole[- ]slide|slide_\d+\.svs)\b"),
    ('LF-BIO-09',  r"\b(?:pathogenicity|pathogenic variant|clinvar|missense variant|haplotype.*risk|polygenic|\bprs\b)\b"),
    ('LF-BIO-08',  r"\b(?:deep mutational|mutational fitness|mutation fitness|variant effect|protein fitness|nuclease.*variant|single[- ]mutant|\bdms\b|betalactam)\b"),
    ('LF-BIO-11',  r"\b(?:protein design|design\w* (?:new |novel )?proteins|binder design|sequence design|de novo protein)\b"),
    ('LF-BIO-06',  r"\b(?:docking|protein[- ]ligand|ligand[- ]binding|binding affinity|ligand affinity|binding pocket|drug interaction|drug[- ]target|inhibitor.*crystal|ic50|pharmacophore|affinity benchmark)\b"),
    ('LF-BIO-05',  r"\b(?:rna structure|rna folding|nucleic[- ]acid structure|g[- ]quadruplex|secondary structure.*rna)\b"),
    ('LF-BIO-07',  r"\b(?:protein dynamics|conformational ensemble|protein folding dynamics|md stability|ligand[- ]md|gromacs)\b"),
    ('LF-BIO-01A', r"\b(?:protein structure|structure prediction|protein[- ]protein interaction|mmcif|pdb (?:entry )?[0-9a-z]{4}|cryo[- ]em|cryo[- ]electron|tomogram|alphafold)\b"),
    ('LF-BIO-10A', r"\b(?:protein function|gene ontology|go enrichment|enrichgo|proteom\w*|acetylproteomics|phosphoproteom\w*|protein expression)\b"),
    ('LF-BIO-20A', r"\b(?:drug perturbation|perturbation response|drug[- ]response prediction|perturb[- ]seq|compound perturbation|dose[- ]response)\b"),
    ('LF-BIO-17B', r"\b(?:ligand[- ]receptor|cell[- ]cell communication|intercellular signaling)\b"),
    ('LF-BIO-17A', r"\b(?:tissue mechanics|mechanotransduction|cell mechanics)\b"),
    ('LF-BIO-16',  r"\b(?:spatial transcriptom\w*|spatial omics|spatial multi[- ]omics|tissue architecture|spatial domain|multiplexed imaging|dapi[- ]he|histopatholog\w*|h&e)\b"),
    ('LF-BIO-14',  r"\b(?:cell fate|lineage|differentiation|rna velocity|embryonic development)\b"),
    ('LF-BIO-13',  r"\b(?:cell[- ]type annotat\w*|cell[- ]type classif\w*|cell[- ]type identif\w*|single[- ]cell cluster\w*|cell counting|segment.*nucle(?:us|i)|bbbc002|cilia.*segment|fluorescence.*nucle)\b"),
    ('LF-BIO-19',  r"\b(?:rna[- ]?seq|transcriptom\w*|single[- ]cell|multi[- ]omics|gene expression|differential expression|deseq2|ambient rna|chip[- ]?seq|atac[- ]?seq|epigenet\w*|methylation|bulk rna|scrna)\b"),
    ('LF-BIO-24',  r"\b(?:crop|plant breeding|soil|photosynthesis|drought tolerance|plant distribution|plant species|plant.*response to light|hires.*plant)\b"),
    ('LF-BIO-25',  r"\b(?:genom\w*|crispr|genetic variant|promoter|dna sequence|phylogen\w*|genome assembly|treeness|evolutionary|gwas|ancestry.*lipid|dna storage|allele|\bsnp\b|genotype|sequencing.*qc|nanopore|ont[- ]tn)\b"),
    ('LF-BIO-31',  r"\b(?:metabolic flux|metabolic network|embryonic nutrition|metabolom\w*)\b"),
    ('LF-BIO-32',  r"\b(?:population growth|lotka[- ]volterra|gene regulatory network|biological network|predator[- ]prey|coexist\d*)\b"),
    ('LF-BIO-36',  r"\b(?:pediatric|childhood disease|disease[- ]associated variant|genetic disease|disease progression|cardiovascular|\bcvd\b|survival model|\behr\b|electronic health|\bsdoh\b|clinical[- ]metadata|clinical lab|clinical decision|radiolog\w*|chest ct|thoracic ct|pulmonary nodule|chest x[- ]?ray|ankle mri|clinical.*finding|healthcare worker|patient.*outcome|heat[- ]mortality|statin)\b"),
    ('TG-CHEM-03', r"\b(?:battery|batteries|electrolyte|cathode|anode|lithium|ion migration|electrochem\w*|intercalation|supercapacitor|fuel cell)\b"),
    ('TG-CHEM-04', r"\b(?:carbon capture|co2 capture|co2 conversion|carbon sequestration|direct air capture|mof[- ]dac)\b"),
    ('TG-CHEM-07', r"\b(?:polymer|plastic|recycling)\b"),
    ('TG-CHEM-01A',r"\b(?:cataly\w*|adsorption|interatomic potential|\bmlip\b|\bmace\b|matgl|m3gnet|tensornet|surface reaction|surface energy|bond dissociation|combustion|cantera|reaction kinetics|robertson.*kinetics|brusselator|autocatalytic|lammps)\b"),
    ('TG-CHEM-01B',r"\b(?:crystal\w*|phonon\w*|materials stability|solid[- ]state|thermal conductivity|formation energ\w*|materials discovery|convex hull|\bxrd\b|diffraction|lattice|alloy|nanoparticle|graphene|2d material|raman|exafs|wulff|stacking disorder|silica.*melt|nanoindentation|crack tip.*silicon|si[- ]fracture|diffusion.*material|wyckoff|polymorph|equation of state|eos fit)\b"),
    ('TG-CHEM-02', r"\b(?:retrosynthesis|chemical synthesis|reaction prediction|molecular design|materials design|inverse design|precursor|synthesis.*recommendation)\b"),
    ('TG-CHEM-06', r"\b(?:atomic force microscop\w*|thin film|nanofabrication|atomic layer deposition|\bald\b|\bcvd\b|microelectronic|lithography|photomask|\bdrie\b|semiconductor|wafer)\b"),
    ('TG-CHEM-08', r"\b(?:organic chemistry|chemical reaction|molecular orbital|stereochem\w*|smiles|chemical compound|molecule|mass[- ]?spectrom|ms/ms|\bnmr\b|ir spectrum|active space|\borca\b|rdkit|functional group|qsar|admet|acute[- ]hazard|\bghs\b|conformer|boltzmann|thermochemistry|nist[- ]janaf|chemical similarity)\b"),
    ('TG-EARTH-01',r"\b(?:weather|radar|precipitation|rainfall|atmospher\w*|hurricane|typhoon|wind forecast|dust source|lorenz[- ]?96|storm|cyclone|enso|monsoon|iod mode|air temperature)\b"),
    ('TG-EARTH-02',r"\b(?:climate|ocean|tidal|internal[- ]tide|glacier|supraglacial|sea[- ]ice|ice[- ]off|freeze[- ]up|global warming|lake model|lake.*warming|hydrolog\w*|river[- ]cutoff|watershed|flooding|snowpack|permafrost|aquifer|hbv calibration|icesat)\b"),
    ('TG-EARTH-03',r"\b(?:seismic|earthquake|tectonic|mantle|geophysical|geomagnetic|land subsidence|crustal|volcan\w*|lithospher\w*|geopotential|swarm[- ]a)\b"),
    ('TG-EARTH-04',r"\b(?:pollut\w*|contaminant|water quality|air quality|bacterial exceedance|beach.*water|aerosol|pm2\.5|ozone|nitrate|heavy metal)\b"),
    ('TG-EARTH-05',r"\b(?:ecolog\w*|wildlife|species richness|biodiversity|land[- ]cover|geospatial|land[- ]use|remote sensing|forest disturbance|landsat|habitat|home range|species distribution|deforestation|vegetation|wildfire|animal[- ]reid|animal re[- ]identification|elk movement)\b"),
    ('TG-ENG-01A', r"\b(?:tokamak|fusion plasma|plasma confinement|\biter\b|stellarator|laser[- ]plasma|pic[- ]diagnostic)\b"),
    ('TG-ENG-02',  r"\b(?:power grid|electricity|renewable energy|energy system|solar cell|wind turbine|hydrogen production|battery scheduling|energy routing)\b"),
    ('TG-ENG-03',  r"\b(?:railway|rail transport|traffic network|traffic flow|traffic[- ]flux|urban mobility|inter[- ]city mobility|rocket landing)\b"),
    ('TG-PHYS-01', r"\b(?:neutrino|leptogenesis)\b"),
    ('TG-PHYS-02', r"\b(?:higgs|electroweak|w[- ]boson)\b"),
    ('TG-PHYS-03', r"\b(?:dark matter|beyond[- ]the[- ]standard[- ]model|particle physics.*fastsim)\b"),
    ('TG-PHYS-04', r"\b(?:cosmolog\w*|dark energy|hubble|cosmic microwave|\bcmb\b|redshift|galax(?:y|ies)|supernov\w*|quasar|\bagn\b|halo mass|3x2pt|weak lensing|jwst|sdss|reionization|interstellar|astrophys\w*)\b"),
    ('TG-PHYS-05A',r"\b(?:qcd|quark|gluon|proton spin|hadron)\b"),
    ('TG-PHYS-05B',r"\b(?:nuclear reaction|neutron star|nucleosynthesis|nuclear.*decay|fission)\b"),
    ('TG-PHYS-06', r"\b(?:black hole|gravitational|general relativity|pulsar|binary.*merger|\bligo\b|accretion disk|n[- ]body.*gravitational)\b"),
    ('TG-PHYS-07A',r"\b(?:saturn|jupiter|mars|protoplanetary|planetary orbit|solar system|asteroid|neo orbit|keplerian|celestial)\b"),
    ('TG-PHYS-07B',r"\b(?:solar dynamo|solar flare|space weather|noaa swpc|solar activity|coronal|heliospher\w*|sunspot|ap forecast|kp index)\b"),
    ('TG-PHYS-08', r"\b(?:exoplanet|habitability|biosignature|transit.*vetting|radial velocity|\btess\b|astrometry|variable star)\b"),
    ('TG-PHYS-09A',r"\b(?:turbulen\w*|non[- ]equilibrium|burgers|navier[- ]stokes|rayleigh[- ]b[eé]nard|convection|anomalous diffusion|single[- ]particle diffusion|flow[- ]control)\b"),
    ('TG-PHYS-10', r"\b(?:quantum circuit|qubit|quantum algorithm|qiskit|many[- ]body|superconduct\w*|hamiltonian|quantum state|surface[- ]code|sycamore|ising|heisenberg|spin[- ]glass|quantum error|condensed matter|quantum recovery)\b"),
    ('TG-PHYS-09B',r"\b(?:pde|partial differential|advection|poisson equation|poisson problem|heat equation|finite element|fluid dynamics|fluidity|photonic|nanobeam|waveguide|grating coupler|electromagnetic|maxwell|microwave tomography|guided[- ]wave|elastomer|constitutive|aircraft wing|aerodynamic|van der pol|stiff ode)\b"),
    ('TG-MATH-06', r"\b(?:lean|mathlib|formal proof|formalization|onsager[- ]ising[- ]lean)\b"),
    ('TG-MATH-05B',r"\b(?:turan|combinatori\w*|number theory|free probability|finite free|stam inequality|regularized game|graph.*maxcut|combinatorial optimization)\b"),
    ('TG-CS-04',   r"\b(?:inverse problem|bayesian inference|parameter inference|parameter estimation|equation discovery|infer.*equation|uncertainty quantification|identifiability|data assimilation|sparse[- ]network|sensor.*calibration|clock offset|tomography|symbolic regression|koopman|ode[- ]law|system[- ]identification|dynamical system)\b"),
    ('TG-CS-05',   r"\b(?:asb (?:campaign|run|deliver)|autonomous.*experiment|closed[- ]loop.*experiment)\b"),
    ('TG-CS-06',   r"\b(?:microarch\w*|ipc surrogate|cpu design|low[- ]power.*comput)\b"),
    ('TG-CS-07',   r"\b(?:kuka|manipulator|\burdf\b|robot.*kinematic|planar[- ]obstacle[- ]pushing|tamp[- ]skill|friction[- ]pinch)\b"),
]
RULES = [(nid, re.compile(pat, re.I)) for nid, pat in RAW_RULES]

PATH_HINTS = [
    ('tasks/earth-sciences/atmospheric-sciences/', 'TG-EARTH-01', 'upstream_path: atmospheric-sciences'),
    ('tasks/earth-sciences/ocean-sciences/',       'TG-EARTH-02', 'upstream_path: ocean-sciences'),
    ('tasks/earth-sciences/geosciences/',          'TG-EARTH-02', 'upstream_path: geosciences'),
    ('tasks/earth-sciences/environmental-sciences/','TG-EARTH-05','upstream_path: environmental-sciences'),
    ('tasks/physics-and-astronomy/astronomy',      'TG-PHYS-04',  'upstream_path: astronomy'),
    ('tasks/astronomy',                            'TG-PHYS-04',  'upstream_path: astronomy'),
    ('kramabench-astronomy-',                      'TG-PHYS-07B', 'kramabench astronomy/space weather'),
    ('kramabench-wildfire-',                       'TG-EARTH-05', 'kramabench wildfire ecology'),
    ('kramabench-environment-',                    'TG-EARTH-04', 'kramabench environmental monitoring'),
    ('kramabench-biomedical-',                     'LF-BIO-38',   'kramabench biomedical oncology/genomics'),
]

AI_TRACK_RE = re.compile(
    r'\b(?:train(?:ing)?|pretrain|fine[- ]tun\w*|retrain)\b.{0,130}\b(?:model|network|predictor|classifier|potential|encoder)\b|'
    r'\b(?:model|neural network|predictor|classifier)\b.{0,80}\b(?:training|from scratch|random initialization)\b|'
    r'\b(?:develop|build|fit|implement|improve)\b.{0,80}\b(?:machine[- ]learning|neural|learned|classifier|predictive model)\b|'
    r'\bbuild a model\b',
    re.I,
)


def scientific_text(row):
    text = row['instruction']
    if row['source_benchmark_id'] == 'HB-04':
        text = text.split('---')[0]  # Biomni tool catalog is not the scientific objective.
    return text


def classify(row, synopsis, nodes):
    sid = row['source_benchmark_id']
    upath = (row.get('upstream_path') or '') + ' ' + row['task_id']
    text = row['task_id'].replace('_', ' ').replace('-', ' ') + '\n' + synopsis + '\n' + scientific_text(row)[:7000]

    hits = []
    for nid, cre in RULES:
        if nid in nodes:
            m = cre.search(text)
            if m:
                hits.append((nid, m.group(0)))

    # Guaranteed path / single-discipline source fallback (ONLY for verified single-domain sources)
    if not hits:
        low_path = upath.lower()
        for pref, nid, why in PATH_HINTS:
            if pref in low_path and nid in nodes:
                hits.append((nid, why))
                break
    if not hits and sid == 'HB-22':
        hits.append(('TG-PHYS-04', 'ReplicationBench astrophysics paper reproduction'))
    if not hits and sid == 'HB-10':
        hits.append(('LF-BIO-36', 'HealthAgentBench clinical imaging/EHR'))
    if not hits and sid == 'HB-04':
        hits.append(('LF-BIO-06', 'DrugDiscoveryBench drug discovery workflow'))
    if not hits and sid == 'HB-16':
        hits.append(('LF-BIO-19', 'BixBench bioinformatics omics/data analysis'))

    selected = hits[:2]
    if sid == 'HB-07' and re.search(r'\basb (?:campaign|run|deliver)\b', text):
        if all(n != 'TG-CS-05' for n, _ in selected):
            selected = selected[:1] + [('TG-CS-05', 'asb campaign/run/deliver: sequential experimental campaign')]

    ai = sid in {'HB-36', 'HB-37'} or bool(AI_TRACK_RE.search(synopsis))
    if sid == 'HB-04' and re.search(r'leave.one.out.*linear regression', scientific_text(row), re.I):
        ai = True
    if sid in {'HB-21', 'HB-20', 'HB-25', 'HB-03'}:
        ai = False
    return selected, 'ai_track' if ai else 'science_track'


def resources(config):
    result = {}
    section = ''
    for line in config.splitlines():
        m = re.match(r'\[([^\]]+)\]', line.strip())
        if m:
            section = m[1]
        m = re.match(r'(cpus|memory_mb|memory|gpus|gpu_count|gpu_type|storage_mb|timeout_sec|build_timeout_sec)\s*=\s*(.+)', line.strip())
        if m:
            value = m[2].split(' #')[0].strip()
            try:
                value = json.loads(value)
            except json.JSONDecodeError:
                pass
            result[section + '.' + m[1]] = value
    return result


def build():
    base = json.loads((DATA / 'atlas_base.json').read_text(encoding='utf-8'))
    nodes = {n['id']: n for n in base['lifesci55'] + base['nonbio_nodes']}
    evidence = json.loads((DATA / 'harbor_task_evidence.json').read_text(encoding='utf-8'))
    editorial = json.loads((DATA / 'harbor_task_editorial.json').read_text(encoding='utf-8'))

    tasks = []
    dropped_b_group = Counter()
    dropped_unmappable = Counter()

    for row in evidence:
        sid = row['source_benchmark_id']
        uid = sid + '::' + row['task_id']
        if sid in B_GROUP_EXCLUDED:
            dropped_b_group[sid] += 1
            continue
        ed = editorial[uid]
        for field in ('instruction', 'config'):
            assert hashlib.sha256(row[field].encode()).hexdigest() == row[field + '_sha256'], uid
        assert ed['instruction_sha256'] == row['instruction_sha256'], uid
        assert ed.get('summary_zh') and ed.get('summary_en'), uid

        selected, track = classify(row, ed['summary_en'], nodes)
        if not selected:
            dropped_unmappable[sid] += 1
            continue

        nids = [n for n, _ in selected]
        title_match = re.search(r'^# (.+)', row['instruction'], re.M)
        title = title_match.group(1).strip() if title_match and len(title_match.group(1).strip()) < 130 else row['task_id'].replace('_', ' ').replace('-', ' ')
        repo, rev, path = row['upstream_repo'], row['upstream_commit'], row['upstream_path']
        url = row.get('dataset_url') or f'https://github.com/{repo}/tree/{rev}/{path}'
        source_url = row.get('dataset_url') or f'https://github.com/{repo}/blob/{rev}/{row["instruction_path"]}'
        tasks.append(dict(
            id=f'HT-{len(tasks)+1:04d}',
            task_uid=uid,
            task_id=row['task_id'],
            revision_id=rev[:12],
            title_en=title,
            title_zh=title,
            summary_en=ed['summary_en'],
            summary_zh=ed['summary_zh'],
            source_benchmark=row['source_benchmark'],
            source_benchmark_id=sid,
            upstream_repo=repo,
            upstream_commit=rev,
            upstream_path=path,
            node_ids=nids,
            mapping_status='mapped',
            discipline=('生命科学' if nids[0].startswith('LF-BIO-') else nodes[nids[0]]['dom']),
            mapping_evidence=[dict(node_id=n, matched_text=s) for n, s in selected],
            mapping_relation='candidate_workflow_association',
            track=track,
            track_classification='candidate_text_review_required',
            ai_quadrant='pending' if track == 'ai_track' else None,
            involves_model_training=track == 'ai_track',
            package_status=row['package_status'],
            basic_validity='untested',
            workflow_stage='candidate',
            certification_decision=None,
            harbor_ready=row['package_status'] == 'harbor_ready',
            tags=['AI4Sci', 'AI Track' if track == 'ai_track' else 'Science Track'],
            resource_hint=resources(row['config']),
            instruction_url=source_url,
            instruction_sha256=row['instruction_sha256'],
            link_verification=dict(
                method='HF pinned file HTTP GET' if row.get('dataset_url') else 'git clone + pinned ls-tree + blob read',
                checked_at=row['verified_at'],
                revision=rev,
            ),
            summary_method=ed['method'],
            summary_translation_engine=ed.get('translation_engine'),
            summary_review_status=ed.get('summary_review_status', 'translation_pending_domain_review'),
            url=url,
        ))

    assert len({t['task_uid'] for t in tasks}) == len(tasks)
    (DATA / 'harbor_tasks.json').write_text(json.dumps(tasks, ensure_ascii=False, separators=(',', ':')) + '\n', encoding='utf-8')

    # Sync registry mounted_task_count and Option-1 B-group status transparently
    reg_path = DATA / 'harbor_collection_registry.json'
    if reg_path.exists():
        reg = json.loads(reg_path.read_text(encoding='utf-8'))
        mounted_by_sid = Counter(t['source_benchmark_id'] for t in tasks)
        for src in reg.get('sources', []):
            sid = src['source_id']
            if 'raw_extracted_count' not in src:
                src['raw_extracted_count'] = src.get('extracted_task_count', 0)
            src['mounted_task_count'] = mounted_by_sid[sid]
            src['dropped_unmappable_count'] = dropped_unmappable[sid]
            if sid in B_GROUP_EXCLUDED:
                src['admission_conclusion'] = 'excluded_static_qa_or_partial'
                src['expansion_status'] = 'archived_excluded_option1'
                src['extracted_task_count'] = 0
            else:
                src['extracted_task_count'] = mounted_by_sid[sid]
        reg['active_pool_policy'] = 'Option 1: A-group end-to-end scientific tasks mounted to 93 Atlas nodes only (B-group static QA/formal/SR and unmappable tasks excluded)'
        reg_path.write_text(json.dumps(reg, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')

    # Sync offline fallback_bundle.js
    bundle_path = DATA / 'fallback_bundle.js'
    if bundle_path.exists():
        raw = bundle_path.read_text(encoding='utf-8')
        bundle = json.loads(raw[raw.index('{'):].strip().removesuffix(';'))
        bundle['harbor_tasks'] = tasks
        bundle_path.write_text(
            '// Auto-generated offline fallback bundle for AtlasBench²\nwindow.__SCIMODEL_FALLBACK__ = '
            + json.dumps(bundle, ensure_ascii=False, separators=(',', ':')) + ';\n',
            encoding='utf-8',
        )

    print(json.dumps(dict(
        mounted_tasks=len(tasks),
        active_sources=len({t['source_benchmark_id'] for t in tasks}),
        tracks=dict(Counter(t['track'] for t in tasks)),
        covered_nodes=len({n for t in tasks for n in t['node_ids']}),
        dropped_b_group=sum(dropped_b_group.values()),
        dropped_unmappable=sum(dropped_unmappable.values()),
    ), ensure_ascii=False))
    return tasks


def verify_links(tasks):
    """Verify pinned raw instructions. CSV/archives are fetched only once per URL."""
    urls = set(t['instruction_url'].replace('https://github.com/', 'https://raw.githubusercontent.com/').replace('/blob/', '/') for t in tasks)
    def check(url):
        request = Request(url, headers={'Range': 'bytes=0-0'} if url.endswith('.tar.gz') else {})
        with urlopen(request, timeout=90) as response:
            assert response.status in (200, 206), url
        return url
    with ThreadPoolExecutor(max_workers=8) as pool:
        for _ in pool.map(check, sorted(urls)):
            pass
    print(f'[OK] {len(urls)} pinned public instruction URLs returned HTTP 200')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--verify-links', action='store_true')
    args = parser.parse_args()
    tasks = build()
    if args.verify_links:
        verify_links(tasks)
