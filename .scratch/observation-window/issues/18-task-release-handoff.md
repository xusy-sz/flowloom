Status: resolved
Type: task
Blocked by: 17, 20, 22
AFK
Resolved: 2026-10-30

# 发版与下游交接

## Question

八项能力全绿后收口发版：

1. **semver 判定**：全部加法（新 props/方法/字段）→ minor（1.33.0）；逐条核有没有行为变化（`nodeSize` 富节点分支、默认关闭的 culling/animation/readOnly/lod 是否真零变化）。
2. **文档面**：`docs/usage.md`（中文源）+ `docs/usage.en.md`（镜像）+ `README.md` / `README.zh-CN.md` 功能表；八项能力各一节（声明样例 + 边界）。
3. **dist**：`npm run dist:build` 重建四件套并提交；核 `dist/kernel.js` 零依赖、`svelte.js` 仅 bare svelte。
4. **CHANGELOG**：1.33.0 条目，按既有体例（动机/API/边界/测试数/dist 说明）。
5. **下游交接单**：给 agent-labeling 的升级说明——钉住的版本、需要的 props/方法清单（含 `cull` 圈大小、`lod` 阈值与 `selectionFull`、`lift` 的 `maxSize`/`margin`、`animation.lift` 的 shape/duration/easing、`controller.lift/closeLift/getLiftedId`、`ExternalNodeChange.below`/`controller.stackNodes`）、替代掉的自研补丁、观察窗 demo 页链接；以及回 agent-labeling 08 号票要写的 G 项答案索引（G1 已由用户拍板：树归宿主）。

## Answer（2026-10-30）

**版本与 semver**：`1.33.0`（minor；`npm version 1.33.0 --no-git-tag-version`，`package.json` 与 `package-lock.json` 一致，未建 tag）。逐条审计后八项能力的公共新增全部为加法：`focus` prop + `data-fl-focus*`/`data-fl-dim`；`below`/`stackNodes`；`chrome`/`defaultSize`/`nodeComponents`/`ExternalNodeChange.width/height`；`readOnly`/`setReadOnly`/`isReadOnly`/`data-fl-read-only`；`animation`/`animate`/驱动缝/`viewportLimits`；`cull` + 挂载计数 + `PortWorld.nodeIndex`；`lod` + `data-fl-lod`；`lift`/`lift()`/`closeLift()`/`getLiftedId()`/`data-fl-lift*` + `animation.lift` v2。无破坏性变更。

**行为变化审计（诚实结果）**：默认关闭的声明面均以「DOM 逐字同今天」基线测试钉住——不传 `focus`/`cull`/`lod`/`lift`/`animation`/`readOnly` 零变化；`chrome`/`defaultSize` 未声明零变化；`below`/`width`/`height` 为新增字段，旧变更单零变化。**两处无条件加法 DOM 钩**（非破坏，但默认 DOM 确有新增）：①画布根 `data-fl-mounted-node-count` 与 `.fl-edges` 的 `data-fl-mounted-edge-count` 恒在（剔除关时=图总数）；②端口点恒带 `data-fl-node`/`data-fl-type`。另有一处只影响入场动画路径的修正：`flNodeTransition` 两腿皆 0ms 时直接返回同步 `{duration:0}`（票 15 顺带；不传 `{animate}` 不可达）。已在 CHANGELOG 1.33.0 条明写。

**文档面**：`docs/usage.md`（源）+ `docs/usage.en.md`（镜像，同结构）——新增「观察窗能力一览」跨引表（八项带锚点）；三处原为节内粗体的能力升为独立 `##` 节并进 TOC：「聚焦与调暗」（原在节点呈现定制）、「增量布局」（原在排布与对齐）、「只读姿态」（原在外部数据源接入，移到该节之后）；八项各有声明样例 + 边界；清掉过期表述（「`controller.animate` 尚未提供」「lift 效果归后续票」）与文档内票号口径；演示清单补 `observation.html`（content-nodes/cull/lod 已在册）。`README.md` / `README.zh-CN.md` 功能表新增「富内容节点」「观察窗与直播流」「大规模性能」三行（覆盖八项），演示页数 21→25 并点名 `observation.html`。`format:check` 过。

**dist**：`npm run dist:build` 重建并提交四件（`dist/index.js` / `dist/kernel.js` / `dist/svelte.js` / `dist/tokens.css`；本次 diff 实际只 kernel/svelte 两件——index 门面与 tokens 逐字节未变）。机械核验：`dist/kernel.js` 零 import；`dist/svelte.js` 只引 bare `svelte` 子路径（`svelte`/`svelte/internal/client`/`svelte/reactivity`/`svelte/store`/`svelte/internal/disclose-version`）+ 相对 `./kernel.js`；目录恰四件；`tokens.css` 与 `src/svelte/tokens.css` `cmp` 逐字节同。`src/dist-shape.test.ts` 随 `npm run check` 全绿。

**CHANGELOG**：六个 `## 未发布 — 票 N…` 块合并为单条 `## 1.33.0 — 观察窗能力八件（富内容 / 动画 / 聚焦 / 只读 / 剔除 / 增量布局 / 缩放档 / 抬升查看）（2026-10-30）`：动机 → 行为变化审计 → 八项逐条 API/边界（补入票 13 focus/dim）→ 验收载体（票 17，非库面）→ 接缝总览 → 文档与演示 → 测试数/dist 说明；历史条目零改写，`未发布` 标题清零。

**下游交接**：`.scratch/observation-window/handoff-1.33.0.md`——钉 `flowloom@1.33.0`（`feat/observation-window`）；九项公共面逐条给一句话用法 + `docs/usage.md` 锚点；明确「无需 fork/私有补丁」；dist 四件 vs 源码消费；demo `playground/observation.html`；G1–G9 索引（G1 树归宿主=用户拍板；G2/G3/G5–G8 宿主；G4 宿主 + 内容组件原语；G9 库动画 API）。

**门禁（最终）**：`npm run check` 全绿——124 文件 / 1167 测试（1.32.1 基线 843）、typecheck/lint/format 全过、code_limits 0 违规 0 豁免；`npm run dist:build` 后再次 `npm run check` 全绿；`npm run play:build` 通过。合并 `feat/observation-window`（tip `f27d2bd`，票 17 真浏览器复验：19/19 断言、浅深两主题实拍）后复跑同面全绿。
