# 0001 条件键位绑定

Status: accepted（1.34.0） · Date: 2026-11-24

## Context

LF-82 实机复现的键盘陷阱需要一个可随时开关的 Tab 遍历：画布聚焦时 Tab/Shift+Tab 住图序遍历，
宿主需要「关闭后原生 tab 序穿过画布」的逃生门。直接 `unbind` 两条 Tab 绑定不可接受——绑定表
与键位存档会丢失「这里本有一条遍历绑定」的事实，宿主也无法在不重建绑定的前提下切回；而把
`tabTraversal` 写成 `KeyBinding` 的硬编码字段又只能服务单一开关，宿主自定义条件无处安放。

键位文档（`KEYBINDINGS_DOC_VERSION = 1`）已在仓外宿主存档中流通，任何新字段都必须可加性解析。
条件键位的完整讨论与验收口径见 [spec §4.2](../../.scratch/canvas-input/spec.md) 与
[票 02](../../.scratch/canvas-input/issues/02-tab-traversal-condition.md)。

## Decision

`KeyBinding` 增可选 `condition?: string`，`CommandTable` 持「条件名→布尔」映射：

- 未显式关闭的条件名一律生效（含宿主自定义名）；`match()` 跳过 `condition` 已关闭的绑定，
  `bindings()` 仍返回全部绑定及其条件。
- 公共面：`commands.bind(combo, commandId, scope?, condition?)`、`setCondition(name, enabled)`、
  `isConditionEnabled(name)`；常量 `TAB_TRAVERSAL_CONDITION = 'tabTraversal'` 避免手写字符串。
- 默认 Tab/Shift+Tab 两条绑定携带该条件；`input.keyboard.tabTraversal=false` 只翻条件，
  不删绑定。宿主自绑、无条件的 Tab 命令不受开关影响。
- `executeCommand(id)` 不受条件影响——关的是绑定生效，不是命令存在。
- 序列化保留可选 `condition` 字段；`KEYBINDINGS_DOC_VERSION` 不变，旧档（无该字段）照常解析。

## Consequences

- 开关可逆、可序列化、可被宿主存档审计；关闭后浏览器原生 tab 序接管，widget/折叠钮成为正常
  tab stop，控件域既有隔离守卫不回归。
- 条件名是开放字符串：拼错的条件名默认生效（静默不拦），文档明写「未显式关闭=生效」以换取
  宿主自定义条件的零注册成本；代价是没有拼写校验。
- 契约最小：只有开/关两态，没有条件表达式、优先级或绑定分组；条件生命周期由宿主自管。
- 旧宿主、旧键位档零迁移；新增 API 全部为加法。

## Alternatives

- **卸载 Tab 绑定**：丢失绑定表与存档真相，宿主切回需重建；否决。
- **硬编码 `tabTraversal` 字段**：只服务单一开关，违背通用条件面目标；否决。
- **谓词函数条件**：不可序列化、不可跨标签页存档；否决。
- **升键位文档版本**：可选字段加性即可兼容，强升版本徒增迁移；否决。
