Status: open
Type: task
Blocked by: 04（已 resolved）；顺序边 13, 16
AFK

# 实装：富内容节点槽

## Question

按 04 号票 `## Answer` 的 API 定稿实装富内容节点：

1. 渲染层组件注册位与节点档位（现有三段式 / 整节点内容）落地；内容组件 props 契约。
2. 尺寸权威打通：`nodeSize` 富节点分支、`ExternalNodeChange.width/height` 摄入、`LayoutEntry` 持久化、命中/框选/包围盒/适配全链一致。
3. 端口与边锚点：富节点左右缘垂直中心锚定；`portPositions` / `link-render` / `hittest` / 箭头数学同步；零端口边表达按定稿。
4. 文档：`docs/usage.md` 新节（样例+边界），英文镜像同票补。
5. 测试：kernel 纯函数（尺寸/命中/锚点）+ jsdom 渲染（内容挂载/卸载、档位切换）；`npm run check` 全绿，`dist` 本票不重建（发版票统一）。
6. playground：`content-nodes.html/js`（图片预览节点固定尺寸 + 网格视图节点经 `applyExternal` 切尺寸），挂 `hub.html` 索引——04 §7 指定交付物，非可选。

边界：kernel 零 Svelte 依赖；存量三段式节点零行为变化（缺省不启用富档）。

## Notes

- 2026-10-29：抢跑实装的部分改动已回退；存档 `.scratch/observation-window/spikes/11-rich-node-partial.patch`（含 `node-components.ts` 副本）。未验证，重启时以 04 `## Answer` 为准。
