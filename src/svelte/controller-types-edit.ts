/** CanvasController 公共接口面·图编辑/排布/导航段（票 01 自 controller-types.ts 拆出
 * 的组合片段——宿主仍只认 CanvasController 复合面，本文件不入 barrel）：节点/边直连
 * 写入、剪贴板、分组/排布、子图转换与导航。后续编辑类方法（票 15 边数据、票 10
 * 折叠等）在此扩面。 */
import type {
  AlignAxis,
  AutoLayoutOptions,
  BatchConnectResult,
  BatchConnectTarget,
  Bounds,
  CanvasEdge,
  CanvasNode,
  DistributeAxis,
  Point,
  PortHit,
  StackNodesOptions,
} from '../kernel/index';
import type { FitSize } from './subgraph-navigation';

export interface CanvasControllerEdit<TNode extends CanvasNode<unknown, string>> {
  addNode(node: TNode): void;
  /** 落节点到图坐标（两路落位共用）：id 自动生成、中心对准落点、恰一张快照可撤销；
   * 返回创建的节点。落在当前容器（票 10 导航镜头）。泛型面：typeId 受 TNode 词表
   * 键约束、返回 TNode（票 55——返回面是宿主断言，落位 data={} 见接口头注）。 */
  placeNode(typeId: TNode['typeId'], x: number, y: number): TNode;
  /** 拖线搜索确认的复合落位（拖线到空白→选型→落新节点+自动连兼容端口，story 11）：
   * placeNode+connect 恰一张快照（一次 undo 连点带线全消）。兼容端口=同名优先域内
   * 过滤（kernel firstAllowedPortOn——票 51 起候选刷卡：锁单/连接校验单不过者跳过，
   * 同名候选被拦回落其余候选；任一端锁定或全不过=只落节点不连线）；对端已有同线
   * 不重复建边。返回节点与边（未连线时 edge=undefined）。 */
  placeNodeConnected(
    typeId: TNode['typeId'],
    x: number,
    y: number,
    origin: PortHit,
  ): { node: TNode; edge: CanvasEdge | undefined };
  /** 拖线空白落点钩子（渲染层接线——CanvasView 注入开搜索面板；宿主可换自家落位 UI）。
   * 场景：拖线到空白松开（手势已终局、图零变化）——origin=起拖端口、at=落点图坐标。 */
  onLinkEmptyDrop: ((origin: PortHit, at: Point) => void) | undefined;
  /** 双击节点改道钩子（票 32，渲染层读——CanvasView 双击普通节点体时先唤；onLinkEmptyDrop
   * 同款可置属性）。在位且非显式拒接（仅返回 false）=宿主吃双击（不吃内建原位改名）；
   * 缺省/false=回落改名（票 15 既有行为不迁）。参数=命中节点+画布本地屏幕坐标（宿主锚
   * 浮层用）。改道只及节点体：子图占位双击照进子图、空白/边路径/平移态照旧。 */
  onNodeDoubleClick: ((node: CanvasNode, screen: Point) => boolean | void) | undefined;
  removeNode(nodeId: string): void;
  addEdge(edge: CanvasEdge): void;
  /** 多选批量连线（票 16，spec §4.13）：当前选中节点为源、target=目标节点体或
   * 指定端口，逐源在自身输出口声明序里找首个兼容口并走既有连接校验（锁单/词表
   * 矩阵/宿主谓词三面同源）——全部通过者建边、其余（含重复线/未知源）跳过，
   * 返回 `{graph, created, skipped}`。恰一张快照可撤销（一次 undo 撤掉全部新建
   * 边）；created===0 时 no-op 零快照零通知（同图引用）。**目标端口是否接受多条
   * 边仍由宿主 ConnectionRules 决定，不新增基数规则**；target 为节点体时目标口=
   * 该节点首个输入口。只读姿态拦截本命令路（零结果零快照）；纯内核
   * `connectSelectionTo` 是程序化面，恒不受只读管辖。选区不变；拖到空白不走本
   * 方法（渲染层转既有搜索落位单连路径，v1 不做空白批量落位）。 */
  connectSelectionTo(target: BatchConnectTarget): BatchConnectResult;
  /** 删除单条边（票 14 悬停剪断的公共命令面）：恰一张快照可撤销；未知边 no-op
   * 返回 false（零快照零通知）。选区经图改写修剪（被删边的选中项一并剔出）。
   * 只读姿态只拦用户手势（渲染层隐藏剪断钮），本程序化方法恒放行
   * （duplicateSelection 同款口径）。 */
  removeEdge(edgeId: string): boolean;
  moveNode(nodeId: string, x: number, y: number): void;
  /** 边宿主数据浅合并（票 15，spec §4.6/D2）：patch 键覆写、其余键保留，边 data
   * 住**语义半边**（序列化往返/semanticHash/剪贴板随边走）；恰一张快照可撤销
   * （updateNodeData 同口径）。未知边/空 patch=no-op 零快照返回 false。只读姿态
   * 只拦用户手势，本程序化方法恒放行；外部写入面 v1 不变（applyExternal 仍只吃
   * 节点变化，边数据外部写入另开票）。 */
  setEdgeData(edgeId: string, patch: Readonly<Record<string, unknown>>): boolean;
  /** widget 编辑回写（票 07）：浅合并 patch 进节点 data（kernel updateNodeData），
   * 恰一张快照可撤销。提交粒度=命令式（票 07 票内定）：控件「值已定」的提交
   * （change 语义）一次一张快照，控件本地键入态不进 undo；未知节点/空 patch
   * 拒绝为 no-op 零快照。泛型面（票 55 写面细化记档）：patch 收窄为
   * Partial<TNode['data']>——判别联合下 Partial 分布成「某成员形状」的 patch，
   * 词表外键/错型值拒；跨成员混合键放行（联合 freshness 语义，TS 已知宽松）。
   * 动态键写者（widget 面板类 computed key）在窄面上须断言或持宽引用，宽缺省
   * 面（索引签名形）照收不破。 */
  setNodeData(nodeId: string, patch: Readonly<Partial<TNode['data']>>): void;
  /** 节点折叠/放开 toggle（票 26，标题条 chevron 的命令路）：恰一张快照可撤销
   * （折叠/放开各一张——连折多节点=多张快照，ComfyUI 同款）；折叠态=纯视图关注点
   * （序列化住布局半边、semanticHash 恒不含、剪贴板不携——粘贴默认展开）。
   * content 档节点（票 04）不支持折叠：no-op 零快照返回 false（存储 collapsed 亦被
   * 几何忽略）。未知节点 no-op 零快照零订阅返回 false。 */
  toggleNodeCollapsed(nodeId: string): boolean;
  /** 复制当前选区（票 05）：序列化为剪贴板格式文本并缓存为本页粘贴源；空选区返回
   * undefined（无操作）。保留型节点（子图占位/边界代理）不进载荷（票 10 票内裁定
   * ——剪贴板不携子图）。返回文本供宿主写系统剪贴板（跨标签页粘贴）。 */
  copySelection(): string | undefined;
  /** 粘贴（票 05）：解析 text（缺省=本页内部复制缓存），id 重映射落新图、落点=
   * 复制原点逐次偏移（连续粘贴每次 +PASTE_OFFSET_PX，复制时归零）、新集即当前
   * 选区、恰一张快照可撤销。解析失败/未知版本/空载荷拒绝不炸（no-op 无快照）；
   * 返回新选区（粘贴节点 id 集），未粘贴 undefined。落在当前容器。 */
  paste(text?: string): ReadonlySet<string> | undefined;
  /** 复制当前选区并偏移（票 03，Alt 拖拽复制与 Mod+D 的共同图效果）：复制选中节点、
   * 两端都在选区的内部边、全体成员都被选中的组；副本取新 id（节点/边/组同域查重），
   * 外部边不带入、宿主 nodeStates 旁挂永不复制（副本无状态），节点 data 按剪贴板
   * 同口径搬运（深拷可序列化由宿主保证）。默认偏移 PASTE_OFFSET_PX 一档（20px；
   * Alt 拖拽起手走零偏移压原位再跟手——同一内核路径）；新集即当前选区、恰一张
   * 快照可撤销（undo 只删副本，原节点/组不动）。空选区/全为保留型节点返回
   * undefined 零快照。只读姿态只拦用户手势与内建命令，本程序化方法恒放行
   * （stackNodes 同款口径）。offset=图坐标平移量。 */
  duplicateSelection(offset?: Point): ReadonlySet<string> | undefined;
  /** 分组 toggle（票 09）：选中集 ⊆ 某组=解组该组，否则非空成组（成员籍互斥偷员、
   * 组框=成员包围盒+padding）。恰一张快照可撤销；空选区 no-op 零快照返回 false。
   * 命令式编辑（剪贴板同款口径不进内核输入契约），键位接渲染层 Ctrl+G。 */
  toggleGroupSelection(): boolean;
  /** 组框适配内容（票 09）：对选中集涉及的组重算组框回包围盒+padding；恰一张
   * 快照可撤销；全贴合或无涉及组=零快照。返回实际适配组数。 */
  fitGroupsToContents(): number;
  /** 分组折叠/展开 toggle（票 10，折叠钮单击与双击组头两入口共用）：折叠=组框存
   * expandedBounds 并压成固定卡片盒（memberIds/节点/边全不动），展开=原框复原并
   * 清空折叠字段。折叠态=纯布局关注点（序列化住 layout.groups、semanticHash 恒
   * 不含）；恰一张快照可撤销（折叠/展开各一张）。只读姿态拦截（false 零快照）；
   * 未知组 no-op 零快照零订阅返回 false。 */
  toggleGroupCollapsed(groupId: string): boolean;
  /** 组框缩放与成员归属结算（票 12）：bounds=图坐标新框（min/max 反向自动规范化）。
   * 松手时按节点**中心**判定——中心在框内（四边闭区间，边界算内）且未归组的普通
   * 节点加入；本组直接成员中心在框外的移出；锁定节点不加入也不移出、他组成员不被
   * 抢占；子图容器内的组只结算当前容器视图内的节点。成员籍以 id 表示，节点恒持
   * 绝对坐标、组框也是绝对图坐标（「相对坐标」即成员籍本身，无坐标换算）；连线、
   * nodeStates（宿主旁挂）、素材身份与选区集不变。框几何+成员籍合并为恰一张快照
   * 可撤销（undo 同时还原尺寸与归属）。折叠组禁用缩放（false 零快照）；未知组/
   * 框与成员籍皆无变化=no-op 零快照返回 false；非法 bounds 拒收。只读姿态只拦
   * 手柄手势，本程序化方法恒放行（alignSelection 同款口径）。 */
  resizeGroup(groupId: string, bounds: Bounds): boolean;
  /** 选中集对齐（票 13）：六轴按选区包围盒对齐（kernel alignNodes——Figma 同构）；
   * 恰一张快照可撤销；排布只动 x/y，选区不丢（票内裁定）。无位移 no-op 零快照
   * 返回 false。命令式动作（剪贴板同款口径不进内核输入契约），入口归宿主工具条/
   * 选区工具条（票 15）。 */
  alignSelection(axis: AlignAxis): boolean;
  /** 选中集等间隙分布（水平/垂直——首末不动、相邻边到边间隙相等）；快照/选区
   * 语义同 alignSelection。 */
  distributeSelection(axis: DistributeAxis): boolean;
  /** 节点位置批量预览（票 07 间距手柄手势路）：整批绝对坐标（id→图坐标）写当前
   * 容器视图，**不落快照**——拖动中的预览帧走此路（等价 dispatchInput 拖动帧的
   * writeView）；无命中/同坐标帧零写零通知。只写位置：选区、边、组框与交互机不
   * 动；与 `moveNode` 逐节点路互斥（后者每调一次一张快照，批量拖动会碎成 N 张）。
   * 松手用 `commitNodePositions` 恰收一张快照；程序化写面恒放行（只读姿态只拦
   * 手柄卫星自身的用户手势）。 */
  previewNodePositions(positions: ReadonlyMap<string, Point>): void;
  /** 批量位置收口（票 07）：自上次 `previewNodePositions` 有未落账位移则恰一张
   * 快照（一次 undo 全回）；无预览/无位移返回 false 零快照零通知。 */
  commitNodePositions(): boolean;
  /** 整图自动排布（当前容器全部节点）：默认 L→R（层沿 x 推进——票 23 owner 裁定
   * 的语义变更，ComfyUI 流向），{direction:'tb'} 显式回票 13 原纵向语义；恰一张
   * 快照可撤销、选区不丢；结果锚定原域包围盒左上（不甩图到原点）、涉及组框重
   * 适配、层步进吃派生层尺寸（widget 长高/折叠高随动）。所涉边（两端点皆域内）
   * 中继点清空重置——边随新分层直接走新路径，排版后再手动插点照旧（票 23）。
   * 空图 no-op 返回 false。 */
  autoLayout(options?: AutoLayoutOptions): boolean;
  /** 选区自动排布（分组域=点组框选全体成员后走此路——票内裁定不设第三方法）；
   * 域外节点不动、跨界边不参与分层（其中继点也保留）。方向/快照语义同 autoLayout。
   * 空选区 no-op 返回 false。 */
  autoLayoutSelection(options?: AutoLayoutOptions): boolean;
  /** 既有节点局部重码一列（票 16，增量布局原语）：ids 名单序即列序（绝不按图数组
   * 序）；首节点落 (left ?? 首.x, top ?? 首.y)，其后 x 全员同点、y 按前驱实际高
   * （nodeSize——折叠/widget 行随动）+ AUTO_LAYOUT_GAP_Y 递进。只动名单内、不清
   * reroute、涉及组框随动；恰一张快照可撤销，no-op 返回 false 零快照。**列 x 与列宽
   * 宿主自管、gap 不可覆写（v1 有意——与 autoLayout/below 同源）**。程序化面恒
   * 放行：不注册内建命令 id，只读姿态（票 14）不拦。 */
  stackNodes(ids: readonly string[], options?: StackNodesOptions): boolean;
  /** 选中集→子图（票 10，Ctrl+Shift+E 的图效果）：成员+内边迁入新记录、边界边拆
   * 占位口/代理配对、组员 ⊆ 选中集的组随迁；恰一张快照可撤销（undo 即回平图）；
   * 转换后选区=占位（不自动进入）。空选区 no-op 零快照返回 false。 */
  convertSelectionToSubgraph(): boolean;
  /** 进入当前容器内的子图（票 10 导航——视口域不入 undo）：视口 LRU 记忆复原
   * （重进复原该子图镜头）；无记忆且给了容器尺寸（FitSize）则对目标容器适配兜底。
   * 失活占位 false。 */
  enterSubgraph(id: string, fitSize?: FitSize): boolean;
  /** 退到父容器（根上 false）。 */
  exitSubgraph(fitSize?: FitSize): boolean;
  /** 面包屑/宿主跳转：自根子图 id 链（失活段自动钳制到可存活前缀）。 */
  navigateTo(path: readonly string[], fitSize?: FitSize): boolean;
  /** 导航栈回溯一步（无回溯 false）。 */
  navigateBack(): boolean;
  /** 当前导航路径（自根子图 id 链——面包屑/测试消费）。 */
  getNavPath(): readonly string[];
  /** 面包屑数据：[根]+路径各段 {id,name}（根段 id=''/name=''——显示名归宿主渲染层）。 */
  getBreadcrumb(): { id: string; name: string }[];
}
