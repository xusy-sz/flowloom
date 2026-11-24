# 01: CanvasView 抽件腾行

**What to build:** 把画布根组件里现有的内部接线（量测/命令执行体覆写/根节点辅助等）搬进独立模块，给后续 `input` 配置、出口命令与焦点环留出至少 20 行 headroom；行为、DOM 与既有测试逐字不变。这是 prefactor：不改公共 API、不改交互、不新增钩子。

**Blocked by:** None (can start immediately).

**Status:** ready-for-agent

- [ ] `npm run check` 全绿（typecheck / lint / format:check / vitest / code_limits）。
- [ ] 画布根组件在 400 行红线以下留出 ≥20 行空余；未通过压缩注释或合并行来腾行。
- [ ] 既有 a11y/DOM 基线测试不改一行即通过；不新增/删改 DOM 属性、class、data 钩。
- [ ] 搬出的模块承担原有职责，类型与测试随迁；纯搬移不新增行为测试。
- [ ] 不重建/提交 dist；dist 重建归发布票。
