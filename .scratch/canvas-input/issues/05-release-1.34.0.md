# 05: 发布 1.34.0

**What to build:** 把键盘出口 / 条件绑定 / 焦点环与指针拖动缺省合成一次发布：usage 与 README 收口、CHANGELOG 行为审计、ADR、dist 四件套重建、下游 handoff、版本收口。版本 / semver 与下游下限是维护者判断，本票默认人做；若版本先拍死为 1.34.0，本票可降为 agent 执行。

**Blocked by:** 01, 02, 03, 04.

**Status:** ready-for-human

- [ ] 版本收口：1.34.0（minor + 行为审计）还是 major；记录理由并写 `package.json`。
- [ ] usage：四层配置表；无障碍键盘契约（出口三层、宿主改绑接管条件、Tab 开关、`role="application"`、宿主 skip link / 入口按钮样例、焦点行走限制）；指针拖动与 `input.pointer`（两种缺省、修饰键、点击清选区、光标钩、触摸 / macOS 限制）；迁移（`emptyDrag:'box'` 保旧行为）。README 集成面同步。
- [ ] ADR：条件键位绑定；画布键盘出口契约。指针缺省翻转的 breaking 变更记入 CHANGELOG 行为审计与 handoff；是否另立第三条 ADR 由本票裁。
- [ ] CHANGELOG：指针缺省翻转、Ctrl 框选替换、Esc 出口、焦点环可见、新 API（`input`、`condition` / `setCondition`、两个出口命令、`--fl-focus-ring`、序列化新增字段）；标注 breaking 交互变更与迁移路径。
- [ ] `npm run check` 全绿；`npm run dist:build` 重建四件套并提交；`kernel.js` 零 import、`svelte.js` 仅 bare svelte 的既有断言通过。
- [ ] 下游 handoff（`handoff-1.34.0.md`）：新公共面、迁移、`FLOWLOOM_MIN_VERSION` 提升点（lattice / lar）。
- [ ] spec 置 accepted / 追加交付记录；01–04 票状态 resolved；effort 收口记录与 1.33.0 handoff 同档。
