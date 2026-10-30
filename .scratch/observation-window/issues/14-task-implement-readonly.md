Status: open
Type: task
Blocked by: 08（已 resolved 2026-10-30）；顺序边 11, 13
AFK

# 实装：只读姿态

## Question

按 08 号票 `## Answer` 的入口矩阵实装只读：

1. `readOnly` 旁挂槽（`CanvasView` prop + `controller.setReadOnly`），零快照、零图状态污染。
2. 派发环与命令面逐入口拦截：拖节点、拖线/改连、reroute、双击改名、搜索/拖放落位、Delete/粘贴/成组/转字图/折叠、undo/redo；宿主注册命令的处置按定稿。
3. 保留面回归：点选、框选、缩放、平移、右键菜单、键盘导航/aria、订阅通知。
4. 程序化写入（`applyExternal` / `applyGraph` / `addNode` / `setNodeData`）照常——观察窗直播依赖此条。
5. 文档 + 测试：逐入口 jsdom 钉「无变更/无快照/无通知」；只读下选择/缩放/平移照常。
6. `npm run check` 全绿；`dist` 本票不重建。
