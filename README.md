# SciModel — AI4Sci 科学星图与 OpenReview 任务审议平台（v0.1 初版）

零构建步骤、纯静态托管，直接推入你的 `xxx.github.io` 仓库即可上线运行。

## 文件结构

```text
.
├── index.html                  # SciModel 主门户（星图 + OpenReview 审议台 + 4步上传向导 + 接入自检）
├── atlas.html                  # AI4Sci Atlas V9.8 归档候选星图（异步读取 atlas_base.json，支持 ?embed=1 双向联动）
├── config.js                   # 【唯一需要修改的配置文件】仓库名、Giscus 评论区与二期外网机接口
├── .nojekyll                   # 关闭 GitHub Pages 默认 Jekyll 解析，加速静态发布
├── assets/
│   ├── style.css               # 统一深色/浅色视觉主题
│   └── app.js                  # 路由、postMessage 联动、OpenReview 审议与 Step 回放、4步模块化上传向导
├── schemas/
│   └── task_manifest.schema.json # 统一任务包 Manifest Schema (v0.2)
├── scripts/
│   ├── validate_repo.py        # 静态数据一致性、节点 ID、双层许可与大文件校验脚本
│   └── build_nodes_index.py    # 从 atlas_base.json 重新生成 atlas_nodes_index.json
├── .github/workflows/
│   └── validate.yml            # Push / PR 自动校验工作流
└── data/
    ├── atlas_base.json         # 单一真源：V9.8 底座主数据（7学科/101节点/123来源/34外部Bench）
    ├── atlas_nodes_index.json  # 101 节点轻量索引（由 scripts/build_nodes_index.py 生成）
    ├── submissions.json        # 任务审议台数据源（含 2 个示范样本；后续由内网 Runner 自动更新）
    └── fallback_bundle.js      # 本地 file:// 降级兜底数据（线上按需不加载）
```

## 本地预览

由于 `atlas.html` 已切换为单一数据源异步加载 `data/atlas_base.json`，本地预览请运行：

```bash
python3 -m http.server 8000
```

然后访问 `http://localhost:8000`。

## 3 分钟上线步骤

1. **修改 `config.js`**：把 `repoOwner` 和 `repoName` 改成你的 GitHub 用户名和仓库名（如 `alice` / `alice.github.io`）。
2. **推送到你的 `github.io` 仓库**：把本目录全部文件放到仓库根目录并 `git push`（或网页端上传），在仓库 `Settings → Pages` 确认从 `main` 分支根目录部署。
3. **开启 OpenReview 网页内嵌评论区（Giscus）**：
   - 仓库 `Settings → General → Features` 勾选 **Discussions**；
   - 在仓库 **Discussions** 新建分类 `Task Reviews`（推荐）；
   - 打开 [https://giscus.app/zh-CN](https://giscus.app/zh-CN) 输入你的仓库名，复制 `data-repo-id` 和 `data-category-id` 填入 `config.js` 并将 `giscus.enabled` 改为 `true`，再推送一次即可。
