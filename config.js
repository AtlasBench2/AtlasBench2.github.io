// ============================================================================
// AtlasBench² 站点配置文件（静态纯前端，集中管理仓库、Giscus 与版本）
// ============================================================================
window.SCIMODEL_CONFIG = {
  siteName: "AtlasBench²",
  siteSubtitle: "AI4Sci 科学星图 · 沙盒实跑取证 · 联合 OpenReview 元基准",

  // 1. GitHub 仓库信息（已绑定 AtlasBench2 组织站点）
  repoOwner: "AtlasBench2",
  repoName: "AtlasBench2.github.io",
  defaultBranch: "main",

  // 2. 网页内嵌 OpenReview 评论区（Giscus，基于 GitHub Discussions）
  giscus: {
    enabled: true,
    repo: "AtlasBench2/AtlasBench2.github.io",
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
