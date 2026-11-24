Status: resolved
Type: task
Blocked by: 11, 12, 13, 14, 15, 16, 20, 22
AFK
Resolved: 2026-10-30

# 观察窗验收载体

## Question

按八项能力落地后的公共 API，在 `playground/` 做一张观察窗验收页（非库面，进 `hub.html` 索引），用假 manifest 流走完构想 v2：

- 视频输入 → 抽帧节点 → 一排帧图片节点 → 每帧向右长出网格视图节点 → `update` 后结果节点。
- 点击节点置中放大（含处理结果预览图切换）；左右箭头跳根/最新；右键「从这里开始看」（宿主菜单项，同页切换 + 面包屑）；历史一次性瞬现，新事件做动画。
- 只读：选择/聚焦/缩放/平移可用，编辑入口全锁。
- 剔除：滚出视口的图片节点卸载（DOM 计数读数），点回时重挂；缩到全貌档节点切低配（阈值按 19 定稿）；选中只保留选中视觉（`selectionFull:false`），不在原地回全量。
- 抬升查看：全貌档**双击 / Enter** 低配节点 → 按 21 定稿的细节卡（底层块保持低配，卡片是唯一全量渲染）；Esc / 点背板收起，焦点回画布；挂载计数不变，卡片内容挂/卸与底层回基线。
- 增量布局：流式追加用 `ExternalNodeChange.below` 串列（**不手算 y**，尺寸走库的 `nodeSize` 派生）、列首用 `x` 覆写钉列边界；中间插入/删头之后 `controller.stackNodes(ids, { top })` 收列。断言：既有节点坐标零变化、reroute 零清空、快照栈零增长。

验收面：`npm run play:build` 冒烟 + 真浏览器（puppeteer-core + 系统 Edge headless，脚本住仓外 temp，票 45/46 先例）功能读数 + 浅深两主题实拍；jsdom 零新增（playground 不入单测面）。产出：页面 + 接线脚本 + 验收记录写 `## Answer`。

## Answer

**载体已落地（2026-10-30）**：`playground/observation.html` + 16 个宿主侧模块（`observation.js` 门面、
`observation-scene.js` 假 manifest/几何、`observation-stream.js` 流与列重码、`observation-state.svelte.js`
+ `observation-canvas.svelte` + 两个内容组件、`observation-navigator.js` 聚焦/镜头/结果预览、`observation-panel.js`
控制面板、`observation-assertions.js` 不变量账本、`observation-snapshot-probe.js` 快照深度探针、
`observation-probes.js` 剔除/只读/抬升探针、`observation-readouts.js` 读数、`observation-art.js` 假帧图、
`observation-hash.js`/`observation-gestures.js`/`observation-content-lifecycle.js` 取证件、`observation.css`），
并挂进 `playground/hub.html`。页面全走公共面（props + controller 门面），零库码改动。

八项能力的同场验收读法：

- **富内容 + 增量布局**：帧/网格节点 `chrome:'content'`（`defaultSize` 300×180 / 240×180），列首 `x` 覆写钉列边界、
  其余 `below` 串列（不手算 y）；中间插入与删列首后 `controller.stackNodes(ids, { top })` 收列。
  每批流事件后 `observation-assertions.js` 记账三条不变量——既有坐标零变化（`stackNodes` 点名的列成员除外）、
  reroute 零清空、`applyExternal` 路径快照零增长（列重码恰 +1）。
- **动画**：历史一次性静默灌入；新事件 `applyExternal(changes, { animate: true })`；镜头走显式
  `controller.animate({ to: { kind: 'ids', ids } })`（入场配置 `camera.enabled:false`，避免同频道互替）。
- **focus/dim**：点节点按宿主父表推导谱系 → `focus` 属性集（链上亮、其余宿主 CSS 调暗）；镜头同时飞到点中节点。
- **只读**：`readOnly:true` 常开；点选/框选/缩放/平移/聚焦照常，编辑入口全锁；页内「只读探针」合成拖动并核对图签名不变。
- **剔除 + 缩放档**：`cull:true`、`lod:true`、`lod.selectionFull:false`；读数区给 `data-fl-mounted-node-count`/
  `data-fl-mounted-edge-count`/逐档计数/内容组件实例数；「剔除探针」平移到别处再回，核对挂载数下降与回基线。
- **抬升查看**：全貌档双击/Enter 低配块开卡（底层保 `data-fl-lod='low'`）；Esc/背板关闭、焦点回画布；
  「抬升探针」反复开/关核对挂载数不变、卡片内容挂/卸 1:1、开卡后 `data-fl-mounted-node-count` 不变。
- **取证句柄**：`window.flObservation` 暴露 `assertions.summary()`、`probes.cullRoundTrip()/readOnlyProbe()/liftCycle()`、
  读数快照与控制器引用，供票 45/46 的浏览器脚本直接断言。

**验收执行（诚实记录）**：

- `npm run check` 全绿（1167/1167 既有测试不动——playground 不入单测面，jsdom 零新增）。
- `npm run play:build` 过；另起 dev server 逐模块 200 冒烟（`observation.html`、门面、画布组件、内容组件、面板、探针全部解析）。
- **真浏览器复验（补拍，2026-10-30）**：环境里发现 Playwright 自带的 Chromium 148（`~/.cache/ms-playwright/chromium-1223`），
  以 CDP 直驱（Node 内置 WebSocket，脚本住仓外 `/tmp`）跑了 `npm run play` 的源版本页面：**零 JS 异常**；
  启动 6/6 断言通过；`cullRoundTrip` 8→0→8（内容组件 6→0→6）；`readOnlyProbe` 拖动/删除/改名/连线四入口全拦、哈希不变、零快照；
  `overview` scale 0.25 → 全 9 节点低配；`liftCycle(2)` 反复开/关内容组件挂/卸 1:1（14/14）、挂载数不变、底层保 `low`；
  跑完 19/19 断言全过。浅深两主题实拍存 `spikes/observation-light.png` / `observation-dark.png`。
  仍未做的：puppeteer-core + 系统 Edge 的既有 45/46 脚本口径（本环境无该二进制，CDP 直驱等价覆盖）。
