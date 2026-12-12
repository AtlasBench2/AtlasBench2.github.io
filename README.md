# AtlasBench² — Mapping, Executing, and Peer-Reviewing Scientific Agent Benchmarks (v0.1)

零构建步骤、纯静态托管，直接推入 GitHub Pages 仓库（或绑定自定义域名）即可上线运行。

## 核心架构

- **统一三层科学星图**：`L0 全学科宇宙 → L1 一级学科 (7) → L2 子领域 (23) → 终端科学节点 (93)`，汇聚 57 份权威科学报告与 457 条前沿原题。
- **双轨科学 Harbor 候选池**：覆盖 **AI Track（科学模型研发）** 与 **Science Track（科研工程与工作流）**，按 v0.1 准入底线踢除普通非科学类 Kaggle ML（如普通 MLE-bench），全部绑定上游固定 Commit。
- **沙盒实跑取证与联合 OpenReview**：支持冻结运行契约、DeepSeek 探针 + Oracle + 通用攻击包、5–10 步关键 Trajectory 锚点、AI 四项审稿（含两屏盲评防锚定与 CI 防泄漏校验）、人类领域专家 S/V/M/R（附录 C）评审与 Meta-Reviewer 四态终裁。

## 文件结构

```text
.
├── index.html                           # AtlasBench² 主门户（4 导航：科学星图 / 任务审议台 / 审计总览与规范 / 参与贡献）
├── atlas.html                           # 统一三层科学星图（双轨候选任务、三态覆盖计数、中英双语联动）
├── config.js                            # 站点配置文件（仓库名、Giscus、版本与二期接口）
├── .nojekyll                            # 关闭 GitHub Pages 默认 Jekyll 解析
├── assets/
│   ├── style.css                        # 深色 / 浅色统一视觉主题
│   ├── i18n.js                          # 中英双语词典
│   └── app.js                           # 路由、OpenReview 证据链、盲评界面、Benchmark² 总览与 v0.3 投稿向导
├── schemas/
│   ├── task_manifest.schema.json        # 任务包 Manifest Schema (v0.3)
│   └── audit_record.schema.json         # 任务审计与联合评审记录 Schema (v0.2)
├── scripts/
│   ├── build_harbor_tasks.py            # 从公开科学 Harbor 仓拉取固定 commit 双轨候选池（排除 MLE-bench）
│   ├── build_nodes_index.py             # 从 atlas_base.json 生成轻量节点索引
│   └── validate_repo.py                 # CI 静态校验（节点、准入底线、盲评防泄漏、AI 3 级证据与 Rating≥4 规则）
├── .github/
│   └── workflows/validate.yml           # Push / PR 自动 CI 校验
├── docs/private_review.md                # 独立初评与公开流程
└── data/
    ├── atlas_base.json / _en.json       # 统一三层星图底座（7 学科 / 23 子领域 / 93 节点 / 457 原题）
    ├── atlas_nodes_index.json / _en.json
    ├── harbor_tasks.json                # 科学任务候选池（固定上游 commit）
    ├── submissions.json / _en.json      # 任务审议台审计证据库（含 2 条前端演示样例，与真实统计严格分离）
    └── fallback_bundle.js               # 本地 file:// 降级兜底数据
```

## 贡献与评审

- 推荐任务：选择节点，提供论文或 GitHub 项目链接及推荐理由。
- 完整任务：提供公开的单步 Linux / Docker [Harbor 目录](https://docs.harborframework.com/tasks/overview)和 AtlasBench² 收录清单。链接须指向固定提交的目录，例如 [Terminal-Bench-Science 任务](https://github.com/harbor-framework/terminal-bench-science/tree/e9196e0fd3c9c5db3815d2411bfffadbd97538d3/tasks/engineering-sciences/electrical-engineering/microwave-tomography)。目录需包含 `instruction.md`、`task.toml`、`environment/Dockerfile`、`tests/test.sh`。验证器写入 `/logs/verifier/reward.txt` 或 `/logs/verifier/reward.json`；[Oracle](https://docs.harborframework.com/tasks/solution) 还需要 `solution/solve.sh`。
- 本地目录核对只检查必需文件是否存在且非空。数据清单 SHA-256 指数据清单原始字节的摘要。下载 `manifest.json`，用 `python3 scripts/validate_repo.py --manifest manifest.json` 复核。GitHub 只预填公开摘要，发布前另附清单。请勿附带密钥、私有数据链接或留出答案。
- 选题分批进行。通过 `task_uid` 关联候选条目和当前评审记录。初评由召集人私下收集，详见[独立初评协议](docs/private_review.md)。

## 本地预览与校验

```bash
python3 scripts/validate_repo.py
python3 -m http.server 8000
```

## 仓库 / 域名迁移指南

1. 修改 `config.js` 中的 `repoOwner`、`repoName` 与 `giscus` 配置；
2. 若绑定自定义域名，在仓库根目录添加 `CNAME` 文件并在 DNS 配置 `CNAME` / `A` 记录；
3. 在目标仓库启用 GitHub Pages（`main` 分支根目录）与 GitHub Discussions，并在 [giscus.app](https://giscus.app/zh-CN) 同步更新 `repoId` 和 `categoryId`。
