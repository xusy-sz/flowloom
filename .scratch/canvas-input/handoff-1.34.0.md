# flowloom 1.34.0 下游交接单（canvas-input：键盘出口 / 条件键位 / 指针拖动缺省）

Status: 交接单（跨仓说明，不进发布包） · 2026-11-24

## 钉住的版本

- `flowloom@1.34.0`，git ref `feat/canvas-input`（已合并到发布树；`package.json` version=1.34.0）。
- 分发面=入仓 `dist/` 四件套（`index.js` / `kernel.js` / `svelte.js` / `tokens.css`）或源码四键（`flowloom` / `flowloom/kernel` / `flowloom/svelte` / `flowloom/tokens.css`）。
- **不需要 fork，也不需要私有补丁。** 键盘出口、焦点环、Tab 开关、条件键位与指针缺省全部已成公共面；此前为绕过画布键盘陷阱自建的 workaround（`commands.unbind` 两个 Tab 组合键、宿主外层 Esc 监听等）应换成下列 props/命令。
- 版本口径（维护者 2026-11-24 钉）：**1.34.0 = minor + 行为审计**，不是 major。理由：新增公共 API 全部为加法（新 prop/字段/方法/命令/token/DOM 钩），无类型或序列化破坏；唯二 breaking 面是交互缺省（指针拖动、Esc 空态出口）与键盘焦点环可见，均可在不改宿主代码的前提下显式回退/覆盖，并在 `CHANGELOG.md` 1.34.0「行为变化审计」逐条披露。ADR：`docs/adr/0001-condition-key-bindings.md`、`0002-canvas-keyboard-exit.md`、`0003-pointer-empty-drag-default.md`。

## 本版新公共面（逐项）

| 能力 | 用法一句话 | 文档锚点 |
|---|---|---|
| `CanvasView.input.keyboard.tabTraversal` | `input={{ keyboard: { tabTraversal: false } }}`；缺省 `true`=Tab/Shift+Tab 图序遍历，`false`=原生 tab 序穿过画布（画布内控件/折叠钮成为正常 tab stop） | [输入配置](../../docs/usage.md#输入配置input) |
| `CanvasView.input.pointer.emptyDrag` / `boxModifier` | `input={{ pointer: { emptyDrag: 'pan', boxModifier: 'ctrl' } }}`；`emptyDrag:'box'` 逐字回到 1.33.0；`boxModifier` 可 `'ctrl'`/`'meta'`/`'alt'` | [输入配置](../../docs/usage.md#输入配置input) |
| `KeyBinding.condition` + `TAB_TRAVERSAL_CONDITION` | 绑定带可序列化生效条件；默认 Tab/Shift+Tab 两条带 `condition:'tabTraversal'`；宿主自绑无条件 Tab 不受开关影响 | [输入配置](../../docs/usage.md#输入配置input) |
| `commands.bind(combo, id, scope?, condition?)` | 第 4 参=条件名；条件关闭只让携该条件的绑定不参与 `match`，绑定仍在表里并可序列化 | [输入配置](../../docs/usage.md#输入配置input) |
| `commands.setCondition(name, enabled)` / `isConditionEnabled(name)` | 条件名缺省全开（含宿主自定义名）；关闭/查询均零快照零通知 | [输入配置](../../docs/usage.md#输入配置input) |
| `fl:exit-canvas` / `fl:exit-canvas-backward` | 向前/向后出口命令；无头 no-op，`CanvasView` 挂载后为 DOM 焦点转移；只读下可用；可 `bind`/`unbind`/换绑 | [画布出口](../../docs/usage.md#无障碍键盘与-aria) |
| Esc 三层 / Shift+Esc | 有手势→取消、有选区→清选区、都无→向前出口（不修改选区）；Shift+Esc 向后，有手势 no-op；宿主改绑 plain Esc 后完全接管 | [画布出口](../../docs/usage.md#无障碍键盘与-aria) |
| `--fl-focus-ring` | 画布根 `:focus-visible` 2px 内缩 outline；缺省别名 `--fl-selection`（深色自动跟随）；鼠标点选不出现 | [画布出口](../../docs/usage.md#无障碍键盘与-aria) |
| `data-fl-empty-drag="pan"` | 仅 `emptyDrag:'pan'` 档挂在画布根，供宿主 CSS 自定光标；库不强制整块 `cursor: grab` | [输入配置](../../docs/usage.md#输入配置input) |
| `controller.setInputPointer(pointer?)` / `getInputPointer()` | 指针配置槽；部分对象按缺省归一（未指定键取缺省），`undefined`=pan/ctrl；读面两键恒有值 | [API 参考](../../docs/usage.md#api-参考) |
| `controller.getContextHitAt(x, y)` | 画布本地屏幕点复合命中（端口→节点→中继点→边→组→空白），与右键菜单同源；空白拖动路由只用来判「是否空白」 | [API 参考](../../docs/usage.md#api-参考) |
| 键位存档可选 `condition` | `serializeKeyBindings`/`parseKeyBindings` 往返保留；`KEYBINDINGS_DOC_VERSION` 不变，旧档照常解析 | [输入配置](../../docs/usage.md#输入配置input) |
| `CanvasInput` 类型族 + `DEFAULT_INPUT_POINTER` / `resolveInputPointer` | `flowloom/svelte` type/值导出；宿主组装配置或做类型注解时用 | [API 参考](../../docs/usage.md#api-参考) |

## 升级迁移（必读）

1. **指针缺省翻转（breaking 交互缺省）**：不传 `input.pointer` 的宿主升级后，空画布 plain 左键拖从框选变平移；`boxModifier`（缺省 Ctrl）+拖从**追加**框选变**替换**框选；Shift+拖仍是追加。要逐字保留 1.33.0 行为：`<CanvasView {controller} input={{ pointer: { emptyDrag: 'box' } }} />`（该档 `boxModifier` 忽略）。macOS 需要框选时设 `boxModifier:'meta'`（Ctrl+左键常被系统当右键）；触摸宿主需要框选时同样设 `emptyDrag:'box'`。
2. **Esc 空态出口**：1.33.0 中「无手势、无选区按 Esc」无操作；本版起为向前出口（有手势/有选区两层语义不变）。依赖旧无操作语义的宿主把 plain Esc 改绑到自家命令（含 no-op 命令）即可完全接管；Shift+Esc 与两条出口命令同样可换绑。
3. **焦点环**：键盘聚焦画布根出现 2px token 色环（鼠标不出现）。不需要的宿主可覆写 `--fl-focus-ring` 或 `.fl-canvas:focus-visible`，但建议保留无障碍修复。
4. **条件 API**：普通宿主只碰 `input.keyboard.tabTraversal`；只有自定义键位宿主才需要 `condition` / `setCondition` / `isConditionEnabled`。旧键位档无需迁移（新增字段可选）。
5. **行为不变面**：点/拖节点、端口、边、中继点、组；中键/空格+拖平移；双击空白搜索；widget/卫星件键盘隔离；只读下的看/选/缩放/平移/出口；键位表其余默认绑定——全部逐字不变。

## 如何 vendor

- **dist 四件（推荐）**：拷 `dist/index.js`、`dist/kernel.js`、`dist/svelte.js`、`dist/tokens.css` 到宿主 vendor 目录；`svelte` 说明符保持 external（宿主自供 peer `svelte ^5`）；`dist/svelte.js` 内部只相对引用 `./kernel.js`，四件同拷即闭合。纯浏览器 ESM，宿主构建管线零 Svelte 编译知识；`dist/kernel.js` 零 import。重建=`npm run dist:build`（只在版本 bump 时）。
- **源码消费**：`exports` 源码四键 → `src` 树；`.svelte` 组件与 `.svelte.ts` runes 模块必须过 Svelte 编译器（见 [`docs/usage.md`「dist 入口与源码消费」](../../docs/usage.md#dist-入口与源码消费)）。TS 类型只能走源码键（v1 dist 不带 `.d.ts`）。
- tokens：dist 路引 `<flowloom>/dist/tokens.css`（源码路 `src/svelte/tokens.css`）；主题属性挂 `<html data-fl-theme="dark|light">`。本版新增 `--fl-focus-ring` 已随 tokens 四件同发。

## 演示与取证

- `playground/a11y.html`（`npm run play` → `http://localhost:5199/a11y.html`；枢纽 `playground/hub.html`）：键盘全链 + aria 读数 + Tab 遍历开关（`#fl-tab-toggle`）+ 指针 pan/box 档（`#fl-pointer-toggle`）+ 画布前入口按钮（`#fl-enter`）与画布后探针（`#fl-after-canvas`）。
- 取证句柄 `window.flDemo`：`controller`（直接读 `getViewport()` / `getSelectionState()` / `commands.bindings()` / `isConditionEnabled()`）、`setTabTraversal(bool)`、`setEmptyDrag('pan'|'box')`。
- 本版真浏览器（CDP/Chromium 148，经 HTTP 服务）复验：Tab 开关 22/22、出口与焦点环 16/16、指针 P1–P4 29/29，三份 harness 均零页面 JS 异常、零 console error。V1–V3 + P1–P3 由 harness 覆盖，V4 由 usage 无障碍节交付；P4 `box` 回归档同场验证。
- 其他相关页：`playground/index.html`（基础交互）、`playground/observation.html`（观察窗八项能力，回归面）。

## 下游下限提升（lattice / lar）

- 两仓 vendor manifest 的 `FLOWLOOM_MIN_VERSION` 提到 `>=1.34.0`；若保留旧的空画布框选缺省，同时显式设 `input={{ pointer: { emptyDrag: 'box' } }}`。
- lattice 的 LF-82 键盘陷阱 workaround（`commands.unbind` 两个 Tab 组合键）删除，改用 `input.keyboard.tabTraversal=false`（需要原生 Tab 穿过）或保留缺省开关（需要图序遍历）；画布入口的 skip link / 入口按钮仍归宿主装配，样例见 [`docs/usage.md`「宿主入口」](../../docs/usage.md#宿主入口skip-link--入口按钮)。
- lar 若在宿主层接管 Esc（外层关闭面板/取消选择），把 plain Esc 改绑到自家命令即可保留接管；否则本版会先用三层出口向前离开画布。

## 验收结论

- 版本：`package.json` / `package-lock.json`（root + `packages[""]`）= 1.34.0；CHANGELOG 1.34.0 行为审计、三份 ADR、usage 双语、README 双语、spec 交付记录、票 01–05 resolved 同批收口。
- 门禁：`npm run check` 全绿（130 文件 / 1237 测试，code_limits 0 违规）；`npm run dist:build` 四件套重建并断言通过（`kernel.js` 零 import、`svelte.js` 只引 bare `svelte`、tokens 与源码逐字节同）；`npm run play:build` 通过。
