# 03: 画布出口 + 焦点环

**What to build:** 键盘用户在画布内按 Esc / Shift+Esc 一次即可向前 / 向后离开画布，且不误改选区；有手势时 Esc 仍取消手势、有选区时仍清选区；宿主改绑 plain Esc 后出口不抢。画布根键盘聚焦时显示 token 化焦点环，鼠标点选不出现。出口命令可被宿主换绑，无头执行为 no-op。

**Blocked by:** 02.

**Status:** resolved
**Resolved:** 2026-11-24

- [ ] plain Esc 三层：有手势→取消手势；无手势有选区→清选区；都无→`fl:exit-canvas` 向前出口，且不改选区。分层只在 plain Esc 仍指向内建 `fl:cancel-gesture` 或该组合键未绑定时生效；宿主改绑后 Esc 完全归宿主。
- [ ] `Shift+Esc` 默认执行 `fl:exit-canvas-backward`；有手势时 no-op（不抢取消手势）；有选区照出且不清选区；repeat 只消费不执行。
- [ ] 两个出口命令进内建命令表；无头执行为 no-op；画布挂载后覆写为真实焦点转移；只读姿态下可用；宿主可 `bind` / `unbind` / 换绑。
- [ ] 焦点行走：在画布所属文档内按 DOM 序取可聚焦候选，跳过画布根及其子树；逐个 `focus()` 以 `activeElement` 验证生效；向前本向无则试向后，向后反之；两侧皆无则 `root.blur()`。正 `tabindex` 不重排、不穿 shadow DOM。
- [ ] 焦点环：tokens 增 `--fl-focus-ring`（缺省随 `--fl-selection`，深色主题自动跟随）；画布根删 `outline: none`，改 `:focus-visible` 2px 内缩 outline；鼠标点选不出现、键盘聚焦可见；forced-colors 由 UA 接管。
- [ ] 控件域/卫星件（widget 输入、标题编辑、搜索、右键菜单、抬升卡）内的 Esc/Tab 行为不回归；画布根组件仍 ≤400 行（消耗 01 的 headroom，必要时继续抽件）。
- [ ] jsdom 覆盖 Esc 分层/宿主改绑/手势与选区/出口命令无头 no-op/焦点行走回退；真浏览器 V1（双向一次出、选区不被出口误改）与 V2（键盘可见环、鼠标无环）；`npm run check` 全绿。
- [ ] usage 无障碍节写清：出口键与三层语义、宿主改绑的接管条件、出口焦点限制、Tab 开关与 `role="application"` 的键盘契约、宿主 skip link / 入口按钮样例。

## Answer（2026-11-24 实装完成）

画布出口与焦点环交付：plain Esc 三层（手势→取消、选区→清选区、都无→向前出口，不修改选区）、
`Shift+Esc` 默认向后（有手势 no-op、有选区照出且不清选区、repeat 只消费）；出口命令
`fl:exit-canvas` / `fl:exit-canvas-backward` 进内建表（无头 no-op、`CanvasView` 覆写为焦点
转移、只读放行、宿主可换绑）。焦点行走按画布外 DOM 序、跳过画布子树与 `aria-hidden`/`inert`、
`activeElement` 验证、对侧回退、`root.blur()` 兜底；正 `tabindex` 不重排、不穿 shadow DOM
写入 usage。焦点环 `--fl-focus-ring` + `:focus-visible` 2px 内缩 outline，鼠标点选不出现；
控件域/卫星件隔离不回归。usage/usage.en 无障碍节与 a11y 载体页同步。

提交：`d4024bf`；合并：`4c93c52`（merge ticket 03）。
