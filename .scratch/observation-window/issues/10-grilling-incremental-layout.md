Status: resolved
Type: grilling
Blocked by: 04

# 增量布局

## Question

定流式追加不重排的布局原语。要定死的面：

1. **库知道「列」吗**：新增 `column` 概念（`controller.appendToColumn(nodeId, column, row)`）vs 只给通用 `placeRightOf(nodeId, anchorId, gap)` / 宿主自算坐标经 `applyExternal`。G1 裁定「列坐标由宿主钉死」倾向后者；但「同列兄弟并排」（G2）需要列内排位助手。
2. **增量语义**：只动新节点/被点名节点，不重排既有节点、不清 reroute、不整图快照；现有 `autoLayout` 退为初始摆位（保持现状）。
3. **撤销**：流式追加经 `applyExternal` = 零快照；若走命令式助手，明确是否零快照（只读观察窗无用户编辑，快照无意义）。
4. **列宽/尺寸**：列 x 由宿主给；列内 y 步进吃 `nodeSize` 实际高；列内新增节点插队/末尾追加的规则；尺寸变化后是否提供显式「重排列」命令（非增量，另档）。
5. **边与端口**：追加时是否自动连边（`placeNodeConnected` 先例）；观察窗的边由宿主给。
6. **验收面**：1000 节点流式追加的布局稳定性（既有节点坐标零变化、reroute 零清空）；单测钉「追加不重排」。

产出写进 `## Answer`：API 类型签名 + 语义 + 边界清单。

## Answer

2026-10-30 与 owner 逐题定案（五题）。一句话：**库不认「列」，只补两个纯布局原语**——新节点落位阶梯加一档 `below`（往下挂），既有节点码位给 `stackNodes`（按名单重码一列）。`autoLayout` 原样保留为初始摆位，两条路径共享同一份间隙与尺寸派生，接缝不可见。

### 1. 落位阶梯加一档 `below`（`ExternalNodeChange`）

```ts
/** 节点单（增量：新增 below；其余字段语义不变）。 */
export interface ExternalNodeChange {
  id: string;
  typeId?: string;
  data?: Record<string, unknown>;
  x?: number;
  y?: number;
  near?: string; // 既有：锚右缘一步、垂直居中锚心、被占沿 +x 步进
  below?: string; // 新增：锚正下方一档、左缘对齐、允许与既有节点重叠
}
```

`externalNode` 的阶梯（自外向内，首个命中即停）：

| 档 | 触发 | 落点 |
| --- | --- | --- |
| 1 坐标照用 | `x` 与 `y` 均给 | 原样（不变） |
| 2 `below` | `below` 在图中解析到锚点 | `x = 宿主 x ?? 锚左缘`；`y = 锚底 + AUTO_LAYOUT_GAP_Y` |
| 3 `near` | `near` 解析到锚点 | 既有算法（不变） |
| 4 默认 | 以上皆不命中（含锚点缺位） | 既有确定性默认（不变） |

- **间隙吃 `AUTO_LAYOUT_GAP_Y`（80），不新造常量**。`autoLayoutNodes({direction:'lr'})` 的「层」就是一竖列：层内间隙=该常量、层步进=`AUTO_LAYOUT_GAP_X`（60）。于是「先用 `autoLayout` 摆整图 → 之后用 `below` 流式续列」间距同源，续上去看不出接缝。`external-place.ts` 直接 import 该常量（kernel 内依赖，无跨界）。
- **尺寸吃 `nodeSize`**：`below` 的 y 从锚的**实际高**算，因此富内容 `defaultSize`（04）、折叠态高（19）、widget 行高（chrome 行化）自动同源——这正是宿主自算 y 会漂的地方，也是本档存在的理由。
- **水平对齐=左缘，但允许宿主覆写 `x`**：默认取锚左缘（与 `autoLayout` 层内共用左缘一致）；节点单另给 `x` 时用宿主的值，y 仍从锚算。于是「列左边界宿主钉死（G1）+ y 步进库算尺寸」两件事都要得到。**不居中**：居中会与 `autoLayout` 的层内左缘对齐打架，让两条路径的接缝可见。
- **允许重叠**：`below` 是纯坐标计算，不做占用扫描（与「坐标照用」同档哲学：几何是宿主权威）。宿主把两个节点挂在同一锚下就会叠——可见的宿主 bug，不报错。
- **缺锚点不报错**：解析不到就落下一档（`near` 或默认），与 `near` 缺锚行为一致。理由：`resilient` 重放路不能因为历史态缺锚点整颗丢节点。
- **批内顺序解析**：同一张变更单里，后项可以 `below` 前项（`upsertNodes` 顺序循环天然支持）。宿主只须保证前驱先递；库不做事后拓扑排序。
- **只定落点，不参与入场动画**：05 的 offset 档仍按入边邻居质心取偏移；`below` 不进 run 的偏移来源（无边节点走 05 既有缺省）。

### 2. 形状守卫增三条（`assertNodeChange`）

现白名单 `['id','typeId','data','x','y','near']` 且未知字段大声报错，必须同步：

1. 白名单加 `below`，类型=非空字符串。
2. **`near` 与 `below` 互斥**——同递=宿主矛盾，报错指明二选一。
3. **`y` 与 `below` 互斥**——`below` 的 y 恒从锚算，同递 `y` 是「以为 y 能钉顶」的误用；要钉位置就 `x`+`y` 走坐标档。

不在本票加「`x`/`y` 必须成对」的新收紧（现状单边坐标被静默忽略，属既有行为，改它超出本票；已记入边界清单）。

### 3. `stackNodes`：既有节点的局部重码

```ts
/** 列锚（缺省=名单首节点当前位，即「原地锚」）。 */
export interface StackNodesOptions {
  /** 列首左上角 y（图坐标）；缺省=首节点当前 y。 */
  top?: number;
  /** 列左缘 x（图坐标）；缺省=首节点当前 x。 */
  left?: number;
}

export function stackNodes(
  source: DefSource,
  graph: CanvasGraphState,
  ids: readonly string[],
  options?: StackNodesOptions,
): CanvasGraphState;
```

语义（全序）：

- **名单序即列序**，绝不按图数组序（这正是 `autoLayout` 拿来重码一列时会错的地方）。
- 首节点落 `(left ?? 首.x, top ?? 首.y)`；其后 `x` 恒取同一点，`y_i = y_{i-1} + nodeSize(前驱).height + AUTO_LAYOUT_GAP_Y`。
- 尺寸吃 `nodeSize`（content 精确高、折叠高、widget 行）——与 `below` 同一份派生。
- 走 `moveNodesTo`（组框随动由既有 `translateGroups` 承担），**不清 reroute**（不同于 `autoLayout` 的重分层清点）。
- 死 id 跳过、重复 id 去重保首见（与 `aliveMembers` 同口径）；全在目标位=同引用 no-op。
- 名单为空或一枚且无 options = 同引用。
- 命令面：`LayoutCommands.stack(ids, options?)`（与 align/distribute 同款 `commit` 收口：no-op 同引用、零快照、返回 `false`），`controller.stackNodes(ids, options?)` 透传。域=当前容器视图（与 align/distribute 同口径）。

**为什么不用现有 `autoLayout` 收口**（核过代码，四条）：① 列内有边时 lr 分层会把它们摊成多层沿 x 排开，列散掉（只有列内无边才碰巧堆成一竖列）；② 单层内序取图数组序而非名单序；③ 按票 23 清域内边中继点；④ 控制器只有整图/选区两个入口，没有「给一串 id」，要重码一列得先改用户选区。

### 4. 撤销/快照/只读

- `stackNodes` 纯函数=零快照；`controller.stackNodes` 命令面=恰一张快照（`commit` 既有口径）。
- `applyExternal` 路径恒零快照 + 快照栈再锚（`external-actions.ts` 既有规则不变）——观察窗主路径不受影响。
- 只读姿态（08）：`stackNodes` 进「程序化（宿主的手，恒放行）」名单（与 `autoLayout`/`autoLayoutSelection`/`alignSelection` 同栏，08 §程序化）。本票**不注册内建命令 id**，因此不需要只读拦截；将来若加工具条入口，按命令 id 拦即可（08 线 86/105）。

### 5. 边与端口

**`below` 不自动连边。** 不是取舍而是架构使然：`applyExternal` 是 kernel 纯函数摄入路，拿不到 `ConnectionRules`/`NodeLocks`（这两样是控制器级、`placeNodeConnected` 那条命令的输入），也没有端口选择面；而且布局提示不应带图语义。观察窗的边恒由宿主在 `edges.upsert` 显式递。

### 6. 验收面

1000 节点流式追加（100 批 × 10 节点，混合高度：普通节点 / content 560×420 / 折叠态）三条不变量：

1. **既有节点坐标零变化**：按 id 比对追加前后 `{x,y}` 全等。
2. **reroute 零清空**：边集逐边 `reroutes` 深等（引用亦可），计数不变。
3. **快照零增长**：`applyExternal` 路快照栈长度追加前后相等。

单测钉死（16 号实装）：

- 「追加不重排」：既有节点 x/y 零变化（正面立不变量，不只测新节点落点）。
- `below` 精确落点：锚底 + 80、`x = 宿主 x ?? 锚左缘`；高度混排时吃 `nodeSize`（content 与折叠态各一例）。
- `below` 缺锚点 → 落 `near`/默认档且不抛错；`near`+`below` 同递 → 守卫抛错；`y`+`below` 同递 → 守卫抛错。
- 批内顺序：同单内后项 `below` 前项可解析。
- `stackNodes`：名单序与图数组序相反时仍按名单；x 全员不变；y 严格递增（间距=前驱实际高+80）；`{top,left}` 锚生效且首节点跟着挪；死 id 跳过；重复 id 去重保首见；no-op 同引用；名单外节点与全部 reroute 零变化；组框随动。
- 只读下 `controller.stackNodes` 照常执行（08 程序化名单同款）。

### 边界清单

- **列宽不管**：`below`/`stackNodes` 只码位，不量列宽、不做列间碰撞——列 x 与列宽宿主自管（G1）。
- **间隙不可覆写（v1 有意）**：`below` 与 `stackNodes` 都恒用 `AUTO_LAYOUT_GAP_Y`。加 gap 覆写会让「autoLayout → below」两条路径的间距漂开，正好毁掉本票的接缝目标。若 17 号夹具实测 80 对直播列太松，另开一票把 gap 提成配置面（同 05 的配置纪律），不在本票预埋。
- **列内插队=两步**：`applyExternal` 用 `below` 落到目标前驱下方（此时必然与后邻重叠），随后对整列 `stackNodes` 收干净。不做「插入即推开下游」的单步原语。
- **删了中间节点留洞**：`applyExternal` 的 `remove` 不动几何（既有语义）。要收洞就 `stackNodes` 该列。删了**头**节点同理，且用 `{top: 列顶}` 把整列提上去。
- **单边坐标仍被静默忽略**（既有行为）：只给 `x` 不给 `y` 且不带 `below` = 走 near/默认档，x 被丢。本票不收紧，记档待将来可选收紧。
- **`below`/`stackNodes` 只在根容器**：`applyExternal` 辖域=根容器（34/裁 6），子图容器内落位不走外部单；`stackNodes` 域=当前容器视图（与 align/distribute 同口径）。
- **`below` 不传给渲染层**：它不是节点字段、不落节点身、不进 `semanticHash`、不进导出——递单这一刻用完即弃（与 `near` 同纪律）。
- **400 行红线**：`layout.ts` 现 336 行，加 `StackNodesOptions`+`stackNodes` 约 +45。若撞线，按票 13 先例（落位命令抽 `placement.ts`、排布命令抽 `layout-actions.ts`）把 `stackNodes` 拆 `stack.ts`，不压缩注释。
- **与 11 号票的交叠**：两者都改 `assertNodeChange` 的白名单（11 放开 content 型的 `width`/`height`，本票加 `below`）。11 先落或后落都可，但两处改动要合并时别互相覆盖 `NODE_DERIVED_FIELDS` 与 `allowed` 数组。
- **未进本票**：按 `AUTO_LAYOUT_GAP_Y` 之外的密度、列间自动避让、`reflowColumn(anchorId)` 那种「沿边自动找整列」的命令——最后一条等于把列模型偷偷吃回库内，永久否决。
