Status: resolved
Type: grilling
Blocked by: 05
Claimed: xusy-sz 2026-10-29
Resolved: 2026-10-30

# focus / dim 模型

## Question

定聚焦与调暗的原语（不吃树语义——G1 裁定树归宿主）。要定死的面：

1. **状态面**：`controller.setFocus({ nodes, edges })` / `CanvasView` `focus` prop / `nodeStates` 式旁挂袋？聚焦是独立态还是复用选择态（观察窗点选=聚焦，选择态另有语义时怎么并存）。
2. **谁来算路径**：宿主给聚焦节点集 + 边集，还是库提供上游/下游遍历（`ancestorsOf(nodeId)` 纯函数）？「只沿该条线」由谁裁剪。
3. **呈现**：库加 `data-fl-focus` / `data-fl-dim` 属性与 `--fl-*` 变量，视觉全宿主 CSS（nodeStates 先例）？还是库内建视觉。
4. **镜头跟随**：`focusNode(id, { center, zoom, animate })` 是否进本票；与 05 的镜头动画如何复用；用户手动平移后是否解除跟随。
5. **同列兄弟调暗**：库算「同列」（x 相近/同层）还是宿主给 dim 集？保持原语中立。
6. **验收面**：选中 vs 聚焦的叠加、只读下聚焦仍可用、剔除节点被聚焦时的镜头行为。

产出写进 `## Answer`：API 类型签名 + 呈现契约 + 边界清单。

## Answer（2026-10-30 用户定稿）

六问拍板：**Q1 画布级 prop 单入口（独立于选择态）/ Q2 focus+dim 双集 /
Q3 镜头零新 API（组合 05 的 animate）/ Q4 不出遍历助手 /
Q5 导出不识 focus/dim 取中性态 / Q6 无 `--fl-*` 变量，属性即全部**。

术语（已进 `GLOSSARY.md` 2026-10-29）：**聚焦**、**调暗**。

### 1. 状态面与通道

- **`CanvasView` 画布级 prop 单入口**，`nodeStates` 先例（票 28/33）同款纪律：
  宿主持真源、声明式透传、**零内核态、零快照、零 undo、零 `node.data` 写、
  零 `semanticHash` 污染**。不做 `controller.setFocus`（图外多一个状态真源，
  通知/快照/序列化/多视图四问全是政策），不做双入口（13 号票草稿已修订）。
- **结构判据（Q1 定下并写进文档）**：画布内手势产生的状态住 controller/kernel
  （选区、视口）；宿主从外面注入的呈现态走 prop（nodeStates、animation、focus）。
- **聚焦≠选择**：选择是内核交互态（键盘遍历/a11y activeDescendant/右键菜单消费），
  聚焦是纯呈现覆盖。两者互不接管、可叠加（同一节点可既 selected 又 focus）。
  观察窗「点选=聚焦」由宿主把点击事件接到 focus prop——库不管这层接线。
- **谱系解释权在宿主**（G1 延伸）：线谱=同原图+crop 包含+时间序，推导自宿主 sidecar
  数据；画布上的边只是这份真源的渲染。库不算任何集合。

### 2. API 类型签名

```ts
// src/svelte/focus-props.ts（新模块：纯数据 + 呈现透传，零 kernel 依赖）
/** 聚焦集：画布级 prop 的值——宿主算好的成员名单，库只透传不解释。 */
export interface FocusSet {
  /** 要聚焦的节点 id。空数组 = 激活旗标亮、零成员标记（库不特判）。 */
  nodes: readonly string[];
  /** 要聚焦的边 id。 */
  edges?: readonly string[];
  /** 点名调暗袋：与聚焦成员互不影响；不给就没有 data-fl-dim。 */
  dim?: {
    nodes?: readonly string[];
    edges?: readonly string[];
  };
}

// CanvasView 新 prop
focus?: FocusSet | null;   // 不传 / null = 聚焦关闭
```

- 更新姿势＝宿主**换对象引用**（新数组实例；nodeStates 先例，原地改数组不触发）。
- 聚焦是**集合**不是单点：一条线谱多个节点一起亮是本意，单节点是集合大小为 1
  的退化情况（grilling 中以示意页验证后拍板）。

### 3. 呈现契约

| 落点 | 属性 | 何时在 |
|---|---|---|
| 节点根元素 | `data-fl-focus` | id ∈ `nodes` |
| 边轨道元素（现有 `data-fl-edge` 的 path；箭头随边，实装细节归 13） | `data-fl-focus` | id ∈ `edges` |
| 节点根 / 边轨道 | `data-fl-dim` | id ∈ `dim.nodes` / `dim.edges` |
| 画布根 | `data-fl-focus-active` | prop ≠ null/undefined |

- **零内建视觉、零 `--fl-*` 变量**：调暗到多少、描边、变灰全是宿主 CSS；
  「全场其余调暗」＝宿主 CSS `[data-fl-focus-active] … :not([data-fl-focus])`
  一行表达，无需枚举补集（示意页已验证两种策略：补集档 / dim 袋点名档）。
- **逐元素查表**：渲染时每个元素自查「我的 id 在不在集合里」——不是库拿 id 找元素。
  由此三个边界天然成立（不校验、不特判）：集合里有图上不存在的 id → 静默无效；
  集合先到、节点后到（applyExternal 新增）→ 挂载时自查命中自动标记；
  被聚焦节点从图里删 → 元素随 DOM 消失，标记一起消失，残影 id 无害。
- 空集 `{nodes:[]}`：旗标亮、零标记——配合补集 CSS 即「全场调暗」，
  要不要这种效果是宿主的数据决定，库不替它拿主意。
- 属性名 `data-fl-focus` / `data-fl-dim` / `data-fl-focus-active` 是**公共契约**
  （宿主 CSS 依赖；改名=破坏性变更走 semver）。
- 组框、端口、小地图不参与（v1；05「组不参与动画」同款边界）。

### 4. 镜头跟随（零新 API）

宿主组合 05 已定稿的飞行，标准范式（进文档）：

```ts
const chain = lineageOf(clickedId);              // 宿主 util，读 sidecar 真源
view.focus = { nodes: chain, edges: chainEdges }; // ① 视觉：亮线暗其余
await controller.animate({ to: { kind: 'ids', ids: [clickedId] } }); // ② 怼脸那一个
// ……或 ids: chain —— 整条线取景。两种产品语义宿主自选，库不猜。
```

- 不做 `focusNode` 糖：与 `animate({to:{kind:'ids'}})` 完全重叠，别名不提高上限
  （上限=FlyPlan 的表达力），易用性由 animate 缺省参数兜底（保持缩放/460ms/缺省缓动）。
- 不做自动飞（prop 变化即飞）：prop 将获得副作用——重渲染重飞要深比较、
  多视图单槽驱动归属、宿主「已可见不飞/用户拖拽中不飞」策略无法插——全是政策口子。
- 无持续跟随模式：每次飞行一次性；「手动平移解除跟随」＝05 接管检测天然成立
  （用户一滚轮/拖拽，飞行停、视口留用户值）。「跟播」（流里焦点线上新节点继续跟）
  ＝宿主在流事件里决定要不要再调一次 animate，产品决策不进库。

### 5. 遍历助手：不出（含未来路标）

- 判据：**谱系真源在宿主 sidecar（时间序这味原料不在图里）；画布边是真源的复印件**。
  沿边遍历可能给出与宿主线谱不同的答案；公共 API 会给复印件的错盖真源章。
- 公开遍历函数＝永久承诺六条政策（顺序/DAG 收敛去重/环/缺失 id/机器边/折叠子图），
  为唯一已知不需要它的消费者（观察窗自有 parentOf 表）背书，不值。
- **未来形态路标**（写死在边界，防重蹈）：若多宿主真重复，正确形态是**单跳邻接原语**
  （`edgesInto(id)` / `edgesOutOf(id)`，无谱系含义、无遍历政策、纯增量），
  **不是**按图型分派的 `ancestorsOf`——用户提的「引擎按图型分配实现」判为不可行：
  形状推不出语义（同形异义），且**稳定签名+不稳定语义=静默语义漂移**
  （无向图上「祖先」实为连通块；环上「祖先」无定义）——比没有 API 更糟。

### 6. 与其它票的接缝

- **05 动画**：run 结束撤光 inline `opacity`/`transform`（05 §7 已写）；飞行途中
  inline 样式压过 dim 可接受（文档记）。入场 run 与 focus 独立，互不等待。
- **08 只读**：focus 纯呈现、零写路径——只读画布照常可用（只读保留点选，
  宿主可把点选接到聚焦）。
- **09 视口剔除**：聚焦但被剔除的节点不在 DOM → 无标记（正确：视口外无需呈现）；
  镜头飞 ids 用**图模型**算矩形（05 `viewportFocus`），剔除不挡飞行；
  **不 pin 聚焦 id**（聚焦是持续态不是瞬时 run，恒 pin 等于禁用剔除）。
- **04 富节点**：属性落节点根，内容组件与宿主 CSS 后代选择器自然跟随。
- **导出**：不识 focus/dim，取中性态（导出只懂库定义的封闭词表如 status 雾化；
  focus/dim 视觉含义归宿主，导出无从烘焙）。宿主要「带调暗的图」：
  走既有 `nodeStates` status 词表，或截活动 DOM。
- **快照/undo/serialize**：零污染（prop 旁挂不进任何账本）。
- **多实例**：每 `CanvasView` 各自 focus prop 互不干扰——多视图同 controller
  各自聚焦成立，这正是 prop 通道优于 controller 态的地方。

### 7. 验收面（jsdom，归 13 号票实装）

- 不传 prop：无旗标、无成员属性（**存量零变化**，DOM 逐字钉）。
- 设集合：节点/边/根旗标落点正确；换引用更新；集合成员增删 diff 正确。
- 无效 id 静默无效；空集=旗标亮零标记。
- dim 袋独立：无聚焦成员也照落 `data-fl-dim`。
- 只读模式照常可用。
- 同节点 selected+focus 并存（选择样式与 focus 属性同时在场）。
- 导出产物不含 focus/dim 属性、视觉中性。
- 多实例各自 prop 互不影响。
- 快照/undo/semanticHash 既有测试面全绿。

### 8. 边界清单

- **不做**：`controller.setFocus`、双入口、自动飞、`focusNode` 糖、跟随模式、
  遍历助手、`--fl-focus-*` 变量、库内 dim 视觉、组框聚焦、剔除 pin。
- 库内建语义零解释：给谁聚焦、暗到多少、「同列兄弟」怎么算，全归宿主。
- 卫星件（G5 左右跳转箭头/面包屑）不进库：prop 通道 + animate 组合下
  宿主自绘成本＝一个事件处理器＋一次调用，足够低。
- 谱系推导（同原图+crop 包含+时间序）归宿主 sidecar 逻辑，永不进库（G1）。
- 属性名公共契约，改名=破坏性变更（CHANGELOG + semver major）。
