# 0003 空画布拖动缺省翻转

Status: accepted（1.34.0） · Date: 2026-11-24

## Context

1.33.0 的空画布 plain 左键拖=框选，平移只能靠空格+拖、中键拖或小地图。第一用户（维护者
本人）的日常习惯是空画布左键拖=平移，误框选频繁；2026-11-24 用户裁定缺省翻成平移，框选
退到修饰键。该变更改变交互缺省而不删除能力，且必须给旧宿主一条逐字回退的迁移路径。

这是本版唯一的 breaking 交互缺省变更；按仓库「行为审计」惯例发 minor，发布票由维护者钉为
1.34.0（非 major）。完整路由与验收口径见 [spec §4.1/§5.2](../../.scratch/canvas-input/spec.md)
与 [票 04](../../.scratch/canvas-input/issues/04-pointer-drag-default.md)。

## Decision

`CanvasView.input.pointer` 两键（`emptyDrag: 'pan' | 'box'`，`boxModifier: 'ctrl' | 'meta' | 'alt'`）：

- 缺省 `emptyDrag:'pan'`：plain 左键从空白拖=平移（与空格/中键同一条视口机路径）；
  `boxModifier`（缺省 Ctrl）+拖=**替换**框选（按下清现选、空基底起框）；Shift+拖=追加框选；
  plain 点空白（总位移 ≤3px）=清选区；>3px 起平移；双击空白仍开节点搜索。
- `emptyDrag:'box'`：逐字回到 1.33.0——plain 拖=框选、Ctrl/Shift 追加、`boxModifier` 忽略；
  作为回归钉保留。
- 只有左键命中空白才进入该路由；命中节点/端口/中继点/边/组时既有行为逐字不变。空白判定
  复用 `getContextHitAt`（与右键菜单同源的复合命中）。
- 画布根仅在 `pan` 档带 `data-fl-empty-drag="pan"` 供宿主 CSS；库不强制整块 `cursor: grab`，
  拖拽中沿用 `.fl-panning` 的 `grabbing`。
- 触摸无修饰键，缺省即平移；需要框选的触摸宿主显式设 `'box'`（本版不做触摸专用手势/双指）。
- `emptyDrag:'pan'` 下空白拖动零图写、零快照；只读下平移/框选/点空白清选区照常。

## Consequences

- breaking 交互缺省：未传 `input.pointer` 的宿主升级后 plain 拖从框选变平移，Ctrl+拖从
  追加变替换；CHANGELOG 行为审计与下游 handoff 逐条披露，旧宿主设 `emptyDrag:'box'` 即可
  逐字回退（`boxModifier` 在该档无效）。
- 框选能力未删除，仅换修饰键；Ctrl/Shift 点节点语义不变，双击空白搜索不变，空格/中键平移不变。
- 平移路径复用既有视口机，不新增手势状态；`data-fl-empty-drag` 是无条件之外的唯一新增 DOM 钩
  （仅 pan 档）。
- macOS 的 Ctrl+左键常被系统当右键，需要框选的宿主设 `boxModifier:'meta'`；触摸宿主需显式
  选档。两项写入 usage 限制节。
- 该缺省无法用 token/CSS 回退，只能走 prop；故单列 ADR 而不是只记 CHANGELOG。

## Alternatives

- **保留框选缺省，只教育用户空格+拖**：第一用户日常误框选，等于不修；否决。
- **引入手型/选择工具模式**：超出本版范围（spec 非目标），且多一个持久模式状态；否决。
- **交换修饰键（plain 平移、Shift 替换、Ctrl 追加）**：破坏既有 Ctrl 追加/点选肌肉记忆；否决。
- **只加 `data-fl-empty-drag` 让宿主 CSS 改光标**：CSS 改不了交互路由；否决。
- **不发 minor 而等 major**：仓库按行为审计披露缺省变更，维护者已钉 1.34.0；否决。
