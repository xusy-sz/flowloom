# Spec：画布输入契约（键盘出口 / 条件键位 / 指针拖动）

Label: spec · Status: accepted 2026-11-24 · Effort: `canvas-input` · 基线：flowloom 1.33.0 `a66ee67`

来源：lattice 上游件 LF-82（lattice 仓 `docs/handoff/2026-11-24-lattice-flowloom画布键盘陷阱.md`）
+ 2026-11-24 用户指针习惯（空画布左键拖=平移）。

## 1. 问题

### 1.1 键盘（LF-82，已实机复现）

画布根是 `div.fl-canvas[tabindex=0][role=application]`，把 Tab/Shift+Tab 绑成节点遍历，
持焦点时 `outline: none` 且无出口键：

- Tab 第 4 次进画布后，后续 Tab 全部停在画布根，`aria-activedescendant` 在节点间循环；
  Shift+Tab 同样；Esc、F6 都不移出焦点。
- Esc 无手势时会清空选区（不是空操作）；有手势时才取消手势。
- 键盘聚焦命中 `:focus-visible`，但计算样式 `outline-style: none`，无可见焦点环。
- `role="application"` 承诺库自己管键盘，却没有出口（WCAG 2.1.2 keyboard trap）。
- 报告 §3 的 workaround（`commands.unbind` 两个 Tab 组合键）实测有效，但不是修复。

### 1.2 指针（2026-11-24 用户习惯）

空画布左键拖动现在是框选；平移只能靠空格+拖、中键拖或小地图。第一用户（维护者本人）
习惯空画布左键拖=平移，日常误框选。缺省应翻成平移，框选退到 Ctrl+拖。

## 2. 目标

1. **键盘出口**：画布聚焦且无手势时，Esc 三层（手势→取消、选区→清选区、都无→向前出口）；
   Shift+Esc 向后出口；出口命令可换绑。
2. **焦点环**：画布根 `:focus-visible` 可见、token 化、鼠标点选不出现。
3. **Tab 遍历开关**：语义化开关，缺省开；关闭时 Tab/Shift+Tab 不消费、原生穿过。
4. **条件键位**：绑定带可序列化生效条件；开关关闭时绑定仍在表里、可序列化、不参与匹配。
5. **指针缺省**：空画布 plain 左键拖=平移；Ctrl+拖=替换框选；Shift+拖=追加框选；
   plain 点空白=清选区；`emptyDrag:'box'` 可逐字回到旧行为。
6. **配置收口**：新增输入设置统一进 `CanvasView.input`；一次发布。

## 3. 非目标

- 不做库内「进入画布」按钮/跳过链接（宿主用 skip link / `input.keyboard.tabTraversal`
  自行装配；V4 文档给样例）。
- 不改 `role="application"` 语义。
- 不实现正 `tabindex` 重排或 shadow DOM 穿透的完整顺序导航。
- 不做手型/选择工具模式、不做触摸专用框选、不做双指平移。
- 不改 Tab 遍历的键位（仍 Tab/Shift+Tab），不删除框选。
- 不支持多 CanvasView 共享同一 controller 下的输入配置广播（沿用「一画布一 controller」）。
- 不动动画、focus/dim、剔除、LOD、抬升、只读姿态的既有契约（只读下新增出口/指针缺省照常可用）。
- 不把 `readOnly` 收进 `input`（姿态 vs 输入映射两层，见 §4.1 分层表）。

## 4. 公共 API

### 4.1 `CanvasView.input`（新增顶层 prop，唯一新增的输入配置面）

```ts
interface CanvasViewProps {
  // …既有 props 不动…
  input?: {
    keyboard?: {
      /** Tab 遍历开关；缺省 true。false=Tab/Shift+Tab 不消费、原生穿过。 */
      tabTraversal?: boolean;
    };
    pointer?: {
      /** 空画布 plain 左键拖的缺省动作；缺省 'pan'。'box' 逐字回到 1.33.0 行为。 */
      emptyDrag?: 'pan' | 'box';
      /** emptyDrag='pan' 时的框选修饰键；缺省 'ctrl'。'box' 档忽略本项。 */
      boxModifier?: 'ctrl' | 'meta' | 'alt';
    };
  };
}
```

- `input` 整体或子对象省略 = 用缺省；部分指定只覆盖指定项（其余缺省）。
- 声明式绑定：`input` 为 `undefined` 时不碰 controller 槽；给定值时写入；变更时更新；
  卸载时恢复挂载前的槽值（不是硬复位），避免冲掉宿主手调。
- 不持久化、不进图数据/undo/序列化/`semanticHash`；多画布各自解析。
- 分层心智模型（usage 增表）：

  | 层 | 面 |
  |---|---|
  | 注册/数据 | `controller` `nodeComponents` `widgetComponents` `contextMenuItems` `nodeStates` `nodeLocks` `connectionRules` |
  | 呈现 | `focus` `edgeShape` `edgeJump` `labels` `cull` `lod` `lift` `animation` + 焦点环 token |
  | 输入/姿态 | `readOnly` + `input.keyboard` + `input.pointer` |
  | 键位 | `controller.commands`（bind/unbind/match/bindings + `condition`） |

### 4.2 `KeyBinding.condition`（kernel 条件绑定）

```ts
interface KeyBinding {
  combo: KeyCombo;
  commandId: string;
  scope: KeyBindingScope; // 仍只有 'canvas'
  /** 生效条件名；缺省=恒生效。条件关闭时绑定仍在表里、可序列化，但不参与 match。 */
  condition?: string;
}
```

- `CommandTable` 持有「条件名→布尔」映射，**缺省全开**（未被显式关闭的条件名视为生效，
  含宿主自定义条件名）。
- `match(combo, scope)` 跳过 `condition` 已关闭的绑定；`bindings()` 仍返回全部绑定。
- 公共面：`commands.bind(combo, commandId, scope?, condition?)`（或等价 options 形）；
  `commands.setCondition(name, enabled)`、`commands.isConditionEnabled(name)`。
  新增常量导出 `TAB_TRAVERSAL_CONDITION = 'tabTraversal'`（避免宿主手写字符串）。
- `executeCommand(id)` 不受条件影响——开关关的是绑定生效，不是命令存在。
- 序列化：`serializeKeyBindings`/`parseKeyBindings` 保留 `condition`；文档版本
  `KEYBINDINGS_DOC_VERSION` 不变（加性可选字段，旧档照常解析）。
- 默认 `DEFAULT_KEY_BINDINGS` 的 Tab/Shift+Tab 两条带
  `condition: TAB_TRAVERSAL_CONDITION`；其余默认绑定无 condition。
- `input.keyboard.tabTraversal` 写 `tabTraversal` 条件；不直接删绑定。

### 4.3 出口命令

- `fl:exit-canvas`（向前）、`fl:exit-canvas-backward`（向后）进 `BUILTIN_COMMANDS`；
  执行体为渲染层量测/系统桥类占位，`CanvasView` 挂载时 `setRunner` 覆写为 DOM 焦点转移；
  无头执行 no-op（与 `fl:fit-view` 同档）。
- `fl:exit-canvas-backward` 默认绑定 `Shift+Esc`（`scope='canvas'`，无 condition）。
- `fl:exit-canvas` **无默认绑定**：plain Esc 由键盘桥前置判定走它；宿主可自行换绑。
- 两个命令都不进 `READ_ONLY_BLOCKED_IDS`（出口是导航，只读下照常可用）。

### 4.4 焦点环 token

- `tokens.css` 的 `:root` 增 `--fl-focus-ring: var(--fl-selection);`（深色主题随
  `--fl-selection` 自动换，不单独覆盖）。
- 画布根样式删 `outline: none`，改为：

  ```css
  .fl-canvas:focus-visible {
    outline: 2px solid var(--fl-focus-ring, #2563eb);
    outline-offset: -2px;
  }
  ```

- 鼠标点选不出现（`:focus-visible` 语义，Chromium 实测 `:focus-visible=false`）；
  forced-colors 由 UA 接管 `outline`；不用 `box-shadow`。

## 5. 行为契约

### 5.1 键盘

**Esc 三层（plain Esc，无 Ctrl/Alt/Meta/Shift）**

| 状态 | 行为 |
|---|---|
| 有手势（选区 box/drag、连线、reroute 任一） | 现有 `fl:cancel-gesture`（取消手势） |
| 无手势、有选区 | 现有 `fl:cancel-gesture`（清选区） |
| 无手势、无选区 | 执行 `fl:exit-canvas`（向前出口），不修改选区 |

- 前置判定只在 plain Esc 当前仍指向内建 `fl:cancel-gesture`（或该组合键未绑定）时生效；
  宿主把 plain Esc 改绑到别的命令后，Esc 完全归宿主，分层出口不抢。
- repeat 只消费不执行；出口键不修改选区。
- `Shift+Esc` 走命令表 `fl:exit-canvas-backward`；**有手势时 no-op**（不抢取消手势）；
  有选区照常向后出口、不清选区。
- 出口命令有手势时 no-op（不产生半截手势）。
- 控件域/卫星件（`data-fl-widget` / `data-fl-satellite`）内的键不进桥接与派发环——
  既有隔离守卫原样，出口逻辑不穿透。

**出口目标（`canvas-focus` 内部工具）**

- 可聚焦选择器与 `LiftOverlay` 同款（`a[href]`、`button:not([disabled])`、`input`、`select`、
  `textarea`、`[tabindex]:not([tabindex="-1"])`、`iframe`、`contenteditable` 等）。
- 在 `root.ownerDocument` 内按 DOM 序取候选，跳过画布根本身及其子树；过滤
  `aria-hidden="true"` / `inert`；逐个调用 `focus()`，以 `document.activeElement === el`
  验证生效（天然跳过 `display:none`/disabled）。
- 向前 = 画布之后的下一个生效候选；向后 = 之前的上一个；本向没有则试对侧；
  两侧都没有则 `root.blur()`（焦点回 body）。
- 不重排正 `tabindex`、不穿 shadow DOM；两条写进 usage 限制节。
- 焦点移动用默认滚动行为（目标滚入视口）。

**Tab 遍历开关**

- 缺省 `true`：Tab/Shift+Tab 命中带 `condition:'tabTraversal'` 的绑定，消费并遍历选区。
- `false`：条件关闭，`match` 返回 undefined，桥接不 `preventDefault`，原生 Tab 穿过画布
  （画布内折叠钮/widget 输入框等成为正常 tab stop）。
- 宿主自绑的 Tab 命令（无 condition）不受开关影响——这是宿主明确意图。
- `executeCommand('fl:select-next'/'fl:select-prev')` 恒可用；`bindings()` 仍列出两条
  Tab 绑定及其 condition。

### 5.2 指针

**路由判定**

- 左键 pointer-down 时用既有的复合命中解析（端口→节点→中继点→边→组→空白）判断是否空白；
  只有命中空白且 `input.pointer.emptyDrag === 'pan'` 才进入下列平移路由。
- 命中节点/端口/中继点/边/组：既有行为逐字不变（拖节点、连线、reroute、组拖等）。

**`emptyDrag:'pan'`（缺省）**

| 输入 | 行为 |
|---|---|
| plain 左键从空白拖动 | 平移画布（与空格/中键平移同一条视口机路径） |
| plain 左键从空白按下并松开、位移 ≤ 3px | 清空选区（点击空白清场），不产生平移 |
| Ctrl+左键从空白拖动 | **替换**框选（按下即清现选、以空基底起框） |
| Shift+左键从空白拖动 | **追加**框选（现选为基底） |
| Ctrl/Shift+左键点节点 | 既有：Ctrl 切换、Shift 追加；不起拖 |
| plain 左键拖节点/组 | 既有：拖动 |
| 中键拖 / 空格+拖 | 既有：平移 |
| 双击空白 | 既有：节点搜索面板 |

- `boxModifier` 只影响「从空白起框」的修饰键；默认 `ctrl`。macOS 需框选时宿主设
  `'meta'`（Ctrl+左键在 macOS 常被系统当右键）。
- 触摸：无修饰键，缺省即平移；需要框选的触摸宿主设 `emptyDrag:'box'`。本版不做触摸专用手势。
- 光标：画布根加 `data-fl-empty-drag="pan"`（仅该档出现）供宿主 CSS；库不强制整块
  `cursor: grab`（节点/边/组语义不同会误导），拖拽中沿用 `fl-panning` 的 `grabbing`。

**`emptyDrag:'box'`（兼容档）**

- 逐字回到 1.33.0：plain 空画布拖=框选；Ctrl/Shift=追加；plain 点空白=清选区；
  `boxModifier` 忽略。做成回归钉。

**点击清选区的判定**

- 空白左键按下进入平移候选；记录总位移。松开时总位移 ≤ 3px 且未形成有效平移，视为点击：
  清空选区（沿用选区机「点空白清场」语义；可用一次 pointer-down/up 无修饰喂选区机实现）。
- 位移 > 3px 进入平移；松开结束平移，不改选区。
- 与双击搜索兼容：两次无位移点击不触发平移，第二次点击后既有 dblclick 逻辑照常开搜索。

**只读 / 其他面**

- 只读下平移、框选、点击清选区、出口键全部照常（选区是交互态不是图写）。
- 剔除/LOD/focus/lift/小地图/右键菜单/悬停 tooltip 与指针路由互不改变。
- 多画布各自 controller、各自 `input.pointer`；无共享模块态。

## 6. 验收

### 6.1 键盘（V1–V4，源自 LF-82）

- **V1** 画布聚焦、无手势：Esc 一次向前出画布；Shift+Esc 一次向后出画布；
  出口不修改节点选区。有手势时 Esc 仍取消手势；有选区时 Esc 仍清选区（既有语义）。
- **V2** 键盘聚焦画布根时可见焦点环（`:focus-visible`，token 色）；鼠标点选不出现。
- **V3** `input.keyboard.tabTraversal={false}` 时 Tab/Shift+Tab 穿过画布到画布外下一个/
  上一个可聚焦元素；控件域既有豁免（widget 输入框内 Tab 不被吞）不回归。
- **V4** `docs/usage.md` 的无障碍节写清：出口键与分层、Tab 遍历开关、`role="application"`
  键盘契约、宿主 skip link / 入口按钮样例、正 tabindex/shadow DOM 限制。

### 6.2 指针（P1–P4）

- **P1** 缺省空画布 plain 左键拖=平移；视口 offset 变化、选区不变、图零写/零快照。
- **P2** Ctrl+拖空白=替换框选（现选被替换）；Shift+拖空白=追加框选；Ctrl/Shift 点节点
  仍是切换/追加。
- **P3** plain 点空白=清选区；≤3px 抖动仍算点击；拖过节点/组/边/端口时既有行为不变。
- **P4** `input.pointer.emptyDrag='box'` 逐字回到旧行为（plain 拖=框选、Ctrl/Shift 追加）；
  `boxModifier` 在该档无效。

### 6.3 跨面

- 条件绑定：条件开/关的 `match`、`bindings()`、序列化往返、默认 Tab 两条、宿主自定义条件
  不被卸载冲掉。
- 出口命令：无头 no-op、`CanvasView` 覆写后真焦点移动、只读放行、repeat 只消费。
- `input` prop：undefined 不碰槽、部分对象合并、卸载恢复前值、多画布互不串扰。
- 门禁：`npm run check`（typecheck/lint/format/vitest/code_limits）+ `npm run dist:build`；
  `CanvasView.svelte` ≤400 行（新增接线抽件，不压注释）。
- 真浏览器：`playground/a11y.html`（或新增指针演示页）跑 V1–V4 + P1–P3，零 JS 异常。

## 7. 行为变化与迁移（1.34.0 行为审计素材）

- **缺省指针语义变化**：空画布 plain 左键拖从框选变平移；Ctrl+拖框选变替换（原追加）。
  旧宿主保旧行为：`input={{ pointer: { emptyDrag: 'box' } }}`。
- **Esc 行为变化**：无手势、无选区时 Esc 从「无操作」变「向前出口」；有选区/手势时不变。
- **焦点环可见**：键盘聚焦画布根出现 2px token 色环（鼠标不出现）。
- **新增 API**（全部加法）：`input`、`KeyBinding.condition`、`setCondition/isConditionEnabled`、
  出口命令、`--fl-focus-ring`、`bindings()`/序列化新增 `condition` 字段。
- **semver**：本版含 breaking 交互缺省变更；仓库按「行为审计」披露，发布票确认记为
  1.34.0 还是 major（本次只发一版）。
- **下游**：lattice/lar 升级下限至本版；若要保留旧框选缺省，显式设 `emptyDrag:'box'`；
  `FLOWLOOM_MIN_VERSION` 至少覆盖本版。

## 8. 风险与边界

- `CanvasView.svelte` 现 398/400 行：`input` 绑定、出口 runner、焦点环规则前先抽件
  （新接线进独立 `*.svelte.ts`，既有小函数按需搬出）；不压缩注释。
- 空白命中复用 `resolveContextHit`（与右键命中同优先级）；若左键实际命中序与右键有差，
  以既有左键机序为准，命中解析只用于「是否空白」判定。
- 正 tabindex / shadow DOM 的顺序导航不承诺；写入 usage 限制节。
- macOS：Ctrl+左键常被系统当右键，框选修饰键需宿主设 `'meta'`；文档给样例。
- 触摸：缺省平移、无框选手势；需要框选的触摸宿主设 `'box'`；不做双指。
- 多视图共享 controller 不在支持面；`input` 槽按「一画布一 controller」写。

## 9. 票切片（已批准 2026-11-24）

按 `to-tickets` 垂直切片：条件绑定不单独出横向层票，折进「Tab 开关」端到端；另加
`CanvasView` 抽件 prefactor。票文件在 `issues/01`–`05`。

| # | 票 | delivers | 依赖 | 碰 `CanvasView` 枢纽 |
|---|---|---|---|---|
| 01 | CanvasView 抽件腾行 | 既有内部接线搬出，腾 ≥20 行；行为/DOM 零变化 | — | 是（prefactor） |
| 02 | Tab 遍历开关（条件绑定端到端） | `KeyBinding.condition` + `setCondition` + 默认 Tab 条件 + `input.keyboard.tabTraversal` + 原生穿过 + 序列化 | 01 | 是 |
| 03 | 画布出口 + 焦点环 | Esc 三层 + Shift+Esc + 宿主改绑 + 出口命令 + 焦点行走 + `--fl-focus-ring` | 02 | 是 |
| 04 | 指针拖动缺省 + `input.pointer` | 空白 plain 拖=平移、Ctrl 替换 / Shift 追加框选、点空白清选区、`emptyDrag:'box'` 兼容 | 03 | 是 |
| 05 | 发布 1.34.0 | 四层配置表、usage / CHANGELOG / ADR、dist 四件套、下游 handoff、版本 | 01–04 | 否 |

顺序 01 → 02 → 03 → 04 → 05；02–04 的边是文件面顺序（同一波只改一张枢纽票），
04 另有一条真实依赖（扩展 02 引入的 `input` 形状）。05 为唯一发布；版本 / semver
与下游下限按维护者判断（`ready-for-human`）。

## 交付记录

- 2026-11-24：`1.34.0` 发布完成（维护者钉 minor + 行为审计，非 major）。票 01–05 全部 resolved。
- 门禁：`npm run check` 全绿——131 文件 / 1240 测试（含复核修订新增 3 面），code_limits 0 违规；`npm run dist:build` 四件套 + 形状断言通过（`kernel.js` 零 import、`svelte.js` 仅 bare `svelte`、tokens 与源码逐字节同）；`npm run play:build` 通过。
- 真浏览器：CDP/Chromium 148 经 HTTP 复验——Tab 开关 22/22、出口与焦点环 16/16、指针 29/29、菜单开面 Esc 10/10，零页面 JS 异常/console error；V1–V3 与 P1–P4 全过，V4 由 usage 无障碍节交付。
- 交接：`.scratch/canvas-input/handoff-1.34.0.md`（下游 lattice / lar `FLOWLOOM_MIN_VERSION >=1.34.0`）。
- 版本文件：`package.json` / `package-lock.json`（root + `packages[""]`）= 1.34.0；CHANGELOG、ADR 三份、usage/README 双语同批。
