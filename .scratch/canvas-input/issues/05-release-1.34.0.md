# 05: 发布 1.34.0

**What to build:** 把键盘出口 / 条件绑定 / 焦点环与指针拖动缺省合成一次发布：usage 与 README 收口、CHANGELOG 行为审计、ADR、dist 四件套重建、下游 handoff、版本收口。版本 / semver 与下游下限是维护者判断，本票默认人做；若版本先拍死为 1.34.0，本票可降为 agent 执行。

**Blocked by:** 01, 02, 03, 04.

**Status:** resolved
**Resolved:** 2026-11-24

- [ ] 版本收口：1.34.0（minor + 行为审计）还是 major；记录理由并写 `package.json`。
- [ ] usage：四层配置表；无障碍键盘契约（出口三层、宿主改绑接管条件、Tab 开关、`role="application"`、宿主 skip link / 入口按钮样例、焦点行走限制）；指针拖动与 `input.pointer`（两种缺省、修饰键、点击清选区、光标钩、触摸 / macOS 限制）；迁移（`emptyDrag:'box'` 保旧行为）。README 集成面同步。
- [ ] ADR：条件键位绑定；画布键盘出口契约。指针缺省翻转的 breaking 变更记入 CHANGELOG 行为审计与 handoff；是否另立第三条 ADR 由本票裁。
- [ ] CHANGELOG：指针缺省翻转、Ctrl 框选替换、Esc 出口、焦点环可见、新 API（`input`、`condition` / `setCondition`、两个出口命令、`--fl-focus-ring`、序列化新增字段）；标注 breaking 交互变更与迁移路径。
- [ ] `npm run check` 全绿；`npm run dist:build` 重建四件套并提交；`kernel.js` 零 import、`svelte.js` 仅 bare svelte 的既有断言通过。
- [ ] 下游 handoff（`handoff-1.34.0.md`）：新公共面、迁移、`FLOWLOOM_MIN_VERSION` 提升点（lattice / lar）。
- [ ] spec 置 accepted / 追加交付记录；01–04 票状态 resolved；effort 收口记录与 1.33.0 handoff 同档。

## Answer（2026-11-24 发布完成）

维护者钉版本 **1.34.0**（minor + 行为审计，非 major）：新增公共 API 全部为加法，breaking 面
仅为交互缺省（指针 plain 拖=平移、Ctrl 拖=替换框选；Esc 无手势无选区=向前出口）与键盘焦点
环可见，均已在本条 CHANGELOG「行为变化审计」逐条披露，并给出 `emptyDrag:'box'` / Esc 改绑 /
token 覆写的回退路径。

- 版本：`package.json` 与 `package-lock.json`（root + `packages[""]`）= 1.34.0。
- 文档：CHANGELOG 1.34.0（动机→行为审计→五项能力→迁移→文档/测试/dist）；ADR 三份
  (`docs/adr/0001-condition-key-bindings.md`、`0002-canvas-keyboard-exit.md`、
  `0003-pointer-empty-drag-default.md`)；`docs/usage.md` + `usage.en.md` 四层配置表、键盘契约、
  指针缺省、API 参考收口；README 双语功能表补「输入与无障碍」。
- 下游：`.scratch/canvas-input/handoff-1.34.0.md`（新公共面、迁移、lattice/lar
  `FLOWLOOM_MIN_VERSION >=1.34.0`、取证句柄）。
- 门禁：`npm run check` 全绿（130 文件 / 1237 测试，code_limits 0 违规）；`npm run dist:build`
  四件套重建并过形状断言（index 58 B / kernel 170 KB / svelte 319 KB / tokens 7 KB；kernel
  零 import、svelte 仅 bare svelte、tokens 与源码逐字节同）；`npm run play:build` 通过。
- 真浏览器（CDP/Chromium 148，HTTP）：Tab 22/22、出口与焦点环 16/16、指针 29/29，零页面 JS
  异常/console error；V1–V3 + P1–P4 harness 全过，V4 由 usage 无障碍节交付。
- spec 保持 accepted 并追加交付记录；01–04 票状态 resolved。

发布提交：`ticket 05: release 1.34.0（docs/CHANGELOG/ADR/dist/handoff）`。
