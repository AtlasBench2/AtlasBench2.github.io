#!/usr/bin/env python3
"""Rebuild the scientific candidate catalogue from pinned, auditable source evidence.

Offline (default): python3 scripts/build_harbor_tasks.py
Online audit of every pinned instruction: add --verify-links (network required).
Evidence contains actual public instruction/config text, not inferred task IDs. Editorial
synopses/translations are frozen separately so rebuilding does not call a translation service.
Updating sources requires refreshing evidence and reviewing its matching editorial records.
No task is executed, certified or silently mapped to a general-purpose computer-science node.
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

# Match scientific concepts in the TASK TEXT, never bare substring matches such as
# 'ki' in arbitrary IDs or 'cell' in 'cellulose'. Relations are candidate workflow
# associations with Atlas questions, not claims to solve those questions.
RULES = [
 ('LF-BIO-48B',r'\b(?:alzheimer|alzheimer.s)\b.*\b(?:early|diagnos|preclinical)\b'),
 ('LF-BIO-48A',r'\b(?:alzheimer|parkinson|neurodegenerat\w*)\b'),
 ('LF-BIO-48C',r'\b(?:glymphatic)\b'),
 ('LF-BIO-46',r'\b(?:hippocamp\w*|working memory|long.term memory)\b'),
 ('LF-BIO-42',r'\b(?:spike train|neural decoding|brain.computer|hodgkin.huxley|fitzhugh.nagumo|electrophysiolog\w*)\b'),
 ('LF-BIO-43',r'\b(?:synaptic plasticity|neural plasticity|learning dynamics)\b'),
 ('LF-BIO-44',r'\b(?:brain model|neural circuit|connectom\w*)\b'),
 ('LF-BIO-40',r'\b(?:tuberculosis|antibiotic resistance|antimicrobial resistance|vaccine|infectious|pathogen|SEIRS)\b'),
 ('LF-BIO-39',r'\b(?:microbiom\w*|microbiota|metagenom\w*)\b'),
 ('LF-BIO-41',r'\b(?:senescen\w*|aging|ageing|longevity|reproductive aging)\b'),
 ('LF-BIO-38',r'\b(?:cancer|tumou?r\w*|oncolog\w*|carcinoma|immun\w*)\b'),
 ('LF-BIO-36',r'\b(?:pediatric|childhood disease|disease.associated variant|genetic disease)\b'),
 ('LF-BIO-09',r'\b(?:pathogenicity|pathogenic variant|clinvar)\b'),
 ('LF-BIO-08',r'\b(?:deep mutational|mutational fitness|mutation fitness|variant effect|protein fitness)\b'),
 ('LF-BIO-11',r'\b(?:protein design|design\w* (?:new |novel )?proteins|binder design|sequence design)\b'),
 ('LF-BIO-06',r'\b(?:docking|protein.ligand|ligand.binding|binding affinity|ligand affinity|binding pocket)\b'),
 ('LF-BIO-05',r'\b(?:RNA structure|RNA folding|nucleic.acid structure|G.quadruplex)\b'),
 ('LF-BIO-07',r'\b(?:protein dynamics|conformational ensemble|protein folding dynamics)\b'),
 ('LF-BIO-01A',r'\b(?:protein structure|structure prediction|protein.protein interaction|mmcif|PDB (?:entry )?1F88)\b'),
 ('LF-BIO-10A',r'\b(?:protein function|gene ontology|GO enrichment|enrichGO)\b'),
 ('LF-BIO-20A',r'\b(?:drug perturbation|perturbation response|drug.response prediction|perturb.seq)\b'),
 ('LF-BIO-17B',r'\b(?:ligand.receptor|cell.cell communication)\b'),
 ('LF-BIO-17A',r'\b(?:tissue mechanics|mechanotransduction)\b'),
 ('LF-BIO-16',r'\b(?:spatial transcriptom\w*|spatial omics|spatial multi.omics|tissue architecture|spatial domain)\b'),
 ('LF-BIO-14',r'\b(?:cell fate|lineage|differentiation|RNA velocity)\b'),
 ('LF-BIO-13',r'\b(?:cell.type annotat\w*|cell.type classif\w*|cell.type identif\w*|single.cell cluster\w*)\b'),
 ('LF-BIO-19',r'\b(?:RNA.seq|transcriptom\w*|single.cell|multi.omics|gene expression|differential expression)\b'),
 ('LF-BIO-24',r'\b(?:crop|plant breeding|soil|photosynthesis|drought tolerance)\b'),
 ('LF-BIO-25',r'\b(?:genom\w*|CRISPR|genetic variant|promoter|DNA sequence|phylogen\w*|genome assembly)\b'),
 ('LF-BIO-31',r'\b(?:metabolic flux|metabolic network|embryonic nutrition)\b'),
 ('LF-BIO-32',r'\b(?:population growth|lotka.volterra|gene regulatory network|biological network)\b'),
 ('TG-CHEM-03',r'\b(?:battery|batteries|electrolyte|cathode|lithium|ion migration|electrochem\w*)\b'),
 ('TG-CHEM-04',r'\b(?:carbon capture|CO2 capture|CO2 conversion|carbon sequestration)\b'),
 ('TG-CHEM-07',r'\b(?:polymer|plastic|recycling)\b'),
 ('TG-CHEM-01A',r'\b(?:cataly\w*|adsorption|interatomic potential|surface reaction|bond dissociation)\b'),
 ('TG-CHEM-01B',r'\b(?:crystal\w*|phonon\w*|materials stability|solid.state|thermal conductivity|formation energ\w*|materials discovery)\b'),
 ('TG-CHEM-02',r'\b(?:retrosynthesis|chemical synthesis|reaction prediction|molecular design|materials design|inverse design)\b'),
 ('TG-CHEM-06',r'\b(?:atomic force microscop\w*|thin film|nanofabrication|atomic layer deposition|microelectronic)\b'),
 ('TG-CHEM-08',r'\b(?:organic chemistry|chemical reaction|molecular orbital|stereochem\w*|SMILES|chemical compound|molecule)\b'),
 ('TG-EARTH-01',r'\b(?:weather|radar|precipitation|rainfall|atmospher\w*|hurricane|typhoon|wind forecast)\b'),
 ('TG-EARTH-02',r'\b(?:climate|ocean|glacier|sea.ice|global warming)\b'),
 ('TG-EARTH-03',r'\b(?:seismic|earthquake|tectonic|mantle|geophysical|geomagnetic)\b'),
 ('TG-EARTH-04',r'\b(?:pollut\w*|contaminant|water quality|air quality)\b'),
 ('TG-EARTH-05',r'\b(?:ecolog\w*|wildlife|species richness|biodiversity|land.cover|geospatial|land.use|remote sensing)\b'),
 ('TG-ENG-01A',r'\b(?:tokamak|fusion plasma|plasma confinement)\b'),
 ('TG-ENG-02',r'\b(?:power grid|electricity|renewable energy|energy system|solar cell|wind turbine|hydrogen production)\b'),
 ('TG-ENG-03',r'\b(?:railway|rail transport|traffic network)\b'),
 ('TG-PHYS-01',r'\b(?:neutrino|leptogenesis)\b'),
 ('TG-PHYS-02',r'\b(?:higgs|electroweak)\b'),
 ('TG-PHYS-03',r'\b(?:dark matter|beyond.the.standard.model)\b'),
 ('TG-PHYS-04',r'\b(?:cosmolog\w*|dark energy|hubble|cosmic microwave|redshift|galaxy)\b'),
 ('TG-PHYS-05A',r'\b(?:QCD|quark|gluon|proton spin)\b'),
 ('TG-PHYS-05B',r'\b(?:nuclear reaction|neutron star|nucleosynthesis)\b'),
 ('TG-PHYS-06',r'\b(?:black hole|gravitational|general relativity)\b'),
 ('TG-PHYS-07A',r'\b(?:Saturn|protoplanetary|planetary orbit|solar system)\b'),
 ('TG-PHYS-07B',r'\b(?:solar dynamo|solar flare|space weather)\b'),
 ('TG-PHYS-08',r'\b(?:exoplanet|habitability|biosignature)\b'),
 ('TG-PHYS-09A',r'\b(?:turbulen\w*|non.equilibrium|burgers|navier.stokes)\b'),
 ('TG-PHYS-10',r'\b(?:quantum circuit|qubit|quantum algorithm|qiskit|many.body|superconduct\w*|hamiltonian|quantum state)\b'),
 ('TG-PHYS-09B',r'\b(?:PDE|partial differential|advection|poisson equation|heat equation|finite element|fluid dynamics|photonic|nanobeam)\b'),
 ('TG-MATH-06',r'\b(?:Lean|Mathlib|formal proof|formalization)\b'),
 ('TG-MATH-05A',r'\b(?:inequality|largest constant|smallest constant|mathematical bound)\b'),
 ('TG-CS-04',r'\b(?:inverse problem|bayesian inference|parameter inference|parameter estimation|equation discovery|infer.*equation|uncertainty quantification|identifiability)\b'),
]


def scientific_text(row):
    text = row['instruction']
    if row['source_benchmark_id'] == 'HB-04':
        text = text.split('---')[0]  # Biomni tool catalog is not the scientific objective.
    return text


def classify(row, synopsis, nodes):
    text = synopsis + '\n' + scientific_text(row)[:7000]
    sid = row['source_benchmark_id']
    hits = [(nid, m.group(0)) for nid, pattern in RULES
            if nid in nodes and (m := re.search(pattern, text, re.I))]
    if sid == 'HB-12': hits = [('TG-MATH-06', 'Lean formal declarations')]
    if sid == 'HB-28': hits = [('TG-MATH-05A', 'inequality bound derivation')]
    # General chest CT/clinical records do not automatically imply tumour immunology.
    if sid == 'HB-10' and not re.search(r'alzheimer|parkinson|hippocamp|cancer|tumou?r|infection',text,re.I):
        hits = []
    # The first two specific concepts determine the workflow association. Broad match
    # evidence remains visible for independent reviewer correction.
    selected = hits[:2]
    if sid == 'HB-07' and re.search(r'\basb (?:campaign|run|deliver)\b', text):
        selected = selected[:1] + [('TG-CS-05', 'asb campaign/run/deliver: sequential experimental campaign')]
    ai = sid in {'HB-36', 'HB-37'} or bool(re.search(
        r'\b(?:train(?:ing)?|pretrain|fine.tun\w*|retrain)\b.{0,130}\b(?:model|network|predictor|classifier|potential|encoder)\b|'
        r'\b(?:model|neural network|predictor|classifier)\b.{0,80}\b(?:training|from scratch|random initialization)\b|'
        r'\b(?:develop|build|fit|implement|improve)\b.{0,80}\b(?:machine.learning|neural|learned|classifier|predictive model)\b|'
        r'\bbuild a model\b',
        synopsis, re.I))
    if sid == 'HB-04' and re.search(r'leave.one.out.*linear regression',scientific_text(row),re.I): ai = True
    if sid in {'HB-12','HB-17','HB-28','HB-40','HB-21','HB-20','HB-25','HB-03'}: ai = False
    return selected, 'ai_track' if ai else 'science_track'


def resources(config):
    result = {}
    section = ''
    for line in config.splitlines():
        m = re.match(r'\[([^\]]+)\]', line.strip())
        if m: section = m[1]
        m = re.match(r'(cpus|memory_mb|memory|gpus|gpu_count|gpu_type|storage_mb|timeout_sec|build_timeout_sec)\s*=\s*(.+)', line.strip())
        if m:
            value = m[2].split(' #')[0].strip()
            try: value = json.loads(value)
            except json.JSONDecodeError: pass
            result[section + '.' + m[1]] = value
    return result


def build():
    base = json.loads((DATA/'atlas_base.json').read_text())
    nodes = {n['id']: n for n in base['lifesci55'] + base['nonbio_nodes']}
    evidence = json.loads((DATA/'harbor_task_evidence.json').read_text())
    editorial = json.loads((DATA/'harbor_task_editorial.json').read_text())
    tasks = []
    for row in evidence:
        uid = row['source_benchmark_id'] + '::' + row['task_id']
        ed = editorial[uid]
        for field in ('instruction','config'):
            assert hashlib.sha256(row[field].encode()).hexdigest() == row[field+'_sha256'], uid
        assert ed['instruction_sha256'] == row['instruction_sha256'], uid
        assert ed.get('summary_zh') and ed.get('summary_en'), uid
        selected, track = classify(row, ed['summary_en'], nodes)
        nids = [n for n, _ in selected]
        title_match = re.search(r'^# (.+)', row['instruction'], re.M)
        title = title_match.group(1) if title_match and len(title_match.group(1)) < 130 else row['task_id'].replace('_',' ').replace('-',' ')
        repo, rev, path = row['upstream_repo'], row['upstream_commit'], row['upstream_path']
        url = row.get('dataset_url') or f'https://github.com/{repo}/tree/{rev}/{path}'
        source_url = row.get('dataset_url') or f'https://github.com/{repo}/blob/{rev}/{row["instruction_path"]}'
        tasks.append(dict(
            id=f'HT-{len(tasks)+1:04d}', task_uid=uid, task_id=row['task_id'], revision_id=rev[:12],
            title_en=title, title_zh=title, summary_en=ed['summary_en'], summary_zh=ed['summary_zh'],
            source_benchmark=row['source_benchmark'], source_benchmark_id=row['source_benchmark_id'],
            upstream_repo=repo, upstream_commit=rev, upstream_path=path,
            node_ids=nids, mapping_status='mapped' if nids else 'unmapped',
            discipline=('生命科学' if nids[0].startswith('LF-BIO-') else nodes[nids[0]]['dom']) if nids else '待映射',
            mapping_evidence=[dict(node_id=n, matched_text=s) for n,s in selected],
            mapping_relation='candidate_workflow_association' if nids else None,
            track=track, track_classification='candidate_text_review_required',
            ai_quadrant='pending' if track=='ai_track' else None,
            involves_model_training=track=='ai_track',
            package_status=row['package_status'], basic_validity='untested', workflow_stage='candidate', certification_decision=None,
            harbor_ready=row['package_status']=='harbor_ready',
            tags=['AI4Sci','AI Track' if track=='ai_track' else 'Science Track'],
            resource_hint=resources(row['config']),
            instruction_url=source_url, instruction_sha256=row['instruction_sha256'],
            link_verification=dict(method='HF pinned file HTTP GET' if row.get('dataset_url') else 'git clone + pinned ls-tree + blob read', checked_at=row['verified_at'],revision=rev),
            summary_method=ed['method'], summary_translation_engine=ed.get('translation_engine'),
            summary_review_status=ed.get('summary_review_status','translation_pending_domain_review'), url=url))
    assert len({t['task_uid'] for t in tasks}) == len(tasks)
    (DATA/'harbor_tasks.json').write_text(json.dumps(tasks,ensure_ascii=False,separators=(',',':'))+'\n')
    # Preserve all other offline bundle payloads.
    bundle_path=DATA/'fallback_bundle.js'
    if bundle_path.exists():
        raw=bundle_path.read_text(); bundle=json.loads(raw[raw.index('{'):].strip().removesuffix(';'))
        bundle['harbor_tasks']=tasks
        bundle_path.write_text('// Auto-generated offline fallback bundle for AtlasBench²\nwindow.__SCIMODEL_FALLBACK__ = '+json.dumps(bundle,ensure_ascii=False)+';\n')
    print(json.dumps(dict(tasks=len(tasks),sources=dict(Counter(t['source_benchmark_id'] for t in tasks)),tracks=dict(Counter(t['track'] for t in tasks)),covered_nodes=len({n for t in tasks for n in t['node_ids']}),unmapped=sum(not t['node_ids'] for t in tasks)),ensure_ascii=False))
    return tasks


def verify_links(tasks):
    """Verify pinned raw instructions. CSV/archives are fetched only once per URL."""
    urls=set(t['instruction_url'].replace('https://github.com/','https://raw.githubusercontent.com/').replace('/blob/','/') for t in tasks)
    def check(url):
        request = Request(url, headers={'Range':'bytes=0-0'} if url.endswith('.tar.gz') else {})
        with urlopen(request, timeout=90) as response:
            assert response.status in (200,206), url
        return url
    with ThreadPoolExecutor(max_workers=8) as pool:
        for _ in pool.map(check, sorted(urls)): pass
    print(f'[OK] {len(urls)} pinned public instruction URLs returned HTTP 200')


if __name__ == '__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--verify-links',action='store_true')
    args=parser.parse_args()
    tasks=build()
    if args.verify_links: verify_links(tasks)
