# 0002 画布键盘出口

Status: accepted（1.34.0） · Date: 2026-11-24

## Context

画布根是单 tab stop 的 `div.fl-canvas[tabindex=0][role=application]`：库接管键盘后没有出口，
Tab 第 4 次进画布后焦点永久停在根上，Esc/F6 都不移出——WCAG 2.1.2 keyboard trap。既有
Esc 语义是「有手势取消手势、无手势清选区」，无手势无选区时无操作；焦点环 `outline: none`
使键盘用户也看不到焦点位置。

出口必须与既有取消/清选区语义共存，尊重宿主改绑（`controller.commands` 是公开换键面），
且不能把「进入画布」的入口责任揽进库（宿主用 skip link / 入口按钮装配）。完整验收口径见
[spec §4.3–§5.1](../../.scratch/canvas-input/spec.md) 与
[票 03](../../.scratch/canvas-input/issues/03-canvas-exit-focus-ring.md)。

## Decision

- plain Esc 三层：有手势→取消手势；无手势有选区→清选区；都无→`fl:exit-canvas` 向前出口，
  出口不修改选区。分层只在 plain Esc 仍指内建 `fl:cancel-gesture`（或该组合键未绑定）时生效；
  宿主改绑后 Esc 完全归宿主。
- `Shift+Esc` 默认绑 `fl:exit-canvas-backward`（向后）；有手势时 no-op，有选区照出且不清选区；
  repeat 只消费不执行。
- 两条出口命令进 `BUILTIN_COMMANDS`：无头执行为 no-op；`CanvasView` 挂载时 `setRunner` 覆写为
  DOM 焦点转移；只读姿态下照常可用，不进 `READ_ONLY_BLOCKED_IDS`。
- 焦点行走：在 `root.ownerDocument` 内按 DOM 序取可聚焦候选（与 `LiftOverlay` 同一词表），
  跳过画布根及其子树与 `aria-hidden`/`inert`；逐个 `focus()` 并以 `activeElement` 验证；
  本向无则试对侧，两侧皆无则 `root.blur()`。正 `tabindex` 不重排、不穿 shadow DOM。
- 焦点环：`tokens.css` 增 `--fl-focus-ring: var(--fl-selection)`；画布根删 `outline: none`，
  改 `:focus-visible` 2px 内缩 outline；鼠标点选不出现，forced-colors 由 UA 接管。

## Consequences

- 行为变化：无手势无选区时 Esc 从「无操作」变「向前出口」，已在 CHANGELOG 行为审计披露；
  依赖旧语义的宿主把 plain Esc 改绑到自家命令即可完全接管。
- 出口是命令面 + 前置分层的组合：plain Esc 的默认绑定仍是取消手势，出口不抢命令表；宿主
  换绑/解绑的行为可预测。
- 焦点落点是文档序的启发式，不是完整的 tab 序重排；复杂 tabindex 与 shadow DOM 明写为限制。
- 可见焦点环是无条件视觉新增（键盘模态才出现）；不需要的宿主可覆写 token 或
  `.fl-canvas:focus-visible`，但无障碍修复建议保留。
- 出口与手势、选区、只读、控件域隔离正交；控件域/卫星件内的键不进桥接与派发环。

## Alternatives

- **F6 作为出口**：发现性差、与浏览器/宿主 F6 区域切换冲突；否决。
- **库内 skip link / 入口按钮**：spec 明划非目标，入口归宿主；否决。
- **Esc 一律出口**：破坏取消手势与清选区的既有语义；否决。
- **把出口做成有默认绑定的命令**：会从取消手势抢走 plain Esc；否决。
- **焦点陷阱内循环**：违反 `role="application"` 出口承诺；否决。
