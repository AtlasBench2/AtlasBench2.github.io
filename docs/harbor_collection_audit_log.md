# Harbor 科学任务收集审计记录

核验时间：2026-12-11T09:18:34.973745+00:00。工作区未进行 git commit 或 push。本报告是来源收集与候选索引审计，不是任务包实跑或认证结论。

## 范围、参考与搜索方法

- 真源：data/atlas_base.json 的 lifesci55 与 nonbio_nodes，共93个合法节点；不修改星图。
- 历史参考：AI4Sci_V9.8_独立复审核验副本.xlsx 的第8张工作表（名为7_外部Harbor与科研Bench总库(34项)，35行含表头），与真源34来源对照。
- Proposal：读取 atlasbench2_proposal.md，按 AI Track 科学模型研发与 Science Track 科研工程工作流准入，排除普通ML、SWE和非科学终端任务。
- 搜索 GitHub、Harbor官网/Hub、Hugging Face；检索词包括 Harbor scientific benchmark、FrontierAI4S、ScienceVision、NatureBench-Harbor、ASB、COMPOSITE-STEM、ControlHarbor、FrontierChallenge。读取 harbor-framework/adapters 全部 src 目录列表并复核科学/数学与混合来源 README，读取 harbor-framework/harbor-datasets 全树核对实际发布目录。
- Git采用匿名浅克隆、固定 HEAD SHA、git ls-tree，批量读取真实blob；没有依赖GitHub REST匿名60次限额。Hugging Face通过官方API取得revision与文件清单，逐个读取固定revision题面；大归档通过HTTP Range核验具体归档成员。
- 搜索结果只用于发现入口；实际纳入以Git blob、HF固定文件/归档成员为准。真实task_id取自目录、CSV instance_id、MANIFEST.csv problem_id或JSON task_id，未猜测生成路径。

## 收集结果

共登记 50 个来源：34个历史来源、9个新增科学/数学入口（HB-35至HB-43）、7个通用/非科学负对照（EX-01至EX-07）。实际展开 27 个来源、2318 条任务。

准入结论分布：{'included_tasks': 31, 'registry_only_gated': 1, 'registry_only_no_public_tasks': 5, 'excluded_non_science': 13}。注意 included_tasks 中有4个 extracted_task_count=0 的待展开来源（HLE、CORE-Bench、OmniMath、AIME），它们只表示科学切片的收集方向；expansion_status明确为 deferred_scientific_slice_review，不能统计为已接入，也不声称没有公开任务。

新发现/新展开重点：FrontierAI4S、NatureBench-Harbor、LLM-SRBench、GPQA Diamond、KramaBench科学切片；ASB、Accelerate Bench、COMPOSITE-STEM、FrontierChallenge取得此前未展开的真实公开任务。DiscoverPhysics核验到官方适配器但没有生成22个任务，故不造ID；AI4S-Bench当前公开单题是贡献流程夹具，故排除。

| 来源ID | 名称 / 官方链接 | 展开数 | 准入结论 | 留痕说明 |
|---|---|---:|---|---|
| HB-01 | [Terminal-Bench-Science](https://github.com/harbor-framework/terminal-bench-science) | 100 | included_tasks | 仅 tasks/ 的正式目录；排除 archive、ci_checks、lite、模板和讨论提案。 |
| HB-02 | [AI4Sci-Bench (Scale Labs)](https://github.com/scaleapi/ai4sci-benchmark-public) | 33 | included_tasks | 33 道公开题面；sealed evaluation/data 可能门控。公开题面不等于运行数据完整。 |
| HB-03 | [Accelerate Bench](https://hub.harborframework.com/datasets/accelerate-bench/accelerate-bench) | 32 | included_tasks | 官方 Hub 指向 AdAstraAbyssoque/accelerate-bench；32 道科学应用 CPU 优化任务，未将通用 SWE 来源混入。 |
| HB-04 | [DrugDiscoveryBench](https://github.com/scaleapi/DrugDiscoveryBench) | 82 | included_tasks | 读取每题首段至 Biomni 通用工具说明前的全部科学提问；不按不透明十六进制 task_id 分类。多数是文献/数据库工作流；仅实际要求拟合与验证模型的题标 AI Track。 |
| HB-05 | [BiomniBench-DA](https://huggingface.co/datasets/phylobio/BiomniBench-DA) | 0 | registry_only_gated | HF API 200、gated=auto；固定 revision 的 da-1-3/instruction.md 匿名 GET=401。目录公开不能替代题面读取，零单题收录。 |
| HB-06 | [AtomisticSkillsBenchmark (MIT)](https://github.com/learningmatter-mit/AtomisticSkillsBenchmark) | 31 | included_tasks | 固定commit的真实单题文件已读取；未执行容器或验证器。 |
| HB-07 | [Autonomous Science Bench (ASB)](https://asb.open-ssi.org/run) | 7 | included_tasks | 从官网 run 页发现 Yibo-Wen/as-bench；仅 tasks/ 7项正式 campaign，排除 archive。 官网仍称6项，本轮固定commit实际有7项（新增repressor-offstate-screen），以真实目录为准。 |
| HB-08 | [COMPOSITE-STEM](https://research.portexai.com/introducing-composite-stem/) | 70 | included_tasks | HF portex/COMPOSITE-STEM 固定 revision tasks.json 有 71 records；排除 set_missing_element 通用集合操作夹具，收录 70 道科学题。保留真实 task_id 与 reference_file 字段。未生成 Harbor 包。 |
| HB-09 | [ScienceVision](https://github.com/UniPat-AI/ScienceVision) | 24 | included_tasks | 仅仓库实际提供的 26 个示例包中的24项；剔除 2 个通用工业相机视角操作。非完整 ScienceVision 数据集规模。 |
| HB-10 | [HealthAgentBench (Microsoft)](https://github.com/microsoft/HealthAgentBench) | 75 | included_tasks | 75 个公开 CT/MRI 包，多数为同一题型不同样本。泛胸部诊断不强挂肿瘤免疫节点；影像已有模型使用不等于训练模型。 |
| HB-11 | [ControlHarbor](https://arxiv.org/html/2611.16867v1) | 0 | registry_only_no_public_tasks | 论文/公开介绍可读；进一步核验所链接 jq-wei/hl-control 匿名 clone 失败（无法区分未公开/不存在/权限变更），不造单题。 |
| HB-12 | [AutoformBench (Meta)](https://github.com/facebookresearch/autoformbench) | 341 | included_tasks | MANIFEST.csv 的341个真实问题ID与workspaces/<id>/Challenge.lean逐个核对；公开条件为 source-free，不含教材原文。Harbor目录需官方adapter生成，标upstream_only。 |
| HB-13 | [SCI-AGENT-EXAM](https://github.com/SKYLENAGE-AI/Sci-Agent-Exam) | 5 | included_tasks | 固定commit的真实单题文件已读取；未执行容器或验证器。 |
| HB-14 | [SkillsBench v1.1 (科学子集)](https://hub.harborframework.com/datasets/benchflow/skillsbench) | 5 | included_tasks | 从77条混合任务选择5条：蛋白表达、湖泊增温归因、化学相似性、晶体Wyckoff分析与临床检验单位统一；排除通用办公、公式抽取等。 |
| HB-15 | [ScienceAgentBench [Harbor Adapter]](https://arxiv.org/abs/2410.05080) | 102 | included_tasks | 读取官方adapter及HF osunlp/ScienceAgentBench 固定CSV的102条task_inst；未生成包，标upstream_only；无猜测sab_*路径。 |
| HB-16 | [BixBench [Harbor Adapter]](https://github.com/Future-House/BixBench) | 205 | included_tasks | 固定commit的真实单题文件已读取；未执行容器或验证器。 |
| HB-17 | [LAB-Bench FigQA [Harbor Adapter]](https://github.com/Future-House/LAB-Bench) | 181 | included_tasks | 181道顶层instruction均为运行时占位；实际读取 environment/workspace/instruction_template.md，避免将占位符当题面。图像与选项需运行时环境。 |
| HB-18 | [MedAgentBench [Harbor Adapter]](https://arxiv.org/abs/2501.14654) | 0 | excluded_non_science | 官方适配器与300条发布目录存在，内容以EHR工具操作与临床服务为主；本轮不把临床业务流程当科研工程。 |
| HB-19 | [SciCode [Harbor Adapter]](https://github.com/scicode-bench/SciCode) | 80 | included_tasks | 固定commit的真实单题文件已读取；未执行容器或验证器。 |
| HB-20 | [CodePDE [Harbor Adapter]](https://github.com/LithiumDA/CodePDE) | 5 | included_tasks | 固定commit的真实单题文件已读取；未执行容器或验证器。 |
| HB-21 | [QCircuitBench [Harbor Adapter]](https://arxiv.org/abs/2410.07961) | 28 | included_tasks | 固定commit的真实单题文件已读取；未执行容器或验证器。 |
| HB-22 | [ReplicationBench [Harbor Adapter]](https://github.com/Christine8888/replicationbench-release) | 90 | included_tasks | 90 道公开 astrophysics 论文复现任务，不是通用 ML 论文实现。 |
| HB-23 | [SLDBench [Harbor Adapter]](https://arxiv.org/abs/2507.21184) | 0 | excluded_non_science | 官方adapter README明确基于5000次LLM训练实验的8项尺度律；通用ML研究，排除。 |
| HB-24 | [ResearchCodeBench [Harbor Adapter]](https://arxiv.org/abs/2506.02314) | 0 | excluded_non_science | 官方adapter README明确为20篇ML/视觉论文的212个代码片段；未证明自然科学用途，排除整库。 |
| HB-25 | [AlgoTune [Harbor Adapter]](https://github.com/oripress/AlgoTune) | 15 | included_tasks | 154项优化任务仅收实际ODE/PDE、火箭、机翼、电池题；排除加密、图论、通用编码、投资组合与普通ML。 |
| HB-26 | [MLE-bench [Harbor Adapter]](https://github.com/openai/mle-bench) | 0 | excluded_non_science | 普通 Kaggle/通用ML基准按准入红线排除，无整体导入。 |
| HB-27 | [HLE (Humanity's Last Exam) [Harbor Adapter]](https://arxiv.org/abs/2501.14249) | 0 | included_tasks | HLE为混合领域；科学题切片仍需逐题审议，本轮未整体导入5000条题。 admission_conclusion=included_tasks仅表示科学切片准入方向；extracted_task_count=0与expansion_status明确本轮未展开，不能统计为已接入来源。 |
| HB-28 | [IneqMath [Harbor Adapter]](https://github.com/harbor-framework/adapters/tree/1e2b71eabe9c9edd811835b9e2a821dbf29e6fb6/src/ineqmath) | 100 | included_tasks | 固定commit的真实单题文件已读取；未执行容器或验证器。 原官网GET本轮超时；已用官方适配器与固定commit的真实数据文件独立核验，不将超时标为HTTP200。 |
| HB-29 | [BioML-bench](https://github.com/science-machine/biomlbench) | 0 | registry_only_no_public_tasks | 官方仓库可读；没有 instruction.md/task.toml 的公开Harbor单题目录。保留上游非Harbor研发基准参考。 |
| HB-30 | [FrontierChallenge](https://arxiv.org/abs/2608.24979) | 97 | included_tasks | 官方代码登记97题，公开解题数据集apodex/FrontierChallenge有97条真实instruction.md，逐题HTTP200；reference是另外加密发布，不等于题面门控。 |
| HB-31 | [AstaBench (AI2)](https://github.com/allenai/asta-bench) | 0 | registry_only_no_public_tasks | 官方仓库可读，无已展开的标准Harbor单题；保持上游套件参考，不生成伪Harbor任务。 |
| HB-32 | [CORE-Bench (Princeton)](https://github.com/siegelz/core-bench) | 0 | included_tasks | CORE-Bench为混合论文复现与计算重现；本轮未完成逐题自然科学过滤，未整体导入。 admission_conclusion=included_tasks仅表示科学切片准入方向；extracted_task_count=0与expansion_status明确本轮未展开，不能统计为已接入来源。 |
| HB-33 | [PaperBench (OpenAI)](https://github.com/openai/frontier-evals/blob/main/project/paperbench/README.md) | 0 | excluded_non_science | PaperBench主攻普通机器学习论文复现；不整体纳入科学候选池。 |
| HB-34 | [FrontierScience](https://huggingface.co/datasets/openai/frontierscience) | 0 | registry_only_no_public_tasks | HF API匿名200，gated=false；存在科学推理数据，但本轮未核验对应Harbor转换包，不把非Harbor问答伪装为现成包。 |
| HB-35 | [AI4S-Bench](https://github.com/AI4S-Bench/ai4s-benchmark) | 0 | excluded_non_science | 当前唯一公开instruction/task.toml为AMR贡献布局fixture，实际只要求写固定字符串；非科学任务，零收录。 |
| HB-36 | [FrontierAI4S](https://github.com/openssi-dev/FrontierAI4S) | 20 | included_tasks | 20个正式科学模型研发任务；排除runner/selftest与模板；全部AI Track依据任务目标。 |
| HB-37 | [NatureBench-Harbor](https://huggingface.co/datasets/FrontisAI/NatureBench-Harbor) | 90 | included_tasks | HF manifest真实90条；18个小归档完整读取，72个大型归档以HTTP206 Range读取真实environment/input/README.md。归档总量约422GB，仅取题面证据，不下载全量数据。没有读取task.toml的72条保持upstream_only且资源为空。 科学ML任务的AI Track依据是归档问题README的模型研发/训练与预测协议，而非文件名。 |
| HB-38 | [LLM-SRBench](https://github.com/harbor-framework/adapters/tree/main/src/llmsr_bench) | 240 | included_tasks | 发现并展开240道公开科学方程发现任务。相同变量/题面可能对应不同实验数据实例，不虚构不同研究目标。 |
| HB-39 | [DiscoverPhysics](https://github.com/harbor-framework/adapters/tree/main/src/discoverphysics) | 0 | registry_only_no_public_tasks | 官方adapter README明确11个已支持世界×2seed=22；Harbor发布数据树中未找到discoverphysics实体目录，未执行adapter生成，因此不猜生成task_id。 |
| HB-40 | [GPQA Diamond](https://github.com/harbor-framework/adapters/tree/main/src/gpqa-diamond) | 198 | included_tasks | 198道GPQA Diamond物理/化学/生物单题；保留源问题与实际ID。 |
| EX-01 | [LiveCodeBench](https://github.com/harbor-framework/adapters/tree/main/src/livecodebench) | 0 | excluded_non_science | 普通竞赛编程题，无自然科学逐题准入证据。 |
| EX-02 | [SWE-bench](https://github.com/harbor-framework/adapters/tree/main/src/swebench) | 0 | excluded_non_science | 通用软件工程修复基准，排除。 |
| EX-03 | [Terminal-Bench (general)](https://github.com/harbor-framework/terminal-bench) | 0 | excluded_non_science | 通用终端任务整体排除；科学原生Terminal-Bench-Science单独核验收录。 |
| HB-41 | [KramaBench (scientific subset)](https://github.com/harbor-framework/adapters/tree/1e2b71eabe9c9edd811835b9e2a821dbf29e6fb6/src/kramabench) | 62 | included_tasks | 新增KramaBench科学切片62题：天文学12、生物医学9、环境20、野火21；排除法律30与考古12。全部读取固定Git commit的instruction与配置。 |
| HB-42 | [OmniMath](https://github.com/harbor-framework/adapters/tree/1e2b71eabe9c9edd811835b9e2a821dbf29e6fb6/src/omnimath) | 0 | included_tasks | 官方科学/数学适配器与4428题目录已核验；竞赛数学任务本轮未展开，仅登记，不能计入实际接入数。 |
| HB-43 | [AIME](https://github.com/harbor-framework/adapters/tree/1e2b71eabe9c9edd811835b9e2a821dbf29e6fb6/src/aime) | 0 | included_tasks | 官方适配器有60项竞赛数学题；本轮未展开，保留后续数学切片审议，不能计入实际接入数。 |
| EX-04 | [SATBench](https://github.com/harbor-framework/adapters/tree/1e2b71eabe9c9edd811835b9e2a821dbf29e6fb6/src/satbench) | 0 | excluded_non_science | 自动生成SAT逻辑谜题，未证明自然科学任务用途，不整体导入。 |
| EX-05 | [ML-Dev-Bench](https://github.com/harbor-framework/adapters/tree/1e2b71eabe9c9edd811835b9e2a821dbf29e6fb6/src/ml_dev_bench) | 0 | excluded_non_science | 普通机器学习开发、分类、对齐、API集成，不整体导入。 |
| EX-06 | [MLGym-Bench](https://github.com/harbor-framework/adapters/tree/1e2b71eabe9c9edd811835b9e2a821dbf29e6fb6/src/mlgym-bench) | 0 | excluded_non_science | 公开适配任务主要为通用CV/RL、游戏与表格ML，未逐题证明科学用途，不整体导入。 |
| EX-07 | [RExBench (public subset)](https://github.com/harbor-framework/adapters/tree/1e2b71eabe9c9edd811835b9e2a821dbf29e6fb6/src/rexbench) | 0 | excluded_non_science | 官方README明确公开子集只有cogs与othello，两项为通用ML扩展；不把原论文其余非公开实验编为任务。 |

## 固定版本与链接核验

所有逐题链接、instruction_url、revision、验证方法/时间与instruction_sha256在 data/harbor_tasks.json；完整题面、配置、归档内部路径及数据记录在 data/harbor_task_evidence.json；逐来源验证请求、状态与Pinned Revision在 data/harbor_collection_registry.json。三个文件是本报告的逐条附件，避免在正文重复数千条长链接。

逐题来源证明：Git真实blob 1959 条；HF固定revision文件/归档 359 条。Git链接以实际文件树和blob读取证明真实性，并不声称对每个GitHub网页又做了一次HTTP GET。HF CSV/JSON内多条记录共用一个已验证文件链接；每条保留真实记录ID与正文。

- BiomniBench-DA：API列目录成功，gated=auto，固定revision题面匿名读取401；零展开，不把API可列文件误当题面可读。
- IneqMath原官网本轮GET超时；官方适配器与固定commit的100个真实单题仍可验证。没有把超时伪记为200。
- ControlHarbor所指jq-wei/hl-control匿名克隆失败：只记录“本轮不可匿名读取”，不推断一定私有或一定不存在。
- NatureBench：90条真实manifest，18个小归档完整读取、72个大型归档读取固定revision的HTTP206前缀；每个提取了真实environment/input/README.md。上游总归档约422GB，本轮未下载全量训练数据。72项未读取task.toml，package_status保持upstream_only、resource_hint为空；18项配置为实际归档读取。
- ASB官网称6项，但固定commit正式tasks目录实际7项（含repressor-offstate-screen）；以真实目录计数，并排除archive。
- ScienceVision仓库提供26个示例包，本轮排除2个通用工业视角操作，仅收24项；不声称是完整ScienceVision题库。
- AutoformBench公开source-free条件只有341个正式数学工作区；不补造教材题面、非公开证明或未跟踪的harbor/tasks目录。package_status=upstream_only。

| 已展开来源 | 固定版本 |
|---|---|
| HB-01 Terminal-Bench-Science | e9196e0fd3c9c5db3815d2411bfffadbd97538d3 |
| HB-02 AI4Sci-Bench (Scale Labs) | 21658b8b76941e7f934354b37cbad0b768f344bd |
| HB-03 Accelerate Bench | db5ed25aed858fdf4fe95e5cfc685a2265888e18 |
| HB-04 DrugDiscoveryBench | dc2e398ae40fb47375c44450c42505d5ed319ef7 |
| HB-06 AtomisticSkillsBenchmark (MIT) | 23e5f0a8c5da26ba0f7a550b0ad19827678937b6 |
| HB-07 Autonomous Science Bench (ASB) | 357dbed4e81d959f9c2d415042ef910d5f1c78e4 |
| HB-08 COMPOSITE-STEM | f2f003c278e984032582723dec3979c318e857d0 |
| HB-09 ScienceVision | 42d99f68b9a4d64eea1a7e64ec76a01d0611d560 |
| HB-10 HealthAgentBench (Microsoft) | 2c8d764d8f410b5167bb3279af718ea10582a425 |
| HB-12 AutoformBench (Meta) | af1aa38fd44e019e566bce0b5a168609a886d8e6 |
| HB-13 SCI-AGENT-EXAM | 81f29be06ad155ce41ac4aa4f671594674ae6836 |
| HB-14 SkillsBench v1.1 (科学子集) | 37db108843a49bb31a592e37a75e2c40dc3f9749 |
| HB-15 ScienceAgentBench [Harbor Adapter] | 1e2b71eabe9c9edd811835b9e2a821dbf29e6fb6; 9c6e96c9e74572e979b0930ee735041cef528cb7 |
| HB-16 BixBench [Harbor Adapter] | 1e2b71eabe9c9edd811835b9e2a821dbf29e6fb6; 37db108843a49bb31a592e37a75e2c40dc3f9749 |
| HB-17 LAB-Bench FigQA [Harbor Adapter] | 1e2b71eabe9c9edd811835b9e2a821dbf29e6fb6; 37db108843a49bb31a592e37a75e2c40dc3f9749 |
| HB-19 SciCode [Harbor Adapter] | 1e2b71eabe9c9edd811835b9e2a821dbf29e6fb6; 37db108843a49bb31a592e37a75e2c40dc3f9749 |
| HB-20 CodePDE [Harbor Adapter] | 1e2b71eabe9c9edd811835b9e2a821dbf29e6fb6; 37db108843a49bb31a592e37a75e2c40dc3f9749 |
| HB-21 QCircuitBench [Harbor Adapter] | 1e2b71eabe9c9edd811835b9e2a821dbf29e6fb6; 37db108843a49bb31a592e37a75e2c40dc3f9749 |
| HB-22 ReplicationBench [Harbor Adapter] | 1e2b71eabe9c9edd811835b9e2a821dbf29e6fb6; 37db108843a49bb31a592e37a75e2c40dc3f9749 |
| HB-25 AlgoTune [Harbor Adapter] | 1e2b71eabe9c9edd811835b9e2a821dbf29e6fb6; 37db108843a49bb31a592e37a75e2c40dc3f9749 |
| HB-28 IneqMath [Harbor Adapter] | 1e2b71eabe9c9edd811835b9e2a821dbf29e6fb6; 37db108843a49bb31a592e37a75e2c40dc3f9749 |
| HB-30 FrontierChallenge | 6306f5d07fcd23c911242a36c6c923e9b2ad19bf |
| HB-36 FrontierAI4S | 5de32a4bbb16a522bb1481f9e94aec9ac2a4d864 |
| HB-37 NatureBench-Harbor | f942d6baa044c33988d1a3e968bf9d7cabeaa5b8 |
| HB-38 LLM-SRBench | 1e2b71eabe9c9edd811835b9e2a821dbf29e6fb6; 37db108843a49bb31a592e37a75e2c40dc3f9749 |
| HB-40 GPQA Diamond | 1e2b71eabe9c9edd811835b9e2a821dbf29e6fb6; 37db108843a49bb31a592e37a75e2c40dc3f9749 |
| HB-41 KramaBench (scientific subset) | 1e2b71eabe9c9edd811835b9e2a821dbf29e6fb6; 37db108843a49bb31a592e37a75e2c40dc3f9749 |

## 规模与93节点覆盖对比

| 指标 | 原候选池 | 本轮候选池 |
|---|---:|---:|
| 具体任务 | 321 | 2318 |
| 实际展开来源 | 5 | 27 |
| AI Track | 45 | 146 |
| Science Track | 276 | 2172 |
| 合法节点覆盖 | 27/93 | 56/93 |
| 明确unmapped | 6 | 983 |
| 来源/路径模板简介 | 321 | 0 |
| LF-BIO-06数量 | 89 | 25 |
| LF-BIO-38数量 | 81 | 87 |

同一批原321条任务重新映射后：LF-BIO-06=9，LF-BIO-38=38。增加题量后仍不将普通医疗流程强塞肿瘤免疫，不将不透明药物ID强塞配体复合物节点。

覆盖节点：LF-BIO-01A, LF-BIO-05, LF-BIO-06, LF-BIO-08, LF-BIO-09, LF-BIO-10A, LF-BIO-11, LF-BIO-13, LF-BIO-14, LF-BIO-16, LF-BIO-17B, LF-BIO-19, LF-BIO-20A, LF-BIO-24, LF-BIO-25, LF-BIO-32, LF-BIO-38, LF-BIO-39, LF-BIO-40, LF-BIO-41, LF-BIO-42, LF-BIO-44, LF-BIO-46, LF-BIO-48A, TG-CHEM-01A, TG-CHEM-01B, TG-CHEM-02, TG-CHEM-03, TG-CHEM-04, TG-CHEM-06, TG-CHEM-07, TG-CHEM-08, TG-CS-04, TG-CS-05, TG-EARTH-01, TG-EARTH-02, TG-EARTH-03, TG-EARTH-04, TG-EARTH-05, TG-ENG-01A, TG-ENG-02, TG-MATH-05A, TG-MATH-06, TG-PHYS-01, TG-PHYS-02, TG-PHYS-03, TG-PHYS-04, TG-PHYS-05A, TG-PHYS-05B, TG-PHYS-06, TG-PHYS-07A, TG-PHYS-07B, TG-PHYS-08, TG-PHYS-09A, TG-PHYS-09B, TG-PHYS-10。

新增覆盖（相对旧池）：LF-BIO-05, LF-BIO-09, LF-BIO-10A, LF-BIO-11, LF-BIO-17B, LF-BIO-20A, LF-BIO-24, LF-BIO-32, LF-BIO-39, LF-BIO-40, LF-BIO-41, LF-BIO-42, LF-BIO-44, LF-BIO-46, TG-CHEM-04, TG-CHEM-06, TG-CHEM-07, TG-CHEM-08, TG-CS-04, TG-CS-05, TG-EARTH-03, TG-EARTH-04, TG-ENG-01A, TG-MATH-05A, TG-PHYS-01, TG-PHYS-02, TG-PHYS-05A, TG-PHYS-05B, TG-PHYS-07A, TG-PHYS-07B, TG-PHYS-08, TG-PHYS-09A。

失去的旧映射覆盖：LF-BIO-43, TG-ENG-03, TG-MATH-05B。删除旧的过宽映射可能减少个别节点的表面覆盖；不为了覆盖数恢复不可靠映射。

## 简介、分类与资源生成方式

- 每条读取真实instruction / 配置 / 官方CSV字段 / Lean声明 / 归档问题README。英文采用保留科学目标、输入与交付/评分要点的题面抽取；药物库保留末段实际提问，去掉Biomni通用工具目录；LAB-Bench改读真实instruction_template.md，拒绝启动占位文案；KramaBench抽取真实科学问题而非文件列表。
- 中译采用冻结机器翻译：前段使用Google公开翻译接口，遇429后停止外部重试；余下采用本地NLLB模型 JustFrederik/nllb-200-distilled-600M-ct2-int8，revision 302d78f00e6fdb50a1064059df7c392b735e9d05。早期Marian译文在抽检中发现术语/长句失真，已由NLLB短句翻译替换，并人工修正已发现的具体问题；保留代码、路径、公式。模型权重与虚拟环境仅在/tmp，不进入网站仓库。
- data/harbor_task_editorial.json保存双语文案、生成方法与题面哈希。原文证据与英文摘要始终可抽检；机器翻译尚未经逐题领域专家校对，尤其长公式与高级数学术语仍需独立复审。0模板是指旧的“来自某来源（路径…）”空泛简介已经清除，不代表逐题专家审定。
- 共同CT题型、LLM-SR同一变量关系的不同数据实例可能共享题面。简介允许忠实重复，不能虚构没有读取的影像差异或实验结果。本轮有 67 条中文简介与其他条目相同（按完全相同字符串统计）。
- node_ids只来自93节点真源；分类依据具体题面与摘要中的科学概念，逐题保留mapping_evidence与candidate_workflow_association。该关系表示相关科研环节，不代表任务解决了星图母问题。没有可靠对应时node_ids=[]、mapping_status=unmapped、discipline=待映射。
- track为候选分类：显式训练/研发科学模型、FrontierAI4S与NatureBench模型研发协议归AI Track；调用已有模型、模拟、数值求解、文献/数据库分析归Science Track。DrugDiscoveryBench真实公开题大多不是训练题，只有实际要求LOO拟合/评估回归模型的题归AI Track，未为平衡分布强改标签。分类仍需科学审议。
- ASB逐轮实验campaign依据真实asb campaign/run/deliver接口另关联TG-CS-05自主闭环实验节点，不是通用节点兜底。
- resource_hint逐字取配置中的environment资源和agent/verifier超时，保留原字段名与单位；无配置不补默认GPU/内存，不将配置声明当作实际运行消耗。
- 所有记录严格保留四层正交状态：package_status为harbor_ready或upstream_only；basic_validity=untested；workflow_stage=candidate；certification_decision=null。harbor_ready仅说明读取到上游包配置，不表示构建/数据/验证器已经跑通。

## 可复现与校验

```bash
python3 scripts/build_harbor_tasks.py
python3 scripts/validate_repo.py
# 可选实网重新审计固定题面链接（大量请求，不是默认构建步骤）：
python3 scripts/build_harbor_tasks.py --verify-links
```

默认构建仅使用仓库冻结证据和双语编辑表，无网络、无翻译服务依赖；题面/配置哈希失配、缺失文案或非法节点会失败。每次重建同步fallback_bundle.js中的harbor_tasks，其他离线载荷保持原值。

最终执行 python3 scripts/validate_repo.py；对全部4个JS文件和atlas.html的1个内联脚本运行node --check；另执行git diff --check。全部通过。边界：未执行Harbor容器、未下载完整训练/密封评测数据、未通过basic_validity、未认证；已明确登记的4个公开混合/竞赛来源尚未展开。搜索有时间边界，不能保证未来新增仓库或未被索引资源已穷尽。

---

## 独立复审与修订留痕（Antigravity / gemini-4-neon）

- **复审时间**：2026-12-11T09:26:00Z
- **复审对象**：`codex/gpt-6.1-sol` 产出的 50 源收集表、27 个已展开来源（2,318 道任务）、原文证据表、双语编辑表与构建/校验脚本。

### 1. 独立实网链接抽检（100 / 100 通过）
- 从全部 27 个已展开来源各随机抽取首条 + 1 条随机任务的 `url` 与 `instruction_url`（共 **100 条独立固定版本链接**），发起真实 HTTP `HEAD`/`GET`（含 `Range: bytes=0-128`）实测：
  - **通过：100 / 100（HTTP 200 / 206）**
  - **失效 / 404 / 报错：0**
- 结论：链接真实性与固定 Commit / Revision 锚定核验合格，未发现编造 `task_id` 或猜测路径。

### 2. 复审检出并现场修复的 5 类问题
1. **AlgoTune 科学切片（15 / 15 题）题面提取落入包列表套话（高优先级，已修复）**
   - 原 `summary_en` / `summary_zh` 截取了 `instruction.md` 开头通用的 Python 依赖列表（`Apart from the default Python packages...` / `除了默认的Python包之外... - 密码 - cvxpy...`），未提取位于第 1576 字符 `**TASK DESCRIPTION:**` 之后的真实科学优化问题。
   - 修订：逐题依据 `harbor_task_evidence.json` 中的 `TASK DESCRIPTION` 重写全部 15 道题的准确中英文摘要（机翼气动阻力几何规划、储能电池调度、Brusselator/FitzHugh-Nagumo/HIRES/Hodgkin-Huxley/Lorenz96/Lotka-Volterra/N-body/SEIRS/Robertson/Van der Pol ODE、1D Burgers/Heat PDE、火箭着陆轨迹凸优化）。
2. **NLLB 机器翻译幻觉与关键科学术语误译（高优先级，已修复）**
   - 检出并逐条重写 14 条高影响异常摘要，包括：
     - `HB-37::s41551-024-01257-9`：`Pulmonary Nodule`（肺结节）误译为「肺结核」；
     - `HB-08::0sL35u`、`HB-08::il0nMv`：NLLB 重复词循环幻觉（`产品,产品,服务,产品...`、`标签: 标签...`）；
     - `HB-08::weDhdu`、`HB-08::prob_24`、`HB-08::prob_25`：海参胶原抗菌肽/Kraus 算符/无向图严重失真；
     - `HB-07::nuclease-active-learning`（`droplet-sorting` 误译为「滴分类运动」）、`HB-30::task_056`（「熔融—淬火」误译为「融化消灭」）、`HB-30::task_215`（1,3-丁二烯误译）；
     - 4 条含原始 Markdown 表格分隔符 `|---|---|` 残片的任务（`HB-01::rbc-temperature-inference`、`HB-36::atomistic-materials`、`HB-36::mass-spectrometry-molecule-retrieval`、`HB-13::physics-simulation-tool-orchestration-01`、`HB-13::materials-science-literature-synthesis-02`）；
   - 同步完成 **43 条系统性术语清洗**（`微笑字符串` → `SMILES 字符串`、`亲密性` → `亲和力`、`蛋白质-粘合物` → `蛋白质-配体`、清除 `现在,我们要做什么呢?` / `2. 其他问题` / `3. 如何?` 误译插入语）。
3. **2 条中英文完全相同的未译摘要（中优先级，已修复）**
   - 修复 `HB-09::sv-astronomy-v2-0001` 与 `HB-09::sv-astronomy-v4-0001` 的中文简介。
4. **静态站点加载体积优化（中优先级，已修复）**
   - [build_harbor_tasks.py](file:///home/zhujunwen/tb-science/SciModel.github.io/scripts/build_harbor_tasks.py) 输出 `data/harbor_tasks.json` 改为紧凑 JSON（`separators=(',', ':')`），在不删减任何溯源字段前提下大幅缩减 GitHub Pages 传输体积。
5. **星图前端联动增强（中优先级，已修复）**
   - [atlas.html](file:///home/zhujunwen/tb-science/SciModel.github.io/atlas.html) 任务卡片新增真实硬件/时长 `resource_hint` 徽标（覆盖 1,631 题），总库弹窗新增「已映射 / 待映射」筛选器及本审计报告直达入口。

### 3. 复审结论与后续人工关注边界
- **复审结论**：**通过，准予提交并发布至 `https://atlasbench2.github.io/`**。
- **保留诚实边界**：
  - 983 道 `unmapped` 任务（主要来自 `LAB-Bench FigQA`、`BixBench`、`GPQA Diamond`、`ScienceAgentBench` 等高粒度子题）保持显式「待映射」，后续进入精选实跑时由领域科学家逐题审定节点归属；
  - 2,318 道任务全部维持 `basic_validity = untested`、`workflow_stage = candidate`、`certification_decision = null`，不混淆候选收录与沙盒实跑认证。

---

## 方案 1 精简收口、93 节点精准挂载核验与乱码清洗留痕（2026-12-11）

按用户决策执行**方案 1（对齐 Proposal §1.1 定位）**：只保留端到端科研工作流与科学模型研发任务（A 组 20 个来源），移出 B 组 7 个静态问答/读图单选/纯形式化/公式回归/局部代码源（1,210 题，在 `harbor_collection_registry.json` 与 `harbor_task_evidence.json` 完整留档），并剔除全部无法精准挂靠到 93 星图节点的任务（119 题，0 项 `待映射` 上线）。

### 1. 规模与 93 节点覆盖对比

| 指标 | 精简前（27 源） | 精简后（方案 1 · 20 源） |
|---|---:|---:|
| 线上挂载任务数 | 2,318 | **989**（AI Track **132** · Science Track **857**） |
| 93 节点覆盖数 | 56 / 93 | **61 / 93**（生命 26/47 · 化材 8/10 · 物天 12/13 · 地气 5/5 · 能工 3/4 · 数学 3/7 · 信计 4/7） |
| 待映射任务数 (`unmapped`) | 983 | **0**（100% 精准挂载至合法星图节点） |
| 归档移出 B 组静态/局部源 | 0 | **1,210**（`AutoformBench` 341、`LLM-SRBench` 240、`GPQA` 198、`LAB-Bench FigQA` 181、`IneqMath` 100、`SciCode` 80、`COMPOSITE-STEM` 70） |
| 剔除无合理对应节点任务 | — | **119**（如文件系统 I/O、土木 8 层框架、工业阀门、市政消防站 GIS 等） |
| `harbor_tasks.json` 体积 | 7.5 MB | **3.8 MB**（紧凑 JSON，降幅 49%） |

### 2. 星图分类与挂载抽检核验
- **星图底座自洽检查**：7 学科、23 个 L2 子领域、93 个终端节点（86 核心科学问题 + 4 方法/规范 + 3 综合 Benchmark），`trunks` / `disciplines` / `nodes` 计数与引用 **0 结构错误**。
- **典型修复与 20 源随机抽检**：
  - `HB-01::sparse-network-assimilation` 已准确挂载至 `TG-EARTH-01`（极端天气与大气动力学）+ `TG-CS-04`（复杂系统逆问题与失配校准），并彻底消除 `$ \tau_s $`、`$\sum_s$` 与生硬直译；
  - `HB-22::mars_clouds__dbscan_optimization` 修复下划线分词后精准归入 `TG-PHYS-07A`（行星与太阳系形成演化）；
  - 其余 20 源随机抽检（如 `tokamak-magnetic-control → TG-ENG-01A`、`openmc-multigroup-transport → TG-PHYS-05B`、`xrd-mixture-phase-fit → TG-CHEM-01B`、`swap_test-n8 → TG-PHYS-10`、`sv-astronomy-v1-0001 → TG-PHYS-07A`、`xray_report_correction → LF-BIO-36`）全部准确无误。

### 3. LaTeX / Markdown 展示乱码清洗与前端安全渲染
- 对全部简介执行 Unicode 数学符号规范化（`\tau→τ`、`\varepsilon→ε`、`\sum→∑`、`\le→≤`、`\ket{ψ}→|ψ⟩` 等），清除原始 `$` 定界符、未闭合 `$` 与裸 `**` Markdown 标记（实测 989 题中裸 LaTeX 命令 = **0**、裸 `**` = **0**、不匹配反引号 = **0**）。
- [atlas.html](file:///home/zhujunwen/tb-science/SciModel.github.io/atlas.html) 新增 `renderSummaryHtml()`，先严格 HTML 转义防 XSS，再将行内 `` `code` `` 渲染为清爽等宽胶囊 `<code class="inline-code">`，彻底消除卡片展示乱码。


---

## 单主节点加权分类器升级、宏观生态索引清理与三层 Harbor 规范收敛留痕（2026-12-11）

本轮围绕「单主节点挂载严谨性」与「宏观 Benchmark 生态索引去留及三层分类口径」，分别与 **Astra (`codex/gpt-6.2-astra`)**、**Sol (`codex/gpt-6.1-sol`)** 完成两轮独立审核与思维碰撞，并全量落地验证。

### 1. 与 Astra 两轮思维碰撞定稿：顺序无关加权单主节点分类器

- **彻底消除规则顺序偏置**：原线性 `hits[:1]` 倒序 `RULES` 会导致 272/987（27.6%）任务翻转。新版 [build_harbor_tasks.py](../scripts/build_harbor_tasks.py) 升级为**交付物优先的加权单主节点打分器**（标题+英文摘要去重合计最高 `+4`、白名单目录 `+3`、去重正文 `+1`、具体交付物/评分目标 `+2`，同分仅走显式已核验节点对优先级表），线上严格断言 `len(node_ids) == 1` 且倒序 `RULES` 翻转数 = **0 / 931**。
- **7 项核心精度修复（17/17 验收用例全部 PASS）**：
  1. 收紧无领域限定生物词：`coexist`（`tess-transit-vetting → TG-PHYS-08`、`xrd-multiphase-qpa → TG-CHEM-01B`）、`soil`（`hbv-calibration-1 → TG-EARTH-02`）、`differentiation`（`task_043_antisolvent_crystallization → TG-CHEM-06`）、`volcano (?!plot)`（防 RNA-seq 火山图误入地质）。
  2. 保护疾病预测目标并释放非癌症交付物：`HB-37::s41551-024-01312-5` 与 `HB-10` 20 道肿瘤切片识别题稳守 `LF-BIO-38`；同时收紧 `immun*` 排除 `immunofluorescence`/`immunohistochem*`/`immunopeptidomics`，将 `KRAS G12C` 隐蔽口袋（`LF-BIO-06`）、空间域分割（`LF-BIO-16`）、单细胞转录组→表面蛋白预测（`LF-BIO-19`）、逆蛋白折叠（`LF-BIO-11`）等归位其真实交付节点。
  3. 收紧结构/亲和力/电池词：有机过渡态 3D 生成 → `TG-CHEM-01A`、分子-沸石结合亲和力 → `TG-CHEM-01A`、`algotune-battery-scheduling` → `TG-ENG-02`。
  4. 去除 KramaBench `STORM-AI/` 文件夹名误触：12/12 天文空间天气题归位 `TG-PHYS-07B`，21/21 野火题归位 `TG-EARTH-05`。
  5. **取消 BixBench (`HB-16`) 兜底映射**：原 119 道兜底题按真实生信交付物重判（差分表达/甲基化/通路富集 → `LF-BIO-19`、PhyKIT/MAFFT/GATK → `LF-BIO-25`、良性体细胞变异判定 → `LF-BIO-09`），无可靠星图节点的 60 道纯统计/菌落形态/临床年龄逻辑回归题（如 `bix-18/19/41/51/54`）移出星图并离线留痕。
  6. **取消 `TG-CHEM-08` 兜底收容（49 → 0 题）**：ORCA/PySCF/NEVPT2/DFT/AIMD/TS/NEB 量子化学任务归位 `TG-CHEM-01A`，有机反应与分子逆向设计/属性预测归位 `TG-CHEM-02`，明确蛋白靶标归位 `LF-BIO-06`；无对应星图节点的质谱检索（`HB-36::mass-spectrometry-molecule-retrieval`，保留 FrontierAI4S AI Track 离线出处）与 qNMR 纯度质控（`HB-30::task_094_qnmr_purity_qc`）等明确剔除并写入 [harbor_excluded_tasks.json](../data/harbor_excluded_tasks.json)。
  7. **可选不计数 `secondary_nodes` 白名单**：仅对 7 道 `HB-07`（Autonomous Science Bench）闭环实验任务按 `(task_uid, revision_id)` 配置人工核验副节点与逐题闭环证据，主挂 `TG-CS-05`，副节点不参与任何节点计数。
- **最终单题规模（经 Sol 落地后独立复查补修）**：**890 道**端到端双轨科学任务（AI Track **133** · Science Track **757**），覆盖 **20 个活跃来源**、**56 / 93 个星图节点**，所有节点任务数之和严格等于 890；倒序 `RULES` 翻转数 = **0**，最高分同分静默字母序裁决数 = **0**（从 62 降至 0）；218 道无可靠匹配或纯统计题完整记录于 [harbor_excluded_tasks.json](../data/harbor_excluded_tasks.json)。
  - Sol 落地后复查（`codex/gpt-6.1-sol`）共捕获并已 100% 补修：6 项误杀任务（`HB-15::48/50/64/65 → TG-EARTH-02`、`HB-15::84 → TG-EARTH-05`、`HB-30::task_033_itc_proton_coupling → LF-BIO-06`）、7 项 BixBench 交付物错配（`bix-37-q1/2/4 → LF-BIO-38`；`bix-55-q1`、`bix-14-q2` 及动物/真菌 PhyKIT 树形统计题移出星图）、以及 `cvd`（心血管 vs 气相沉积）、`coronal`（脑切片 vs 日冕）、`lean`（胺溶剂 vs Lean 4）、`lattice`（流体/量子格点 vs 无机晶体）等跨科同形词碰撞。

### 2. 与 Sol 两轮思维碰撞 + 用户定稿：宏观 Benchmark 生态索引清理与三层 Harbor 规范

- **删除 14 项宏观卡片**（按用户“纯问答、非科学、仓库 404 及 B 组 0 题均删除，仅留真实科学未转换候选”指令，全部仅留离线收集台账）：
  - C 组 5 项非科学/通用 ML/临床业务：`HB-18 MedAgentBench`、`HB-23 SLDBench`、`HB-24 ResearchCodeBench`、`HB-26 MLE-bench`、`HB-33 PaperBench`；
  - B 组 6 项（均 0 题）：`HB-08 COMPOSITE-STEM`、`HB-12 AutoformBench`、`HB-17 LAB-Bench FigQA`、`HB-19 SciCode`、`HB-28 IneqMath`、`HB-38 LLM-SRBench`（且不新增 `HB-40 GPQA Diamond`）；
  - D 组中纯问答与死链 3 项：`HB-27 HLE`（纯问答）、`HB-34 FrontierScience`（纯问答）、`HB-11 ControlHarbor`（代码仓 404）。
- **保留与补全（最终共 24 项宏观卡片，ZH/EN 100% 同步）**：
  - 全部 20 项 A 组活跃任务来源（含新增的 `HB-36 FrontierAI4S` 19 题、`HB-37 NatureBench-Harbor` 86 题、`HB-41 KramaBench 科学子集` 62 题，合计 890 道具体任务）；
  - 保留 D 组 4 项真实科学建模/复现类待接入来源（`HB-05 BiomniBench-DA`、`HB-29 BioML-bench`、`HB-31 AstaBench`、`HB-32 CORE-Bench`），主入口全部实测 HTTP 200。
- **明确三层 Harbor 规范分类（24 项 = 11 + 10 + 3）**：
  - **原生 Harbor 规范（11 项）**：`HB-01, HB-02, HB-03, HB-04, HB-06, HB-07, HB-10, HB-13, HB-14, HB-30, HB-36`；
  - **已转为 Harbor 规范（10 项）**：`HB-05, HB-09, HB-15, HB-16, HB-20, HB-21, HB-22, HB-25, HB-37, HB-41`；
  - **尚未转为 Harbor 规范（3 项）**：`HB-29 BioML-bench`、`HB-31 AstaBench`、`HB-32 CORE-Bench`。
