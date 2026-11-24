# Wayfinder 地图：flowloom —— 活动图观察窗能力

Label: wayfinder:map · Status: charted 2026-10-29（起点 flowloom 1.32.1 @ 7a23c24）

## Destination

flowloom 发布一版（semver minor）具备八项通用能力——**富内容节点槽、动画钩子、focus/dim、只读姿态、视口剔除、增量布局、缩放档低配、抬升查看（选中节点浮起为可读细节卡）**——`npm run check` 全绿、`dist/` 四件套重建提交、CHANGELOG 与使用手册同步；agent-labeling 的观察窗可直接 vendor 该版，无需 fork 或私有补丁。

## Notes

- 领域：Svelte 5 节点编辑器画布库。内核纯 TS 零 DOM/零依赖（`src/kernel`），渲染层 Svelte 5（`src/svelte`）；`dist/` 四件套（`index.js` / `kernel.js` / `svelte.js` / `tokens.css`）是下游分发面，下游是 vendor 模式（不跑 npm 构建）。
- 上游事实源（需要产品叙事时回读，本仓不重述）：agent-labeling `.scratch/agent-labeling/issues/08-agent直播界面形态.md`（flowloom 能力对账 + 契约草案 + 构想 v2 + G1–G9）、`.scratch/agent-labeling/map.md`、`GLOSSARY.md`（事实源/标注/框/变换链 View/回映/闭环）。
- 已锁上游决策（不要重开）：01 号票（网格画布不变量、统一画布+固定格数+编号刻度、manifest 即直播流、界面纯消费者、只读）；02 号票（每图 sidecar JSON 事实源，schema v1 无 lane / turn id）；07 号票（v0.1 零网络外呼、不内置 LLM 调用）。
- **G1 裁定（2026-10-29 用户拍板）**：树归宿主，flowloom 不建树、不加 lane；父子关系由 agent-labeling 按「同原图 + crop 包含 + 时间序」推导后经 `applyExternal` 喂入。02 号票 schema 不动。
- **只读裁定（2026-10-29 用户拍板）**：观察窗保留点选/框选/缩放/平移/宿主右键菜单，锁死一切写操作（增删改、拖节点、拖线、改名、剪贴板写入、落位）。
- **原型保留（2026-10-29 用户裁定）**：06 的 `observation-proto.*` 不作可弃件；库是 kit，动画节奏必须是一等可配置面，原型的滑杆即 05 配置面的候选词表。「调参台 + 一键回贴 config」列为发布后 DX（见 Out of scope），本版只保留资产与词表。
- **抬升查看进本版（2026-10-30 用户裁定，目的地由七项改为八项）**：19 讨论中提出「选中节点捞起来看」——低配块之上浮一张全量细节卡，底图保持缩略图层、带 3D 景深。用户拍板作为第八项能力，新开 21（形态决策）+ 22（实装），17/18 依赖补 22。这是「库内卫星件归宿主」纪律的唯一例外（用户裁定）；G5 箭头/面包屑仍归宿主。19 的 in-place 选中回全量规则保持为基线，`selectionFull` 开关归 21/22 再议。
- **抬升原型保留（2026-10-30）**：`playground/lift-proto.*` 保留为抬升调参台种子；缺省 **B 真 FLIP / 上限框 560×420 / 640ms / spring**（= 预览 320ms@0.5× 的墙钟）。panel 的 shape/duration/easing/上限框是 `lift` + `AnimationConfig.lift` 的候选词表；speed/zoom/loop/depth 只是调参预览，不进 dist。
- **执行进地图（override planning-only）**：本 effort 的目的地是可发布的实现，票含实装与验收，不只是决策。决策票（grilling）只出 API 定稿，实装票（task）按定稿落地。
- **实装顺序与顺序边（2026-10-30 用户定：加顺序边）**：13+16 → 11 → 14 → 12 → 15 → 20 → 22 → 17 → 18。顺序边只表达文件面约束，不是新决策（决策依赖仍是各票原边）：`CanvasView.svelte` 是唯一 prop 枢纽且 399/400 行，`CanvasNodes.svelte`（364）/ `controller.ts`（399）同贴红线，故一波只放一张改枢纽的票；13 先建 `focus-props.ts` 给 19/21 的 props 模块立先例；16 先落 `below`，再由 11 落 `width`/`height`（10 §边界：合并时别互相覆盖 `assertNodeChange` 白名单）。首波之外并发宽度=1，implement-spec 的价值落在 worktree 隔离与一次性 code-review，不在并行。18 发版不进自动 runner，手动收口。
- G2–G9 在 flowloom 侧的落点＝全部宿主侧，库只保证原语可组合：G2 扇出坐标宿主算；G3 结果节点宿主加；G4 同 View 两形态＝富节点内容组件切换；G5 左右跳转＝宿主卫星 UI；G6 单 session 单树＝宿主；G7「从这里开始看」＝宿主新画布/导航；G8 空回合灰显＝宿主 `nodeStates`；G9 历史瞬现＝动画 API 的 `none` 档。
- Tracker：本地 markdown（本目录）。claim=`Status: claimed`；resolve=追加 `## Answer` 并置 `Status: resolved`，再在地图 Decisions so far 加一行。research 票产出直接写进票的 `## Answer`（本仓是 git 仓，但不走 GitHub research 分支惯例）。
- 门槛：`npm run check`（typecheck / lint / format:check / vitest / code_limits）+ `npm run dist:build`。code_limits 红线：400 行/文件、40 行/函数、复杂度 10、嵌套 4、参数 4、行宽 100、连续空行 ≤2。
- 下游 vendor 纪律：公共 API 变更必须 CHANGELOG 可追踪；dist 四件套随版本 bump 重建提交；`dist/kernel.js` 不得拖入 Svelte（构建脚本机械断言）。
- 技能：决策票用 `grilling` + `domain-modeling`；研究票用 `research`；手感验证用 `prototype`；实装按 `tdd` 推进；收口前 `code-review`。
- 术语：`GLOSSARY.md` 已建（04 富节点 + 05 动画两组）；其余能力名随决策票定案增补（domain-modeling 纪律：术语一落定就写，不攒批）。
- 重要现状（对账已核，2026-10-29）：`nodeSize` 只从 widgets/端口派生（`src/kernel/geometry.ts`）；`ExternalNodeChange` 无 width/height（`src/kernel/external.ts:46`）；`CanvasNodes.svelte` 全量渲染固定三段式 chrome；`autoLayoutNodes` 整域重排并清 reroute（`src/kernel/layout.ts:110`）；渲染层零动画原语（grep transition/rAF/ease 无命中）；只读仅能靠 `NodeLocks` 全图 predicate 拼（`src/kernel/locks.ts`）。

## Decisions so far

- [Svelte 5 动画原语与回调序列](issues/01-research-svelte5-animation.md)：分层混合——内核纯函数时间线编译器（`diffExternalGraph` 差集 + `centerViewportOn` tween，jsdom 可测）+ 渲染层 keyed `{#each}` 的 `transition:`（首挂/历史天然瞬现，整包替换下 out 可靠）+ 库自有 WAAPI/rAF（边生长与镜头，可 await）；关闭档 `duration: 0` 同步收尾；不能条件挂指令、不用 `animate:`；`vector-effect` 下 dash 长度按 host space（推荐去 vector-effect + 1/scale 描边补偿 + `pathLength="1"`）；`prefersReducedMotion` 不能模块顶层读（jsdom 无 `matchMedia`）。
- [画布视口剔除的成熟做法](issues/02-research-viewport-culling.md)：纯数学剔除，不用 IntersectionObserver（同类五库皆几何计算）；节点矩形相交、边 waypoints 包围盒（含 reroute + 约 `7.55/scale` padding）、组矩形相交；opt-in 默认关、overscan 屏幕 px 默认约 200；`knownIds` 账本把「挂载身份」与「事件身份」分开（剔除不播 out、重进不播 enter）；active/focused/animating pin；筛选放在路径串与跨线桥之前；只压 DOM，不压图模型与图片解码缓存。
- [同类库的富内容节点 API](issues/03-research-rich-node-apis.md)：四家均按 typeId 注册；推荐候选 A——`CanvasView.nodeComponents: Record<typeId, Component>`（`widgetComponents` 同构）+ 词表 `chrome?: 'default'|'content'` + `defaultSize?`；content 档 `nodeSize` 返回精确尺寸、跳过派生下限与折叠分支；外部尺寸只在新节点创建档写入（既有节点另设布局命令）；零端口不能连边（要边就给不可见端口）；图片加载/卸载生命周期归宿主。冲突点：`external-guard` 现拒 width/height（票 58 政策）、`external-place.candidateSize`、徽章锚点、`collapsed` 与 content 互斥。
- [富内容节点槽](issues/04-grilling-rich-node-slot.md)：**标题条保留**的 content 档（用户裁定：节点身份优先，图只是内容区）——typeId 级 `nodeComponents` + 词表 `chrome:'content'`/`defaultSize`；`nodeSize` content 精确（高下限=标题条）、default 零变化；端口锚内容区垂直均分；`ExternalNodeChange.width/height` 仅 content 型可写（新客+既有），整图门只新客消费；内容组件 props `{id,typeId,data,selected,width,height}`（内容区尺寸）；内容组件挂载/卸载归宿主+09 剔除，不吞 pointer。
- [动画手感原型与默认参数](issues/06-prototype-animation-feel.md)：默认 **边 600ms 端点插值 ease-out / 节点 340ms 纯 opacity linear、与边重叠 35% / 同列不交错 / 镜头 pan+zoom 0.86、落点 50%、1000ms ease-out、与边并行**；历史 0ms 瞬现；dash 标定 Chrome 下 A 法无需 ×scale；原型保留为调参台种子。
- [动画钩子](issues/05-grilling-animation-hooks.md)：**门带糖 + 自由飞行**——`applyExternal(g,{animate:true})` 同步武装入场 run 并返 `Promise`（历史灌入不传即瞬现）；`controller.animate(plan)` 只做镜头飞行（plan 显式 `scale`/`duration`，缺省保持缩放 / 460ms）。配置分组嵌套带 `version`、缺省全等 06、`mode` 缺省 `full`（不启动 run 即零变化）；退场淡出不 await；offset 档从入边邻居质心滑入；`camera.when` 缺省恒飞；跨线桥+端点档退化为 dash；镜头上限夹 `viewportLimits`（新只读面）。契约见票内 §2–§9，实装归 12。
- [focus/dim 模型](issues/07-grilling-focus-dim.md)：**画布级 prop 单入口 `focus?: FocusSet | null`（focus+dim 双集）**——成员标 `data-fl-focus`、点名调暗标 `data-fl-dim`、画布根 `data-fl-focus-active`；逐元素查表、不校验 id、不特判空集；零内建视觉、零 `--fl-*` 变量；选择态独立可叠加；镜头零新 API＝宿主组合 05 `animate`（无自动飞/糖/跟随模式）；遍历助手不出（谱系真源在宿主 sidecar；未来形态=单跳邻接原语）；导出取中性态。实装归 13。
- [只读姿态](issues/08-grilling-readonly.md)：**旁挂开关双入口**——`controller.setReadOnly` 真源 + `CanvasView readOnly` prop 绑定（undefined 不表态）、`isReadOnly()` 查询；零快照/零图污染、翻转值通知一次。**拦用户的手、放宿主的手**：交互机（拖节点/组、连线、reroute、机内 Delete）+ 内建编辑命令按 id 拦（undo/redo/paste/delete/group/subgraph/autoLayout/nudge，`setRunner` 覆写亦拦）+ 渲染层入口（双击改名、空白搜索、拖放、折叠 chevron、SelectionToolbox）；保留点选/框选/缩放/平移/宿主菜单/Tab/aria/订阅/tooltip/边高亮/进子图/复制；程序化 API 与 `applyExternal` 恒放；`nodeLocks` 独立叠加（不是其退化用法）；控件 disabled、内容/自定义 widget 收 `readOnly`、`data-fl-read-only` 无内建视觉；翻转立即收场（拖动落快照、连线中止、面板关闭）。实装归 14。
- [视口剔除策略](issues/09-grilling-viewport-culling.md)：**opt-in 纯数学剔除**——`cull?: boolean | {overscanPx?, pinnedIds?}`（缺省关；圈大小宿主可配，缺省 200 屏幕 px）；视口+保留圈内挂载、圈外真卸载（无 linger/分帧队列）；节点按矩形、边按「两端节点矩形 ∪ reroute 点」+20px 余量**先粗筛再算路径**，端口点跟节点、中继点跟边、组框按相交、跨线桥只吃可见集；钉住只为正确性（读屏锚点/编辑/手势/动画 run/宿主点名），**选区与聚焦不钉**；不建动画身份账本（05 的 run 门覆盖）；`PortWorld.nodeIndex?` 消 O(E×N)；挂载计数属性 + 压力页。低配层另立 19（grilling）/ 20（实装）——2026-10-30 裁定进本版，15 只做剔除。
- [缩放档低配渲染](issues/19-grilling-zoom-lod.md)：**三档（全量/中间/低配）+ 阈值可配**——缺省 mid 0.6 / low 0.3（闭区间，`midBelowScale:false` 回两档，阈值可作强制档）；库只定每档挂什么（全量全部 / 中间标题条+内容组件 / 低配只剩根块），视觉全宿主 CSS（逐节点 `data-fl-lod` + `.fl-edges` 基准档，库侧只低配去阴影）；选中/标题编辑/宿主 `fullIds` 回全量，focus/dim、钉住、手势、动画 run 不回，无 hover，Ctrl+A 退化照实记录；仅低配边退化（路径保留，箭头/端口点/中继点/桥全免，不跑 O(E²)），中间档不变；低配仍剔除（成员与保真度正交）；`NodeContentProps.lod:'full'|'mid'`；验收=纯函数边界+jsdom 结构读数+往返无泄漏+压力页硬/软门槛；抬升查看拆 21/22。
- [抬升查看浮层](issues/21-grilling-lift-peek.md)：**库内卫星模态对话框（content 档专属）**——激活（双击/Enter）只读内建、可编辑走 `controller.lift(id)`；卡片按内容区比例装 560×420 上限框、视口居中；B 真 FLIP、640ms spring、退场 160；选中只选中（`selectionFull` 开关 + 抬升节点豁免选中回全量）；lift 独立频道 + 05 配置 v2；焦点陷阱/归还画布根；无钉住、无底图微缩、无第四种 shape。
- [增量布局](issues/10-grilling-incremental-layout.md)：**库不认列，只补两原语**——`ExternalNodeChange.below`（锚底 + `AUTO_LAYOUT_GAP_Y`、左缘对齐且可被宿主 `x` 覆写、允许重叠、缺锚退默认档、批内顺序解析、与 `near`/`y` 互斥由守卫拒）；`stackNodes(source, graph, ids, {top?, left?})`（名单序即列序、只动名单内、不清 reroute、组框随动、缺省原地锚）+ `controller.stackNodes`；`autoLayout` 原样留作初始摆位；gap v1 不可覆写（两条路径必须同源）；`below` 不自动连边（架构使然）；只读下 `stackNodes` 走「程序化恒放行」。实装归 16。

## Not yet specified

- 视口剔除下的图片解码复用与内存上限——剔除落地后按实测定。
- 多画布实例共享图片缓存——剔除落地后评估。
- 非图片类富内容（DOM 表格/文本）的验收面——先按图片预览与网格视图做，其他宿主自证。
- 与 agent-labeling 12 号票的集成形态（HTTP 路由 / SSE / 轮询）——跨仓，等本版发布后回 agent-labeling 定。
- 缩放换档 / 视图切换的过渡动画（`tier` 频道）——21 讨论中用户提出「缩放切换视图不能突兀」；20 落地后另立票。是否加入本版需把目的地从八项改为九项，待用户定。
- 直播列的间距密度：`AUTO_LAYOUT_GAP_Y`（80）对「一列卡片」是否太松——17 号夹具实测后定；若要可调，把 gap 提成配置面（05 同款配置纪律），不塞进 10/16。

## Out of scope

- lane / 树数据模型（G1 裁定：宿主推导；重开 agent-labeling 02 号票不属本 effort）。
- 人类编辑本体（拖框改标、属性编辑 UI）——agent-labeling 已定后置。
- 抽帧/解码/manifest 监听/HTTP 推送/预览重算——宿主职责，库零网络红线。
- deep-zoom / 金字塔 / 巨图分块渲染——01 号票已定统一画布尺寸。
- 多 session 分组聚光灯——宿主 UI 逻辑。
- 动画时间轴编辑器——库只给 API，不做编辑器。
- 调参台产品化（常驻 playground 台 + 一键回贴 config）——用户 2026-10-29 提议，发布后 DX 方向；本 effort 只保留原型资产与词表，不实装。
- 入场动画的点名重播（对已挂载元素再播一次）——05 裁定 v1 不背：已挂载态是另一条渲染路径，观察窗只播新批；要重播另立 effort。
- 库内卫星件（G5 左右跳转箭头/面包屑）——07 定稿：focus prop 通道 + animate 组合下宿主自绘成本足够低，不进库。（抬升查看为 2026-10-30 用户裁定的唯一例外，见 Notes。）

## Delivery（2026-10-30 收口）

- **版本**：`flowloom@1.33.0`（semver minor；八项能力全部默认关闭、加性 API），integration branch `feat/observation-window`。
- **票**：04/05/06/07/08/09/10/19/21 决策已 resolved；11/12/13/14/15/16/17/18/20/22 实装/验收/发版全部 resolved（各票 `## Answer` 为交付记录）。
- **门禁**：`npm run check` 全绿——125 test files / **1174 tests**；code_limits 0 违规；`npm run dist:build` 四件套已重建提交（`kernel.js` 零 import、`svelte.js` 仅 bare svelte）。
- **验收载体**：`playground/observation.html`（挂 `hub.html`）；`window.flObservation` 取证句柄。真浏览器（Playwright 自带 Chromium 148 + CDP 直驱）跑过：启动 6/6、剔除往返、只读四入口、全貌档低配、抬升开/关往返，合计 19/19 断言全过、零 JS 异常；浅深实拍 `spikes/observation-light.png` / `observation-dark.png`（未走票 45/46 的 Edge+puppeteer 脚本口径，环境无该二进制）。
- **下游交接**：`.scratch/observation-window/handoff-1.33.0.md`（钉版本、公共面清单、vendor 姿势、demo、G1–G9 索引）。
- **终审**：两轴 code-review 后修掉三项实质问题——抬升中途关闭的退场改为「从当前视觉淡出」、剔除钉住随动画 run 结束即时解除、卡片 DOM id 改用独立随机前缀；其余为去重/陈旧注释/补文档（review-fixes commit）。
