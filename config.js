// ============================================================================
// SciModel 站点配置文件（已为你预填仓库 zzjw0611/SciModel.github.io）
// ============================================================================
window.SCIMODEL_CONFIG = {
  siteName: "SciModel",
  siteSubtitle: "AI4Sci 开放科学基准星图与 OpenReview 同行审议平台",

  // 1. GitHub 仓库信息（已按你的仓库预填）
  repoOwner: "zzjw0611",
  repoName: "SciModel.github.io",
  defaultBranch: "main",

  // 2. 网页内嵌 OpenReview 评论区（Giscus，基于 GitHub Discussions）
  // 第 4 步开启 Discussions 并去 https://giscus.app/zh-CN 复制 repoId 和 categoryId 填入此处，然后把 enabled 改为 true
  giscus: {
    enabled: false,
    repo: "zzjw0611/SciModel.github.io",
    repoId: "",
    category: "Task Reviews",
    categoryId: "",
    lang: "zh-CN"
  },

  // 3. 外网 IP 机提交中转接口（二期接入 FastAPI + HTTPS 后填写）
  submitApiUrl: "",

  // 4. 星图底座信息（只读，随 V9.8 冻结）
  atlasVersion: "V9.8",
  atlasDate: "2026-12-09"
};
