// ============================================================================
// SciModel 站点配置文件（已绑定组织仓库 SciModel/SciModel.github.io）
// ============================================================================
window.SCIMODEL_CONFIG = {
  siteName: "SciModel",
  siteSubtitle: "AI4Sci 开放科学基准星图与 OpenReview 同行审议平台",

  // 1. GitHub 仓库信息（已按 SciModel 组织站点配置）
  repoOwner: "SciModel",
  repoName: "SciModel.github.io",
  defaultBranch: "main",

  // 2. 网页内嵌 OpenReview 评论区（Giscus，基于 GitHub Discussions）
  // 已自动启用并填入仓库 repoId 与 General 分类 categoryId（在 GitHub 网页端为 SciModel 组织安装完 giscus App 即可直接发帖）
  giscus: {
    enabled: true,
    repo: "SciModel/SciModel.github.io",
    repoId: "R_kgDOWNqp6A",
    category: "General",
    categoryId: "DIC_kwDOWNqp6M4DNGs7",
    lang: "zh-CN"
  },

  // 3. 外网 IP 机提交中转接口（二期接入 FastAPI + HTTPS 后填写）
  submitApiUrl: "",

  // 4. 星图底座信息（只读，随 V9.8 冻结）
  atlasVersion: "V9.8",
  atlasDate: "2026-12-09"
};
