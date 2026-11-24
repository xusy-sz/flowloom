# 04: 指针拖动缺省 + input.pointer

**What to build:** 缺省空画布 plain 左键拖 = 平移；Ctrl+左键拖 = 替换框选；Shift+左键拖 = 追加框选；plain 点空白 = 清选区。宿主可用 `CanvasView.input.pointer.emptyDrag = 'box'` 逐字回到旧行为（plain 拖 = 框选、Ctrl/Shift 追加）。指针配置进 `input.pointer`，由 controller 槽承接，画布声明式绑定。

**Blocked by:** 03.

**Status:** resolved
**Resolved:** 2026-11-24

- [ ] `input.pointer` 类型与缺省 `{ emptyDrag: 'pan', boxModifier: 'ctrl' }`；undefined 不碰槽、部分对象只覆盖指定项、卸载/回 undefined 恢复挂载前的槽值；多画布互不串扰。
- [ ] 只有左键命中空白才进入平移路由（复用既有复合命中：端口→节点→中继点→边→组→空白）；命中节点/端口/中继点/边/组时既有行为逐字不变。
- [ ] 缺省档：plain 拖空白 = 平移（视口动、图零写/零快照、选区不变）；Ctrl+拖空白 = 替换框选（按下清现选、空基底起框）；Shift+拖空白 = 追加框选；plain 点空白（总位移 ≤3px）= 清选区；双击空白仍开节点搜索。
- [ ] `emptyDrag: 'box'`：plain 拖空白 = 框选、Ctrl/Shift 追加、plain 点空白清选区；`boxModifier` 在该档忽略；旧行为回归钉逐条通过。
- [ ] `boxModifier` 缺省 `'ctrl'`，可选 `'meta'` / `'alt'`；macOS 用 Ctrl+左键常被系统当右键，文档给 `'meta'` 样例。
- [ ] 中键/空格+拖平移、只读下的平移/框选/清选区/出口键、悬停 tooltip、右键菜单、小地图、LOD、剔除、动画均不回归。
- [ ] 画布根带 `data-fl-empty-drag="pan"` 钩（仅该档出现）供宿主 CSS；库不强制整块 `cursor: grab`，拖拽中沿用既有 `grabbing`；触摸缺省平移、框选需宿主设 `'box'`（不做触摸专用手势），写进文档。
- [ ] jsdom + 真浏览器 P1（plain 拖=平移、选区不变）、P2（Ctrl 替换 / Shift 追加、节点修饰语义不变）、P3（点空白清选区、≤3px 容差、拖节点/组/边/端口不回归）；P4（`box` 档逐字兼容）单测/回归；`npm run check` 全绿。
- [ ] usage 指针节：`input.pointer`、两种缺省、修饰键、点击清选区、光标钩、触摸/macOS 限制。

## Answer（2026-11-24 实装完成）

指针拖动缺省 + `input.pointer` 交付：缺省 `emptyDrag:'pan'`——plain 空白拖=平移、
Ctrl/`boxModifier` 拖=替换框选、Shift 拖=追加、plain 点空白（总位移 ≤3px）=清选区、>3px 起
平移、双击空白仍开搜索；`emptyDrag:'box'` 逐字回到 1.33.0（plain 拖=框选、Ctrl/Shift 追加、
`boxModifier` 忽略）。只有复合命中空白才进平移路由，命中节点/端口/中继点/边/组时既有行为
逐字不变；`data-fl-empty-drag="pan"` 仅 pan 档；macOS `'meta'` 样例、触摸缺省平移/框选需
`'box'`、只读面与零图写/零快照写进 usage。controller 增 `setInputPointer`/`getInputPointer`/
`getContextHitAt`；声明式槽 undefined 不碰、部分覆盖、卸载恢复、多画布隔离。

提交：`8565dd2`；合并：`8592d46`（merge ticket 04）。
