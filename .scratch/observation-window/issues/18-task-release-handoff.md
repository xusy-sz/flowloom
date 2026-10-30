Status: open
Type: task
Blocked by: 17, 20, 22
AFK

# 发版与下游交接

## Question

八项能力全绿后收口发版：

1. **semver 判定**：全部加法（新 props/方法/字段）→ minor（1.33.0）；逐条核有没有行为变化（`nodeSize` 富节点分支、默认关闭的 culling/animation/readOnly/lod 是否真零变化）。
2. **文档面**：`docs/usage.md`（中文源）+ `docs/usage.en.md`（镜像）+ `README.md` / `README.zh-CN.md` 功能表；八项能力各一节（声明样例 + 边界）。
3. **dist**：`npm run dist:build` 重建四件套并提交；核 `dist/kernel.js` 零依赖、`svelte.js` 仅 bare svelte。
4. **CHANGELOG**：1.33.0 条目，按既有体例（动机/API/边界/测试数/dist 说明）。
5. **下游交接单**：给 agent-labeling 的升级说明——钉住的版本、需要的 props/方法清单（含 `cull` 圈大小、`lod` 阈值与 `selectionFull`、`lift` 的 `maxSize`/`margin`、`animation.lift` 的 shape/duration/easing、`controller.lift/closeLift/getLiftedId`、`ExternalNodeChange.below`/`controller.stackNodes`）、替代掉的自研补丁、观察窗 demo 页链接；以及回 agent-labeling 08 号票要写的 G 项答案索引（G1 已由用户拍板：树归宿主）。
