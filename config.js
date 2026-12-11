// ============================================================================
// AtlasBench² 站点配置文件（静态纯前端，集中管理仓库、Giscus 与版本）
// ============================================================================
window.SCIMODEL_CONFIG = {
  siteName: "AtlasBench²",
  siteSubtitle: "AI4Sci 科学星图 · 沙盒实跑取证 · 联合 OpenReview 元基准",

  // 1. GitHub 仓库信息（更改组织/仓库名或绑定自定义域名时同步更新此处）
  repoOwner: "SciModel",
  repoName: "SciModel.github.io",
  defaultBranch: "main",

  // 2. 网页内嵌 OpenReview 评论区（Giscus，基于 GitHub Discussions）
  // 仓库更名或迁移后，需在 https://giscus.app 重新核对 repo / repoId / categoryId
  giscus: {
    enabled: true,
    repo: "SciModel/SciModel.github.io",
    repoId: "R_kgDOWNqp6A",
    category: "General",
    categoryId: "DIC_kwDOWNqp6M4DNGs7",
    termPrefix: "AtlasBench2-Task-",
    lang: "zh-CN"
  },

  // 3. 外网 IP 机提交中转接口（二期接入 FastAPI + HTTPS 后填写）
  submitApiUrl: "",

  // 4. 星图与元基准版本
  atlasVersion: "v0.1",
  atlasDate: "2026-12-11"
};
window.ATLASBENCH2_CONFIG = window.SCIMODEL_CONFIG;
