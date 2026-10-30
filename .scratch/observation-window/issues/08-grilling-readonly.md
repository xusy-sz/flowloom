Status: resolved
Type: grilling
Blocked by: （无）
Claimed: xusy-sz 2026-10-30
Resolved: 2026-10-30

# 只读姿态

## Question

定官方只读开关（用户已拍板：保留点选/框选/缩放/平移/宿主右键菜单，锁死一切写操作）。要定死的面：

1. **API**：`CanvasView` `readOnly` prop + `controller.setReadOnly(bool)`？旁挂槽（`NodeLocks` 同构，零快照）还是 controller 构造选项；两入口谁是源。
2. **锁死清单**：拖节点；拖线/改连/reroute 拖点；双击改名；搜索落位/拖放落位；Delete/粘贴/成组/转字图/折叠（折叠写 layout + 快照）；内建命令（undo/redo）与宿主注册命令怎么处置（`commands.execute` 是否也拦）。
3. **保留清单**：点选、框选、缩放、平移、右键菜单（宿主自定义项照开；库内建编辑项不出）、键盘导航/aria、订阅通知。
4. **程序化写入**：`applyExternal` / `applyGraph` / `addNode` / `setNodeData` 在只读下是否照常（观察窗靠 `applyExternal` 直播，必须照常）；`setNodeLocks` 与只读的叠加语义。
5. **交互细节**：只读下 hover tooltip、边高亮、双击进子图（导航非编辑）是否保留；光标/视觉提示库给不给。
6. **验收面**：jsdom 逐入口钉「只读下无变更 / 无快照 / 无通知」，以及选择/缩放/平移照常。

产出写进 `## Answer`：API 类型签名 + 入口矩阵（保留/锁死/程序化）+ 边界清单。

## Answer（2026-10-30 用户定稿）

四问拍板：**Q1 controller 旁挂槽 + CanvasView prop 双入口 / Q2 拦用户的手、放宿主的手 /
Q3 库自带编辑 UI 禁用或隐藏、只给 data 属性 / Q4 立即生效并收场**。

术语（已进 `GLOSSARY.md` 2026-10-30）：**只读姿态**。

### 1. API 与真源

```ts
interface CanvasController {
  /** 只读姿态开关（旁挂声明，非图数据；真源）。值语义通知：翻转恰一次，同值不通知。 */
  setReadOnly(readOnly: boolean): void;
  /** 当前只读姿态（渲染层/宿主命令自检消费）。 */
  isReadOnly(): boolean;
}

// CanvasView props（加性）
readOnly?: boolean; // undefined=不表态、不碰槽；true/false=在挂载期接管槽
```

- **真源在 controller**：`CanvasView` 的 `readOnly` 只是声明式绑定——挂载/变更时写槽，
  卸载或变回 `undefined` 时复位 `false`；不传 prop 的 CanvasView 不碰槽（不会冲掉宿主
  先前 `setReadOnly(true)`）。**prop 与手调 `setReadOnly` 不要混用**（同一槽两套写入语义，
  文档写明）。
- **不做构造选项**（`createCanvasController({ readOnly })`）：观察窗要运行时切换，一次定死
  只能重建 controller。
- **旁挂纪律**（锁单/校验单同款）：不进 `node.data` / undo / `semanticHash` / UI 格式；
  恒不落快照；不被 `applyExternal` 整包替换冲掉；`toUiFormat`/导出不携带；不持久化
  （宿主偏好，存储归宿主）。
- **通知是三张旁挂单的有意偏离**：`setNodeLocks` / `setConnectionRules` / `setEdgeShape`
  零通知（只被事件时点读取）；只读姿态被渲染面消费（chevron、搜索面板、工具条、
  控件 disabled、`data-fl-read-only`），所以翻转时经 `controller.subscribe` 通知一次，
  同值不通知；翻转过程中的收场（§3）合并为这一次通知。
- **入参归一**：布尔化（`!!`，`undefined` 同 opt-out 惯例按 `false` 处理）；运行时
  不再读别的形状。

### 2. 入口矩阵

#### 保留（看与导航）

| 入口 | 处置 | 备注 |
| --- | --- | --- |
| 点选 / Ctrl·Shift 增选 / 框选 | 保留 | 选区是交互态，不是图写 |
| 滚轮缩放 / 空格·中键平移 / zoom 命令 / fitView | 保留 | 视口域不入 undo |
| 右键菜单（宿主 items） | 保留 | 库零预置项、不筛宿主项；开面期翻转即关闭；宿主可在 `getItems` 里查 `isReadOnly()` |
| hover tooltip / 边邻接高亮 / aria / 订阅通知 | 保留 | 纯读 |
| 双击 / Enter 子图占位 | 保留 | 进子图=导航 |
| 双击 / Enter 普通节点 | 保留宿主钩子 | `onNodeDoubleClick` 照触发；只读下**不回落改名** |
| 复制 `copy` / `copySelection` | 保留 | 读图；系统剪贴板副作用归宿主 |
| 导航 enter/exit/navigateTo/back / 面包屑 / 小地图视口联动 | 保留 | 导航非图写 |
| `exportSVG` / `exportPNG` / `toUiFormat` / `closeContextMenu` | 保留 | 数据出口门面 |
| Tab 遍历 / Escape 清选区 | 保留 | 选区是交互态 |

#### 锁死（用户的手）

| 入口 | 处置 | 备注 |
| --- | --- | --- |
| 拖节点 / 拖组框 | 拦 | 按压照常选中，不起拖动（选区机手势落 idle） |
| 拖线建边 / 改连 | 拦 | 端口按压落选区机 → 照常选中节点；连线手势起不来 |
| 点边插点 / 拖中继点 | **无动作** | 不插点、不拖点、**不清选区**（reroute 机在只读下吞掉边/点按压） |
| Delete（命令与机内） | 拦 | 解绑 `fl:delete-selection` 也拦——交互机内值守，无后门 |
| undo / redo | 拦 | 命令拦；`controller.undo()` 程序面放（§程序化） |
| paste | 拦 | 命令拦；`controller.paste()` 程序面放 |
| group / ungroup / convert-subgraph / autoLayout(+selection) / nudge ×8 | 拦 | 内建编辑命令**按 id 拦**，`setRunner` 覆写亦拦 |
| align / distribute / fitGroups（SelectionToolbox） | 拦 | 工具条只读下整条隐藏（它全部操作都是写） |
| 双击改名 / 双击空白搜索 / 拖放落位 | 拦 | 改名取消不提交；搜索/落位入口不响应 |
| 折叠 chevron | 拦 | 只读下不渲染；`controller.toggleNodeCollapsed()` 程序面放 |
| WidgetControl 内建五型 / PropertiesPanel | **disabled** | 值可见、节点高度不变（盒契约）；`onCommit` 兜底 no-op |
| 自定义 widget 组件 | 收 `readOnly` prop | 加性 prop；库把 `onCommit` 包 no-op，宿主组件自行呈现只读脸 |
| 富内容组件（04 档） | 收 `readOnly` prop | 加性 prop；11 号票实装时补，宿主内容组件自决只读脸 |

#### 程序化（宿主的手，恒放行）

- **外部摄入**：`applyExternal` / `applyExternalGraph` / `applyGraph`——观察窗生命线；
  零快照、栈再锚、三态语义原样。
- **公共写面**：`addNode` / `removeNode` / `addEdge` / `moveNode` / `setNodeData` /
  `toggleNodeCollapsed` / `placeNode` / `placeNodeConnected` / `paste` /
  `toggleGroupSelection` / `fitGroupsToContents` / `alignSelection` / `distributeSelection` /
  `autoLayout` / `autoLayoutSelection` / `convertSelectionToSubgraph` / `undo` / `redo`。
- **旁挂/视口/配置**：`setNodeLocks` / `setConnectionRules` / `setEdgeShape` /
  `setViewport` / `fitView` / `navigate*` / `commands.register` / `commands.bind`。
- **命令执行**：`commands.execute` 对**宿主注册命令**照跑（宿主可查 `isReadOnly()` 自定）；
  对**内建编辑命令 id** 按 id 拦、返回 `false`（未执行），即便 `setRunner` 覆写过。
- **边界成文**：只读只保证「库自己的 UI 不写图」；宿主代码自己调写 API 不拦——
  那是宿主的手（锁单同款纪律）。

### 3. 交互细节与翻转语义

- **点边 / 点中继点 = 无动作**：不插点、不拖点、不清选区；事件由 reroute 机在只读下吞掉
  （返回 consumed 而不起手势），不落到选区机当空白处理。
- **双击/Enter 普通节点**：宿主的 `onNodeDoubleClick` 钩子照触发；只读下不回落原位改名。
- **翻转立即生效并收场**（Q4）：
  - 拖动 / reroute 按「松手」语义收尾——已产生的位移落**恰一张快照**（reroute 新插点保留）；
  - 连线手势直接中止（拖动全程零写入，无快照）；
  - 框选取消（选区不变）；
  - 搜索面板关闭、改名框取消（不提交）、右键菜单关闭；
  - 原则：不偷偷改图，也不偷偷吞掉已经发生的改动。收场后统一通知一次。
- **切回 `false`**：不碰任何进行中的东西（只读下起不了编辑手势），只恢复入口；同值不通知。
- **视觉**：只给画布根 `data-fl-read-only="true"`（07 的 `data-fl-focus-active` 同款，
  仅在 true 时出现）；**零内建 CSS、零 `--fl-*` 变量**——宿主自行决定变灰/光标。
- **aria 不变**：不给 `role="application"` 加 `aria-readonly`（该角色不支持），
  键盘导航/activedescendant 照常。
- **选择态跨翻转存活**：不清选区。
- **动画不受影响**：`applyExternal({ animate: true })` 照常播；只读不是动画档。
- **UI 供件接入**：`SelectionToolbox` 整条隐藏；`PropertiesPanel` 控件 disabled；
  `CanvasNodes` 折叠钮不渲染、widget 行 disabled；06 的调参台不在 dist，不涉。

### 4. 与 nodeLocks 的叠加

- **两套独立旁挂，无优先级、无耦合**：只读拦「用户的手」，锁单拦「节点存在性+连接」；
  同时开时两者各自成立。只读不是锁单的退化用法——锁单不拦挪位/改名/折叠/分组/排布，
  覆盖面对不上，**不实现为 `nodeLocks` 谓词恒真**。
- 只读下锁单基本无感（用户编辑手势全被拦），但声明保持：`setNodeLocks` 照常可写、
  `applyExternal` 照常不查锁、直连 API 照常不刷卡。
- 程序化写面不因只读而开始查锁（维持既有真源纪律）。

### 5. 验收面（jsdom，归 14 号票）

- **锁死逐入口**：拖节点/组、拖线建边/改连、点边插点/拖点、Delete（命令 + 解绑后的机内路）、
  双击改名、双击空白搜索、拖放、折叠、SelectionToolbox 操作、widget 提交——每项钉
  「图零变化 / 零快照 / 零通知（除翻转本身）」。
- **保留回归**：点选/增选/框选、滚轮/命令缩放、空格/中键平移、右键菜单开面与宿主项、
  Tab/Enter、aria、订阅通知、tooltip、边高亮、进子图、复制——与可编辑基线一致。
- **翻转**：同值不通知；翻转恰一次通知；拖动中翻转落恰一张快照；连线中止零快照；
  搜索/改名/菜单关闭；`data-fl-read-only` 随翻转出现/消失。
- **prop 语义**：不传 prop 不碰槽；传 true 生效；卸载/undefined 复位 false；
  宿主先 `setReadOnly(true)` 再挂不传 prop 的 CanvasView 仍为 true。
- **无后门**：解绑 `fl:delete-selection` 后 Delete 仍 no-op；`setRunner` 覆写内建编辑命令
  仍被拦；`dispatchInput` 合成事件同样被拦。
- **程序面**：只读下 `applyExternal` 照常落图并通知（零快照）；`addNode`/`setNodeData` 照常；
  宿主注册命令照跑；`nodeLocks` 与只读并存。
- **零变化基线**：`readOnly` 缺省/`false` 时 DOM 与行为与现状逐字一致。
- `npm run check` 全绿；`dist` 本票不重建（18 号票统一）。

### 6. 边界清单

- **不做**：构造选项、双份真源、controller 层写方法拦截、宿主命令拦截、右键项筛除、
  内建只读视觉/CSS/变量、`aria-readonly`、只读持久化、选区自动清空、readOnly 进
  UI 格式/序列化/导出/语义哈希/undo。
- **不保证**：宿主代码绕过公共 API 直接改图；宿主自定义组件忽略 `readOnly` prop。
- **接缝**：04 富内容与自定义 widget 的 `readOnly` prop 是加性扩展（11 号票实装时补）；
  05 动画照常；07 focus/dim 照常叠加（聚焦成员的标记不受只读影响）；09 剔除照常
  （只读与剔除正交）；03 右键菜单宿主项照开。
- **兼容性**：加性 minor；CHANGELOG 记 `setReadOnly` / `isReadOnly` / `readOnly` prop /
  `data-fl-read-only` 四项公共面；`dist` 四件套随 18 号票重建。
