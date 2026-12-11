#!/usr/bin/env python3
"""Rebuild the AtlasBench² mounted scientific candidate catalogue (Option 1 — End-to-End Scientific Pool).

Offline (default): python3 scripts/build_harbor_tasks.py
Online audit of every pinned instruction: add --verify-links (network required).

Scope Policy (Option 1, aligned with AtlasBench² Proposal §1.1 & §2.2 + Astra/Sol Round 2 convergence):
- Admits end-to-end scientific model R&D (AI Track) and scientific research workflow
  (Science Track) tasks from 20 verified scientific Harbor / adapter sources (A-group).
- Excludes 7 static QA / figure-MCQ / formal-proof / leaky-SR / local-code sources
  (B-group: HB-08, HB-12, HB-17, HB-19, HB-28, HB-38, HB-40) from the active task pool
  while preserving them transparently in harbor_collection_registry.json.
- Uses an order-invariant weighted deliverable-first single-primary-node scorer:
    * Title + English summary combined: max +4 (counted once, cross-field deduplicated)
    * Allowlisted upstream path hint: +3 (counted once)
    * Deduplicated body text: +1 (counted once)
    * Deliverable / scoring-target specificity match: +2 (counted once)
    * Tie-breaking uses an explicit verified node-pair precedence table (0 flips when RULES reversed).
- Removes blanket BixBench fallback and TG-CHEM-08 catch-all mounting; unmappable or out-of-scope
  tasks (e.g., HT-0337 MS/MS retrieval, HT-0886 qNMR QC, BixBench pure-stats capsules) are excluded
  from the published star map and logged with reasons in data/harbor_excluded_tasks.json.
- Optional non-counting `secondary_nodes` are populated ONLY from a manual allowlist keyed by
  `(task_uid, revision_id)` with per-task evidence.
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

# B-group sources excluded from active end-to-end Atlas task pool (kept in registry audit trail)
B_GROUP_EXCLUDED = {
    'HB-08',  # COMPOSITE-STEM (STEM QA/reasoning, upstream_only)
    'HB-12',  # AutoformBench (Lean 4 statement formalization, upstream_only)
    'HB-17',  # LAB-Bench FigQA (figure MCQ)
    'HB-19',  # SciCode (sequential scientific algorithm subroutine coding)
    'HB-28',  # IneqMath (non-formal math inequality bounds with LLM judge)
    'HB-38',  # LLM-SRBench (240 repetitive SR tasks + upstream /data test leakage defect)
    'HB-40',  # GPQA Diamond (multiple-choice science QA)
}

# Explicit per-task exclusions converged in Astra Round 2 (offline provenance preserved)
EXPLICIT_EXCLUDED_TASKS = {
    'HB-36::mass-spectrometry-molecule-retrieval': (
        'MS/MS candidate structure retrieval (Hit@1 on MassSpecGym v1.5) has no dedicated analytical '
        'spectroscopy node in the 93-node Atlas; excluded from star-map mounting while preserving '
        'FrontierAI4S AI Track provenance offline.'
    ),
    'HB-30::task_094_qnmr_purity_qc': (
        'Quantitative 1H NMR purity & batch QC workflow has no dedicated analytical QC node in the '
        '93-node Atlas; excluded from star-map mounting.'
    ),
    'HB-06::ghs-hazard-summary': (
        'PubChem GHS acute-hazard regulatory triage has no matching scientific mechanism node in the '
        '93-node Atlas; excluded from star-map mounting.'
    ),
    'HB-06::ir-spectrum-match': (
        'Experimental IR spectrum compound matching has no dedicated analytical spectroscopy node in '
        'the 93-node Atlas; excluded from star-map mounting.'
    ),
    'HB-06::nist-janaf-query': (
        'NIST Chemistry WebBook thermochemical database lookup has no dedicated node in the 93-node '
        'Atlas; excluded from star-map mounting.'
    ),
    'HB-30::task_036_pfg_nmr_self_association': (
        'Experimental PFG-NMR diffusion self-association analysis has no dedicated analytical NMR '
        'node in the 93-node Atlas; excluded from star-map mounting.'
    ),
    'HB-30::task_044_asymmetric_reduction_characterization': (
        'Experimental NMR/chiral spectral structure elucidation has no dedicated analytical '
        'spectroscopy node in the 93-node Atlas; excluded from star-map mounting.'
    ),
    'HB-14::find-topk-similiar-chemicals': (
        'PDF chemical similarity lookup utility has no matching scientific problem node in the '
        '93-node Atlas; excluded from star-map mounting.'
    ),
    'HB-15::94': (
        'Single-molecule RDKit graph visualization script has no matching scientific problem node '
        'in the 93-node Atlas; excluded from star-map mounting.'
    ),
}

# Per-task closed-loop evidence and manual allowlisted secondary_nodes for HB-07 (ASB)
# Keyed by (task_uid, revision_id[:12]); secondary_nodes NEVER count toward node task totals.
ASB_TASK_SPECS = {
    'HB-07::nuclease-active-learning': dict(
        primary_evidence='4-round closed-loop droplet-sorting campaign (96 nuclease variants/round from 20,000 pool) where each round assay updates the variant-ranking model',
        secondary_nodes=[dict(node_id='LF-BIO-08', reason='Optimizes combinatorial enzyme mutational fitness landscape across 20,000 nuclease variants')],
    ),
    'HB-07::biosensor-active-learning': dict(
        primary_evidence='3-round closed-loop cell-free design campaign (10 protein variants/round) using prior lead/zinc measurements to guide next variant batch',
        secondary_nodes=[dict(node_id='LF-BIO-11', reason='Engineers lead-selective metal biosensor protein variants under zinc-interference constraints')],
    ),
    'HB-07::repressor-offstate-screen': dict(
        primary_evidence='4-round closed-loop screen (96 allosteric repressor designs/round) updating off-state classifier from measured assay classes',
        secondary_nodes=[dict(node_id='LF-BIO-08', reason='Explores multi-mutant allosteric repressor sequence-activity landscape')],
    ),
    'HB-07::suzuki-condition-screen': dict(
        primary_evidence='4-round closed-loop reaction-condition campaign (48 wells/round from 2,764 pool) selecting subsequent Suzuki-coupling wells from yield feedback',
        secondary_nodes=[dict(node_id='TG-CHEM-02', reason='Optimizes catalytic Suzuki organic synthesis reaction conditions and yield prediction')],
    ),
    'HB-07::propylene-active-learning': dict(
        primary_evidence='3-round closed-loop synthesis-and-testing campaign (20 dilute Cu-alloy catalysts/round) using measured propylene partial current density to steer next alloys',
        secondary_nodes=[dict(node_id='TG-CHEM-04', reason='Designs dilute copper-alloy electrocatalysts for CO2-to-propylene electrochemical conversion')],
    ),
    'HB-07::oer-composition-screen': dict(
        primary_evidence='4-round closed-loop electrocatalyst screening campaign (48 four-cation compositions/round) iterating on measured OER overpotential',
        secondary_nodes=[dict(node_id='TG-CHEM-01A', reason='Screens four-cation OER electrocatalyst compositions by catalytic overpotential')],
    ),
    'HB-07::coercivity-peak-search': dict(
        primary_evidence='4-round closed-loop magnetic composition-spread search (16 Co-Fe-Ni films/round) using measured coercivity_mt to locate peaks and rank held-out compositions',
        secondary_nodes=[dict(node_id='TG-CHEM-01B', reason='Searches Co-Fe-Ni solid-state thin-film alloy compositions for peak magnetic coercivity')],
    ),
}

# Pre-compiled high-precision mapping rules grounded in the 93 Atlas nodes.
# NOTE: Classification is strictly ORDER-INVARIANT (verified by reversed-RULES test).
RAW_RULES = [
    # --- Life Sciences ---
    ('LF-BIO-48B', r"\b(?:alzheimer(?:'s)?)\b.{0,80}\b(?:early|diagnos|preclinical|asymptomatic)\b"),
    ('LF-BIO-48A', r"\b(?:alzheimer|parkinson|neurodegenerat\w*|dementia|brain mri|hippocampal atrophy)\b"),
    ('LF-BIO-48C', r"\b(?:glymphatic)\b"),
    ('LF-BIO-46',  r"\b(?:hippocamp\w*|working memory|long[- ]term memory|memory consolidation)\b"),
    ('LF-BIO-42',  r"\b(?:spike train|neural decoding|brain[- ]computer|hodgkin[- ]huxley|fitzhugh[- ]nagumo|electrophysiolog\w*|voltage clamp|extracellular potential|silicon probe|\beeg\b|\berp\b|action potential)\b"),
    ('LF-BIO-43',  r"\b(?:synaptic plasticity|neural plasticity|learning dynamics|foraging.*cognitive|executive function|cognitive model|mdd[- ]executive)\b"),
    ('LF-BIO-44',  r"\b(?:brain model|neural circuit|connectom\w*|mri harmonization|qsm reconstruction|quantitative susceptibility)\b"),
    ('LF-BIO-40',  r"\b(?:tuberculosis|antibiotic resistance|antimicrobial resistance|vaccin\w*|infectious|pathogen|\bseirs\b|covid[- ]?19|sars[- ]cov|bcg vaccinat\w*|bcg vaccine|blood[- ]?culture|gram[- ]?stain|epidemic|viral|antimicrobial|multidrug[- ]resistant|mdr strain)\b"),
    ('LF-BIO-39',  r"\b(?:microbiom\w*|microbiota|metagenom\w*|microbial community|gut flora|16s rrna)\b"),
    ('LF-BIO-41',  r"\b(?:senescen\w*|aging|ageing|longevity|reproductive aging|lifespan)\b"),
    ('LF-BIO-38',  r"\b(?:cancer|tumou?r\w*|oncolog\w*|carcinoma|melanoma|leukemia|lymphoma|endometri?oid|figo_stage|checkpoint inhibitor|immun(?:e|ology|otherapy|omodulat\w*|ogenic\w*|e[- ]checkpoint|e[- ]microenvironment|ity)|t[- ]cell|contains_tumor|pathology_tumor_(?:area|slide)_selection|slide_\d+\.svs|eno1.*(?:tumor|normal))\b"),
    ('LF-BIO-09',  r"\b(?:pathogenicity|pathogenic variant|clinvar|missense variant.{0,45}(?:pathogen\w*|benign|clinvar|predict\w*|classif\w*)|haplotype.*risk|polygenic|\bprs\b|chip variants?.*(?:benign|pathogenic)|classified as benign)\b"),
    ('LF-BIO-08',  r"\b(?:deep mutational|mutational fitness|mutation fitness|variant effect|protein fitness|nuclease.*variant|single[- ]mutant|\bdms\b|betalactam)\b"),
    ('LF-BIO-11',  r"\b(?:protein design|design\w* (?:new |novel )?proteins|binder design|inverse protein folding|protein sequence design|de novo protein|amino acid sequence that would fold)\b"),
    ('LF-BIO-06',  r"\b(?:molecular docking|redocking|docked ligand|virtual[- ]screening|protein[- ]ligand|ligand[- ]binding|ligand[- ]bound.*template|drug[- ]target|receptor[- ]ligand|isothermal titration calorimetry.{0,50}ligand|ligand[-–]receptor.{0,50}calorimetry|mmgbsa|cryptic pocket|binding pocket|pharmacophore|streptavidin.*biotin|a2a receptor|kras g12c|inhibitor.*co[- ]crystal|protein.*binding affinity|ligand affinity|small[- ]molecule.*(?:protein|receptor|kinase|inhibitor)|ic50|drug interaction|affinity benchmark|admet[- ]lead|ecfp[- ]analog|clintox|ames dataset|drug[- ]induced liver|hiv dataset.*drugs)\b"),
    ('LF-BIO-05',  r"\b(?:rna structure|rna folding|nucleic[- ]acid structure|g[- ]quadruplex|secondary structure.*rna)\b"),
    ('LF-BIO-07',  r"\b(?:protein dynamics|conformational ensemble|protein folding dynamics|md stability|ligand[- ]md|alanine dipeptide.*md|deca[- ]alanine|trp[- ]cage|tremd|opes.*metad|jarzynski.*ala|gromacs)\b"),
    ('LF-BIO-01A', r"\b(?:protein structure|3d protein structure|(?:protein|peptide|complex|antibody|multimer|macromolecul\w*) structure prediction|protein[- ]protein interaction|mmcif|pdb (?:entry )?[0-9a-z]{4}|cryo[- ]em|cryo[- ]electron|tomogram|alphafold)\b"),
    ('LF-BIO-10A', r"\b(?:protein function|protein essentiality|protein sequence modeling|peer protein|gene ontology|go enrichment|enrichgo|go_biological_process|acetylproteomics|phosphoproteom\w*|protein expression|de novo peptide sequencing)\b"),
    ('LF-BIO-20A', r"\b(?:drug perturbation|perturbation response|drug[- ]response prediction|clinical drug response|perturb[- ]seq|compound perturbation|dose[- ]response)\b"),
    ('LF-BIO-17B', r"\b(?:ligand[- ]receptor|cell[- ]cell communication|intercellular signaling)\b"),
    ('LF-BIO-17A', r"\b(?:tissue mechanics|mechanotransduction|cell mechanics)\b"),
    ('LF-BIO-16',  r"\b(?:spatial transcriptom\w*|spatial omics|spatial multi[- ]omics|tissue architecture|tissue cellular neighborhood|spatial domain|multiplexed (?:protein )?imag\w*|dapi[- ]he|histopatholog\w*|h&e histology|ki67.*hscore|spatially resolved)\b"),
    ('LF-BIO-14',  r"\b(?:cell fate|cell[- ]lineage|lineage tracing|(?:cell(?:ular)?|stem[- ]cell|lineage|hematopoietic|neuronal|t[- ]cell|epidermal|embryonic)\s+differentiation|differentiation\s+(?:trajectory|fate|lineage)|rna velocity|embryonic development)\b"),
    ('LF-BIO-13',  r"\b(?:cell[- ]type annotat\w*|cell[- ]type classif\w*|cell[- ]type identif\w*|cross[- ]study label transfer|blind annotation|single[- ]cell cluster\w*|cell counting|segment.*nucle(?:us|i)|instance segmentation.*microscop|microscopy instance segmentation|tunel|bbbc002|cilia.*segment|fluorescence.*nucle)\b"),
    ('LF-BIO-19',  r"\b(?:rna[- ]?seq|transcriptom\w*|single[- ]cell (?:rna|atlas|multi[- ]omics|gene expression|transcriptome)|multi[- ]omics|gene expression|differential(?:ly)? express\w*|\bdegs?\b|\bdges?\b|deseq2|ambient rna|chip[- ]?seq|atac[- ]?seq|epigenet\w*|methylat\w*|bulk rna|scrna|mirna|kegg.*enrichment|reactome.*enrichment|gseapy|wikipathways|expression and essentiality)\b"),
    ('LF-BIO-24',  r"\b(?:crop|plant breeding|(?:crop|plant|agricultural|rhizosphere).{0,25}soil|soil (?:microbiome|fertility|salinity|crop|plant)|photosynthesis|drought tolerance|plant distribution|plant species|plant.*response to light|hires.*plant)\b"),
    ('LF-BIO-25',  r"\b(?:genom\w*|crispr|genetic variant|exome variant|promoter|dna sequence|genome assembly|gwas|ancestry.*lipid|dna storage|\bsnp\b|sequencing.*qc|nanopore|ont[- ]tn|trimmomatic|bwa[- ]mem|gatk|haplotypecaller|ts/tv)\b"),
    ('LF-BIO-31',  r"\b(?:metabolic flux|metabolic network|embryonic nutrition|metabolom\w*)\b"),
    ('LF-BIO-32',  r"\b(?:population growth|lotka[- ]volterra|gene regulatory network|biological network|predator[- ]prey|(?:species|population|microbial|ecological|competitor|predator).{0,35}coexist\w*|coexist\w*.{0,35}(?:species|population|ecosystem))\b"),
    ('LF-BIO-36',  r"\b(?:pediatric|childhood disease|disease[- ]associated variant|genetic disease|disease progression|cardiovascular|survival model|\behr\b|electronic health|\bsdoh\b|clinical[- ]metadata|clinical lab|clinical decision|radiolog\w*|chest ct|thoracic ct|pulmonary nodule|chest x[- ]?ray|ankle mri|clinical.*finding|healthcare worker|patient.*outcome|heat[- ]mortality|statin)\b"),
    # --- Chemistry & Materials ---
    ('TG-CHEM-03', r"\b(?:battery(?!\s+scheduling)|batteries|electrolyte|cathode|anode|lithium|ion migration|electrochem\w*|intercalation|supercapacitor|fuel cell)\b"),
    ('TG-CHEM-04', r"\b(?:carbon capture|co2 capture|co2 conversion|carbon sequestration|direct air capture|mof[- ]dac)\b"),
    ('TG-CHEM-07', r"\b(?:polymer|plastic|recycling)\b"),
    ('TG-CHEM-01A',r"\b(?:cataly\w*|adsorption|zeolite[- ]molecule|molecule.*zeolite|interatomic potential|\bmlip\b|\bmace\b|matgl|m3gnet|tensornet|surface reaction|surface energy|bond dissociation|combustion|cantera|reaction kinetics|robertson.*kinetics|brusselator|autocatalytic|lammps|electronic structure|self[- ]consistent.*dft|siesta.*dft|gpaw.*dft|quantum chemistry|\borca\b|\bpyscf\b|\bxtb\b|nevpt2|b3lyp|qm/?mm|\baimd\b|ab initio molecular dynamics|potential energy surface|transition state|nudged elastic band|\bcineb\b|\boniom\b|claisen|hydration free energy|thermodynamic integration|umbrella.*wham|gaff force field|substituent effects|kinetic isotope effect|active space|multireference|ecd.*nmr|ir.*uv[- ]?vis|caffeine.*1h.*nmr|molecular dynamics.*ethanol)\b"),
    ('TG-CHEM-01B',r"\b(?:inorganic crystal\w*|crystal(?:line|lography| lattice| stability| phonon| generation)|phonon\w*|materials stability|matbench|solid[- ]state|thermal conductivity|formation energ\w*|materials discovery|convex hull|\bxrd\b|x[- ]ray diffraction|diffraction|(?:crystal|atomic|cubic|fcc|bcc|hcp|bravais|metal)\s+lattice|lattice (?:constant|parameter|thermal|mismatch|distortion|energy)|alloy|nanoparticle|graphene|2d material|raman|exafs|wulff|stacking disorder|silica.*melt|nanoindentation|crack tip.*silicon|si[- ]fracture|diffusion.*material|wyckoff|polymorph|equation of state|eos fit)\b"),
    ('TG-CHEM-02', r"\b(?:retrosynthesis|chemical synthesis|organic reaction product|reaction prediction|molecular design|molecular linker design|materials design|inverse design|precursor|synthesis.*recommendation|synthetic feasibility|scscore|molecular property prediction|molecular pretraining|molecular encoder|rdkit_ic_constraints|pains.*filter|tdc admet)\b"),
    ('TG-CHEM-06', r"\b(?:atomic force microscop\w*|thin film|nanofabrication|atomic layer deposition|\bald\b|chemical vapou?r deposition|\bcvd\b.{0,30}(?:crystal|film|growth|monolayer|oxide|wafer|graphene)|microelectronic|lithography|photomask|\bdrie\b|semiconductor|wafer|antisolvent crystallization|crystallization.*(?:nucleation|growth|agglomeration))\b"),
    ('TG-CHEM-08', r"\b(?:chembench|chemical knowledge benchmark|chemistry reasoning benchmark)\b"),
    # --- Earth & Climate ---
    ('TG-EARTH-01',r"\b(?:weather(?!\s+stations used for fire)|radar|precipitation|rainfall|tropospher\w*|atmosphere model|hurricane|typhoon|wind forecast|dust source|lorenz[- ]?96|(?:thunder|rain|snow|tropical|winter|wind|hail|dust|severe|extreme|convective)\s+storm|storm\s+(?:surge|track|damage|event|forecast)|cyclone|enso|monsoon|iod mode|air temperature)\b"),
    ('TG-EARTH-02',r"\b(?:climate|ocean|sea surface temperature|empirical orthogonal function.{0,40}(?:sea surface|pacific)|\boggm\b|multipleflowlinemassbalance|mass[- ]balance.{0,30}flowline|seawater carbonate|tidal|internal[- ]tide|glacier|supraglacial|sea[- ]ice|ice[- ]off|freeze[- ]up|global warming|lake model|lake.*warming|hydrolog\w*|river[- ]cutoff|watershed|flooding|snowpack|permafrost|aquifer|hbv.*(?:calibration|hydrological)|icesat)\b"),
    ('TG-EARTH-03',r"\b(?:seismic|earthquake|tectonic|mantle|geophysical|land subsidence|crustal|volcan(?:o|oes|ic|ism)(?!\s+plot)|lithospher\w*)\b"),
    ('TG-EARTH-04',r"\b(?:pollut\w*|contaminant|contaminated site|water quality|air quality|bacterial exceedance|beach.*water|swimming standards|aerosol|pm2\.5|ozone|nitrate|heavy metal)\b"),
    ('TG-EARTH-05',r"\b(?:ecolog\w*|wildlife|species richness|biodiversity|land[- ]cover|geospatial|land[- ]use|remote sensing|forest disturbance|landsat|habitat|home range|species distribution|deforestation|vegetation|wildfire|burn scars?|nifc|acres burned|suppression cost.*fire|animal[- ]reid|animal re[- ]identification|elk movement)\b"),
    # --- Energy & Engineering ---
    ('TG-ENG-01A', r"\b(?:tokamak|fusion plasma|plasma confinement|\biter\b|stellarator|laser[- ]plasma|pic[- ]diagnostic|magnetic[- ]reconnection)\b"),
    ('TG-ENG-02',  r"\b(?:power grid|electricity|renewable energy|energy system|solar cell|wind turbine|hydrogen production|battery scheduling|battery charging.*discharging|energy routing)\b"),
    ('TG-ENG-03',  r"\b(?:railway|rail transport|traffic network|traffic flow|traffic[- ]flux|urban mobility|inter[- ]city mobility|rocket landing)\b"),
    # --- Physics & Astronomy ---
    ('TG-PHYS-01', r"\b(?:neutrino|leptogenesis)\b"),
    ('TG-PHYS-02', r"\b(?:higgs|electroweak|w[- ]boson)\b"),
    ('TG-PHYS-03', r"\b(?:dark matter|beyond[- ]the[- ]standard[- ]model|particle physics.*fastsim)\b"),
    ('TG-PHYS-04', r"\b(?:cosmolog\w*|dark energy|hubble|cosmic microwave|\bcmb\b|redshift|galax(?:y|ies)|supernov\w*|quasar|\bagn\b|halo mass|3x2pt|weak lensing|jwst|sdss|reionization|interstellar|astrophys\w*)\b"),
    ('TG-PHYS-05A',r"\b(?:qcd|quark|gluon|proton spin|hadron)\b"),
    ('TG-PHYS-05B',r"\b(?:nuclear reaction|neutron star|nucleosynthesis|nuclear.*decay|fission)\b"),
    ('TG-PHYS-06', r"\b(?:black hole|gravitational|general relativity|pulsar|binary.*merger|\bligo\b|accretion disk|n[- ]body.*gravitational)\b"),
    ('TG-PHYS-07A',r"\b(?:saturn|jupiter|mars|protoplanetary|planetary orbit|solar system|asteroid|neo orbit|keplerian|celestial)\b"),
    ('TG-PHYS-07B',r"\b(?:solar dynamo|solar flare|space weather|noaa swpc|solar activity|solar coronal|coronal mass ejection|heliospher\w*|sunspot|ap forecast|kp_?index|dst_?index|f10\.7|omni2|nrlmsise|swarm[- ]?[ab]|swarm alpha|starlink.*semi[- ]major|atmospheric drag|thermospher\w*|geomagnetic)\b"),
    ('TG-PHYS-08', r"\b(?:exoplanet|habitability|biosignature|transit[- ]vetting|radial velocity|\btess\b|astrometry|variable star)\b"),
    ('TG-PHYS-09A',r"\b(?:turbulen\w*|non[- ]equilibrium|burgers|navier[- ]stokes|rayleigh[- ]b[eé]nard|convection|anomalous diffusion|single[- ]particle diffusion|flow[- ]control)\b"),
    ('TG-PHYS-10', r"\b(?:quantum circuit|qubit|quantum algorithm|qiskit|many[- ]body|superconduct\w*|hamiltonian|quantum state|surface[- ]code|sycamore|ising|heisenberg|spin[- ]glass|quantum error|condensed matter|quantum recovery)\b"),
    ('TG-PHYS-09B',r"\b(?:pde|partial differential|advection|poisson equation|poisson problem|heat equation|finite element|fluid dynamics|fluidity|openfoam|lid[- ]driven cavity|photonic|nanobeam|waveguide|grating coupler|electromagnetic|maxwell|microwave tomography|guided[- ]wave|elastomer|constitutive|aircraft wing|aerodynamic|van der pol|stiff ode)\b"),
    # --- Mathematics ---
    ('TG-MATH-06', r"\b(?:lean\s*4|leanprover|mathlib|formal proof|formalization|onsager[- ]ising[- ]lean)\b"),
    ('TG-MATH-05B',r"\b(?:turan|combinatori\w*|number theory|free probability|finite free|stam inequality|regularized game|graph.*maxcut|combinatorial optimization)\b"),
    # --- Information & Computing ---
    ('TG-CS-04',   r"\b(?:inverse problem|bayesian inference|parameter inference|parameter estimation|equation discovery|infer.*equation|uncertainty quantification|identifiability|data assimilation|sparse[- ]network|sensor.*calibration|clock offset|tomography|symbolic regression|koopman|ode[- ]law|system[- ]identification|dynamical system)\b"),
    ('TG-CS-05',   r"\b(?:asb (?:campaign|run|deliver)|autonomous.*experiment|closed[- ]loop.*experiment)\b"),
    ('TG-CS-06',   r"\b(?:microarch\w*|ipc surrogate|cpu design|low[- ]power.*comput)\b"),
    ('TG-CS-07',   r"\b(?:kuka|manipulator|\burdf\b|robot.*kinematic|planar[- ]obstacle[- ]pushing|tamp[- ]skill|friction[- ]pinch)\b"),
]

# Deliverable / scoring-target specificity patterns (+2 ONLY when the task's explicit
# deliverable/objective hits a concrete subtask — protects disease prediction targets
# like HT-0771 and HB-10 tumor slide selection while routing method/output tasks accurately).
DELIVERABLE_RULES = [
    ('LF-BIO-38',  r"\b(?:predict(?:ing)? the cancer gene status|cancer gene identification|set `contains_tumor` to `true`|pathology_tumor_(?:area|slide)_selection|tumor[- ]infiltrat\w*|tumor[- ]immune[- ]interface|metastatic migration history|clone tree site labeling|serous tumor|figo_stage|endometri?oid)\b"),
    ('LF-BIO-06',  r"\b(?:cryptic pocket|protein[- ]ligand|molecular docking|streptavidin.*biotin|a2a receptor|kras g12c.*inhibitor|admet[- ]lead|ecfp[- ]analog|clintox|ames dataset|hiv dataset.*drugs|drug[- ]induced liver)\b"),
    ('LF-BIO-11',  r"\b(?:inverse protein folding|protein sequence design|de novo protein design|binder design)\b"),
    ('LF-BIO-13',  r"\b(?:cell[- ]type annotat\w*|cross[- ]study label transfer|blind annotation|microscopy instance segmentation|spatial[- ]cell[- ]annotation|tunel.*dapi)\b"),
    ('LF-BIO-16',  r"\b(?:spatial domain identification|spatial multi[- ]omics domain|spatial omics prediction|tissue cellular neighborhood|dapi[- ]he[- ]alignment|multiplexed protein image decompression)\b"),
    ('LF-BIO-19',  r"\b(?:transcriptome[- ]to[- ]proteome|single[- ]cell atlas mapping|differential expression analysis|rnaseq_differential_expression)\b"),
    ('LF-BIO-20A', r"\b(?:clinical drug response prediction|drug[- ]response prediction|perturbation response)\b"),
    ('LF-BIO-25',  r"\b(?:single[- ]cell genomic profile prediction|ont[- ]tn[- ]qc|gatk haplotypecaller|bwa[- ]mem|trimmomatic)\b"),
    ('LF-BIO-10A', r"\b(?:protein essentiality prediction|de novo peptide sequencing|gene ontology.*enrichment|protein[- ]expression[- ]analysis)\b"),
    ('LF-BIO-09',  r"\b(?:classified as benign|pathogenicity prediction|clinvar)\b"),
    ('TG-CHEM-01A',r"\b(?:transition state structure generation|electronic structure energy computation|zeolite[- ]molecule binding affinity|siesta.*dft|nevpt2|b3lyp|qm/?mm|aimd|neb_cineb|oniom|claisen|hydration free energy|ethanol_md)\b"),
    ('TG-CHEM-01B',r"\b(?:xrd[- ]multiphase[- ]qpa|phase composition.*x[- ]ray diffraction)\b"),
    ('TG-CHEM-02', r"\b(?:organic reaction product prediction|molecular linker design|molecular property prediction|molecular[- ]pretraining[- ]transfer|synthetic feasibility|scscore)\b"),
    ('TG-CHEM-06', r"\b(?:antisolvent_crystallization)\b"),
    ('TG-EARTH-02',r"\b(?:hbv.*(?:calibration|hydrological)|calibrate.*hydrological)\b"),
    ('TG-EARTH-05',r"\b(?:wildfire|acres burned|nifc|suppression cost.*fire)\b"),
    ('TG-ENG-02',  r"\b(?:battery[- ]scheduling|optimize battery charging)\b"),
    ('TG-PHYS-07B',r"\b(?:noaa swpc|swarm[- ]?[ab]|swarm alpha|omni2|nrlmsise|solar activity cycle|starlink.*semi[- ]major|atmospheric drag)\b"),
    ('TG-PHYS-08', r"\b(?:tess[- ]transit[- ]vetting|transit[- ]vetting program)\b"),
    ('TG-CS-05',   r"\b(?:asb (?:campaign|run|deliver))\b"),
]

RULES = [(nid, re.compile(pat, re.I)) for nid, pat in RAW_RULES]
DELIV_RULES = [(nid, re.compile(pat, re.I)) for nid, pat in DELIVERABLE_RULES]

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

# Explicit verified node-pair tie-breaking precedence: (winner, loser)
# Used ONLY when two candidate nodes receive the exact same total score.
VERIFIED_PAIR_PRECEDENCE = {
    # Specific bio deliverable nodes beat generic disease/omics mentions on tie
    ('LF-BIO-01A', 'LF-BIO-38'), ('LF-BIO-06', 'LF-BIO-38'), ('LF-BIO-08', 'LF-BIO-38'),
    ('LF-BIO-10A', 'LF-BIO-38'), ('LF-BIO-11', 'LF-BIO-38'), ('LF-BIO-13', 'LF-BIO-38'),
    ('LF-BIO-16',  'LF-BIO-38'), ('LF-BIO-19', 'LF-BIO-38'), ('LF-BIO-20A','LF-BIO-38'),
    ('LF-BIO-38',  'LF-BIO-25'), ('LF-BIO-38', 'LF-BIO-40'),
    ('LF-BIO-48B', 'LF-BIO-48A'), ('LF-BIO-48C', 'LF-BIO-48A'),
    ('LF-BIO-48A', 'LF-BIO-25'), ('LF-BIO-48A', 'LF-BIO-01A'), ('LF-BIO-48A', 'LF-BIO-19'),
    ('LF-BIO-06',  'LF-BIO-01A'), ('LF-BIO-07',  'LF-BIO-01A'), ('LF-BIO-11', 'LF-BIO-01A'),
    ('LF-BIO-08',  'LF-BIO-01A'), ('LF-BIO-10A', 'LF-BIO-01A'), ('LF-BIO-01A','LF-BIO-40'),
    ('LF-BIO-06',  'LF-BIO-40'),  ('LF-BIO-05',  'LF-BIO-25'),  ('LF-BIO-05', 'TG-CHEM-01A'),
    ('LF-BIO-08',  'LF-BIO-25'),  ('LF-BIO-09',  'LF-BIO-25'),  ('LF-BIO-09', 'LF-BIO-08'),
    ('LF-BIO-10A', 'LF-BIO-19'),  ('LF-BIO-13',  'LF-BIO-10A'),
    ('LF-BIO-13',  'LF-BIO-19'),  ('LF-BIO-16',  'LF-BIO-19'),  ('LF-BIO-20A','LF-BIO-19'),
    ('LF-BIO-17B', 'LF-BIO-19'),  ('LF-BIO-14',  'LF-BIO-19'),  ('LF-BIO-39', 'LF-BIO-25'),
    ('LF-BIO-40',  'LF-BIO-25'),  ('LF-BIO-19',  'LF-BIO-25'),  ('LF-BIO-19', 'LF-BIO-08'),
    ('LF-BIO-38',  'LF-BIO-36'),  ('LF-BIO-36',  'LF-BIO-19'),  ('LF-BIO-36', 'LF-BIO-25'),
    ('LF-BIO-40',  'LF-BIO-36'),  ('LF-BIO-48A', 'LF-BIO-36'),  ('LF-BIO-48B','LF-BIO-36'),
    ('LF-BIO-09',  'LF-BIO-36'),  ('LF-BIO-16',  'LF-BIO-13'),  ('LF-BIO-39', 'LF-BIO-31'),
    # Chemistry specificity over benchmark catch-all
    ('TG-CHEM-01A','TG-CHEM-08'), ('TG-CHEM-01B','TG-CHEM-08'), ('TG-CHEM-02','TG-CHEM-08'),
    ('TG-CHEM-03', 'TG-CHEM-08'), ('TG-CHEM-04', 'TG-CHEM-08'), ('TG-CHEM-06','TG-CHEM-08'),
    ('TG-CHEM-07', 'TG-CHEM-08'), ('LF-BIO-06',  'TG-CHEM-08'),
    ('TG-CHEM-01A','TG-CHEM-01B'),('TG-CHEM-01A','TG-CHEM-02'), ('TG-CHEM-03','TG-CHEM-01A'),
    ('TG-CHEM-03', 'TG-CHEM-01B'),('TG-CHEM-02', 'TG-CHEM-03'), ('TG-CHEM-04','TG-CHEM-01A'),
    ('TG-CHEM-06', 'TG-CHEM-01A'),('TG-CHEM-06', 'TG-CHEM-01B'),('TG-CHEM-07','TG-CHEM-01B'),
    ('LF-BIO-06',  'TG-CHEM-02'), ('LF-BIO-07',  'TG-CHEM-01A'),('LF-BIO-11', 'TG-CHEM-01A'),
    # Cross-discipline verified precedences
    ('TG-ENG-02',  'TG-CHEM-03'),
    ('TG-ENG-03',  'TG-CS-04'),
    ('TG-EARTH-02','LF-BIO-24'),
    ('TG-EARTH-02','TG-CHEM-01A'),
    ('TG-EARTH-02','TG-EARTH-03'),
    ('TG-EARTH-02','TG-EARTH-05'),
    ('TG-EARTH-05','TG-EARTH-01'),
    ('TG-EARTH-04','TG-EARTH-05'),
    ('TG-EARTH-01','TG-CS-04'),
    ('TG-CHEM-01B','TG-CS-04'),
    ('TG-CHEM-06', 'TG-CS-04'),
    ('TG-CHEM-07', 'TG-PHYS-09B'),
    ('TG-CHEM-07', 'TG-EARTH-02'),
    ('TG-PHYS-03', 'TG-PHYS-05A'),
    ('TG-PHYS-04', 'TG-CS-04'),
    ('TG-PHYS-05B','TG-PHYS-06'),
    ('TG-PHYS-07B','TG-EARTH-01'),
    ('TG-PHYS-07B','TG-EARTH-03'),
    ('TG-PHYS-08', 'LF-BIO-32'),
    ('TG-PHYS-08', 'TG-PHYS-04'),
    ('TG-PHYS-06', 'TG-PHYS-04'),
    ('TG-PHYS-07A','TG-PHYS-04'),
    ('TG-PHYS-07A','TG-PHYS-06'),
    ('TG-PHYS-09A','TG-PHYS-09B'),
    ('TG-PHYS-09B','TG-CS-04'),
    ('TG-PHYS-09B','TG-CHEM-01A'),
    ('TG-PHYS-09B','TG-CHEM-01B'),
    ('TG-PHYS-09B','LF-BIO-19'),
    ('TG-PHYS-09B','LF-BIO-24'),
    ('TG-PHYS-10', 'TG-PHYS-09B'),
    ('TG-PHYS-10', 'TG-CHEM-01B'),
    ('TG-CHEM-01B','LF-BIO-32'),
    ('TG-CHEM-01A','LF-BIO-01A'),
    ('TG-CHEM-01A','LF-BIO-06'),
    ('TG-MATH-06', 'TG-PHYS-10'),
    ('TG-MATH-06', 'TG-MATH-05B'),
    ('TG-CS-05',   'LF-BIO-08'),  ('TG-CS-05', 'LF-BIO-11'), ('TG-CS-05', 'TG-CHEM-02'),
    ('TG-CS-05',   'TG-CHEM-04'), ('TG-CS-05', 'TG-CHEM-01A'),('TG-CS-05','TG-CHEM-01B'),
}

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
    # Strip KramaBench STORM-AI dataset folder name so it never mimics tropospheric weather storms
    if row['source_benchmark_id'] == 'HB-41':
        text = re.sub(r'STORM-AI(?:/[^\s`*]*)?', 'SPACE_WEATHER_DATA', text)
    return text


def deduplicate_body(body, title_and_summary):
    """Remove text copied verbatim from title/summary so cross-field copies are not double-counted."""
    seen = {
        line.strip().lower()
        for line in title_and_summary.splitlines()
        if len(line.strip()) >= 25
    }
    kept = []
    for line in body.splitlines():
        low = line.strip().lower()
        if low and low in seen:
            continue
        if len(low) >= 40 and low in title_and_summary.lower():
            continue
        kept.append(line)
    return '\n'.join(kept)


# Source-level domain scopes to prevent cross-discipline homonym collisions
SOURCE_ALLOWED_PREFIXES = {
    'HB-22': ('TG-PHYS-', 'TG-CS-04'),       # ReplicationBench: 100% astrophysics
    'HB-04': ('LF-BIO-',),                   # DrugDiscoveryBench: 100% drug discovery / biomed
    'HB-10': ('LF-BIO-',),                   # HealthAgentBench: 100% clinical / biomed
    'HB-16': ('LF-BIO-',),                   # BixBench: 100% bioinformatics
    'HB-21': ('TG-PHYS-10',),                # QCircuitBench: 100% quantum computing
    'HB-20': ('TG-PHYS-09',),                # CodePDE: 100% PDE solvers
    'HB-06': ('TG-CHEM-', 'LF-BIO-06'),      # AtomisticSkillsBenchmark: atomistic chem/mat + drug discovery
}


def pick_best_candidate(scores):
    """Order-invariant candidate selector using explicit verified pairwise precedence on ties."""
    if not scores:
        return None
    max_score = max(v['score'] for v in scores.values())
    tied = sorted(nid for nid, v in scores.items() if v['score'] == max_score)
    if len(tied) == 1:
        return tied[0]
    # Apply verified pairwise precedence (tournament among tied nodes)
    wins = {nid: 0 for nid in tied}
    for a in tied:
        for b in tied:
            if a != b and (a, b) in VERIFIED_PAIR_PRECEDENCE:
                wins[a] += 1
    best_wins = max(wins.values())
    top = sorted(nid for nid, w in wins.items() if w == best_wins)
    return top[0]


def classify(row, synopsis, nodes, rules_override=None):
    sid = row['source_benchmark_id']
    uid = sid + '::' + row['task_id']
    rev12 = row['upstream_commit'][:12]

    # Explicit per-task exclusions converged in Astra Round 2
    if uid in EXPLICIT_EXCLUDED_TASKS:
        ai = sid in {'HB-36', 'HB-37'} or bool(AI_TRACK_RE.search(synopsis))
        return [], [], 'ai_track' if ai else 'science_track', EXPLICIT_EXCLUDED_TASKS[uid]

    # Special verified handling for HB-07 (Autonomous Science Bench — closed-loop DBTL campaigns)
    if sid == 'HB-07' and uid in ASB_TASK_SPECS:
        spec = ASB_TASK_SPECS[uid]
        ai = bool(AI_TRACK_RE.search(synopsis))
        return (
            [('TG-CS-05', spec['primary_evidence'])],
            spec['secondary_nodes'],
            'ai_track' if ai else 'science_track',
            None,
        )

    title_match = re.search(r'^# (.+)', row['instruction'], re.M)
    heading = title_match.group(1).strip() if title_match and len(title_match.group(1).strip()) < 140 else ''
    title_text = row['task_id'].replace('_', ' ').replace('-', ' ') + '\n' + heading
    clean_synopsis = re.sub(r'STORM-AI(?:/[^\s`*]*)?', 'SPACE_WEATHER_DATA', synopsis) if sid == 'HB-41' else synopsis
    ts_text = title_text + '\n' + clean_synopsis
    deliverable_zone = title_text + '\n' + clean_synopsis[:450]
    raw_body = scientific_text(row)[:7000]
    body_text = deduplicate_body(raw_body, ts_text)
    low_path = ((row.get('upstream_path') or '') + ' ' + row['task_id']).lower()

    allowed = SOURCE_ALLOWED_PREFIXES.get(sid)
    active_rules = rules_override if rules_override is not None else RULES

    # Accumulate weighted evidence per node (each category counted at most ONCE)
    #   title + summary: +4 | allowlisted path: +3 | unique body: +1 | deliverable target: +2
    scores = {}

    def ensure(nid):
        if nid not in scores:
            scores[nid] = dict(score=0, evidence=[], cats=set())
        return scores[nid]

    for nid, cre in active_rules:
        if nid not in nodes:
            continue
        if allowed and not any(nid.startswith(p) for p in allowed):
            continue
        m_ts = cre.search(ts_text)
        if m_ts:
            ent = ensure(nid)
            if 'ts' not in ent['cats']:
                ent['cats'].add('ts')
                ent['score'] += 4
                ent['evidence'].append(f"title/summary:{m_ts.group(0)}")
        else:
            m_body = cre.search(body_text)
            if m_body:
                ent = ensure(nid)
                if 'body' not in ent['cats']:
                    ent['cats'].add('body')
                    ent['score'] += 1
                    ent['evidence'].append(f"body:{m_body.group(0)}")

    # Allowlisted path hints (+3, counted once)
    for pref, nid, why in PATH_HINTS:
        if pref in low_path and nid in nodes:
            if allowed and not any(nid.startswith(p) for p in allowed):
                continue
            ent = ensure(nid)
            if 'path' not in ent['cats']:
                ent['cats'].add('path')
                ent['score'] += 3
                ent['evidence'].append(why)

    # Deliverable / scoring-target specificity (+2, counted once)
    for nid, cre in DELIV_RULES:
        if nid not in nodes:
            continue
        if allowed and not any(nid.startswith(p) for p in allowed):
            continue
        m_deliv = cre.search(deliverable_zone)
        if m_deliv:
            ent = ensure(nid)
            if 'deliv' not in ent['cats']:
                ent['cats'].add('deliv')
                ent['score'] += 2
                ent['evidence'].append(f"deliverable:{m_deliv.group(0)}")

    # Verified single-domain fallbacks ONLY where source is 100% homogeneous
    # (NOTE: HB-16 BixBench blanket fallback intentionally REMOVED per Astra Round 2!)
    if not scores and sid == 'HB-22':
        scores['TG-PHYS-04'] = dict(score=1, evidence=['ReplicationBench astrophysics paper reproduction'], cats={'src'})
    elif not scores and sid == 'HB-10':
        scores['LF-BIO-36'] = dict(score=1, evidence=['HealthAgentBench clinical imaging/EHR'], cats={'src'})
    elif not scores and sid == 'HB-04':
        scores['LF-BIO-06'] = dict(score=1, evidence=['DrugDiscoveryBench drug discovery workflow'], cats={'src'})

    best_nid = pick_best_candidate(scores)
    if best_nid is None:
        ai = sid in {'HB-36', 'HB-37'} or bool(AI_TRACK_RE.search(synopsis))
        return [], [], 'ai_track' if ai else 'science_track', 'No reliable Atlas scientific node matched deliverable/title/summary/body rules'

    best_ev = '; '.join(scores[best_nid]['evidence'][:3])
    selected = [(best_nid, best_ev)]

    ai = sid in {'HB-36', 'HB-37'} or bool(AI_TRACK_RE.search(synopsis))
    if sid == 'HB-04' and re.search(r'leave.one.out.*linear regression', scientific_text(row), re.I):
        ai = True
    if sid in {'HB-21', 'HB-20', 'HB-25', 'HB-03'}:
        ai = False
    return selected, [], 'ai_track' if ai else 'science_track', None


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
    excluded_records = []
    dropped_b_group = Counter()
    dropped_unmappable = Counter()
    reversed_rules = list(reversed(RULES))
    order_flips = []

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

        selected, sec_nodes, track, excl_reason = classify(row, ed['summary_en'], nodes)
        # Order-invariance verification: reversed RULES must produce identical primary node
        sel_rev, _, _, _ = classify(row, ed['summary_en'], nodes, rules_override=reversed_rules)
        if [n for n, _ in selected] != [n for n, _ in sel_rev]:
            order_flips.append((uid, selected, sel_rev))

        if not selected:
            dropped_unmappable[sid] += 1
            excluded_records.append(dict(
                task_uid=uid,
                source_benchmark_id=sid,
                source_benchmark=row['source_benchmark'],
                task_id=row['task_id'],
                revision_id=row['upstream_commit'][:12],
                track=track,
                reason=excl_reason or 'unmapped',
                summary_en=ed['summary_en'][:240],
            ))
            continue

        nids = [n for n, _ in selected]
        assert len(nids) == 1, f'Expected strictly 1 primary node for {uid}, got {nids}'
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
            secondary_nodes=sec_nodes,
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

    assert not order_flips, f'Order-invariance violation on {len(order_flips)} tasks: {order_flips[:5]}'
    assert len({t['task_uid'] for t in tasks}) == len(tasks)
    assert all(len(t['node_ids']) == 1 for t in tasks)

    (DATA / 'harbor_tasks.json').write_text(json.dumps(tasks, ensure_ascii=False, separators=(',', ':')) + '\n', encoding='utf-8')
    (DATA / 'harbor_excluded_tasks.json').write_text(
        json.dumps(dict(
            policy='Astra/Sol Round 2 converged single-primary-node weighted scorer (no BixBench blanket fallback; no TG-CHEM-08 catch-all)',
            excluded_count=len(excluded_records),
            by_source=dict(Counter(r['source_benchmark_id'] for r in excluded_records)),
            records=excluded_records,
        ), ensure_ascii=False, indent=2) + '\n',
        encoding='utf-8',
    )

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
        reg['active_pool_policy'] = (
            'Option 1 (Astra+Sol Round 2 converged): A-group end-to-end scientific tasks mounted to '
            'strict single primary Atlas node via order-invariant weighted deliverable scorer; '
            'B-group, unmappable BixBench stats capsules, and out-of-atlas analytical QC tasks excluded offline.'
        )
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
        with_secondary_nodes=sum(1 for t in tasks if t['secondary_nodes']),
        order_flips=len(order_flips),
        dropped_b_group=sum(dropped_b_group.values()),
        dropped_unmappable=sum(dropped_unmappable.values()),
        dropped_unmappable_by_source=dict(dropped_unmappable),
    ), ensure_ascii=False, indent=2))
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


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--verify-links', action='store_true')
    args = parser.parse_args()
    built = build()
    if args.verify_links:
        verify_links(built)
        print('All pinned instruction URLs verified live (HTTP 200/206).')
