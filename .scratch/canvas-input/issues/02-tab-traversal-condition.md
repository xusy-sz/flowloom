# 02: Tab 遍历开关（条件绑定端到端）

**What to build:** 宿主通过 `CanvasView.input.keyboard.tabTraversal = false` 让 Tab/Shift+Tab 原生穿过画布，缺省仍为图序遍历；键位表里 Tab 两条绑定保留并携带可序列化的生效条件，`bindings()` 与键位存档如实反映；宿主可以写自己的条件绑定。条件关闭只影响绑定匹配，`fl:select-next` / `fl:select-prev` 仍可程序化执行。

**Blocked by:** 01.

**Status:** resolved
**Resolved:** 2026-11-24

- [ ] `KeyBinding` 支持可选 `condition`；默认 Tab / Shift+Tab 两条带 `tabTraversal` 条件；`match()` 跳过条件已关闭的绑定；`bindings()` 仍返回全部绑定及其条件。
- [ ] `commands.setCondition(name, enabled)` / `isConditionEnabled(name)` 公共面；未显式关闭的条件缺省生效（含宿主自定义条件名）；导出 `tabTraversal` 条件常量，宿主不必手写字符串。
- [ ] `CanvasView.input` 顶层 prop 引入，先只含 `keyboard.tabTraversal`；undefined 不碰槽，true/false 写入并在卸载/回 undefined 时恢复挂载前的条件值；部分 `input` 对象只覆盖指定项。
- [ ] 关闭档：Tab/Shift+Tab 不被 `preventDefault`、原生焦点穿过画布；widget / satellite 域 Tab 不被吞的既有豁免不回归；开启档：遍历改选区与 `aria-activedescendant` 跟随逐字不变。
- [ ] 宿主自绑的 Tab 命令（无 `condition`）在开关关闭时仍执行——开关只拦默认遍历两条，不拦物理 Tab 键。
- [ ] 键位序列化往返保留 `condition`；旧档（无该字段）照常解析；`KEYBINDINGS_DOC_VERSION` 不变。
- [ ] jsdom 覆盖条件开/关、序列化往返、宿主自定义条件、卸载恢复、多画布独立；真浏览器（a11y 载体页）确认关闭后 Tab 能到画布外下一可聚焦元素；`npm run check` 全绿。
- [ ] usage 增「四层配置」表与 `input.keyboard.tabTraversal`、`condition` / `setCondition` 的渐进披露说明（普通宿主只碰开关；自定义键位宿主才碰条件）。

## Answer（2026-11-24 实装完成）

条件绑定端到端 + Tab 遍历开关交付：`KeyBinding.condition`、`TAB_TRAVERSAL_CONDITION`、
`commands.bind` 第 4 参、`setCondition`/`isConditionEnabled`；默认 Tab/Shift+Tab 两条带条件，
`match` 跳过关闭条件而 `bindings()` 保留全部，`executeCommand` 不受条件影响；序列化新增可选
`condition`（`KEYBINDINGS_DOC_VERSION` 不变，旧档照常解析）。`CanvasView.input.keyboard.tabTraversal`
声明式槽（undefined 不碰、部分覆盖、卸载恢复）；关闭档原生 tab 序穿过画布、宿主自绑无条件
Tab 不受影响，控件域隔离不回归。jsdom 覆盖条件开/关、序列化往返、宿主自定义条件、卸载恢复、
多画布独立；a11y 载体页真浏览器确认关闭后 Tab 到画布外探针。usage/usage.en 增四层配置表与
渐进披露说明。

提交：`17f0102`；合并：`00313e4`（merge ticket 02）。
