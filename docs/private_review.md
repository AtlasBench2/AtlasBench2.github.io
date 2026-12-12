# 独立初评（附录 C）

请通过邀请函中约定的私密渠道单独交回评审表。初评期间不在公开 Issue、Discussion 或 Git 历史中存放评审内容。

召集人核对身份和利益冲突，为每位专家分配跨语言一致的 `reviewer_id`，确认无利益冲突后记录 `coi_clear: true`。同一 `revision_id` 至少两份独立初评冻结后，一次性发布 `human_reviews`、`revealed_at` 和 AI 参考分，阶段改为 `revealed`，开放讨论。终裁人使用独立的 `meta_reviewer_id`；终裁时同步填写 `decided_at`、`rationale`、`verdict` 和同值的 `certification_decision`，阶段改为 `decided`。

## 1. 评审对象与利益冲突声明（COI / Recusal）
- **任务 ID / Revision**: ``
- **绑定星图节点 / 轨道**: ``（`ai_track` / `science_track`）
- **评审者姓名与研究领域**:
- **利益冲突声明**: [ ] 我确认非本任务原作者、改编者或直接利益相关方

## 2. 四维质量画像（1–5 分；1 不成立 / 3 基本合格线 / 5 充分成立）
- **S（科学有效性）**: `/ 5`
- **V（科学价值）**: `/ 5`
- **M（能力测量匹配）**: `/ 5`
- **R（可复现与可复核）**: `/ 5`

## 3. 文本四件套（每条核心判断请尽量附文件/行号或轨迹 `event_id` 锚点）
- **Summary（1–2 句）**:
- **Strengths（1–3 条，附证据锚点）**:
  -
- **Weaknesses（1–3 条，标明 `[阻断认证 · S/V/M/R]` 或 `[改进建议 · S/V/M/R]`）**:
  -
- **Questions（1–3 条，给 Rebuttal 的具体核实问题；无则填“无”）**:
  -

## 4. 总体推荐分（Rating）与置信度（Confidence）
> **联动底线**：给 `Rating ≥ 4` 必须同时满足 `S/V/M/R` 均 `≥ 3` 且无未解决阻断项；若任一维 `≤ 2` 应给 Rating 1 或 2。

- **Rating（1 Reject / 2 Revision / 3 Borderline / 4 Accept / 5 Strong Accept）**:
- **Confidence（1–5）**:
- **已核查范围（Checked Scope）**:
- **未核查范围（Unchecked Scope）**:
