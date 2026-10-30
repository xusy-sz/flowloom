Status: resolved
Type: grilling
Claimed by: deepseek/deepseek-flash @ 2026-10-30
Resolved: 2026-10-30
Blocked by: 09

# 缩放档低配渲染

## Question

剔除落地后露出的口子：scale 缩到全貌档时，视口内节点极多（3000+），剔除一个也筛不掉，
全量完整节点（标题条 + 端口行 + widget 行 + 内容组件/图片）照样挂载——这正是剔除要避免的
内存峰值，只是换了个入口。按地图 app 的图层思路，缩到一定档位后节点改用低配呈现，
选中/点开的那几个回到全量。用户 2026-10-30 裁定：单独立票、进本版（09 §0 裁定 E）。

要定死的面：

1. **触发面**：按 `viewport.scale` 阈值自动切档 / 宿主受控显式指定 / 两者（缺省阈值 + 可覆盖）。
2. **档位定义**：几档——两档（全量 / 低配）还是三档？阈值缺省多少（候选 0.3 / 0.25 / 0.2）。
3. **低配节点形态**：库内建色块（类别色 + 边框）还是只给 `data-fl-lod` 让宿主 CSS 画；
   标题条 / 端口行 / widget 行 / 内容组件各在低配档挂不挂；非选中节点保不保留标题文本。
4. **覆盖规则**：选中的节点回全量（用户已提）；钉住的、编辑中/手势中的呢；
   覆盖是逐节点还是逐集合。
5. **边与配件**：低配档边是否同时退化（不画箭头 / 跨线桥 / 中继点 / 端口点、不跑 O(E²) 检测），
   还是边的口径不变。
6. **与剔除的关系**：低配档仍剔除（低配只是更便宜），还是「全量低配」不剔除。
7. **与 04/05/07 的接缝**：content 型低配是空内容区还是宿主缩略图（`NodeContentProps` 加档位信号）；
   换档瞬间不算入场动画；07 的聚焦/调暗在低配色块上怎么落。
8. **验收面**：全貌档挂载数 / DOM 深度 / 内容组件数为零；换档往返无泄漏；
   导出恒全量（导出走图模型，已核）；压力页扩档对比。

产出写进 `## Answer`：档位模型 + 阈值与覆盖规则表 + API 签名 + 边界清单。
术语（低配档 / 缩放档）定案时写进 `GLOSSARY.md`。

## Answer（2026-10-30 用户逐题裁定）

> 已核 09 剔除定稿、04 内容档、05 动画接缝、07 focus/dim 与本仓渲染层
> （`CanvasNodes` / `CanvasLinks` / `nodeSize`）。八问逐题裁定；讨论中
> 「选中节点捞起来看」拆出为第八项能力（21 决策 / 22 实装），本票只做 in-place 档位。

### 0. 裁定记录

| # | 面 | 裁定 |
|---|---|---|
| A | 触发 | 库按 `viewport.scale` 自动切档；`lod` opt-in；阈值即控制口，不设独立模式枚举 |
| B | 档位 | 缺省三档（全量/中间/低配），阈值可配、可回两档；配方固定，不开放层组合 |
| C | 低配形态 | 库只定结构 + 属性钩，视觉全宿主 CSS；库侧仅低配去阴影；不加 LOD token |
| D | 覆盖 | 选中 / 标题编辑目标 / 宿主 `fullIds` 回全量；focus/dim、钉住、手势、动画 run 不回 |
| E | 边配件 | 仅低配退化：路径保留，箭头/中继点/端口点（除回全量节点）/桥全免，不跑 O(E²)；中间档不变 |
| F | 剔除 | 低配仍剔除；成员与保真度正交 |
| G | 接缝 | 换档不算入场；05/07/08 属性照落；中档留进度条，低配只留根；`NodeContentProps.lod` |
| H | 验收 | 纯函数边界 + jsdom 结构读数 + 往返无泄漏 + 压力页硬/软门槛 |
| I | 范围 | 抬升查看拆 21/22；`selectionFull` 归 21/22；本票只做 in-place |

### 1. API 与触发面

```ts
// CanvasView props（视觉旁挂面先例：edgeShape / edgeJump / focus / nodeStates 同款）
lod?: boolean | LodOptions;

// src/svelte/lod-props.ts（纯数据 + 呈现透传，零 kernel 依赖；focus-props 先例）
export interface LodOptions {
  /** scale <= 此值 → 低配档；缺省 0.3。 */
  lowBelowScale?: number;
  /** scale <= 此值 → 中间档；缺省 0.6；false = 不设中间档（两档）。 */
  midBelowScale?: number | false;
  /** 宿主点名恒全量的节点 id（只影响保真度，不强制挂载）。 */
  fullIds?: readonly string[];
}
```

- **opt-in**：不传 `lod` → 零变化（DOM 逐字同今天，无 `data-fl-lod`）；`lod: true` = 三档缺省。
- **自动切档**：渲染层读 `viewport.scale`；宿主不用订阅视口算档位。
- **阈值即控制口**：`lowBelowScale` 设到视口上限之上＝常驻低配（强制低配）；
  不传 `lod`＝恒全量（强制全量）；不另设 `mode` 枚举。
- **无 controller 面**：不加 `setLod` / `getLod`——LOD 是纯声明式渲染旁挂面，
  不进图数据、undo、序列化、`semanticHash`、`getState()`。
- **配置权在宿主开发者**：库是 kit；终端用户只有缩放（除非宿主另做设置 UI）。
  阈值不是终端用户运行时开关。
- 多 CanvasView 共享 controller：各自 `lod` prop、各自阈值解析，无共享模块态。

### 2. 档位模型与阈值

三档：`full` / `mid` / `low`。

```ts
// src/kernel/lod.ts（纯函数，零 DOM / 零 Svelte / 零依赖）
export type LodTier = 'full' | 'mid' | 'low';

export interface ResolvedLodThresholds {
  lowBelowScale: number;
  midBelowScale: number | false;
}

export function resolveLodThresholds(opts?: {
  lowBelowScale?: number;
  midBelowScale?: number | false;
}): ResolvedLodThresholds;

export function resolveLodTier(scale: number, thresholds: ResolvedLodThresholds): LodTier;
```

判定：`scale <= lowBelowScale → 'low'`；否则 `midBelowScale !== false && scale <= midBelowScale
→ 'mid'`；否则 `'full'`。**闭区间**（贴阈值算低一档，与 09 剔除闭区间同向）。

- 缺省 `lowBelowScale = 0.3`、`midBelowScale = 0.6`。
- 两档：`midBelowScale: false`（或归一后 mid ≤ low）。
- **无回差**：档位是当前 scale 的纯函数，不记历史（09 已定「不做迟滞/停留」；阈值附近来回拨
  会换档，记为边界）。宿主在意可把阈值调离常用停留缩放。
- 归一（不抛）：
  - `scale` 非有限或 ≤ 0 → `'full'`（不可判定＝fail-open，与 09 fail-open 同向）；
  - `lowBelowScale` 非有限 / < 0 → 缺省 0.3；
  - `midBelowScale` 非有限 / < 0 → 缺省 0.6；`mid <= low` → 中间档关闭；
  - 阈值无上限：设到视口上限之上即常驻低配。
- **为什么三档**：可掉的层刚好三组——**行块**（端口行 + widget 行；一个 4 口 3 控件节点约
  35–50 个 DOM 元素）、**内容组件**（图片 DOM + 解码内存）、**骨架**（标题条/边框/类别色）。
  三档对应「行 → 内容 → 骨架」的自然降级；第四档只会重复组合。
- **中间档保留图片**：0.3–0.6 区间剔除仍把挂载数压在几百，缩略图值得留；真正 3000+ 全见
  只在全貌档（低配），图片解码内存到低配档才释放。
- **配方固定**，不开放逐档层组合（2^6 级组合、测试面爆炸）；宿主不同的诉求用
  `lowBelowScale` 表达「多早开始省内存」。
- 术语：**缩放档**、**全量档**、**中间档**、**低配档**、**档位覆盖**（见 §10）。

### 3. 各档挂什么与低配形态

根元素契约（三档共用）：根仍是 `.fl-node`；几何仍 `nodeSize(source, node)`
（低配/中间不改矩形，剔除、命中、边锚点零改）；保留 `data-fl-node` / `data-fl-type` /
DOM id / `role="group"` / `aria-label` / `--fl-node-cat` / 选中类 / `fl-node-rich` /
`fl-node-content` / `nodeStateTransport` 的 `data-fl-state-*` / 07 的 focus-dim 属性 /
08 的只读根属性。**只减子树，不减根**。

| 部件 | 全量档 | 中间档 | 低配档 |
|---|---|---|---|
| 根块（边框/底色/圆角） | ✓ | ✓ | ✓（库侧去阴影） |
| 标题条（标题文本 + 类别带） | ✓ | ✓ | ✗ |
| 状态徽章 | ✓ | ✓ | ✗ |
| 端口标签行 | ✓ | ✗ | ✗ |
| widget 行 | ✓ | ✗ | ✗ |
| 折叠 chevron | ✓（有 widgets） | ✗ | ✗ |
| 内容组件 | ✓ | ✓ | ✗ |
| 进度条 overlay | ✓ | ✓ | ✗ |
| 状态属性（`data-fl-state-*`） | ✓ | ✓ | ✓（落根） |
| focus/dim 属性 | ✓ | ✓ | ✓（落根） |

- 折叠节点：中间档＝标题条形（折叠态本来就不挂内容）；低配＝色块。content 档：中间档
  ＝标题条 + 内容（与全量档相比只少了本就不存在的行块）。
- **低配档视觉全归宿主 CSS**：库不写 LOD 颜色规则、不加 `--fl-node-lod-mix` 之类 token。
  库侧唯一的视觉动作是**低配去 `box-shadow`**（3000 个模糊阴影是绘制成本，不是审美）；
  宿主可自行加回。
- 属性钩：开了 `lod` 时每个节点根挂 `data-fl-lod="full|mid|low"`（**实际档位**，含逐节点
  覆盖）；不传 `lod` 时无此属性。宿主用 `[data-fl-lod='low']` + `--fl-node-cat` +
  `data-fl-type` 自画色块/描边/透明底。
- **原型资产**：[`playground/lod-proto.html`](../../../playground/lod-proto.html)
  （截图 [`spikes/lod-node-form.png`](../spikes/lod-node-form.png)）——四格对比同一假图在
  0.25× 下的画法；② 是库默认（中性壳），③④ 是宿主 CSS 示例，不进库、不进 dist/单测。

### 4. 覆盖规则

逐节点谓词，渲染层一次算成集合：

```ts
full = selected.has(id)
    || titleEdit.open?.nodeId === id
    || hostFullIds.has(id)
```

| 信号 | 回全量 | 理由 |
|---|---|---|
| 选中 | 是 | 点开即看细节；点低配块先选中再拖动，手套路径顺 |
| 标题编辑目标 | 是 | 原位编辑器锚在标题条，没标题条无从编辑 |
| 宿主 `fullIds` | 是 | 点名的地标；只影响保真度，不强制挂载 |
| 07 focus / dim | 否 | 纯呈现覆盖，不改挂载集合；低配块照样吃属性 |
| 09 钉住（读屏锚点 / 连线 / reroute 手势） | 否 | 钉住为 DOM 存在；低配块有 id/aria，存在；例外＝标题编辑（已单列） |
| 连线 / reroute 手势起点 | 否 | 交互面在端口点/中继点（边配件），不在节点子树 |
| 05 动画 run 的 id | 否 | 入场作用在根与边；把整批钉成全量会正好在全貌档挂回内容组件 |
| 08 只读 / nodeLocks | 否 | 正交，只读下点选照常 |

- **无 hover 回全量**：只有点选/编辑/宿主点名回全量。
- **Ctrl+A 边界**：全选 → 全部回全量，低配收益归零；照实记录，不加「选中数上限」魔法。
  宿主在意可自己拦 Ctrl+A。
- `fullIds` 不强制挂载：剔除仍决定成员；`fullIds` 只对已挂载节点生效。
- 未来若 21/22 定「选中只抬升、不回全量」，加 `selectionFull: false`（additive）；
  本票缺省不变。

### 5. 边与配件

**只有低配档退化；中间档与全量档口径相同。**

| 配件 | 全量 | 中间 | 低配 |
|---|---|---|---|
| 边路径 | ✓ | ✓ | ✓（每条一条路径；形状/`data-fl-edge`/高亮类保留） |
| 箭头 | ✓ | ✓ | ✗ |
| 端口点 | ✓ | ✓ | 只给回全量的节点（选中/编辑/`fullIds`） |
| 中继点 | ✓ | ✓ | ✗（路径仍穿过中继点） |
| 跨线桥 | ✓ | ✓ | ✗，且不跑 O(E²) 检测 |
| 拖线预览 | ✓ | ✓ | ✓（手势面不进档位） |

- 低配档边＝**骨架**：一条边一根 `<path>`；不挂箭头（第二趟 each 跳过）、不挂
  `RerouteDots`、不挂端口点（除回全量节点）；`linkRenderModel` 的低配趟把 `edgeJump`
  关掉，`detectEdgeJumps` 不执行。
- 形状不变：`edgeShape` 的 bezier/straight/step/smoothstep 与 per-type 覆盖照旧；
  无桥时 `d` 与全量档相同。中继点仍参与路径（只是不画点）。
- 端口点按**节点档位**过滤：低配块无端口点；回全量节点保留，保证「先点选、再拉线」路径可用。
- `.fl-edges` 根挂 `data-fl-lod="full|mid|low"`＝**档位基准值**（不受逐节点覆盖影响），
  宿主可据此调线宽/透明度；节点根的 `data-fl-lod` 是实际档位。
- 线宽不改：低配仍走既有 `stroke-width: 3`（屏幕恒定）；要不要在低配调细是宿主 CSS 的事。
- 不给边配件退化加配置开关：低配就是骨架；宿主想要箭头就抬高阈值或别开 LOD。

### 6. 与剔除的关系

**低配仍剔除；成员与保真度正交。**

- 剔除（09/15）决定「哪些节点/边/组挂载」：剔除矩形、`overscanPx`、钉住集、
  `visibleNodes` / `visibleEdges` 全不受档位影响。
- LOD 决定「挂载出来的怎么画」。
- `data-fl-mounted-node-count` / `data-fl-mounted-edge-count` 永远等于剔除结果，不随档位变。
- 09 钉住照旧只保证 DOM 存在：挂出来可能是低配块（标题编辑例外→回全量）；
  `fullIds` 不强制挂载。
- 全貌档若整图恰好装进视口，剔除本来就是 no-op，由低配承担收益；2 万节点缩到 0.1 仍远大于
  视口（1280 屏幕 px 只覆盖 12,800 图 px），圈内/圈外永远同时存在。
- 不设「低配全量」模式：少一条会走偏的成员规则。

### 7. 与 04 / 05 / 07 / 08 / 10 的接缝

1. **04 内容组件**：`NodeContentProps` 增 `lod: 'full' | 'mid'`（低配档不挂组件，没有
   `'low'`）。中间档挂组件传 `'mid'`；低配档回全量时传 `'full'`（此刻是完整呈现，不是缩略）。
   挂/卸即档位切换本身；图片加载/缓存/占位归宿主（04 §5 不变）。
2. **05 动画**：
   - **换档不算入场/退场**：节点根仍按 id 键控、不重挂，只增减子树；05 的过渡挂在根上，
     子树 `{#if}` 开关不注册过渡。边路径按边 id 键控，换档只改 `d`（桥弧有无），不触发过渡。
   - **低配档的入场批**：新节点按块淡入（根的 opacity/offset 照旧），边走端点生长
     （骨架路径）；箭头不挂，所以没有 05 的箭头末段淡入；run 的 id 不强制回全量（§4）。
   - **run 跑到一半跨阈值**：档位当场切，不新开 run；桥弧有无使 `d` 跳一帧，记为边界。
3. **07 focus/dim**：属性照落节点根，低配块也吃 `data-fl-focus` / `data-fl-dim`；
   不强制回全量；宿主 CSS 对块描边/压暗/去饱和；`data-fl-focus-active` 在画布根不变。
4. **08 只读**：低配块仍可点选、框选、缩放、平移；只读只锁写；`data-fl-read-only` 根属性
   不变。低配块本身没有可写的控件（chevron/widget/内容都不在）。
5. **10 增量布局**：布局改图不改视口；剔除集合随图重算，档位不变；不触发动画（05 §7）。
6. **导出**：`export-image` / `export-node` 从图模型拼 SVG，不经节点 DOM——档位不影响导出，
   恒全量（09 §5 已核）。
7. **12/13/14 实装顺序**：19 只出定稿；20 与 12/13/14 的接缝在对应实现落地后补测
   （17 验收载体收口）。

### 8. 验收面（20 的实装验收）

**A. 纯函数（`src/kernel/lod.ts`）**

- 三档边界：0.61→full、0.6→mid、0.31→mid、0.3→low、0.29→low；
  两档（`midBelowScale:false`）0.31→full、0.3→low。
- 阈值可配：`lowBelowScale:0.5` / `midBelowScale:0.8`；强制低配 `lowBelowScale:4`
  @ scale 1 → low；不传 `lod` → 恒 full。
- 异常归一：NaN/负 scale、NaN 阈值、mid ≤ low → 不抛，按 §2 归一。
- 覆盖集：`selected ∪ titleEdit ∪ fullIds` 去重；`fullIds` 不影响挂载（纯保真度）。

**B. jsdom 渲染（3000 节点、1280×800、scale 0.2、cull+lod 开）**

- 逐节点 `data-fl-lod` 正确；低配节点 `childElementCount === 0`；内容组件实例与
  `[data-fl-node-content]` 均为 0；徽章/进度条为 0。
- 端口点只来自回全量节点；箭头、中继点、桥弧为 0；`detectEdgeJumps` 未被调用（spy）。
- 边路径数 === 剔除后的可见边数；`data-fl-edge` 仍逐边；无桥时 `d` 与全量档相同；
  挂载数 === 剔除结果。
- 不传 `lod` → 无 `data-fl-lod`、既有 DOM 测试零变化。

**C. 换档**

- 选中低配节点 → 长出标题条+内容、`lod='full'`；取消选中回块；标题编辑目标、`fullIds`
  同样回全量。
- 0.2↔0.8 往返 10 次：挂载数、元素数、内容组件数回基线；DOM id 无重复；
  组件挂/卸 1:1（无泄漏）。
- 换档不触发入场/退场：无新 run、根不重挂（12 落地后补测）。
- 中间档：内容型＝标题条+内容（组件收 `lod:'mid'`）；普通型＝标题条；无端口行/widget 行/chevron。

**D. 压力页 `playground/lod.html`（4k–6k 节点）**

- 开关：cull on/off、lod off/on、mid/low 阈值滑杆、缩放控制。
- 读数：total / mounted / full / mid / low、内容组件数、边/箭头/端口/中继/桥数、
  DOM 元素数、平移帧耗时 p95、换档耗时。
- **硬门槛**：低配档 DOM 元素数比全量档下降 ≥70%（内容型）/ ≥90%（widget 型）；
  内容组件 0；换档往返读数回基线。
- **软门槛**：平移 p95 ≤ 全量档 50%，绝对值只记基线不写死；换档耗时只记录。
- 5k 节点、8k 边、scale 0.15 下无崩溃/无内存增长（往返后读数回基线）。

**E. 文档与门禁**

- `export-image` / `export-node` 恒全量（图模型，已核），无新 `getComputedStyle` 依赖。
- `docs/usage.md` + `.en.md` 新节：`lod` prop、三档表、阈值、覆盖、data 属性、
  宿主 CSS 示例、边界；`GLOSSARY.md` 收术语。
- `npm run check` 全绿；`dist` 本票不重建（18 统一）。`dist/kernel.js` 不得拖入 Svelte
  （`lod.ts` 纯 TS）。

### 9. 边界清单

- **默认关**：不传 `lod` → 零变化（DOM 逐字同今天）。
- **fail-open**：scale 非有限/≤0、视口尺寸未知 → full；尺寸发布后按 scale 收窄。
- **无回差**：阈值附近来回拨会换档；不做迟滞/停留（09 先例），记为边界。
- **低配只压 DOM**：图模型、`nodeStates` 袋、图片解码缓存不降；低配卸载内容组件 →
  图片解码内存释放，重挂/缓存归宿主。
- **中间档保留图片**：内存释放从低配档开始；宿主可调高 `lowBelowScale` 提前释放。
- **低配块交互**：仍可点选/框选/拖动/平移/缩放；拖动先点选→回全量，几何不变；
  低配无标题文本，原位改名需先点选回全量。
- **连线**：低配端口点只给回全量节点 → 从低配块拉线需先点选（一次点击）。
- **Ctrl+A**：全选回全量，低配收益归零；照实记录。
- **多画布**：各自 `lod`/阈值；无共享模块态。
- **SSR/jsdom**：纯函数 + 无 `ResizeObserver`/`IntersectionObserver`/
  `getBoundingClientRect` 新依赖。
- **与 21/22**：抬升查看是独立能力，不在本票；`selectionFull` 开关归 21/22。
- **不做的**：逐档层配方配置、hover 回全量、边配件配置开关、LOD 调试面板、
  按节点数触发（只按 scale）。

### 10. 术语（已写进 `GLOSSARY.md`，2026-10-30）

**缩放档**、**全量档**、**中间档**、**低配档**、**档位覆盖**——见术语表「渲染与视口」节。

### 11. 资产与实装交接

- 原型：[`playground/lod-proto.html`](../../../playground/lod-proto.html)
  （截图 [`spikes/lod-node-form.png`](../spikes/lod-node-form.png)）——宿主 CSS 示例，
  不进库/dist/单测。
- 实装：20 号票（按本票 §1–§9 落地）；15（剔除）先落地，20 读 15 的剔除结果与 12 的
  run 状态。
- 21/22：抬升查看浮层（第八项能力）；19 的 in-place 规则是基线。
- 17/18：验收载体与发版依赖已补 22。
