/** CanvasController 公共接口面·视口/历史/旁挂/导出段（票 01 自 controller-types.ts
 * 拆出的组合片段——宿主仍只认 CanvasController 复合面，本文件不入 barrel）：视口
 * 命令、撤销重做、只读/锁单/校验单/边形状/指针等旁挂槽、右键菜单与序列化/导出。
 * 后续历史时间线（票 05）、缩放控制（票 04）在此扩面。 */
import type {
  CanvasUiFormat,
  CanvasViewport,
  ConnectionRules,
  ContextHit,
  ContextMenuOpen,
  EdgeShape,
  NodeLockInput,
  Point,
} from '../kernel/index';
import type { CanvasInputPointer, ResolvedInputPointer } from './input-props';
import type { HistoryEntry } from './history-actions';
import type { ViewSizeSlot } from './view-size';
import type { ExportEnvSlot } from './export-actions';
import type { ExportImageOptions, ExportPngOptions } from './export-image';

/** setZoom 选项（票 04）：anchor=画布本地屏幕坐标锚点（缩放前后该点下图坐标不动）。
 * 缺省=（viewSize 槽发布的）视口中心；槽未发布回退屏幕原点（键盘缩放同款无头
 * 回退——票 47 裁 5 先例）。 */
export interface SetZoomOptions {
  anchor?: Point;
}

export interface CanvasControllerState {
  setViewport(viewport: CanvasViewport): void;
  /** 全图适配：按容器像素尺寸缩放居中（视口操作，不入 undo）。空图/零尺寸容器 no-op。
   * 缩放锁定期间退化为「只居中不缩放」（票 04）：中心仍取全图适配的包围盒中心，
   * scale 保持当前值——锁定只拦缩放，不拦导航。 */
  fitView(width: number, height: number, margin?: number): boolean;
  /** 绝对缩放（票 04）：把 scale 夹取到构造期 viewportLimits 后绕锚点落镜头（不透明
   * 视口操作，不入 undo）。与滚轮/键盘缩放共用 kernel zoomTo 单份夹取+锚点数学——
   * 预设按钮与宿主重放不会出现第二套公式。返回是否实际变化：锁定中、同值（含夹取
   * 后同值）、scale≤0/NaN 均 no-op false 且零通知（同引用去抖契约）。 */
  setZoom(scale: number, options?: SetZoomOptions): boolean;
  /** 相对缩放（票 04）：factor>1 放大/<1 缩小，锚点缺省与夹取语义同 setZoom。**与
   * 键盘 F/+/- 同源**：内建 fl:zoom-in/out 命令执行体委托本方法，卫星按钮直接调本
   * 方法——两入口不会分叉。锁定中/贴限/无效 factor（≤0、NaN、=1）no-op false。 */
  zoomBy(factor: number): boolean;
  /** 缩放锁定开关（票 04，旁挂交互态）：锁定只拦**缩放**——滚轮/捏合（ctrl+wheel）、
   * 键盘 ±、卫星按钮、setZoom/zoomBy 全部 no-op；平移（中键/空格拖拽/方向键）、框选、
   * 节点定位照旧，fitView 退化为只居中。真源住 controller（CanvasView 卸载不重置——
   * 只有宿主显式解除；适配宿主「演示态锁镜头」）。值语义：翻转恰一次经 subscribe
   * 通知（组件订阅重渲），同值零通知。旁挂纪律：不进图/undo/semanticHash/UI 格式/
   * 导出、恒不落快照、不被 applyExternal 整包替换冲掉、不持久化（存储归宿主）。 */
  setZoomLocked(locked: boolean): void;
  /** 当前缩放锁定态（票 04；缺省 false——1.34.0 行为零变化）。 */
  isZoomLocked(): boolean;
  /** 只读姿态开关（票 14，票 08 定稿）：**旁挂声明，非图数据；真源住 controller**。
   * 只保留看与导航（点选/框选/缩放/平移/右键菜单/键盘导航/订阅通知），拦用户发起
   * 的一切图写入（拖节点与组、拖线/改连、reroute 点边、Delete、双击改名/空白搜索/
   * 拖放落位、折叠 chevron、内建编辑命令、供件控件提交）；**程序化写面恒放行**
   * （applyExternal/addNode/setNodeData/undo/paste/排布…——观察窗直播是生命线；
   * 锁单同款边界：只读只保证库自己的 UI 不写图，宿主代码调写 API 是宿主的手）。
   * 翻转立即生效并收场：拖动/rereoute 按松手收尾（已产生位移落**恰一张快照**，
   * reroute 新插点保留）、连线中止（全程零写入无快照）、框选取消（选区不变）、
   * 右键菜单关闭；搜索面板/改名框（不提交）由渲染层观察通知关闭。值语义通知：
   * 翻转恰一次经 subscribe（收场合并进此次），同值不通知——三张旁挂单的有意偏离
   * （渲染面消费：chevron/面板/工具条/控件 disabled/data-fl-read-only）。旁挂纪律：
   * 不进 node.data/undo/semanticHash/UI 格式/导出、恒不落快照、不被 applyExternal
   * 整包替换冲掉、不持久化（宿主偏好，存储归宿主）。入参布尔化（!!，undefined
   * 按 opt-out 惯例 false）。与 nodeLocks 两套独立旁挂：无优先级、无耦合——只读
   * 不是「锁单谓词恒真」的退化用法。CanvasView `readOnly` prop 是同槽的声明式
   * 绑定（undefined=不表态不碰槽；true/false=挂载/变更写槽、卸载或回 undefined
   * 复位 false）——**不要与手调本方法混用**（同一槽两套写入语义）。 */
  setReadOnly(readOnly: boolean): void;
  /** 当前只读姿态（渲染层/宿主命令自检消费——宿主命令可查此值自定处置）。 */
  isReadOnly(): boolean;
  /** 结构面锁单（票 36，票 30 裁 4）：旁边声明「节点存在性+其边连接不可变」——
   * 谓词主形（入参=节点对象，读宿主自家 data 字段照常；applyExternal 新进节点
   * 自动覆盖）+编号集糖（readonly 数组/ReadonlySet 双收）两形同供取并（任一谓
   * 真即锁）；undefined/空形状=无锁 opt-out（交互零变化）。**锁拦用户手势与内建
   * 命令不拦真源**：锁定节点不可删（Delete 过滤删除——冻结边可编辑端连带保全）、
   * 不可被连/拆线（端口不起线/落点静默终止/冻结边改连拒）；**布局半边照旧**（挪
   * 位/框选拖动/分组/折叠/排布/reroute 拐点放行）；子图转换涉锁整单 no-op；
   * placeNodeConnected 自动连边遵守锁单；applyExternal/applyExternalGraph 恒不
   * 查锁（外部门不刷卡），直连 API（removeNode/addEdge 等）同不刷卡=宿主程序面
   * 真源姿态。锁单非图数据：不进 node.data/undo/semanticHash/UI 格式、恒不落
   * 快照、不被外部门整包替换冲掉；写入零通知。全图只读=谓词恒真退化用法。 */
  setNodeLocks(locks: NodeLockInput | undefined): void;
  /** 连接校验单（票 51，票 39 五裁落形）：旁边声明「连接合法性」——谓词主形
   * `isValidConnection(from, to)`（入参=富载荷端点 `{ node, port, side }`：节点
   * 整只+解析后 PortDef；方向恒 from=output 侧→to=input 侧；动态逻辑上界——连接
   * 数上限/跨字段/运行时状态）+词表兼容矩阵糖 `portTypeCompat`（端口 typeId→可连
   * typeId 名单的有向映射，数据非代码——纯类型图零样板谓词）两形同供 **AND 合流**
   * （基础合法面[两侧相对]∧矩阵∧谓词全过才放，与锁单并集对偶）；**矩阵只拦在册
   * 行**：from 型行在册而 to 型不在名单=拒、from 型不在册=放行、不传=全放行。
   * 同节点自连=基础面放行、谓词裁量（环归消费者语义）。**作用域=三路刷卡·四门不
   * 刷**：刷卡=拖线新手势/改连换头（校验不过=静默终止零快照，预览线红档
   * `data-fl-link-valid='false'`——悬停端口跳变时评估[机内去重，非逐帧]）/拖线
   * 搜索确认 placeNodeConnected 自动连（候选端口过滤校验不过者，全不过=只落节点
   * 不连线）；恒不刷=applyExternal/applyExternalGraph（真源权威，票 29/36 口径）
   * /直连 addEdge（宿主自己的手）/undo·redo（回放既成历史）/粘贴（用户内容忠实
   * 再现不滤边）。锁定落点的预览随合法判单源并入红档（票 36 已知观感修正——锁
   * 定端口拖线预览显红、松手静默终止，CHANGELOG 记档行为变化）。undefined/空形状
   * =opt-out 交互零变化；校验单非图数据：不进 node.data/undo/semanticHash/UI 格
   * 式、恒不落快照、不被外部门整包替换冲掉；写入零通知。CanvasView props
   * `connectionRules` 同效（挂载置入+卸载复位——nodeLocks 同款）。 */
  setConnectionRules(rules: ConnectionRules | undefined): void;
  /** 边形状全局缺省（票 52，票 40 裁 3 落形）：纯渲染层配置不进 kernel 图数据/
   * 序列化——仅 reroute 命中几何消费（跟形状连带）。`EdgeShape = 'bezier' |
   * 'straight' | 'step' | 'smoothstep'`（对标 SF 同名四型）；解析优先级=**from 侧
   * 节点型**词表 `NodeTypeDef.edgeShape` > 此全局缺省 > 'bezier'（未声明/坏字面量
   * 回退——color/typeId 可选键同款姿态，旧数据零迁移）。reroute 中继点=固定必经
   * 拐点（折线形下相邻顶点间各自走形状段，拖到哪拐点就在哪）。straight 型在端口
   * 锚定形制下**后退边可能穿越节点=型内固有非缺陷**（SF 同款）。写入零通知零
   * 快照；`undefined`=缺省 'bezier' 零行为变化。CanvasView props `edgeShape` 同效
   * （挂载置入+卸载复位——nodeLocks 同款双入口）。 */
  setEdgeShape(shape: EdgeShape | undefined): void;
  /** 输入指针配置槽（票 04，spec §4.1/§5.2）：**渲染层内部面**（animationDriver
   * 先例）——`CanvasView.input.pointer` 声明式写入、空画布左键路由经组件注入的
   * getter 同源读取；宿主配置一律走 `input` prop，本方法不是稳定宿主 API。部分
   * 对象按缺省归一（未指定键取缺省，不沿用上一次值）；`undefined`=缺省 pan/ctrl。
   * 零通知零快照零序列化（输入配置非图数据——setEdgeShape 同款旁边声明纪律）。 */
  setInputPointer(pointer: CanvasInputPointer | undefined): void;
  /** 当前生效指针配置（解析后两键恒有值；**渲染层内部面**——`data-fl-empty-drag`
   * 数据钩与空白拖动路由的共用读面，宿主配置走 `input` prop）。 */
  getInputPointer(): ResolvedInputPointer;
  /** 画布本地屏幕点的复合命中（票 04）：**渲染层内部面**（animationDriver 先例）
   * ——空白拖动路由与右键菜单同源（端口→节点→中继点→边→组→空白），喂完整世界
   * （锁单/校验单/边形状齐全）。空白拖动路由只用它判「是否空白」——不另建部分
   * LinkWorld，免边形状漂移误判；实际左键机序不变。宿主命中判定请用 kernel 的
   * `resolveContextHit`，本方法不是稳定宿主 API。 */
  getContextHitAt(x: number, y: number): ContextHit;
  /** 视图尺寸旁挂缓存槽（票 45）：Minimap 缺省自量的库内侧通道——**controller
   * 实例上的被动存储面**（per-controller 缓存，多实例隔离天然成立），恒由视图层
   * 写入（CanvasView 挂载时量自身容器——fitView 同款读数的开放化、resize 经
   * ResizeObserver 随动重发、卸载清空），**controller 恒不主动测**（票 12 无头零
   * DOM 红线不破——「必填」措辞明裁改「缺省（显式传参覆盖）」）。消费方=Minimap
   * `viewportSize` 未传时（显式读取器恒覆盖——票 12 已裁必填形的向后兼容）；宿主
   * 极少直调（无 CanvasView 的非常规装配自管卫星件尺寸时可显式喂）。值语义通知
   * （变更恰一次/同值零）走**槽自带订阅通道**（`subscribe`）——尺寸变化非图变化，
   * 不扰 controller.subscribe 语义；零快照零图数据/undo/semanticHash 污染（锁单
   * 同款旁边声明）。已知边界：一 controller 多 CanvasView 的非常规装配下任一
   * CanvasView 卸载即清空槽（装配常态=一 controller 一 CanvasView，票 16 口径）。 */
  readonly viewSize: ViewSizeSlot;
  /** 右键菜单开面态查询（票 31）：contextmenu 事件经 dispatchInput 进派发环旁挂
   * 观察——非让位（手势在途/空格平移态吞）即解析命中+Windows 改选+开面；返回
   * 开面载荷（命中判别+画布本地屏幕锚），未开 undefined。选区工具条等按「菜单
   * 开着」让位消费；开面/收场通知照发（订阅去抖）。 */
  getContextMenuState(): ContextMenuOpen | undefined;
  /** 关闭右键菜单（票 31——ContextMenu 卫星件外点/Esc/点项终局的汇点）。 */
  closeContextMenu(): void;
  /** 撤销栈状态查询（票 25，纯转发 kernel SnapshotStore）：栈空 false。栈变必伴随
   * subscribe 通知（按钮灰化联动免轮询——票内核实成文）。 */
  canUndo(): boolean;
  /** 重做栈状态查询（票 25，纯转发 kernel SnapshotStore）：无 redo 队列 false。 */
  canRedo(): boolean;
  /** 历史时间线只读条目（票 05，spec §4.7）：index 自 0（最旧）连续编号、current=
   * 当前指针——label 在读取时由相邻快照差分算出（提交点不存名字；外部写入 rebase
   * 后自动重算，描述真实差异），**条目永不携带图快照**。首格无前驱按空图→首态
   * 描述（预置图=初始内容；空图得 data 0 哨兵）。与 undo/redo 共用同一快照栈，
   * 索引即撤销深度（index 0=撤销到底）。 */
  getHistory(): readonly HistoryEntry[];
  /** 跳转任意历史格（票 05，spec §4.7）：只移动当前指针、不提交不清 redo——终态
   * 与连续 |Δindex| 次 undo/redo 完全等价；同格 true 零通知；越界 false 零状态。
   * 成功后落图+恰一次 subscribe 通知（undo/redo 同款收口）。 */
  jumpToHistory(index: number): boolean;
  undo(): boolean;
  redo(): boolean;
  toUiFormat(): CanvasUiFormat;
  /** 导出环境旁挂槽（票 56）：主题缺省+状态袋的视图层发布面——**controller 实例上
   * 的被动存储面**（viewSize 同形第三例），恒由 CanvasView 写入（挂载读
   * documentElement 的 data-fl-theme/prefers-color-scheme 镜像 tokens.css 级联发布
   * 主题+nodeStates props 透传发布状态袋）、卸载清空；controller 恒不主动读 DOM。
   * 导出时读取：theme=显式参数>槽>light、nodeStates=槽（所见即所导的状态染色源）。
   * 旁边声明纪律（锁单同款）：不进图数据/undo/semanticHash/UI 格式、恒不落快照、
   * 写入零通知。已知边界：主题读取在发布时点——宿主后翻属性不保证随动（显式传 theme 恒可用）。 */
  readonly exportEnv: ExportEnvSlot;
  /** 全图导出·SVG（票 56，票 48 裁 1/3/4/5/6 落形）：从 controller 当前图状态（子图
   * 内即当前子图内容——toUiFormat 同口径所见即所导）+token 字面量表全新拼**自包含
   * SVG 串**（零外链/色值字面量化/字体声明随行不内嵌）；headless 全可用（纯字符串
   * 拼装）。域=exportBounds（节点∪组框∪边中继点+margin）；视觉 chrome 跟随（类别
   * 色/状态染色四态+雾化/锁角标/折叠形/边形状方言）、交互态不带（选中/框选/hover/
   * 预览）；类型色族（宿主 CSS 开放集）走中性色。**交付=返回串不触发下载**（下载是
   * 宿主 UX——a[download] 一行）。非命令表项：数据出口门面（toUiFormat 先例），
   * 零快照零通知。 */
  exportSVG(options?: ExportImageOptions): string;
  /** 全图导出·PNG（票 56）：SVG 产物→Blob URL→Image→canvas 原生光栅化四步零依赖，
   * 返回 image/png Blob（不触发下载）；`pixelRatio` 缺省 1（文档嵌入场景传 2）。
   * theme/background 语义同 exportSVG。**headless fail-loud**（返回值 API 不容忍
   * no-op 占位——命令 no-op 容忍因 fire-and-forget，两分法先例）：无 document 或无
   * canvas 实现（jsdom）即拒；exportSVG headless 全可用。 */
  exportPNG(options?: ExportPngOptions): Promise<Blob>;
}
