//#region src/kernel/types.ts
/** 抽象输入事件（引擎无关红线：内核状态机只吃归一化事件）。
*
* 契约 v2（INPUT_EVENT_CONTRACT_VERSION）——渲染层归一化职责与语义：
* - x/y：画布元素本地屏幕坐标（原点=画布左上角，CSS px）；
* - wheel.deltaY：像素域（deltaMode=line/page 的换算归渲染层）；
* - key：DOM e.key 语义（空格=' '、'Escape'、'Enter'…）；
* - modifiers：规范键集 'ctrl'|'shift'|'alt'|'meta'，归一化去重排序后传入；
* - button：0=左 1=中 2=右（DOM 语义直传）；
* - contextmenu（票 31 升 v2 纯增量）：右键菜单事件——四交互机不认此事件
*   （右键无既有手势占用），菜单侧经派发环旁挂观察消费（命中解析=context-menu.ts）。
* 契约变更（增删事件或字段）必须升版本号——下游状态机与渲染层成对适配。 */
var INPUT_EVENT_CONTRACT_VERSION = 2;
//#endregion
//#region src/kernel/subgraph-ports.ts
/** 子图占位节点的保留型 typeId（父容器内普通节点；id 与子图记录同一）。 */
var SUBGRAPH_TYPE_ID = "fl:subgraph";
/** 入边界代理（容器内侧一输出端口——数据入口）。 */
var SUBGRAPH_INPUT_TYPE_ID = "fl:subgraph-input";
/** 出边界代理（容器内侧一输入端口——数据出口）。 */
var SUBGRAPH_OUTPUT_TYPE_ID = "fl:subgraph-output";
/** 保留型 typeId 集（剪贴板滤除/转换成员滤除共用单点）。 */
var RESERVED_TYPE_IDS = /* @__PURE__ */ new Set([
	SUBGRAPH_TYPE_ID,
	SUBGRAPH_INPUT_TYPE_ID,
	SUBGRAPH_OUTPUT_TYPE_ID
]);
/** 保留型节点（占位/边界代理）——剪贴板不携子图（票 05 契约面不动，票 09 组同款）。 */
function isReservedNode(node) {
	return RESERVED_TYPE_IDS.has(node.typeId);
}
/** 子图占位端口行距（图坐标 px——占位高度随口数生长：口行高至少此值）。 */
var SUBGRAPH_PORT_ROW = 24;
/** 保留型节点的合成词表项（渲染/命中共用单源——portPositions/compatiblePortOn 消费）：
* 占位=记录口表合成（孤儿占位零口）、代理=typeId 定侧+data.portId 定口（坏 data
* 零口——宿主数据不设信）、普通型委托注册表。 */
function effectiveNodeDef(registry, subgraphs, node) {
	if (node.typeId === "fl:subgraph") {
		const sub = subgraphs.find((s) => s.id === node.id);
		if (sub === void 0) return void 0;
		const port = (p) => ({
			portId: p.portId,
			label: p.portId
		});
		return {
			typeId: SUBGRAPH_TYPE_ID,
			label: sub.name,
			inputs: sub.inputs.map(port),
			outputs: sub.outputs.map(port)
		};
	}
	if (node.typeId === "fl:subgraph-input" || node.typeId === "fl:subgraph-output") {
		const portId = typeof node.data.portId === "string" ? node.data.portId : void 0;
		if (portId === void 0) return void 0;
		const ioPort = {
			portId,
			label: "入口"
		};
		return node.typeId === "fl:subgraph-input" ? {
			typeId: SUBGRAPH_INPUT_TYPE_ID,
			label: "子图入口",
			inputs: [],
			outputs: [ioPort]
		} : {
			typeId: SUBGRAPH_OUTPUT_TYPE_ID,
			label: "子图出口",
			inputs: [ioPort],
			outputs: []
		};
	}
	return registry.lookup(node.typeId);
}
/** 全局节点 id 集（id 空间全局唯一裁定的查重单点——门面取号/粘贴重映射消费）。 */
function globalNodeIds(root) {
	const ids = new Set(root.nodes.map((n) => n.id));
	for (const sub of root.subgraphs) for (const n of sub.nodes) ids.add(n.id);
	return ids;
}
/** 全局边 id 集（同 globalNodeIds）。 */
function globalEdgeIds(root) {
	const ids = new Set(root.edges.map((e) => e.id));
	for (const sub of root.subgraphs) for (const e of sub.edges) ids.add(e.id);
	return ids;
}
//#endregion
//#region src/kernel/geometry.ts
var NODE_DEFAULT_WIDTH = 160;
var NODE_DEFAULT_HEIGHT = 48;
/** 三段形（标题条+widget 行列）标题条高（图坐标 px）。 */
var NODE_HEADER_HEIGHT = 24;
/** 端口标签行高（票 22 chrome：行心锚定源——ComfyUI NODE_SLOT_HEIGHT=20 同构）。 */
var PORT_ROW_HEIGHT = 20;
/** 单 widget 行步进（含行间间隙——ComfyUI 20+4 同构）。 */
var WIDGET_ROW_HEIGHT = 24;
/** textarea 固定行数（v1 不做内容撑高——EXPANDING 策略悬置）。 */
var WIDGET_TEXTAREA_ROWS = 3;
/** widget 块尾 padding（块末与节点底缘的留白）。 */
var WIDGET_BLOCK_TAIL = 8;
/** 有 widgets 节点最小宽（控件面需要；宽度策略票内原型裁定的默认档）。 */
var WIDGET_MIN_WIDTH = 240;
/** 折叠态节点高（票 26）：标题条 24+底 padding 8——折叠分支的派生高手算单源
* （常量值=标题条+底 padding 几何读数定，票内原型裁定档；宽不变=展开派生宽原样）。 */
var WIDGET_COLLAPSED_HEIGHT = 32;
/** 单 widget 行高：textarea=3 行，其余内建/自定义型=单行。 */
function widgetRowHeight(def) {
	return def.kind === "textarea" ? 72 : 24;
}
/** widget 块高=Σ行高+尾 padding；空表=0（无 widget 不占高）。 */
function widgetBlockHeight(widgets) {
	if (widgets.length === 0) return 0;
	return widgets.reduce((sum, w) => sum + widgetRowHeight(w), 0) + 8;
}
/** 节点的词表 widget 声明（经 effectiveNodeDef 单源解析——保留型合成 def 无
* widgets 即不供件）。 */
function nodeWidgets(source, node) {
	return effectiveNodeDef(source.registry, source.subgraphs ?? [], node)?.widgets ?? [];
}
/** 节点类别色（票 22 词表可选字段透传）：def.color 原样可达渲染层（标题带染色
* 消费）；未声明/未注册/保留型=undefined 走中性 token——内核只搬运不解释。 */
function nodeCategoryColor(source, node) {
	return effectiveNodeDef(source.registry, source.subgraphs ?? [], node)?.color;
}
/** 节点端口两表（effectiveNodeDef 单源：渲染层端口标签行与内核锚定共用——
* 未注册型零端口，回退显示不参与端口交互）。 */
function nodePorts(source, node) {
	const def = effectiveNodeDef(source.registry, source.subgraphs ?? [], node);
	return def === void 0 ? {
		inputs: [],
		outputs: []
	} : {
		inputs: def.inputs,
		outputs: def.outputs
	};
}
/** 端口标签行数（两侧端口数取大——行内左入右出对排，ComfyUI NodeSlots 同构）。 */
function portRowCount(source, node) {
	const { inputs, outputs } = nodePorts(source, node);
	return Math.max(inputs.length, outputs.length);
}
function portRowPairs(source, node) {
	const { inputs, outputs } = nodePorts(source, node);
	return Array.from({ length: portRowCount(source, node) }, (_, i) => ({
		input: inputs[i],
		output: outputs[i]
	}));
}
function nodeSize(source, node) {
	const def = effectiveNodeDef(source.registry, source.subgraphs ?? [], node);
	if (def?.chrome === "content") return exactSize(node, def.defaultSize);
	return derivedSize(def, node);
}
/** content 档精确尺寸（票 04）：显式 width/height > defaultSize > 默认常量；
* 高度下限=标题条高。 */
function exactSize(node, defSize) {
	const { width, height } = baseSize(node, defSize);
	return {
		width,
		height: Math.max(24, height)
	};
}
/** default 档派生尺寸（票 21/22/26 既有公式零变化）：defaultSize 只作下限基础。 */
function derivedSize(def, node) {
	const widgets = def?.widgets ?? [];
	const rows = def === void 0 ? 0 : Math.max(def.inputs.length, def.outputs.length);
	const { width, height } = baseSize(node, def?.defaultSize);
	const derivedWidth = widgets.length > 0 ? Math.max(width, 240) : width;
	if (node.collapsed === true) return {
		width: derivedWidth,
		height: 32
	};
	if (widgets.length === 0 && rows === 0) return {
		width,
		height
	};
	return {
		width: derivedWidth,
		height: Math.max(height, 24 + rows * 20 + widgetBlockHeight(widgets))
	};
}
/** 基础尺寸（票 04 单点）：显式 node.width/height > 词表 defaultSize > 默认常量。
* content 档=精确尺寸来源；default 档=派生公式的下限基础（零变化）。 */
function baseSize(node, defSize) {
	return {
		width: node.width ?? defSize?.width ?? 160,
		height: node.height ?? defSize?.height ?? 48
	};
}
/** 节点 chrome 档（票 04）：未注册/保留型合成 def/未声明=default——坏值回退安全档
* （color/edgeShape 同款姿态）。渲染层选内容组件与端口锚点分支共用单源。 */
function nodeChrome(source, node) {
	return effectiveNodeDef(source.registry, source.subgraphs ?? [], node)?.chrome === "content" ? "content" : "default";
}
/** 低配档形态解析（票 17，spec §4.16）：仅 chrome:'content' 型可声明
* lowTier:'content'——default 型声明按 'block'（槽只属于内容档）；未注册/保留型
* 合成 def 缺省 'block'（1.34.0 根零子树零变化）。渲染层低配分支与测试共用单源。 */
function nodeLowTier(source, node) {
	const def = effectiveNodeDef(source.registry, source.subgraphs ?? [], node);
	return def?.chrome === "content" && def.lowTier === "content" ? "content" : "block";
}
/** 内容区尺寸（票 04）：标题条以下整块——渲染层内容组件 props 与 content 端口锚点
* 共用。高度下限 0（标题条吃掉全部高度时退化空内容区）。仅在 content 档有意义。 */
function nodeContentSize(source, node) {
	const size = nodeSize(source, node);
	return {
		width: size.width,
		height: Math.max(0, size.height - 24)
	};
}
function nodeRect(source, node) {
	const size = nodeSize(source, node);
	return {
		x: node.x,
		y: node.y,
		...size
	};
}
/** 节点集占位包围盒（≥1 节点必有值）——组框（票 09）与子图转换占位（票 10）
* 共用的单一几何源。 */
function nodesBounding(source, nodes) {
	let minX = Infinity;
	let minY = Infinity;
	let maxX = -Infinity;
	let maxY = -Infinity;
	for (const node of nodes) {
		const rect = nodeRect(source, node);
		minX = Math.min(minX, rect.x);
		minY = Math.min(minY, rect.y);
		maxX = Math.max(maxX, rect.x + rect.width);
		maxY = Math.max(maxY, rect.y + rect.height);
	}
	return {
		x: minX,
		y: minY,
		width: maxX - minX,
		height: maxY - minY
	};
}
/** Rect→Bounds（四边式；票 10/12/13 复核 P1 的规范换算单点——组折叠/组缩放/
* 序列化/缩放手势共用，免各写一份 minX/maxX 手算）。 */
function rectToBounds(rect) {
	return {
		minX: rect.x,
		minY: rect.y,
		maxX: rect.x + rect.width,
		maxY: rect.y + rect.height
	};
}
/** Bounds→Rect（左上角+正宽高；调用方负责 min≤max 的形状守卫——本函数不做
* 规范化，坏档守卫留在各消费面）。 */
function boundsToRect(bounds) {
	return {
		x: bounds.minX,
		y: bounds.minY,
		width: bounds.maxX - bounds.minX,
		height: bounds.maxY - bounds.minY
	};
}
/** 矩形集并集包围盒（多选/整组拖动按整体吸附、组框+散选混合盒共用单点）：
* 输入非空时恒有值；调用方保证非空（空集返回零矩形，不抛）。 */
function unionRect(rects) {
	let minX = Infinity;
	let minY = Infinity;
	let maxX = -Infinity;
	let maxY = -Infinity;
	for (const rect of rects) {
		minX = Math.min(minX, rect.x);
		minY = Math.min(minY, rect.y);
		maxX = Math.max(maxX, rect.x + rect.width);
		maxY = Math.max(maxY, rect.y + rect.height);
	}
	return {
		x: minX,
		y: minY,
		width: maxX - minX,
		height: maxY - minY
	};
}
/** 闭区间相交（含贴边——剔除/让位/裁剪口径，避免贴边闪一下）。框选的严格相交
* （贴边不算）另见 hittest 的框选内联判定：两者语义不同，故不共用一个名字。 */
function rectsIntersect(a, b) {
	return a.minX <= b.maxX && b.minX <= a.maxX && a.minY <= b.maxY && b.minY <= a.maxY;
}
/** 展开框形状守卫（宿主管道不设信：四边有限数且 min≤max）。组折叠与序列化回读
* 共用单点（票 10/13 复核 P1）。 */
function isValidBounds(bounds) {
	if (bounds === void 0) return false;
	return [
		bounds.minX,
		bounds.minY,
		bounds.maxX,
		bounds.maxY
	].every(Number.isFinite) && bounds.maxX >= bounds.minX && bounds.maxY >= bounds.minY;
}
//#endregion
//#region src/kernel/group-collapse.ts
/** 折叠态组框固定宽（图坐标 px——spec §4.3 建议值；宿主 CSS 只改视觉不改几何）。 */
var GROUP_COLLAPSED_WIDTH = 220;
/** 折叠态组框固定高（图坐标 px；同时是「组头」高度——双击同义折叠钮）。 */
var GROUP_COLLAPSED_HEIGHT = 64;
/** 组框当前矩形→图坐标 Bounds（展开框记录形）。 */
function boundsOf(group) {
	return rectToBounds(group);
}
function groupOf(graph, groupId) {
	return graph.groups.find((group) => group.id === groupId);
}
/** 折叠：当前组框存入 expandedBounds、组框压成固定常量盒（x/y 不动——左上角锚定，
* 卡片落位=展开框原位）。未知组/已折叠=同引用 no-op。 */
function collapseGroup(graph, groupId) {
	const group = groupOf(graph, groupId);
	if (group === void 0 || group.collapsed === true) return graph;
	const collapsed = {
		...group,
		collapsed: true,
		expandedBounds: boundsOf(group),
		width: 220,
		height: 64
	};
	return {
		...graph,
		groups: graph.groups.map((g) => g.id === groupId ? collapsed : g)
	};
}
/** 展开：expandedBounds 原样复原并摘除三折叠字段；非法/缺失 bounds 退化为保留当前
* 组框（不炸）。未知组/未折叠=同引用 no-op。 */
function expandGroup(graph, groupId) {
	const group = groupOf(graph, groupId);
	if (group === void 0 || group.collapsed !== true) return graph;
	const base = { ...group };
	delete base.collapsed;
	delete base.expandedBounds;
	delete base.collapseShifts;
	const bounds = group.expandedBounds;
	const restored = isValidBounds(bounds) ? {
		...base,
		...boundsToRect(bounds)
	} : base;
	return {
		...graph,
		groups: graph.groups.map((g) => g.id === groupId ? restored : g)
	};
}
/** 折叠/展开 toggle（门面 toggleGroupCollapsed 的图效果）：未知组同引用 no-op。 */
function toggleGroupCollapse(graph, groupId) {
	const group = groupOf(graph, groupId);
	if (group === void 0) return graph;
	return group.collapsed === true ? expandGroup(graph, groupId) : collapseGroup(graph, groupId);
}
/** 折叠组成员 id 集（节点/边命中与挂载过滤共用单源；无折叠组=空集）。 */
function collapsedMemberIds(groups) {
	const ids = /* @__PURE__ */ new Set();
	for (const group of groups) {
		if (group.collapsed !== true) continue;
		for (const id of group.memberIds) ids.add(id);
	}
	return ids;
}
/** 挂载/命中可见节点（显式名单版——渲染层吃剔除后名单再过滤）：折叠组成员剔除；
* 无折叠组返回原数组引用（零成本）。 */
function withoutCollapsedMembers(nodes, groups) {
	const hidden = collapsedMemberIds(groups);
	if (hidden.size === 0) return nodes;
	return nodes.filter((node) => !hidden.has(node.id));
}
/** 命中/挂载可见节点：折叠组成员剔除（无折叠组返回原数组引用——零成本）。 */
function hittableNodes(graph) {
	return withoutCollapsedMembers(graph.nodes, graph.groups);
}
/** 命中/挂载可见边（票 21 修正票 10 旧口径）：只隐藏**两端同属同一折叠组**的内部边；
* 一端在组内、另一端在组外的跨组边保留（两个不同折叠组之间也保留）。跨组边组内端
* 的锚点由 `collapsedEdgeAnchor` 投到折叠卡片边缘。 */
function hittableEdges(graph) {
	if (!graph.groups.some((group) => group.collapsed === true)) return graph.edges;
	return graph.edges.filter((edge) => !isInternalCollapsedEdge(edge, graph.groups));
}
/** 节点所属折叠组（无=undefined；内部边判定与卡片锚点共用单源）。 */
function collapsedGroupOfMember(groups, nodeId) {
	return groups.find((group) => group.collapsed === true && group.memberIds.includes(nodeId));
}
/** 折叠内部边：两端同属一个折叠组才隐藏（跨组/组外/两折叠组之间均保留）。 */
function isInternalCollapsedEdge(edge, groups) {
	const group = collapsedGroupOfMember(groups, edge.from.nodeId);
	return group !== void 0 && group.memberIds.includes(edge.to.nodeId);
}
/** 折叠端锚点（票 21）：端点节点属于折叠组时，返回卡片矩形上离 toward 最近的边界点；
* 不属于折叠组=undefined（调用方保留原端口锚点）。toward 落在卡片内时投影到最近边。 */
function collapsedEdgeAnchor(groups, nodeId, toward) {
	const group = collapsedGroupOfMember(groups, nodeId);
	return group === void 0 ? void 0 : nearestPointOnRect(group, toward);
}
/** 矩形最近边界点（外点=钳制到矩形；内点=四向最近边，平手按左/右/上/下稳定序）。 */
function nearestPointOnRect(rect, point) {
	const x = Math.max(rect.x, Math.min(point.x, rect.x + rect.width));
	const y = Math.max(rect.y, Math.min(point.y, rect.y + rect.height));
	if (x !== point.x || y !== point.y) return {
		x,
		y
	};
	const left = point.x - rect.x;
	const right = rect.x + rect.width - point.x;
	const top = point.y - rect.y;
	const bottom = rect.y + rect.height - point.y;
	const min = Math.min(left, right, top, bottom);
	if (min === left) return {
		x: rect.x,
		y: point.y
	};
	if (min === right) return {
		x: rect.x + rect.width,
		y: point.y
	};
	if (min === top) return {
		x: point.x,
		y: rect.y
	};
	return {
		x: point.x,
		y: rect.y + rect.height
	};
}
/** 展开框随整组拖动平移（graph.ts 整组拖动与 duplicate 副本共用；无展开框=同引用）。 */
function shiftExpandedBounds(group, dx, dy) {
	const bounds = group.expandedBounds;
	if (bounds === void 0 || dx === 0 && dy === 0) return group;
	return {
		...group,
		expandedBounds: {
			minX: bounds.minX + dx,
			minY: bounds.minY + dy,
			maxX: bounds.maxX + dx,
			maxY: bounds.maxY + dy
		}
	};
}
//#endregion
//#region src/kernel/graph.ts
function createGraph() {
	return {
		nodes: [],
		edges: [],
		groups: [],
		subgraphs: []
	};
}
function addNode(graph, node) {
	if (nodeById(graph, node.id) !== void 0) throw new Error(`节点 id 重复：${node.id}（换 id 或先 removeNode 摘旧）`);
	return {
		...graph,
		nodes: [...graph.nodes, node]
	};
}
/** 删节点并级联删其相关边（两端口任一命中即删）。无命中返回同引用（removeNodes 单实现）。 */
function removeNode(graph, nodeId) {
	return removeNodes(graph, /* @__PURE__ */ new Set([nodeId]));
}
/** 批量删节点并级联删相关边（任一端命中即删）与组面（memberIds 修剪、组空即散
* ——组随末成员消亡，票 09）——选区删除单趟过滤。
* 无一命中返回同引用（no-op 契约：边只引用节点，节点未删则边集/组集不变）。 */
function removeNodes(graph, ids) {
	if (ids.size === 0) return graph;
	const nodes = graph.nodes.filter((n) => !ids.has(n.id));
	if (nodes.length === graph.nodes.length) return graph;
	const edges = graph.edges.filter((e) => !ids.has(e.from.nodeId) && !ids.has(e.to.nodeId));
	const groups = withoutMembers(graph.groups, ids);
	return {
		...graph,
		nodes,
		edges,
		groups
	};
}
/** 组集成员修剪（删员/偷员共用单实现——group.ts 成组偷员同消费）：memberIds 去
* removed、被清空的组消散（组随末成员消亡）；无变化返回原数组引用。 */
function withoutMembers(groups, removed) {
	let changed = false;
	const next = [];
	for (const group of groups) {
		const memberIds = group.memberIds.filter((id) => !removed.has(id));
		if (memberIds.length === 0) changed = true;
		else if (memberIds.length === group.memberIds.length) next.push(group);
		else {
			changed = true;
			next.push({
				...group,
				memberIds
			});
		}
	}
	return changed ? next : groups;
}
function addEdge(graph, edge) {
	assertPort(graph, edge.from);
	assertPort(graph, edge.to);
	if (graph.edges.some((e) => e.id === edge.id)) throw new Error(`边 id 重复：${edge.id}（换 id 或先摘旧边）`);
	return {
		...graph,
		edges: [...graph.edges, edge]
	};
}
/** 端口引用全等（节点 id+端口 id）。 */
function samePortRef(a, b) {
	return a.nodeId === b.nodeId && a.portId === b.portId;
}
/** 按边 id 查找；不存在返回 undefined。 */
function edgeById(graph, edgeId) {
	return graph.edges.find((e) => e.id === edgeId);
}
/** 重复边判定：同 from→to（两端口全等）即重复——反向或换端口不算（连线机防第二条）。 */
function hasEdgeBetween(graph, from, to) {
	return graph.edges.some((e) => samePortRef(e.from, from) && samePortRef(e.to, to));
}
/** 删单条边；id 不存在返回同引用（no-op 契约——改连落定时被移动边可能已被宿主删）。 */
function removeEdge(graph, edgeId) {
	if (edgeById(graph, edgeId) === void 0) return graph;
	return {
		...graph,
		edges: graph.edges.filter((e) => e.id !== edgeId)
	};
}
function moveNode(graph, nodeId, x, y) {
	const nodes = graph.nodes.map((n) => n.id === nodeId ? {
		...n,
		x,
		y
	} : n);
	return {
		...graph,
		nodes
	};
}
/** 批量平移节点（选区整体拖动）：单趟 map；零位移或零命中返回同引用（no-op 契约）。
* 组面不变量（票 09）：拖动集 ⊇ 某组全成员 → 组框随同位移刚性平移（整组拖动）；
* 部分成员拖动组框不动（显式 FitGroupToContents 才收口）。 */
function moveNodes(graph, ids, dx, dy) {
	if (ids.size === 0 || dx === 0 && dy === 0) return graph;
	let moved = false;
	const nodes = graph.nodes.map((n) => {
		if (!ids.has(n.id)) return n;
		moved = true;
		return {
			...n,
			x: n.x + dx,
			y: n.y + dy
		};
	});
	if (!moved) return graph;
	const groups = translateGroups(graph.groups, ids, dx, dy);
	return {
		...graph,
		nodes,
		groups
	};
}
/** 批量绝对落位（票 13 排布命令共用）：逐节点写目标坐标，单趟 map；无命中或全部
* 已在目标位返回同引用（no-op 契约——门面据此零快照）。组框不随动：非统一平移，
* 刚性平移不变量只在 moveNodes 成立，组框收口归调用方重适配（排布命令恒
* fit-to-contents）。 */
function moveNodesTo(graph, targets) {
	if (targets.size === 0) return graph;
	let moved = false;
	const nodes = graph.nodes.map((n) => {
		const target = targets.get(n.id);
		if (target === void 0 || target.x === n.x && target.y === n.y) return n;
		moved = true;
		return {
			...n,
			x: target.x,
			y: target.y
		};
	});
	return moved ? {
		...graph,
		nodes
	} : graph;
}
/** 整组随动：memberIds ⊆ 拖动集（且非空）的组框平移；折叠组的展开框同步平移
* （票 10——展开不歪）；无命中返回原数组引用。 */
function translateGroups(groups, ids, dx, dy) {
	let changed = false;
	const next = groups.map((group) => {
		if (group.memberIds.length === 0 || !group.memberIds.every((id) => ids.has(id))) return group;
		changed = true;
		return shiftExpandedBounds({
			...group,
			x: group.x + dx,
			y: group.y + dy
		}, dx, dy);
	});
	return changed ? next : groups;
}
/** 浅合并写节点 data（widget 编辑回写单实现——票 07）：patch 键覆写 data 同名键、
* 其余键不动（schema 无关：内核只搬运不解释值）。节点不存在或空 patch 返回同引用
* （no-op 契约——门面据此零快照拒绝）。 */
function updateNodeData(graph, nodeId, patch) {
	if (!graph.nodes.some((n) => n.id === nodeId) || Object.keys(patch).length === 0) return graph;
	const nodes = graph.nodes.map((n) => n.id === nodeId ? {
		...n,
		data: {
			...n.data,
			...patch
		}
	} : n);
	return {
		...graph,
		nodes
	};
}
/** 折叠/放开 toggle（票 26）：collapsed 内存合并态翻转——折叠置 true、放开摘键回
* undefined（不落 false 噪声，展开=无键）。纯视图关注点：semanticHash 恒不含（布局
* 半边投宿，serialize 钉死）。节点不存在返回同引用（no-op 契约——门面据此零快照）。 */
function toggleNodeCollapse(graph, nodeId) {
	let hit = false;
	const nodes = graph.nodes.map((n) => {
		if (n.id !== nodeId) return n;
		hit = true;
		const next = { ...n };
		if (next.collapsed === true) delete next.collapsed;
		else next.collapsed = true;
		return next;
	});
	return hit ? {
		...graph,
		nodes
	} : graph;
}
function nodeById(graph, nodeId) {
	return graph.nodes.find((n) => n.id === nodeId);
}
/** 自定义标题的 data 保留键（票 15）：标题住节点 data（写路=既有 updateNodeData/
* setNodeData——恰一张快照），随语义半边进 hash、随剪贴板载荷走。保留前缀 `fl:`
* 与保留型 typeId 同口径——宿主自担不占用。 */
var TITLE_DATA_KEY = "fl:title";
/** 自定义标题读取（显示名单源的取值面，票 15）：trim 后非空字符串才算自定义
* （判定用 trim、取值保原串）；空串=「清除自定义、回退词表名」的持久化形——
* 浅合并不动键集的清除路。非串值（宿主数据不设信）视同无自定义。 */
function nodeCustomTitle(node) {
	const value = node.data[TITLE_DATA_KEY];
	return typeof value === "string" && value.trim() !== "" ? value : void 0;
}
/** 节点显示名单源（票 15）：自定义标题 > 词表/保留型合成 label（effectiveNodeDef
* ——占位=子图名、代理=入口/出口）> typeId（未注册回退，story 9 姿态）。
* 渲染层节点字面/TitleEditor 初值/Tooltip 内容三方共用。 */
function displayNodeTitle(registry, subgraphs, node) {
	return nodeCustomTitle(node) ?? effectiveNodeDef(registry, subgraphs, node)?.label ?? node.typeId;
}
function assertPort(graph, ref) {
	if (nodeById(graph, ref.nodeId) === void 0) throw new Error(`边端点节点不存在：${ref.nodeId}（先加端点节点或改挂实存 id）`);
}
//#endregion
//#region src/kernel/viewport.ts
var DEFAULT_VIEWPORT_LIMITS = {
	minScale: .1,
	maxScale: 4
};
function screenToGraph(viewport, screen) {
	return {
		x: screen.x / viewport.scale + viewport.offsetX,
		y: screen.y / viewport.scale + viewport.offsetY
	};
}
function graphToScreen(viewport, graph) {
	return {
		x: (graph.x - viewport.offsetX) * viewport.scale,
		y: (graph.y - viewport.offsetY) * viewport.scale
	};
}
/** 屏幕位移平移：内容随指针同向移动（dx/dy 为屏幕像素）。 */
function panBy(viewport, dx, dy) {
	return {
		scale: viewport.scale,
		offsetX: viewport.offsetX - dx / viewport.scale,
		offsetY: viewport.offsetY - dy / viewport.scale
	};
}
/** 图点定心（票 12 minimap 导航/宿主聚焦共用；fitView 亦经此单一定心式）：镜头平移
* 使图点位于容器中心，scale 不变。offset = 图点 − 容器半幅/scale（约定见文件头）。 */
function centerViewportOn(viewport, point, width, height) {
	return {
		scale: viewport.scale,
		offsetX: point.x - width / (2 * viewport.scale),
		offsetY: point.y - height / (2 * viewport.scale)
	};
}
/** 绝对缩放（票 04）：把目标 scale 夹取到 limits 内并绕 anchor（屏幕坐标）重算偏移
* ——缩放夹取+锚点数学的**唯一实现**；滚轮/键盘的 factor 形（zoomAt）、控制器
* setZoom 的绝对值形与预设按钮都经此，禁第二份公式。目标与现值相同（含夹取后
* 相同）返回同引用——值语义 no-op 契约，供订阅通知去抖。 */
function zoomTo(viewport, anchor, scale, limits = DEFAULT_VIEWPORT_LIMITS) {
	const nextScale = Math.min(limits.maxScale, Math.max(limits.minScale, scale));
	if (nextScale === viewport.scale) return viewport;
	const anchorGraph = screenToGraph(viewport, anchor);
	return {
		scale: nextScale,
		offsetX: anchorGraph.x - anchor.x / nextScale,
		offsetY: anchorGraph.y - anchor.y / nextScale
	};
}
/** 指针锚定缩放：anchor（屏幕坐标）下的图点在缩放前后不动。
* factor>1 放大、<1 缩小；scale 夹取在 limits 内。已贴限且 factor 仍越界时为 no-op
* （返回同引用——值语义 no-op 契约，供订阅通知去抖）。夹取+锚点数学委托 zoomTo
* 单源（票 04——绝对/相对两形不分叉）。 */
function zoomAt(viewport, anchor, factor, limits = DEFAULT_VIEWPORT_LIMITS) {
	return zoomTo(viewport, anchor, viewport.scale * factor, limits);
}
/** 节点占位包围盒（票 21 起按派生尺寸——词表 widgets 长高计入）；空图返回 undefined。 */
function graphBounds(source, nodes) {
	if (nodes.length === 0) return void 0;
	let minX = Infinity;
	let minY = Infinity;
	let maxX = -Infinity;
	let maxY = -Infinity;
	for (const node of nodes) {
		const size = nodeSize(source, node);
		minX = Math.min(minX, node.x);
		minY = Math.min(minY, node.y);
		maxX = Math.max(maxX, node.x + size.width);
		maxY = Math.max(maxY, node.y + size.height);
	}
	return {
		minX,
		minY,
		maxX,
		maxY
	};
}
var FIT_VIEW_MARGIN = 50;
/** 导出域（票 56，吃票 48 裁 4）：节点∪组框占位∪边中继点的并集再四向扩 margin。
* 与 graphBounds 口径同源（票 12 投影域姿态）但扩展三面——组框可越节点界、中继点
* 可拖出节点界（裁掉边尾是真缺陷，纯 graphBounds 不够的立项理由）。空图=原点零域
* +margin（恒有界——导出对空图恒可用，非报错面）。 */
function exportBounds(source, graph, margin = 50) {
	let minX = Infinity;
	let minY = Infinity;
	let maxX = -Infinity;
	let maxY = -Infinity;
	const take = (x, y, w, h) => {
		minX = Math.min(minX, x);
		minY = Math.min(minY, y);
		maxX = Math.max(maxX, x + w);
		maxY = Math.max(maxY, y + h);
	};
	for (const node of graph.nodes) {
		const size = nodeSize(source, node);
		take(node.x, node.y, size.width, size.height);
	}
	for (const group of graph.groups) take(group.x, group.y, group.width, group.height);
	for (const edge of graph.edges) for (const point of edge.reroutes ?? []) take(point.x, point.y, 0, 0);
	if (minX === Infinity) return {
		minX: -margin,
		minY: -margin,
		maxX: margin,
		maxY: margin
	};
	return {
		minX: minX - margin,
		minY: minY - margin,
		maxX: maxX + margin,
		maxY: maxY + margin
	};
}
/** 全图适配：缩放到节点包围盒适配容器可用区（去边距）并居中。
* 放大侧封顶 1（适配不放大）；结果再夹取 limits。空图或零尺寸容器返回 undefined。
* 居中=包围盒中心定心（centerViewportOn 单一定心式）。票 21 起包围盒=派生尺寸
* （widget 长高计入适配域）；容器尺寸收拢 Size 单参（兼合参数红线）。 */
function fitView(source, nodes, canvas, options = {}) {
	const margin = options.margin ?? 50;
	const limits = options.limits ?? DEFAULT_VIEWPORT_LIMITS;
	const { width, height } = canvas;
	const bounds = graphBounds(source, nodes);
	if (bounds === void 0 || width <= 0 || height <= 0) return void 0;
	const boundsWidth = bounds.maxX - bounds.minX;
	const boundsHeight = bounds.maxY - bounds.minY;
	const availWidth = Math.max(1, width - margin * 2);
	const availHeight = Math.max(1, height - margin * 2);
	const fit = Math.min(availWidth / boundsWidth, availHeight / boundsHeight, 1);
	return centerViewportOn({
		scale: Math.min(limits.maxScale, Math.max(limits.minScale, fit)),
		offsetX: 0,
		offsetY: 0
	}, {
		x: (bounds.minX + bounds.maxX) / 2,
		y: (bounds.minY + bounds.maxY) / 2
	}, width, height);
}
//#endregion
//#region src/kernel/cull.ts
/** 边包围盒的屏幕恒定余量（px）：箭头满长 11 + 跨线桥弧半径 7 + 描边半宽 1.5 +
* 余量 ≈ 20（09 §3 修正 02 的 7.55——那个只覆盖箭头半高，贴边会漏箭头）。 */
var EDGE_CULL_PAD_PX = 20;
/** 视口图矩形（含四向 overscan；overscan 为屏幕 px）。size 非正或 scale 非正 →
* undefined（不可判定＝调用方 fail-open 挂全量——jsdom/首帧/晚布局不炸）。 */
function visibleGraphRect(viewport, size, overscanPx) {
	if (size.width <= 0 || size.height <= 0 || viewport.scale <= 0) return void 0;
	const { scale, offsetX, offsetY } = viewport;
	const overscan = overscanPx / scale;
	return {
		minX: offsetX - overscan,
		minY: offsetY - overscan,
		maxX: offsetX + size.width / scale + overscan,
		maxY: offsetY + size.height / scale + overscan
	};
}
/** 节点矩形（图坐标域 Bounds 形，供本模块内部相交比较）。 */
function nodeBounds(source, node) {
	const size = nodeSize(source, node);
	return {
		minX: node.x,
		minY: node.y,
		maxX: node.x + size.width,
		maxY: node.y + size.height
	};
}
/** 可见节点（输入序子序列——keyed each 键稳定）；pinned 恒收入。 */
function visibleNodes(source, nodes, rect, pinned) {
	return nodes.filter((node) => pinned?.has(node.id) === true || rectsIntersect(nodeBounds(source, node), rect));
}
/** 可见组（组框 ∩ 剔除矩形；面包屑在 .fl-world 外，不受影响）。 */
function visibleGroups(groups, rect) {
	return groups.filter((group) => rectsIntersect({
		minX: group.x,
		minY: group.y,
		maxX: group.x + group.width,
		maxY: group.y + group.height
	}, rect));
}
/** 节点矩形表（id→Rect；nodeSize/nodeRect 单一源）。可见边粗筛的缺省表与渲染层
* 剔除接线共用同一实现（票 15 复核：原 svelte/cull-pins 的第二份 copy 已删）。 */
function nodeRectsOf(source, nodes) {
	const rects = /* @__PURE__ */ new Map();
	for (const node of nodes) rects.set(node.id, nodeRect(source, node));
	return rects;
}
/** 边包围盒（两端节点矩形 ∪ reroute 点）——无可度量几何（悬边且无中继点）→
* undefined（调用方保守挂载）；空白集（有端点但无尺寸？不会）返回 undefined 亦同。 */
function edgeBounds(edge, rects) {
	let minX = Infinity;
	let minY = Infinity;
	let maxX = -Infinity;
	let maxY = -Infinity;
	const take = (x, y, w, h) => {
		minX = Math.min(minX, x);
		minY = Math.min(minY, y);
		maxX = Math.max(maxX, x + w);
		maxY = Math.max(maxY, y + h);
	};
	const from = rects.get(edge.from.nodeId);
	if (from !== void 0) take(from.x, from.y, from.width, from.height);
	const to = rects.get(edge.to.nodeId);
	if (to !== void 0) take(to.x, to.y, to.width, to.height);
	for (const point of edge.reroutes ?? []) take(point.x, point.y, 0, 0);
	return minX === Infinity ? void 0 : {
		minX,
		minY,
		maxX,
		maxY
	};
}
/** 可见边（输入序子序列）：bbox 外扩 padPx/scale 后与剔除矩形相交；pinned 恒收入。
* 粗筛先于 `edgeWaypoints`/路径串——`link-render` 只在候选边集上算锚点与 d 串。 */
function visibleEdges(world, edges, rect, opts) {
	const rects = opts.nodeRects ?? nodeRectsOf(world, world.nodes);
	const pad = (opts.padPx ?? 20) / (opts.scale > 0 ? opts.scale : 1);
	return edges.filter((edge) => {
		if (opts.pinnedEdgeIds?.has(edge.id) === true) return true;
		const bbox = edgeBounds(edge, rects);
		if (bbox === void 0) return true;
		return rectsIntersect(expandBounds(bbox, pad), rect);
	});
}
/** 四向扩张（pad 为图单位）。 */
function expandBounds(rect, pad) {
	return {
		minX: rect.minX - pad,
		minY: rect.minY - pad,
		maxX: rect.maxX + pad,
		maxY: rect.maxY + pad
	};
}
//#endregion
//#region src/kernel/lod.ts
/** 低配档缺省阈值（`scale <= 0.3` → low）。 */
var LOD_DEFAULT_LOW_BELOW_SCALE = .3;
/** 中间档缺省阈值（`scale <= 0.6` → mid）。 */
var LOD_DEFAULT_MID_BELOW_SCALE = .6;
/** 归一阈值（不抛）：非有限/负值回落缺省；mid<=low 关闭中间档。 */
function resolveLodThresholds(opts) {
	const low = nonNegativeOr(opts?.lowBelowScale, LOD_DEFAULT_LOW_BELOW_SCALE);
	const mid = opts?.midBelowScale;
	if (mid === false) return {
		lowBelowScale: low,
		midBelowScale: false
	};
	const resolved = nonNegativeOr(mid, LOD_DEFAULT_MID_BELOW_SCALE);
	return {
		lowBelowScale: low,
		midBelowScale: resolved <= low ? false : resolved
	};
}
/** 阈值归一工具：非有限/负值 → 缺省（0 是合法值）。 */
function nonNegativeOr(value, fallback) {
	if (value === void 0 || !Number.isFinite(value) || value < 0) return fallback;
	return value;
}
/** 当前缩放落在哪一档（闭区间；scale 不可判定 → full；无回差）。 */
function resolveLodTier(scale, thresholds) {
	if (!Number.isFinite(scale) || scale <= 0) return "full";
	if (scale <= thresholds.lowBelowScale) return "low";
	if (thresholds.midBelowScale !== false && scale <= thresholds.midBelowScale) return "mid";
	return "full";
}
//#endregion
//#region src/kernel/hittest.ts
/** 节点矩形命中：数组后者在上（渲染序=层叠序）。半开区间（含左上、不含右下）。 */
function hitTestNode(viewport, source, nodes, screen) {
	const p = screenToGraph(viewport, screen);
	for (const node of topmostFirst(nodes)) {
		const rect = nodeRect(source, node);
		if (p.x >= rect.x && p.x < rect.x + rect.width && p.y >= rect.y && p.y < rect.y + rect.height) return node;
	}
}
/** 层叠序遍历（数组后者在上→先遍历）——「后者在上」规则单点成文，四类命中共用
* （reroute 点/边路径命中同规则，票 11）。 */
function topmostFirst(items) {
	return [...items].reverse();
}
/** 矩形相交命中（图坐标域，框选用）：节点占位矩形与选区矩形相交即入选（非包含）。
* 零面积矩形（原点单击）不选任何节点——退化区间显式短路，不依赖重叠公式的边界行为。 */
function nodesIntersectingRect(source, nodes, rect) {
	if (rect.width <= 0 || rect.height <= 0) return [];
	return nodes.filter((node) => strictRectsIntersect(nodeRect(source, node), rect));
}
/** 组框命中（票 09）：屏幕点落组框矩形即命中，数组后者在上（渲染序=层叠序，
* 与 hitTestNode 同规则）；半开区间同节点命中。调用方先测节点（节点画在组框上层）。 */
function hitTestGroup(viewport, groups, screen) {
	const p = screenToGraph(viewport, screen);
	for (const group of topmostFirst(groups)) if (p.x >= group.x && p.x < group.x + group.width && p.y >= group.y && p.y < group.y + group.height) return group;
}
/** 组头命中（票 10）：命中组框且落顶部条带（条带高=min(折叠卡片高, 组高)——折叠
* 卡片整盒都是头，展开组只取顶带）。双击组头=折叠钮同义（placement 双击面消费）。 */
function hitTestGroupHeader(viewport, groups, screen) {
	const group = hitTestGroup(viewport, groups, screen);
	if (group === void 0) return void 0;
	const headerBottom = group.y + Math.min(64, group.height);
	return screenToGraph(viewport, screen).y < headerBottom ? group : void 0;
}
/** 严格矩形相交（Rect 形；贴边不算——框选语义，与 geometry.rectsIntersect 的
* Bounds 闭区间口径分工：剔除/让位保守含贴边，框选不把零面积贴边算入选）。 */
function strictRectsIntersect(a, b) {
	return a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
}
/** 端口几何（图坐标）：入在左缘、出在右缘，**行心锚定**（票 22 chrome 行化——第 i
* 个端口在标题条下第 i 行中心：HEADER+i×行高+行高/2；端口标签行与锚点同一几何源，
* 标签行恒可见=ComfyUI 常显先例）。端口集=effectiveNodeDef 单源（nodePorts）：注册表
* 词表项（未注册型零端口——回退显示不参与端口交互）或保留型合成（子图占位=记录口
* 表、边界代理=typeId 定侧+data.portId 定口）。行自顶起算与总高无关——存储形下限
* 胜出时余量成底部留白，锚点不漂移。折叠分支（票 26）：端口沿折叠高 (i+1)/(n+1)
* 均分（每侧按自家口数）——行心式在 32px 折叠条内行数>1 会溢出，均分保端口全可达
* （ComfyUI node.collapsed 同构）。content 档（票 04）：标题条保留，端口沿**内容区**
* 左右缘垂直均分（单口=内容区垂直中心）——行心式锚在标题条下会贴顶，内容区高度
* 才是内容组件的可视面。 */
function portPositions(source, node) {
	const { inputs, outputs } = nodePorts(source, node);
	const spots = (defs, side, x) => defs.map((p, i) => ({
		portId: p.portId,
		side,
		x,
		y: node.y + 24 + i * 20 + 10,
		typeId: p.typeId
	}));
	if (nodeChrome(source, node) === "content") {
		const { width, height } = nodeContentSize(source, node);
		const top = node.y + 24;
		const spread = (defs, side, x) => defs.map((p, i) => ({
			portId: p.portId,
			side,
			x,
			y: top + (i + 1) / (defs.length + 1) * height,
			typeId: p.typeId
		}));
		return [...spread(inputs, "input", node.x), ...spread(outputs, "output", node.x + width)];
	}
	if (node.collapsed === true) {
		const { width, height } = nodeSize(source, node);
		const spread = (defs, side, x) => defs.map((p, i) => ({
			portId: p.portId,
			side,
			x,
			y: node.y + (i + 1) / (defs.length + 1) * height,
			typeId: p.typeId
		}));
		return [...spread(inputs, "input", node.x), ...spread(outputs, "output", node.x + width)];
	}
	return [...spots(inputs, "input", node.x), ...spots(outputs, "output", node.x + nodeSize(source, node).width)];
}
/** 端口热区半径（屏幕像素）。 */
var PORT_HIT_RADIUS = 8;
/** 命中面→端口引用（PortHit 携侧别供交互，图边 PortRef 只存两端——换算单点）。 */
function portRefOf(hit) {
	return {
		nodeId: hit.nodeId,
		portId: hit.portId
	};
}
/** 端口热区命中：屏幕坐标距端口屏幕位置 ≤ 半径即命中；节点层叠序同 hitTestNode（后者优先）。 */
function hitTestPort(viewport, world, screen, radius = 8) {
	for (const node of topmostFirst(world.nodes)) for (const port of portPositions(world, node)) {
		const s = graphToScreen(viewport, {
			x: port.x,
			y: port.y
		});
		const dx = screen.x - s.x;
		const dy = screen.y - s.y;
		if (dx * dx + dy * dy <= radius * radius) return {
			nodeId: node.id,
			portId: port.portId,
			side: port.side
		};
	}
}
/** 端口锚点（图坐标）：portPositions 单一几何源；未注册型/词表漂移（端口已不存在）
* 回退节点中心——旧数据遇上新词表不炸（spec story 9 同源姿态）。边端点锚定
* （渲染层连线渲染）与 reroute 边路径命中（票 11）共用本单点。节点查找优先走
* `PortWorld.nodeIndex`（票 15 裁定 B：渲染层每趟建一次索引，避免 O(E×N)），
* 未传/未命中回退线性 find。 */
function portAnchor(world, ref, side) {
	const node = world.nodeIndex?.get(ref.nodeId) ?? world.nodes.find((n) => n.id === ref.nodeId);
	if (node === void 0) return {
		x: 0,
		y: 0
	};
	const port = portPositions(world, node).find((p) => p.portId === ref.portId && p.side === side);
	if (port !== void 0) return {
		x: port.x,
		y: port.y
	};
	const size = nodeSize(world, node);
	return {
		x: node.x + size.width / 2,
		y: node.y + size.height / 2
	};
}
//#endregion
//#region src/kernel/registry.ts
/** 泛型参数=宿主 data 映射表（与 FlowloomNode 同一形状），键联合即锁面；缺省
* Record<string, unknown> 归一回宽形（Extract<keyof …, string> = string）。 */
function createNodeRegistry(initial) {
	const defs = /* @__PURE__ */ new Map();
	const registry = {
		define(def) {
			if (defs.has(def.typeId)) throw new Error(`节点型重复注册：${def.typeId}（词表漂移须注册期暴露——检查重复 define；registry 请建一次复用）`);
			defs.set(def.typeId, def);
		},
		lookup(typeId) {
			return defs.get(typeId);
		},
		all() {
			return [...defs.values()];
		}
	};
	for (const def of initial ?? []) registry.define(def);
	return registry;
}
//#endregion
//#region src/kernel/subgraph-prune.ts
/** 级联组合单点（先记录后边界口——删占位可能连带删掉代理，须先 prune 记录再
* 清死口）：容器写回与档复原共用的收口入口，级联规则一变只改此处。 */
function pruneSubgraphCascades(root) {
	return pruneBoundaryPorts(pruneSubgraphs(root));
}
/** 删占位级联：记录亡（占位节点不在任何活容器）→记录连同容器内容整体消亡；
* 嵌套链随根亡（迭代至不动点——子记录的占位住父记录容器内，父亡则子占位失活）。
* 无死物同引用。 */
function pruneSubgraphs(root) {
	let subgraphs = root.subgraphs;
	while (subgraphs.some((s) => !holderAlive(root.nodes, subgraphs, s.id))) subgraphs = subgraphs.filter((s) => holderAlive(root.nodes, subgraphs, s.id));
	if (subgraphs === root.subgraphs) return root;
	return {
		...root,
		subgraphs
	};
}
/** 占位是否存在于活容器树（根容器或任一活记录容器）。 */
function holderAlive(rootNodes, subgraphs, nodeId) {
	if (rootNodes.some((n) => n.id === nodeId)) return true;
	return subgraphs.some((s) => s.nodes.some((n) => n.id === nodeId));
}
/** 删代理级联：边界口亡（代理节点不在其记录容器）→口消亡+全容器挂该占位死口的
* 边同删（占位口边在父容器——id 全局唯一使扫全容器命中唯一）。无死物同引用。 */
function pruneBoundaryPorts(root) {
	const deadByHolder = /* @__PURE__ */ new Map();
	let subgraphs = root.subgraphs;
	for (const sub of root.subgraphs) {
		const alive = new Set(sub.nodes.map((n) => n.id));
		const keep = (ports) => ports.filter((p) => alive.has(p.proxyNodeId));
		const nextInputs = keep(sub.inputs);
		const nextOutputs = keep(sub.outputs);
		if (nextInputs.length === sub.inputs.length && nextOutputs.length === sub.outputs.length) continue;
		deadByHolder.set(sub.id, new Set([...sub.inputs, ...sub.outputs].filter((p) => !alive.has(p.proxyNodeId)).map((p) => p.portId)));
		subgraphs = subgraphs.map((s) => s.id === sub.id ? {
			...s,
			inputs: nextInputs,
			outputs: nextOutputs
		} : s);
	}
	if (deadByHolder.size === 0) return root;
	const edges = filterDeadPortEdges(root.edges, deadByHolder);
	subgraphs = subgraphs.map((s) => ({
		...s,
		edges: filterDeadPortEdges(s.edges, deadByHolder)
	}));
	return {
		...root,
		edges,
		subgraphs
	};
}
function filterDeadPortEdges(edges, deadByHolder) {
	return edges.filter((e) => {
		for (const [holderId, ports] of deadByHolder) {
			if (e.from.nodeId === holderId && ports.has(e.from.portId)) return false;
			if (e.to.nodeId === holderId && ports.has(e.to.portId)) return false;
		}
		return true;
	});
}
//#endregion
//#region src/kernel/serialize.ts
function toUiFormat(graph, viewport) {
	const layout = {
		nodes: {},
		groups: graph.groups.map(toGroupLayout),
		subgraphs: graph.subgraphs.map((s) => ({
			id: s.id,
			groups: s.groups.map(toGroupLayout)
		})),
		reroutes: edgeReroutesLayout(graph)
	};
	for (const node of allNodes(graph)) layout.nodes[node.id] = pickLayout(node);
	const semantic = {
		nodes: graph.nodes.map((n) => ({
			id: n.id,
			typeId: n.typeId,
			data: n.data
		})),
		edges: graph.edges.map(semanticEdge)
	};
	if (graph.subgraphs.length > 0) semantic.subgraphs = graph.subgraphs.map(toSemanticSubgraph);
	return {
		version: 1,
		semantic,
		layout,
		viewport
	};
}
/** 全容器节点迭代（根+各子图——布局半边扁平投宿，id 全局唯一不冲突）。 */
function* allNodes(graph) {
	for (const node of graph.nodes) yield node;
	for (const sub of graph.subgraphs) for (const node of sub.nodes) yield node;
}
/** 全容器边迭代（根+各子图——中继点布局半边扁平投宿单源）。 */
function* allEdges(graph) {
	for (const edge of graph.edges) yield edge;
	for (const sub of graph.subgraphs) for (const edge of sub.edges) yield edge;
}
/** 语义边投影：剥除 reroutes（视觉路径住布局半边——票 11 双格式分离），保留
* data（票 15 边宿主载荷住语义半边——spec D2）。「语义边=id/from/to/[data]」投影形
* 单源（serialize 双向投影与 reroute.ts 末点摘除共用）；无 data 不落键（旧档/缺省
* 零形状变化，hash 与布局半边均不受扰动）。 */
function semanticEdge(e) {
	const base = {
		id: e.id,
		from: e.from,
		to: e.to
	};
	return e.data === void 0 ? base : {
		...base,
		data: e.data
	};
}
/** 边中继点→布局半边表（非空才入——无空数组噪声；id 全局唯一扁平无歧义）。 */
function edgeReroutesLayout(graph) {
	const out = {};
	for (const edge of allEdges(graph)) if (edge.reroutes !== void 0 && edge.reroutes.length > 0) out[edge.id] = edge.reroutes;
	return out;
}
/** 组记录→布局条目投影（字段直拷——CanvasGroup 与 GroupLayoutEntry 同形）。 */
function toGroupLayout(group) {
	return { ...group };
}
function toSemanticSubgraph(sub) {
	return {
		id: sub.id,
		name: sub.name,
		inputs: sub.inputs.map((p) => ({ ...p })),
		outputs: sub.outputs.map((p) => ({ ...p })),
		nodes: sub.nodes.map((n) => ({
			id: n.id,
			typeId: n.typeId,
			data: n.data
		})),
		edges: sub.edges.map(semanticEdge)
	};
}
function fromUiFormat(ui) {
	if (ui.version !== 1) throw new Error(`不支持的 UI 格式版本：${String(ui.version)}（本库产 version 1——坏档请宿主 catch 后换新图启动）`);
	const nodes = ui.semantic.nodes.map(toStateNode(ui));
	const reroutes = reviveEdgeReroutes(ui.layout.reroutes);
	return pruneSubgraphCascades({
		nodes,
		edges: ui.semantic.edges.map((e) => withRevivedReroutes(e, reroutes)),
		groups: reviveGroups(ui.layout.groups ?? [], nodes),
		subgraphs: reviveSubgraphs(ui, reroutes)
	});
}
/** 档复原的边改写：语义半边私带 reroutes 剥除、布局半边真源点挂回（单点）。 */
function withRevivedReroutes(e, reroutes) {
	const points = reroutes.get(e.id);
	return points === void 0 ? semanticEdge(e) : {
		...semanticEdge(e),
		reroutes: points
	};
}
function toStateNode(ui) {
	return (n) => {
		const entry = ui.layout.nodes[n.id];
		return {
			id: n.id,
			typeId: n.typeId,
			x: entry?.x ?? 0,
			y: entry?.y ?? 0,
			width: entry?.width,
			height: entry?.height,
			collapsed: entry?.collapsed === true ? true : void 0,
			data: n.data
		};
	};
}
/** 组面复原（票 09）：v1 加法可选键——旧档无 groups 读为空组；宿主数据不设信
* （票 05 口径）：memberIds 过滤到实存节点、组空即丢（守「memberIds ⊆ 节点集」不变量）。
* 折叠三字段（票 10）经形状守卫投宿：collapsed 恒需合法 expandedBounds（缺 bounds
* 的坏档读展开——展开永远可复原），collapseShifts 过滤到实存节点与有限点。 */
function reviveGroups(entries, nodes) {
	const alive = new Set(nodes.map((n) => n.id));
	const revived = [];
	for (const entry of entries ?? []) {
		const memberIds = entry.memberIds.filter((id) => alive.has(id));
		if (memberIds.length === 0) continue;
		const { id, x, y, width, height } = entry;
		revived.push({
			id,
			memberIds,
			x,
			y,
			width,
			height,
			...reviveGroupCollapse(entry, alive)
		});
	}
	return revived;
}
/** 折叠三字段回读（票 10 布局半边可选键）：collapsed 仅当 true 且有合法展开框；
* 移位表只留实存节点与有限位移点，空表不落键（噪声规避同票 26）。 */
function reviveGroupCollapse(entry, alive) {
	const bounds = reviveBounds(entry.expandedBounds);
	if (entry.collapsed !== true || bounds === void 0) return {};
	const shifts = reviveCollapseShifts(entry.collapseShifts, alive);
	return shifts === void 0 ? {
		collapsed: true,
		expandedBounds: bounds
	} : {
		collapsed: true,
		expandedBounds: bounds,
		collapseShifts: shifts
	};
}
/** 展开框守卫：原始档四边有限数且 min≤max——形状守卫与组折叠单源
* geometry.isValidBounds（票 10 复核 P1：Bounds 处理不再两套口径）。 */
function reviveBounds(raw) {
	if (typeof raw !== "object" || raw === null) return void 0;
	const { minX, minY, maxX, maxY } = raw;
	if (!isFiniteNumber(minX) || !isFiniteNumber(minY)) return void 0;
	if (!isFiniteNumber(maxX) || !isFiniteNumber(maxY)) return void 0;
	const candidate = {
		minX,
		minY,
		maxX,
		maxY
	};
	return isValidBounds(candidate) ? candidate : void 0;
}
function isFiniteNumber(value) {
	return typeof value === "number" && Number.isFinite(value);
}
/** 折叠让位移位表守卫（票 11 写入）：键须实存节点，值须有限 x/y；全坏=不落键。 */
function reviveCollapseShifts(raw, alive) {
	if (typeof raw !== "object" || raw === null) return void 0;
	const shifts = {};
	for (const [nodeId, value] of Object.entries(raw)) {
		if (!alive.has(nodeId) || typeof value !== "object" || value === null) continue;
		const p = value;
		if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) continue;
		shifts[nodeId] = {
			x: p.x,
			y: p.y
		};
	}
	return Object.keys(shifts).length > 0 ? shifts : void 0;
}
/** 子图面复原（票 10）：v1 加法可选键——旧档无 subgraphs 读为空（不升版本）。
* 宿主数据不设信与票 06 口径的分派：形状坏项整条丢弃（isSubgraphEntry 守卫，
* 不炸）、孤儿记录（占位不在父容器）与死口（代理不在记录容器）经 pruneSubgraphs/
* pruneBoundaryPorts 丢弃——未知版本仍 fail-loud 抛错（fromUiFormat 头闸）。
* 容器内边的中继点同经布局半边真源挂回（票 11）。 */
function reviveSubgraphs(ui, reroutes) {
	const revived = [];
	for (const raw of ui.semantic.subgraphs ?? []) {
		if (!isSubgraphEntry(raw)) continue;
		const groupsById = new Map((ui.layout.subgraphs ?? []).map((s) => [s.id, s.groups ?? []]));
		const nodes = raw.nodes.map(toStateNode(ui));
		const alive = new Set(nodes.map((n) => n.id));
		revived.push({
			id: raw.id,
			name: raw.name,
			inputs: raw.inputs.filter(isBoundaryPort),
			outputs: raw.outputs.filter(isBoundaryPort),
			nodes,
			edges: raw.edges.filter((e) => alive.has(e.from.nodeId) && alive.has(e.to.nodeId)).map((e) => withRevivedReroutes(e, reroutes)),
			groups: reviveGroups(groupsById.get(raw.id) ?? [], nodes)
		});
	}
	return revived;
}
/** 边中继点复原（票 11）：布局半边可选键真源——形状守卫（有限数点）逐点过滤、
* 过滤后空表丢弃；孤儿键（边已不存在）不被消费即自然消亡。 */
function reviveEdgeReroutes(raw) {
	const revived = /* @__PURE__ */ new Map();
	for (const [edgeId, points] of Object.entries(raw ?? {})) {
		if (!Array.isArray(points)) continue;
		const valid = points.filter(isReroutePoint);
		if (valid.length > 0) revived.set(edgeId, valid);
	}
	return revived;
}
function isReroutePoint(raw) {
	if (typeof raw !== "object" || raw === null) return false;
	const p = raw;
	return Number.isFinite(p.x) && Number.isFinite(p.y);
}
/** 语义子图项的形状守卫（id/name 串+五数组键）。 */
function isSubgraphEntry(raw) {
	if (typeof raw !== "object" || raw === null) return false;
	const s = raw;
	if (typeof s.id !== "string" || typeof s.name !== "string") return false;
	return Array.isArray(s.nodes) && Array.isArray(s.edges) && Array.isArray(s.inputs) && Array.isArray(s.outputs);
}
function isBoundaryPort(raw) {
	if (typeof raw !== "object" || raw === null) return false;
	const p = raw;
	return typeof p.portId === "string" && typeof p.proxyNodeId === "string";
}
/** 稳定语义 hash：语义子图（不含布局/视口）的规范化序列化 → djb2 十六进制。
* data 为任意 JSON 值，键序规范化后参与 hash（消费者 schema 的语义等价判定归消费者，
* 本 hash 只保证「语义子图变 ⇒ hash 变；仅布局/视口变 ⇒ hash 不变」。 */
function semanticHash(ui) {
	const nodes = [...ui.semantic.nodes].sort((a, b) => a.id < b.id ? -1 : 1).map((n) => [
		n.id,
		n.typeId,
		canonicalize(n.data)
	]);
	const edges = [...ui.semantic.edges].sort((a, b) => a.id < b.id ? -1 : 1).map(hashEdgeTuple);
	const subgraphs = [...ui.semantic.subgraphs ?? []].sort((a, b) => a.id < b.id ? -1 : 1).map((s) => [
		s.id,
		s.name,
		canonicalize(s.inputs),
		canonicalize(s.outputs),
		...[...s.nodes].sort((a, b) => a.id < b.id ? -1 : 1).map((n) => [
			n.id,
			n.typeId,
			canonicalize(n.data)
		]),
		...[...s.edges].sort((a, b) => a.id < b.id ? -1 : 1).map(hashEdgeTuple)
	]);
	return djb2(JSON.stringify({
		nodes,
		edges,
		subgraphs
	}));
}
function pickLayout(node) {
	const base = {
		x: node.x,
		y: node.y,
		width: node.width,
		height: node.height
	};
	return node.collapsed === true ? {
		...base,
		collapsed: true
	} : base;
}
/** 边 hash 元组（票 15）：连接身份 + 有 data 才附加规范化载荷——无 data 元组与
* 1.34.0 逐字相同（旧图 hash 恒定）；键序经 canonicalize 规范化（键序不扰动）。 */
function hashEdgeTuple(e) {
	const base = [
		e.id,
		e.from.nodeId,
		e.from.portId,
		e.to.nodeId,
		e.to.portId
	];
	return e.data === void 0 ? base : [...base, canonicalize(e.data)];
}
/** 递归规范化 JSON 值：对象键排序（数组保序），使键序不扰动 hash。 */
function canonicalize(value) {
	if (Array.isArray(value)) return value.map(canonicalize);
	if (typeof value === "object" && value !== null) {
		const record = value;
		const out = {};
		for (const key of Object.keys(record).sort()) out[key] = canonicalize(record[key]);
		return out;
	}
	return value;
}
function djb2(text) {
	let hash = 5381;
	for (let i = 0; i < text.length; i++) hash = (hash << 5) + hash + text.charCodeAt(i) >>> 0;
	return hash.toString(16).padStart(8, "0");
}
//#endregion
//#region src/kernel/snapshot.ts
function createSnapshotStore(initial, limit = 100) {
	const state = {
		current: initial,
		undoStack: [],
		redoStack: [],
		limit
	};
	return {
		commit: (next) => commitState(state, next),
		undo: () => undoState(state),
		redo: () => redoState(state),
		rebase: (transform) => rebaseState(state, transform),
		canUndo: () => state.undoStack.length > 0,
		canRedo: () => state.redoStack.length > 0,
		entries: () => entriesOf(state),
		goTo: (index) => goToIndex(state, index)
	};
}
function commitState(state, next) {
	if (next === state.current) return;
	state.undoStack.push(state.current);
	if (state.undoStack.length > state.limit) state.undoStack = state.undoStack.slice(-state.limit);
	state.redoStack = [];
	state.current = next;
}
function undoState(state) {
	const prev = state.undoStack.pop();
	if (prev === void 0) return void 0;
	state.redoStack.push(state.current);
	state.current = prev;
	return prev;
}
function redoState(state) {
	const next = state.redoStack.pop();
	if (next === void 0) return void 0;
	state.undoStack.push(state.current);
	state.current = next;
	return next;
}
function rebaseState(state, transform) {
	state.undoStack = state.undoStack.map(transform);
	state.redoStack = state.redoStack.map(transform);
	state.current = transform(state.current);
}
function entriesOf(state) {
	const timeline = [
		...state.undoStack,
		state.current,
		...state.redoStack.slice().reverse()
	];
	const pointer = state.undoStack.length;
	return timeline.map((value, index) => ({
		index,
		state: value,
		current: index === pointer
	}));
}
function goToIndex(state, index) {
	const last = state.undoStack.length + state.redoStack.length;
	if (!Number.isInteger(index) || index < 0 || index > last) return false;
	while (state.undoStack.length > index) {
		state.redoStack.push(state.current);
		state.current = state.undoStack.pop();
	}
	while (state.undoStack.length < index) {
		state.undoStack.push(state.current);
		state.current = state.redoStack.pop();
	}
	return true;
}
//#endregion
//#region src/kernel/data-equal.ts
/** 深比较（data 幂等判定——票 04 自 external.ts 分出守 400 行红线）：对象键序无关
* 递归、数组保序。external-diff 对账与既有节点写入裁决共用单源。 */
function dataEquals(a, b) {
	if (a === b) return true;
	if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) return false;
	if (Array.isArray(a) || Array.isArray(b)) return arrayEquals(a, b);
	return recordEquals(a, b);
}
function arrayEquals(a, b) {
	if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
	return a.every((item, i) => dataEquals(item, b[i]));
}
function recordEquals(a, b) {
	const keys = Object.keys(a);
	if (keys.length !== Object.keys(b).length) return false;
	return keys.every((key) => key in b && dataEquals(a[key], b[key]));
}
//#endregion
//#region src/kernel/change-diff.ts
/** 对比两图状态，累计各类变化件数（根+子图全深度——id 全局唯一扁平无歧义）。 */
function diffGraph(before, after) {
	const tally = createTally();
	const beforeNodes = collectNodes(before);
	const afterNodes = collectNodes(after);
	tallyNodes(beforeNodes, afterNodes, tally);
	tallyEdges(collectEdges(before), collectEdges(after), tally);
	tallyGroups(collectGroups(before), collectGroups(after), new Set(afterNodes.keys()), tally);
	tallySubgraphs(collectSubgraphs(before), collectSubgraphs(after), tally);
	return tally;
}
function createTally() {
	return {
		addedNodes: [],
		removedNodes: [],
		connects: 0,
		disconnects: 0,
		moved: 0,
		resized: 0,
		renamed: 0,
		data: 0,
		collapsed: 0,
		folded: 0,
		groupIds: /* @__PURE__ */ new Set()
	};
}
/** 全容器节点表（id 全局唯一——根+子图记录扁平无歧义）。 */
function collectNodes(graph) {
	const map = /* @__PURE__ */ new Map();
	for (const node of graph.nodes) map.set(node.id, node);
	for (const sub of graph.subgraphs) for (const node of sub.nodes) map.set(node.id, node);
	return map;
}
/** 全容器边表。 */
function collectEdges(graph) {
	const map = /* @__PURE__ */ new Map();
	for (const edge of graph.edges) map.set(edge.id, edge);
	for (const sub of graph.subgraphs) for (const edge of sub.edges) map.set(edge.id, edge);
	return map;
}
/** 全容器组表（组 id 全局唯一——组集不入语义但仍是快照内容）。 */
function collectGroups(graph) {
	const map = /* @__PURE__ */ new Map();
	for (const group of graph.groups) map.set(group.id, group);
	for (const sub of graph.subgraphs) for (const group of sub.groups) map.set(group.id, group);
	return map;
}
function collectSubgraphs(graph) {
	return new Map(graph.subgraphs.map((sub) => [sub.id, sub]));
}
function tallyNodes(before, after, tally) {
	for (const [id, node] of after) if (!before.has(id)) tally.addedNodes.push(node);
	for (const [id, node] of before) {
		const next = after.get(id);
		if (next === void 0) tally.removedNodes.push(node);
		else tallyNodeDelta(node, next, tally);
	}
}
/** 既有节点单差：坐标/尺寸/折叠态/载荷（标题单改归 rename）。 */
function tallyNodeDelta(node, next, tally) {
	if (node.x !== next.x || node.y !== next.y) tally.moved += 1;
	if (node.width !== next.width || node.height !== next.height) tally.resized += 1;
	tallyCollapse(node, next, tally);
	classifyNodeData(node, next, tally);
}
function tallyCollapse(node, next, tally) {
	const was = node.collapsed === true;
	const now = next.collapsed === true;
	if (was === now) return;
	tally.collapsed += 1;
	if (now) tally.folded += 1;
}
/** 载荷单差：类型变化=数据面；仅自定义标题键变=改名，其余=数据。 */
function classifyNodeData(node, next, tally) {
	if (node.typeId !== next.typeId) {
		tally.data += 1;
		return;
	}
	if (dataEquals(node.data, next.data)) return;
	if (titleOnlyChange(node.data, next.data)) tally.renamed += 1;
	else tally.data += 1;
}
/** 两 data 的差异键集是否恰为自定义标题键（空差异不算——调用方先判不同）。 */
function titleOnlyChange(before, after) {
	let renamed = false;
	for (const key of /* @__PURE__ */ new Set([...Object.keys(before), ...Object.keys(after)])) {
		if (dataEquals(before[key], after[key])) continue;
		if (key !== "fl:title") return false;
		renamed = true;
	}
	return renamed;
}
function tallyEdges(before, after, tally) {
	for (const id of after.keys()) if (!before.has(id)) tally.connects += 1;
	for (const [id, edge] of before) {
		const next = after.get(id);
		if (next === void 0) tally.disconnects += 1;
		else tallyEdgeDelta(edge, next, tally);
	}
}
/** 既有边单差：端点重挂=连接变化（改连语义）；中继点=move；data 键（票 15）=data。 */
function tallyEdgeDelta(edge, next, tally) {
	if (!samePortRef(edge.from, next.from) || !samePortRef(edge.to, next.to)) {
		tally.connects += 1;
		return;
	}
	if (!dataEquals(edge.reroutes ?? [], next.reroutes ?? [])) tally.moved += 1;
	if (!dataEquals(edge.data, next.data)) tally.data += 1;
}
function tallyGroups(before, after, afterNodeIds, tally) {
	for (const [id] of after) if (!before.has(id)) tally.groupIds.add(id);
	for (const [id, group] of before) {
		const next = after.get(id);
		if (next === void 0) tallyRemovedGroup(group, afterNodeIds, tally);
		else tallyGroupDelta(group, next, afterNodeIds, tally);
	}
}
/** 删组：成员全随节点删除=组消散（因果修剪），仍有成员存活=显式解组。 */
function tallyRemovedGroup(group, afterNodeIds, tally) {
	if (group.memberIds.some((id) => afterNodeIds.has(id))) tally.groupIds.add(group.id);
}
function tallyGroupDelta(group, next, afterNodeIds, tally) {
	if (group.collapsed === true !== (next.collapsed === true)) {
		tally.collapsed += 1;
		if (next.collapsed === true) tally.folded += 1;
		return;
	}
	if (group.x !== next.x || group.y !== next.y) tally.moved += 1;
	if (group.width !== next.width || group.height !== next.height) tally.resized += 1;
	if (membershipChanged(group, next, afterNodeIds)) tally.groupIds.add(group.id);
}
/** 成员籍集合变化（顺序无关）：新增成员恒算；移除成员仅当节点仍存活才算分组编辑。 */
function membershipChanged(before, after, afterNodeIds) {
	const oldMembers = new Set(before.memberIds);
	const newMembers = new Set(after.memberIds);
	for (const id of newMembers) if (!oldMembers.has(id)) return true;
	for (const id of oldMembers) if (!newMembers.has(id) && afterNodeIds.has(id)) return true;
	return false;
}
/** 子图记录单差：改名=rename；边界口表变化=data；记录增删由容器内对象差分承接。 */
function tallySubgraphs(before, after, tally) {
	for (const [id, sub] of after) {
		const prev = before.get(id);
		if (prev === void 0) continue;
		if (prev.name !== sub.name) tally.renamed += 1;
		if (!dataEquals(prev.inputs, sub.inputs) || !dataEquals(prev.outputs, sub.outputs)) tally.data += 1;
	}
}
//#endregion
//#region src/kernel/describe-change.ts
var NO_CHANGE = {
	kind: "data",
	count: 0
};
/** 对比两图状态给出变化描述（单类别直达；多类别 mixed；无差异 data 0）。 */
function describeChange(before, after) {
	return toDescriptor(diffGraph(before, after));
}
/** 类别归并：零差异哨兵；恰一类直达；多类 mixed（固定检查序不影响单类结果）。
* 折叠/展开（票 10 复核 P0）是手势级单一操作：其相位几何（组框压缩）与让位位移
* 从属于该手势，不升级布局类别——有折叠即报 collapse，只有结构性/载荷变化才 mixed。
* 组框缩放等非折叠布局变化仍按 move/resize 照常参与 mixed。 */
function toDescriptor(tally) {
	const structural = structuralParts(tally);
	const payload = payloadParts(tally);
	const collapse = collapsePart(tally);
	if (collapse !== void 0) return structural.length === 0 && payload.length === 0 ? collapse : { kind: "mixed" };
	const parts = [
		...structural,
		...layoutParts(tally),
		...payload
	];
	const first = parts[0];
	if (parts.length === 1 && first !== void 0) return first;
	return parts.length === 0 ? NO_CHANGE : { kind: "mixed" };
}
/** 折叠类别（无折叠=undefined）：expanded=本笔全是展开（混合方向按折叠呈现）。 */
function collapsePart(tally) {
	if (tally.collapsed === 0) return void 0;
	return {
		kind: "collapse",
		count: tally.collapsed,
		expanded: tally.folded === 0
	};
}
function structuralParts(tally) {
	const parts = [];
	if (tally.addedNodes.length > 0) parts.push({
		kind: "add-nodes",
		count: tally.addedNodes.length,
		typeIds: typeIdsOf(tally.addedNodes)
	});
	if (tally.removedNodes.length > 0) parts.push({
		kind: "remove-nodes",
		count: tally.removedNodes.length,
		typeIds: typeIdsOf(tally.removedNodes)
	});
	if (tally.connects > 0) parts.push({
		kind: "connect",
		count: tally.connects
	});
	if (tally.disconnects > 0) parts.push({
		kind: "disconnect",
		count: tally.disconnects
	});
	return parts;
}
function layoutParts(tally) {
	const parts = [];
	if (tally.moved > 0) parts.push({
		kind: "move",
		count: tally.moved
	});
	if (tally.resized > 0) parts.push({
		kind: "resize",
		count: tally.resized
	});
	if (tally.groupIds.size > 0) {
		const groupIds = [...tally.groupIds].sort();
		parts.push({
			kind: "group",
			count: groupIds.length,
			groupIds
		});
	}
	return parts;
}
function payloadParts(tally) {
	const parts = [];
	if (tally.renamed > 0) parts.push({
		kind: "rename",
		count: tally.renamed
	});
	if (tally.data > 0) parts.push({
		kind: "data",
		count: tally.data
	});
	return parts;
}
function typeIdsOf(nodes) {
	return [...new Set(nodes.map((node) => node.typeId))].sort();
}
//#endregion
//#region src/kernel/interaction.ts
/** 滚轮→缩放因子：factor = exp(−deltaY × rate)。deltaY=−100（一格）→ ×1.105，
* 对齐 ComfyUI 1.1 档步进；连续公式对触控板像素流平滑。 */
var WHEEL_ZOOM_RATE = .001;
/** DOM button 语义：1=中键。 */
var MIDDLE_BUTTON = 1;
/** DOM e.key 语义：空格。 */
var SPACE_KEY = " ";
/** 空格模式态键盘平移步进（票 50，票 47 裁 5）：屏幕域像素/按——与命令域 nudge
*（图域 1px/10px）不同档（镜头步进vs节点微调两语义）。 */
var KEYBOARD_PAN_STEP_PX = 50;
function initialViewportMachineState() {
	return {
		panning: false,
		spaceDown: false,
		lastX: 0,
		lastY: 0
	};
}
function reduceViewportEvent(state, viewport, event, limits = DEFAULT_VIEWPORT_LIMITS) {
	switch (event.type) {
		case "key-down": return keyDown$3(state, viewport, event);
		case "key-up": return withSpace(state, viewport, event.key, false);
		case "pointer-down": return pointerDown$3(state, viewport, event);
		case "pointer-move": return pointerMove$3(state, viewport, event);
		case "pointer-up":
			if (!state.panning) return {
				state,
				viewport
			};
			return {
				state: {
					...state,
					panning: false
				},
				viewport
			};
		case "wheel": return wheelZoom(state, viewport, event, limits);
		case "contextmenu": return {
			state,
			viewport
		};
	}
}
function pointerDown$3(state, viewport, event) {
	if (state.panning || !state.spaceDown && event.button !== MIDDLE_BUTTON) return {
		state,
		viewport
	};
	return {
		state: {
			...state,
			panning: true,
			lastX: event.x,
			lastY: event.y
		},
		viewport
	};
}
function pointerMove$3(state, viewport, event) {
	const dx = event.x - state.lastX;
	const dy = event.y - state.lastY;
	if (!state.panning || dx === 0 && dy === 0) return {
		state,
		viewport
	};
	return {
		state: {
			...state,
			lastX: event.x,
			lastY: event.y
		},
		viewport: panBy(viewport, dx, dy)
	};
}
function wheelZoom(state, viewport, event, limits) {
	return {
		state,
		viewport: zoomAt(viewport, {
			x: event.x,
			y: event.y
		}, Math.exp(-event.deltaY * WHEEL_ZOOM_RATE), limits)
	};
}
function withSpace(state, viewport, key, down) {
	if (key !== SPACE_KEY || state.spaceDown === down) return {
		state,
		viewport
	};
	return {
		state: {
			...state,
			spaceDown: down
		},
		viewport
	};
}
/** key-down 双语义（票 50）：空格模式态下方向键=屏幕域步进平移（机内模式态扩展
* ——模式态归机不归命令表，票 47 裁 5 混合缝位；渲染层在 spaceDown 时方向键不经
* 命令接线直落本机，nudge 不触发）；其余键照旧只认空格。repeat 键到达本机即连续
* 步进（镜头域非命令域——防抖口径辖命令键不辖机内平移，「按住空格拖拽连续平移」
* 同语义）。 */
function keyDown$3(state, viewport, event) {
	if (state.spaceDown) {
		const delta = arrowPanDelta(event.key);
		if (delta !== void 0) return {
			state,
			viewport: panBy(viewport, delta.x, delta.y)
		};
	}
	return withSpace(state, viewport, event.key, true);
}
/** 方向键→屏幕域步进位移（非方向键 undefined）。 */
function arrowPanDelta(key) {
	switch (key) {
		case "ArrowUp": return {
			x: 0,
			y: -50
		};
		case "ArrowDown": return {
			x: 0,
			y: 50
		};
		case "ArrowLeft": return {
			x: -50,
			y: 0
		};
		case "ArrowRight": return {
			x: 50,
			y: 0
		};
		default: return;
	}
}
//#endregion
//#region src/kernel/locks.ts
/** 归一：undefined/空形状（无谓词且空集）归 undefined（无锁=交互零变化基线）。 */
function resolveNodeLocks(input) {
	if (input === void 0) return void 0;
	const ids = new Set(input.ids ?? []);
	if (input.predicate === void 0 && ids.size === 0) return void 0;
	return input.predicate === void 0 ? { ids } : {
		predicate: input.predicate,
		ids
	};
}
/** 锁判定单点（两形并集）：无锁恒 false。 */
function isNodeLocked(locks, node) {
	if (locks === void 0) return false;
	return locks.ids.has(node.id) || locks.predicate?.(node) === true;
}
/** 按编号查锁（连线机端口侧/放置连边端/边连带三消费点单源）；缺位节点不设信。 */
function isNodeLockedById(locks, nodes, id) {
	const node = nodes.find((n) => n.id === id);
	return node !== void 0 && isNodeLocked(locks, node);
}
/** 边连带推导：任一端点节点锁定即整条冻结；端点缺位（孤儿边）不设信视同不冻结。 */
function isEdgeFrozen(locks, graph, edge) {
	if (locks === void 0) return false;
	return isNodeLockedById(locks, graph.nodes, edge.from.nodeId) || isNodeLockedById(locks, graph.nodes, edge.to.nodeId);
}
/** Delete 过滤面（选区机 key-down Delete 消费）：选中集滤出可删者——锁定者滤出，
* 冻结边的可编辑端连带保全（「整条冻结含改可编辑端」的严格读法：删端点=改边）。
* 无锁原引用直通（零行为变化）；两可编辑节点间的边不保全（自由级联沿既有语义）。 */
function deletableIds(locks, graph, ids) {
	if (locks === void 0) return ids;
	const doomed = new Set(ids);
	for (const node of graph.nodes) if (ids.has(node.id) && isNodeLocked(locks, node)) doomed.delete(node.id);
	for (const edge of graph.edges) {
		if (!isEdgeFrozen(locks, graph, edge)) continue;
		doomed.delete(edge.from.nodeId);
		doomed.delete(edge.to.nodeId);
	}
	return doomed;
}
/** 子图转换拦（门面 convertSelectionToSubgraph 消费）：选中含锁定（锁定者不迁
* 容器），或跨界边的外端锁定（跨界存储边禁令 ⇒ 拆占位/代理配对=重构冻结边）皆
* 拦——过滤转换会把冻结边拆掉，无法只转可转的，故整单 no-op。选中集内的边整条
* 随迁不拦（连接不变）。 */
function subgraphConversionLocked(locks, graph, selected) {
	if (locks === void 0) return false;
	if (graph.nodes.some((n) => selected.has(n.id) && isNodeLocked(locks, n))) return true;
	return graph.edges.some((edge) => {
		const fromIn = selected.has(edge.from.nodeId);
		if (fromIn === selected.has(edge.to.nodeId)) return false;
		const outsideId = fromIn ? edge.to.nodeId : edge.from.nodeId;
		return graph.nodes.some((n) => n.id === outsideId && isNodeLocked(locks, n));
	});
}
//#endregion
//#region src/kernel/link-rules.ts
/** 归一：undefined/空形状（两字段皆缺）归 undefined（无校验=交互零变化基线，
* resolveNodeLocks 同款）。 */
function resolveConnectionRules(input) {
	if (input === void 0) return void 0;
	if (input.isValidConnection === void 0 && input.portTypeCompat === void 0) return;
	return input;
}
/** 合法判单源（票 51 缝 2）：基础面（两侧相对——linkDropCompatible 同式，基础语义
* 保留为内部步；同节点自连放行=环归消费者语义[谓词正是那个消费者面]）∧锁面（两端
* 任一锁定=拒——票 36「不可被连」并入单源）∧矩阵∧谓词。drop 缺位（空白悬停）=
* false——连线机落点判定与预览红档（含锁面红档统一，票 39 裁 4）的同源读数。 */
function linkDropAllowed(world, origin, drop) {
	if (drop === void 0) return false;
	if (origin.side === drop.side) return false;
	if (isNodeLockedById(world.locks, world.graph.nodes, origin.nodeId) || isNodeLockedById(world.locks, world.graph.nodes, drop.nodeId)) return false;
	return rulesAllow(world, origin, drop);
}
/** 校验面（锁面/基础面已过门后）：无校验单=放行；端点不可解析（词表漂移）=不设信
* 拒——校验在场时谓词/矩阵必须可评估两端。 */
function rulesAllow(world, origin, drop) {
	const rules = world.rules;
	if (rules === void 0) return true;
	return pairAllowed(rules, endpointOf(world, origin.side === "output" ? origin : drop), endpointOf(world, origin.side === "output" ? drop : origin));
}
/** 端点对全判（两消费点共用）：两端可解析 ∧ 矩阵 ∧ 谓词。 */
function pairAllowed(rules, from, to) {
	return from !== void 0 && to !== void 0 && matrixAllows(rules, from, to) && predicateAllows(rules, from, to);
}
/** 复合落位的自动连端口判定（票 51 缝 3）：compatiblePortOn 同序候选（同名端口
* 优先/该侧序）域内**过滤掉校验不过的端口**（锁/矩阵/谓词三面同源），返回首个
* 放行者；全不过=undefined（只落节点不连线——与「无兼容端口只落节点」既有语义
* 合流）。target=将落的新节点（未入图——锁判定与端点构造直用对象）。无锁无校验
* 时结果与 compatiblePortOn 恒同（退化零漂移）。 */
function firstAllowedPortOn(world, target, origin) {
	if (isNodeLocked(world.locks, target) || isNodeLockedById(world.locks, world.graph.nodes, origin.nodeId)) return;
	const targetDef = effectiveNodeDef(world.registry, world.subgraphs ?? [], target);
	if (targetDef === void 0) return void 0;
	const rules = world.rules;
	if (rules === void 0) {
		const first = orderedCandidates(world, targetDef, origin)[0];
		return first === void 0 ? void 0 : { portId: first.portId };
	}
	for (const port of orderedCandidates(world, targetDef, origin)) {
		const { from, to } = endpointPair(world, target, port, origin);
		if (pairAllowed(rules, from, to)) return { portId: port.portId };
	}
}
/** 候选端点对（锁已在门口过）：target 端点**直构**（新节点未入图——不走图查询，
* linkDropAllowed 的图查径不适配将落节点），origin 端点经图解析；按 from=output
* 侧→to=input 侧定向。 */
function endpointPair(world, target, port, origin) {
	const candEp = {
		node: target,
		port,
		side: wantedSide(origin)
	};
	const originEp = endpointOf(world, origin);
	return origin.side === "output" ? {
		from: originEp,
		to: candEp
	} : {
		from: candEp,
		to: originEp
	};
}
/** 起拖侧的对侧（自动连候选恒在对侧——基础面由构造保证，linkDropAllowed 内的
* 两侧判恒过）。 */
function wantedSide(origin) {
	return origin.side === "output" ? "input" : "output";
}
/** 候选序（compatiblePortOn 同序）：与起拖端口同 label 的对侧端口在先（语义对位
* 先于位置序——「出」对「出」类词表），其余按该侧声明序殿后；同名候选被校验
* 拦下时回落其余候选（域内过滤=整域过滤，非同名子域）。 */
function orderedCandidates(world, targetDef, origin) {
	const originNode = world.graph.nodes.find((n) => n.id === origin.nodeId);
	const originDef = originNode && effectiveNodeDef(world.registry, world.subgraphs ?? [], originNode);
	const originLabel = originDef === void 0 ? void 0 : sideDefsOf(originDef, origin.side).find((p) => p.portId === origin.portId)?.label;
	const candidates = sideDefsOf(targetDef, wantedSide(origin));
	return [...candidates.filter((p) => p.label === originLabel), ...candidates.filter((p) => p.label !== originLabel)];
}
/** 注册表项某侧的端口声明集（两侧同构存取——link.ts sideDefs 姊妹，独立持有
* 避免与连线机模块互引成环）。 */
function sideDefsOf(def, side) {
	return side === "input" ? def.inputs : def.outputs;
}
/** 端点解析（PortHit→富载荷）：effectiveNodeDef 单源（边界口合成）；词表漂移
* （节点缺位/端口已不存在）=undefined。 */
function endpointOf(world, hit) {
	const node = world.graph.nodes.find((n) => n.id === hit.nodeId);
	if (node === void 0) return void 0;
	const def = effectiveNodeDef(world.registry, world.subgraphs ?? [], node);
	if (def === void 0) return void 0;
	const port = sideDefsOf(def, hit.side).find((p) => p.portId === hit.portId);
	return port === void 0 ? void 0 : {
		node,
		port,
		side: hit.side
	};
}
/** 矩阵判（只拦在册行）：from 型行不在册（含端口未声明 typeId）=放行；行在册=
* to 型须在名单（to 端口未声明 typeId=不在名单=拒——类型名单对未类型化端口无从
* 放行）。 */
function matrixAllows(rules, from, to) {
	if (rules.portTypeCompat === void 0 || from.port.typeId === void 0) return true;
	const allowed = rules.portTypeCompat[from.port.typeId];
	return allowed === void 0 ? true : allowed.includes(to.port.typeId ?? "");
}
/** 谓词判：不设信严格真（isNodeLocked 谓词同款口径）；未设=放行。 */
function predicateAllows(rules, from, to) {
	return rules.isValidConnection === void 0 || rules.isValidConnection(from, to) === true;
}
//#endregion
//#region src/kernel/link.ts
/** DOM button 语义：0=左键（连线手势专用键）。 */
var LEFT_BUTTON$2 = 0;
var ESCAPE_KEY$2 = "Escape";
/** 机内新建边的 id 前缀（顺序号；与既有边 id 撞号则跳号——宿主自定边 id 不受控）。 */
var LINK_EDGE_ID_PREFIX = "fle-";
/** 初始态：无在途手势、边 id 号自 0 起。 */
function initialLinkMachineState() {
	return {
		gesture: { kind: "idle" },
		edgeSeq: 0
	};
}
/** 派发一个抽象输入事件：迁移手势状态，终点事件产图效果与终局；纯函数。 */
function reduceLinkEvent(state, world, event) {
	switch (event.type) {
		case "pointer-down": return pointerDown$2(state, world, event);
		case "pointer-move": return pointerMove$2(state, world, event);
		case "pointer-up": return pointerUp$2(state, world, event);
		case "key-down": return keyDown$2(state, world.graph, event.key);
		default: return noOp$2(state, world.graph);
	}
}
/** 悬停落点合法性·基础面：两侧相对（output↔input）即可连；同侧/起拖端口自身为
* 非法。同节点自连放行（内核 schema 无关——环是消费者语义，不设防）。票 51 起
* 完整判定（基础面∧锁面∧校验单）单源收拢进 linkDropAllowed——本函数保留为
* 基础语义步的公开形（宿主做纯几何判定的便捷件）。 */
function linkDropCompatible(origin, drop) {
	return origin.side !== drop.side;
}
/** 拖线自动连的兼容端口判定（同名端口优先，否则该侧首个端口；无该侧端口 undefined）。
* 同名=与起拖端口同 label 的对侧端口——语义对位（「出」对「出」类词表）先于位置序。
* 端口集经 effectiveNodeDef 单源（起拖端可为保留型代理口——票 10）。票 51 起复合
* 落位改走 firstAllowedPortOn（同序候选+校验过滤）——本函数保留为基础判定的公开形
* （无锁无校验退化与 firstAllowedPortOn 恒同，测试钉死），与 linkDropCompatible
* 的保留姿势对称。 */
function compatiblePortOn(world, target, origin) {
	const originNode = world.nodes.find((n) => n.id === origin.nodeId);
	const originDef = originNode && effectiveNodeDef(world.registry, world.subgraphs ?? [], originNode);
	const originLabel = originDef === void 0 ? void 0 : sideDefs(originDef, origin.side).find((p) => p.portId === origin.portId)?.label;
	const targetDef = world.registry.lookup(target.typeId);
	if (targetDef === void 0) return void 0;
	const candidates = sideDefs(targetDef, origin.side === "output" ? "input" : "output");
	return candidates.find((p) => p.label === originLabel) ?? candidates[0];
}
/** 注册表项某侧的端口声明集（两侧同构存取单点成文）。 */
function sideDefs(def, side) {
	return side === "input" ? def.inputs : def.outputs;
}
/** 预览/连线的贝塞尔控制点（水平切线——节点编辑器连线形制，渲染层据此拼路径串；
* 内核只产纯几何点，不产 SVG 方言——引擎无关红线）。 */
function linkControlPoints(a, b) {
	const dx = (b.x - a.x) / 2;
	return [{
		x: a.x + dx,
		y: a.y
	}, {
		x: b.x - dx,
		y: b.y
	}];
}
/** 无变化返回：state/graph 原引用 + 不 commit + 无终局。 */
function noOp$2(state, graph) {
	return {
		state,
		graph,
		commit: false
	};
}
/** 拖向端口边的语义端点：from 恒为 output 侧、to 恒为 input 侧。 */
function endPoints(origin, drop) {
	return origin.side === "output" ? {
		from: origin,
		to: drop
	} : {
		from: drop,
		to: origin
	};
}
/** 端口热区命中（LinkWorld→PortWorld 投影单点）。 */
function portHit(world, event) {
	return hitTestPort(world.viewport, {
		registry: world.registry,
		nodes: hittableNodes(world.graph),
		subgraphs: world.subgraphs
	}, event);
}
/** 起线判拒（票 36）：命中端口属锁定节点（锁定节点不可被连——起线与落点 settle
* 两侧共读同一判定），或改连目标边（该 input 首条入边）整条冻结——这条边是
* 锁定节点的关系，可编辑端不放行改连（无入边的未锁 input 照常起新连线）。 */
function linkStartBlocked(locks, graph, hit) {
	if (isNodeLockedById(locks, graph.nodes, hit.nodeId)) return true;
	if (hit.side !== "input") return false;
	const moved = graph.edges.find((e) => samePortRef(e.to, hit));
	return moved !== void 0 && isEdgeFrozen(locks, graph, moved);
}
function pointerDown$2(state, world, event) {
	const graph = world.graph;
	if (event.button !== LEFT_BUTTON$2 || state.gesture.kind !== "idle") return noOp$2(state, graph);
	if (world.readOnly) return noOp$2(state, graph);
	const hit = portHit(world, event);
	if (hit === void 0) return noOp$2(state, graph);
	if (linkStartBlocked(world.locks, graph, hit)) return noOp$2(state, graph);
	const moved = hit.side === "input" ? graph.edges.find((e) => samePortRef(e.to, hit)) : void 0;
	return {
		state: {
			...state,
			gesture: {
				kind: "drag",
				origin: hit,
				current: screenToGraph(world.viewport, event),
				hover: hit,
				valid: false,
				movedEdgeId: moved?.id
			}
		},
		graph,
		commit: false
	};
}
function pointerMove$2(state, world, event) {
	const gesture = state.gesture;
	if (gesture.kind !== "drag") return noOp$2(state, world.graph);
	const current = screenToGraph(world.viewport, event);
	const hover = portHit(world, event);
	if (current.x === gesture.current.x && current.y === gesture.current.y && sameHover(gesture.hover, hover)) return noOp$2(state, world.graph);
	const valid = sameHover(gesture.hover, hover) ? gesture.valid : linkDropAllowed(world, gesture.origin, hover);
	return {
		state: {
			...state,
			gesture: {
				...gesture,
				current,
				hover,
				valid
			}
		},
		graph: world.graph,
		commit: false
	};
}
function sameHover(a, b) {
	if (a === void 0 || b === void 0) return a === b;
	return a.nodeId === b.nodeId && a.portId === b.portId && a.side === b.side;
}
/** 松开读坐标（落点语义）：合法端口=落定建边/改连替换（恰一次 commit）；空白=终局
* 交渲染层开搜索；非法落点（同侧端口/节点体上非端口）=放回原处。
* 票 51：合法判收拢单源 linkDropAllowed（基础面∧锁面[两端，起线拦的补强]∧矩阵∧
* 谓词）——校验不过=静默终止零快照（票 36 同款拦在发生前，undo 自动消解）。 */
function pointerUp$2(state, world, event) {
	const gesture = state.gesture;
	if (gesture.kind !== "drag") return noOp$2(state, world.graph);
	const drop = portHit(world, event);
	if (drop !== void 0 && linkDropAllowed(world, gesture.origin, drop)) return settle(state, world.graph, gesture, drop);
	if (drop === void 0 && hitTestNode(world.viewport, world, hittableNodes(world.graph), event) === void 0) return {
		state: {
			...state,
			gesture: { kind: "idle" }
		},
		graph: world.graph,
		commit: false,
		outcome: {
			kind: "empty",
			origin: gesture.origin,
			at: screenToGraph(world.viewport, event)
		}
	};
	return abort(state, world.graph);
}
/** 落定：改连先摘旧边（放回原端口=原状终结防 id 空转）；重复边不产生第二条
* （合并语义——被移动边摘除后对端已有同线即只删不加）；起拖端口已被宿主删则放回。 */
function settle(state, graph, gesture, drop) {
	const moved = gesture.movedEdgeId === void 0 ? void 0 : edgeById(graph, gesture.movedEdgeId);
	const { from, to } = endPoints(gesture.origin, drop);
	if (nodeById(graph, gesture.origin.nodeId) === void 0) return abort(state, graph);
	if (moved !== void 0 && samePortRef(moved.from, from) && samePortRef(moved.to, to)) return abort(state, graph);
	const next = moved === void 0 ? graph : removeEdge(graph, moved.id);
	if (!hasEdgeBetween(next, from, to)) return connect(state, next, from, to);
	if (next !== graph) return {
		state: {
			...state,
			gesture: { kind: "idle" }
		},
		graph: next,
		commit: true,
		outcome: {
			kind: "connect",
			edge: void 0
		}
	};
	return abort(state, graph);
}
/** 建边落定收尾：机内取号+addEdge+恰一次 commit。 */
function connect(state, graph, from, to) {
	const seq = nextEdgeSeq(state.edgeSeq, graph);
	const edge = {
		id: edgeIdOf(seq),
		from: portRefOf(from),
		to: portRefOf(to)
	};
	return {
		state: {
			...state,
			edgeSeq: seq,
			gesture: { kind: "idle" }
		},
		graph: addEdge(graph, edge),
		commit: true,
		outcome: {
			kind: "connect",
			edge
		}
	};
}
/** Escape（及终局外的原状终结）：手势归 idle，图零变化不 commit（连线手势中途不改图）。 */
function abort(state, graph) {
	return {
		state: {
			...state,
			gesture: { kind: "idle" }
		},
		graph,
		commit: false,
		outcome: { kind: "abort" }
	};
}
function keyDown$2(state, graph, key) {
	if (key !== ESCAPE_KEY$2 || state.gesture.kind !== "drag") return noOp$2(state, graph);
	return abort(state, graph);
}
/** 新边 id 取号：自 startSeq 推进，撞既有边 id 则跳号（宿主自定 id 不受控）。
* 连线机与门面复合落位共用的单实现（同一 id 前缀空间，两处生成皆对活图查重，
* 撞号不炸）。返回取用号，调用方收编进各自计数器。 */
function nextEdgeSeq(startSeq, graph) {
	let seq = startSeq;
	do
		seq += 1;
	while (edgeById(graph, edgeIdOf(seq)) !== void 0);
	return seq;
}
/** 顺序号→边 id（前缀拼串单点）。 */
function edgeIdOf(seq) {
	return `${LINK_EDGE_ID_PREFIX}${seq}`;
}
//#endregion
//#region src/kernel/edge-shape.ts
/** 四型字面量集（对标 SF 同名）。 */
var EDGE_SHAPES = [
	"bezier",
	"straight",
	"step",
	"smoothstep"
];
/** 缺省形（零行为变化基线）。 */
var DEFAULT_EDGE_SHAPE = "bezier";
/** 字面量守卫（词表宿主数据不设信——JS 宿主可写进任意串，坏值回退缺省）。 */
function isEdgeShape(value) {
	return typeof value === "string" && EDGE_SHAPES.includes(value);
}
/** 声明解析（票 40 裁 3）：词表 per-type > 全局缺省 > 'bezier'；未声明/词表漂移
* （坏字面量）回退下一级（color/typeId 可选键同款姿态，旧数据零迁移）。**两级皆守卫**
* ——全局缺省同为宿主可写串（JS 宿主经 props/setEdgeShape 传入），坏值回落 'bezier'
* 防渲染与命中分道（code-review 边界修）。 */
function resolveEdgeShape(def, globalDefault) {
	if (def?.edgeShape !== void 0 && isEdgeShape(def.edgeShape)) return def.edgeShape;
	return isEdgeShape(globalDefault) ? globalDefault : DEFAULT_EDGE_SHAPE;
}
/** 每边生效形状：**from 侧节点型**词表声明优先（「边属性挂源」先例=类型色挂源
* 端口 typeId、ComfyUI link type=源槽型）；from 节点缺位（孤儿边）/未注册型/
* 保留型无声明皆回退全局缺省。 */
function edgeShapeOf(world, edge) {
	const node = world.nodes.find((n) => n.id === edge.from.nodeId);
	return resolveEdgeShape((node && effectiveNodeDef(world.registry, world.subgraphs ?? [], node)) ?? void 0, world.edgeShape);
}
/** step 段拐点对（先横后竖——中点分位 Z/S 形）：a →(midX, a.y)→(midX, b.y)→ b。
* 端口形制下锚点水平出入：末腿恒水平（箭头朝向/入口朝向的构造保证）；y 同值时
* 拐点共线（直线退化）。 */
function stepCorners(a, b) {
	const midX = (a.x + b.x) / 2;
	return [{
		x: midX,
		y: a.y
	}, {
		x: midX,
		y: b.y
	}];
}
/** 三次贝塞尔 t 点（采样命中的纯几何基元）。 */
function bezierPointAt(curve, t) {
	const [p0, c1, c2, p1] = curve;
	const u = 1 - t;
	const a = u * u * u;
	const b = 3 * u * u * t;
	const c = 3 * u * t * t;
	const d = t * t * t;
	return {
		x: a * p0.x + b * c1.x + c * c2.x + d * p1.x,
		y: a * p0.y + b * c1.y + c * c2.y + d * p1.y
	};
}
/** 单段形状折线（含端点）——命中测试的几何基元：straight/step=精确折线；
* smoothstep=按 step 折线近似（圆角半径量级内的偏差，8px 容差下可担——票内
* 小裁记 Resolution）；bezier=采样折线（12 段，图域采样经仿射不变性与屏域等价）。 */
function shapePolyline(a, b, shape, samples = 12) {
	if (shape === "straight") return [a, b];
	if (shape === "step" || shape === "smoothstep") {
		const [c1, c2] = stepCorners(a, b);
		return [
			a,
			c1,
			c2,
			b
		];
	}
	const [cp1, cp2] = linkControlPoints(a, b);
	const curve = [
		a,
		cp1,
		cp2,
		b
	];
	const points = [];
	for (let i = 0; i <= samples; i++) points.push(bezierPointAt(curve, i / samples));
	return points;
}
/** to 端切向单位向量（箭头朝向的形状感知泛化——票 40 裁 5 连带）：bezier=控制点
* c2→to 切向（与既有水平特例公式 sign(to.x-prev.x) 恒同值——含 dx=0 退化回落
* 朝右）；straight=段向量（任意角）；step/smoothstep=末腿水平符号（构造保证）。
* 零向量（退化段）回落 (1,0) 朝右（入口在节点左缘的自然朝向，票 35 既有口径）。 */
function edgeArrowDirection(a, b, shape) {
	let dx;
	let dy;
	if (shape === "bezier") {
		const [, c2] = linkControlPoints(a, b);
		dx = b.x - c2.x;
		dy = b.y - c2.y;
	} else if (shape === "straight") {
		dx = b.x - a.x;
		dy = b.y - a.y;
	} else {
		dx = b.x - (a.x + b.x) / 2;
		dy = 0;
	}
	const len = Math.hypot(dx, dy);
	return len === 0 ? {
		x: 1,
		y: 0
	} : {
		x: dx / len,
		y: dy / len
	};
}
//#endregion
//#region src/kernel/reroute-data.ts
/** 边 reroutes 数组的非改写读取（缺省空数组语义单点）。 */
function reroutesOf(edge) {
	return edge.reroutes ?? [];
}
/** map 途经表：单边命中改写、其余原引用（结构共享单点——三个数据操作共用）。
* 末点摘除（write 返 undefined）=语义边投影形落回（semanticEdge 单源共用）。 */
function withEdgeReroutes(graph, edgeId, write) {
	let changed = false;
	const edges = graph.edges.map((edge) => {
		if (edge.id !== edgeId) return edge;
		const next = write([...reroutesOf(edge)]);
		changed = true;
		return next === void 0 ? semanticEdge(edge) : {
			...edge,
			reroutes: next
		};
	});
	if (!changed) return graph;
	return {
		...graph,
		edges
	};
}
/** 在 index 处插入中继点（0..length——分段序直入）；边不存在或序越界=同引用。 */
function insertReroute(graph, edgeId, index, point) {
	const current = graph.edges.find((e) => e.id === edgeId)?.reroutes ?? [];
	if (index < 0 || index > current.length) return graph;
	return withEdgeReroutes(graph, edgeId, (points) => {
		points.splice(index, 0, point);
		return points;
	});
}
/** 改写 index 处中继点坐标；同值/边不存在/序越界=同引用。 */
function moveReroute(graph, edgeId, index, point) {
	const hit = (graph.edges.find((e) => e.id === edgeId)?.reroutes ?? [])[index];
	if (hit === void 0) return graph;
	if (hit.x === point.x && hit.y === point.y) return graph;
	return withEdgeReroutes(graph, edgeId, (points) => {
		points[index] = point;
		return points;
	});
}
/** 摘除 index 处中继点（末点摘除即散——reroutes 键落回 undefined）；无命中=同引用。 */
function removeReroute(graph, edgeId, index) {
	if ((graph.edges.find((e) => e.id === edgeId)?.reroutes ?? [])[index] === void 0) return graph;
	return withEdgeReroutes(graph, edgeId, (points) => {
		points.splice(index, 1);
		return points.length > 0 ? points : void 0;
	});
}
//#endregion
//#region src/kernel/reroute.ts
/** DOM button 语义：0=左键（reroute 手势专用键）。 */
var LEFT_BUTTON$1 = 0;
var ESCAPE_KEY$1 = "Escape";
/** 中继点/边路径命中容差（屏幕 px——端口热区同档）。 */
var REROUTE_HIT_RADIUS = 8;
/** 边路径「点击 vs 拖动」死区（屏幕 px；与渲染层 empty-drag 的 3px 点击死区同值
* 约定——跨层同值不通 import）：pending 越阈才插点，未越阈松开=纯选中（票 13）。 */
var REROUTE_CLICK_THRESHOLD_PX = 3;
/** 边全程 waypoints：[from 锚点, …中继点（序）, to 锚点]——分段曲线的顶点列。
* 渲染层分段渲染与本模块命中测试共用的单一几何源。票 21：端点节点属于折叠组时，
* 该端锚定到折叠卡片最近边缘（toward=另一端原锚点）；world.groups 缺省=旧行为。 */
function edgeWaypoints(world, edge) {
	const from = portAnchor(world, edge.from, "output");
	const to = portAnchor(world, edge.to, "input");
	const groups = world.groups;
	if (groups === void 0) return [
		from,
		...reroutesOf(edge),
		to
	];
	return [
		collapsedEdgeAnchor(groups, edge.from.nodeId, to) ?? from,
		...reroutesOf(edge),
		collapsedEdgeAnchor(groups, edge.to.nodeId, from) ?? to
	];
}
function hitTestReroutePoint(viewport, world, screen) {
	for (const edge of topmostFirst(hittableEdges(world.graph))) {
		const points = reroutesOf(edge);
		for (let i = 0; i < points.length; i++) {
			const s = graphToScreen(viewport, points[i]);
			const dx = screen.x - s.x;
			const dy = screen.y - s.y;
			if (dx * dx + dy * dy <= 64) return {
				edgeId: edge.id,
				index: i
			};
		}
	}
}
function hitTestEdgePath(viewport, world, screen) {
	const ports = portWorldOf$1(world);
	const shapes = {
		...ports,
		edgeShape: world.edgeShape
	};
	for (const edge of topmostFirst(hittableEdges(world.graph))) {
		const shape = edgeShapeOf(shapes, edge);
		const waypoints = edgeWaypoints(ports, edge);
		for (let k = 0; k + 1 < waypoints.length; k++) if (polylineHit(viewport, shapePolyline(waypoints[k], waypoints[k + 1], shape), screen)) return {
			edgeId: edge.id,
			index: k,
			at: screenToGraph(viewport, screen)
		};
	}
}
/** 折线命中：形状折线（图域）逐点变换到屏幕域（仿射不变性），逐折线段测距。 */
function polylineHit(viewport, poly, screen) {
	let prev = graphToScreen(viewport, poly[0]);
	for (let i = 1; i < poly.length; i++) {
		const next = graphToScreen(viewport, poly[i]);
		if (distanceToSegment(screen, prev, next) <= 8) return true;
		prev = next;
	}
	return false;
}
/** 点到线段距离（命中容差判定的几何基元）。 */
function distanceToSegment(p, a, b) {
	const abx = b.x - a.x;
	const aby = b.y - a.y;
	const lengthSquared = abx * abx + aby * aby;
	if (lengthSquared === 0) return Math.hypot(p.x - a.x, p.y - a.y);
	const t = Math.max(0, Math.min(1, ((p.x - a.x) * abx + (p.y - a.y) * aby) / lengthSquared));
	return Math.hypot(p.x - (a.x + t * abx), p.y - (a.y + t * aby));
}
function initialRerouteMachineState() {
	return { gesture: { kind: "idle" } };
}
/** 派发一个抽象输入事件：迁移手势状态，产出图效果与 commit 信号；纯函数。 */
function reduceRerouteEvent(state, world, event) {
	switch (event.type) {
		case "pointer-down": return pointerDown$1(state, world, event);
		case "pointer-move": return pointerMove$1(state, world, event);
		case "pointer-up": return pointerUp$1(state, world.graph);
		case "key-down": return keyDown$1(state, world.graph, event.key);
		default: return noOp$1(state, world.graph);
	}
}
/** 无变化返回：state/graph 原引用 + 不 commit。 */
function noOp$1(state, graph) {
	return {
		state,
		graph,
		commit: false
	};
}
/** LinkWorld→PortWorld 投影（端口合成查询面——hitTestPort 消费；票 21 带组表
* 供跨组边折叠端锚定）。 */
function portWorldOf$1(world) {
	const nodes = hittableNodes(world.graph);
	return {
		registry: world.registry,
		nodes,
		subgraphs: world.subgraphs,
		groups: world.graph.groups
	};
}
function pointerDown$1(state, world, event) {
	if (event.button !== LEFT_BUTTON$1 || state.gesture.kind !== "idle") return noOp$1(state, world.graph);
	if ((event.modifiers.includes("ctrl") || event.modifiers.includes("shift")) && hitTestReroutePoint(world.viewport, world, event) === void 0) return noOp$1(state, world.graph);
	if (hitTestNode(world.viewport, world, hittableNodes(world.graph), event) !== void 0) return noOp$1(state, world.graph);
	if (hitTestPort(world.viewport, portWorldOf$1(world), event) !== void 0) return noOp$1(state, world.graph);
	if (world.readOnly) return consumeIfOnDot(state, world, event);
	return grabOrPending(state, world, event);
}
/** 只读中继点按压=consumed（零动作零图变）；边路径/空白=no-op 放行选区机。 */
function consumeIfOnDot(state, world, event) {
	if (hitTestReroutePoint(world.viewport, world, event) === void 0) return noOp$1(state, world.graph);
	return {
		state,
		graph: world.graph,
		commit: false,
		consumed: true
	};
}
/** 让位后的按压分岔：中继点热区=抓起既有（点击删点候态）；边路径=pending 待定
* （未越阈不插点——点击=选中，票 13）；空白=放手（选区机落框选）。 */
function grabOrPending(state, world, event) {
	const grab = hitTestReroutePoint(world.viewport, world, event);
	if (grab !== void 0) return {
		state: dragGesture(state, grab.edgeId, grab.index, false),
		graph: world.graph,
		commit: false
	};
	const onPath = hitTestEdgePath(world.viewport, world, event);
	if (onPath === void 0) return noOp$1(state, world.graph);
	return {
		state: { gesture: {
			kind: "pending",
			edgeId: onPath.edgeId,
			index: onPath.index,
			start: {
				x: event.x,
				y: event.y
			},
			at: onPath.at
		} },
		graph: world.graph,
		commit: false
	};
}
/** 抓起手势态组装单点（两条起拖路同形收口）。 */
function dragGesture(state, edgeId, index, fresh) {
	return {
		...state,
		gesture: {
			kind: "drag",
			edgeId,
			index,
			fresh,
			moved: false
		}
	};
}
function pointerMove$1(state, world, event) {
	const gesture = state.gesture;
	if (gesture.kind === "pending") return movePending(state, world, gesture, event);
	if (gesture.kind !== "drag") return noOp$1(state, world.graph);
	const graph = moveReroute(world.graph, gesture.edgeId, gesture.index, screenToGraph(world.viewport, event));
	if (graph === world.graph) return noOp$1(state, world.graph);
	return {
		state: {
			...state,
			gesture: {
				...gesture,
				moved: true
			}
		},
		graph,
		commit: false
	};
}
/** pending 越阈提升：在原按压点插点并跟到当前指针（与旧「按下即插点再拖」同形，
* 只是推迟到超过点击死区）；未越阈/边已失=同引用 no-op（点击=选中，不落图变）。 */
function movePending(state, world, gesture, event) {
	const dx = event.x - gesture.start.x;
	const dy = event.y - gesture.start.y;
	if (dx * dx + dy * dy <= 9) return noOp$1(state, world.graph);
	const inserted = insertReroute(world.graph, gesture.edgeId, gesture.index, gesture.at);
	if (inserted === world.graph) return noOp$1(state, world.graph);
	return {
		state: { gesture: {
			kind: "drag",
			edgeId: gesture.edgeId,
			index: gesture.index,
			fresh: true,
			moved: true
		} },
		graph: moveReroute(inserted, gesture.edgeId, gesture.index, screenToGraph(world.viewport, event)),
		commit: false
	};
}
/** 松开（不读坐标，取消路 pointercancel 视同）：pending 未越阈=零图变零 commit
* （点击=选中，票 13）；新插（fresh）=拖动插点留驻；抓既有 无位移=点击删点；
* 拖动过=手势完成——均恰一次 commit（门面快照 store 同引用去重兜底零变化退化）。 */
function pointerUp$1(state, graph) {
	const gesture = state.gesture;
	if (gesture.kind === "pending") return {
		state: {
			...state,
			gesture: { kind: "idle" }
		},
		graph,
		commit: false
	};
	if (gesture.kind !== "drag") return noOp$1(state, graph);
	if (!gesture.fresh && !gesture.moved) return {
		state: {
			...state,
			gesture: { kind: "idle" }
		},
		graph: removeReroute(graph, gesture.edgeId, gesture.index),
		commit: true
	};
	return {
		state: {
			...state,
			gesture: { kind: "idle" }
		},
		graph,
		commit: true
	};
}
/** Escape：pending 归 idle（零图变零 commit）；drag 归 idle 且有图变化（新插或拖动
* 过）commit 留在当前位——快照队列 current 停在手势前，不 commit 会跳档（选区机同由）；
* 抓起未动=零变化不 commit。 */
function keyDown$1(state, graph, key) {
	const gesture = state.gesture;
	if (key !== ESCAPE_KEY$1 || gesture.kind === "idle") return noOp$1(state, graph);
	if (gesture.kind === "pending") return {
		state: {
			...state,
			gesture: { kind: "idle" }
		},
		graph,
		commit: false
	};
	return {
		state: {
			...state,
			gesture: { kind: "idle" }
		},
		graph,
		commit: gesture.fresh || gesture.moved
	};
}
//#endregion
//#region src/kernel/selection-utils.ts
/** 空边集哨兵（单一共享常量，票 13 复核）：选区机 `edges` 为加性可选字段，读面
* 统一 `state.edges ?? EMPTY_EDGES`；空集只读不改写——所有缺省读面同引用。 */
var EMPTY_EDGES = /* @__PURE__ */ new Set();
/** 选区 id 集→节点对象投影（票 44 宿主便捷面单源）：图序保形（与点选次序无关）、
* 节点对象同引用（图不可变值语义——未变节点恒同对象，store 面去抖依据）；空集
* 空数组。controller.getSelectedNodes 与 selection store 两消费方同实现。 */
function selectedNodes(graph, selected) {
	return graph.nodes.filter((node) => selected.has(node.id));
}
/** 图序末位选中锚点（票 50 遍历/aria-activedescendant/Enter 激活面的单源锚）：
* 选中集在 graph.nodes 序中的最后一个（与点选次序无关）；空选区/空图 undefined。
* 多选「只指一个」的已知边界以此锚定（票 47 裁 2）。泛型签名：消费面既喂
* CanvasNode[]（命令/激活）也喂结构面 {id}[]（labels 引用面）。 */
function selectionAnchor(nodes, selected) {
	let anchor;
	for (const node of nodes) if (selected.has(node.id)) anchor = node;
	return anchor;
}
/** 键盘遍历改选区（票 50，Tab/Shift+Tab 命令执行体的 kernel 纯函数）：无选区=
* 图序首（step=1）/末（step=-1）；有选区=自锚点（图序末位选中）步进一位替换单选
* ——多选收窄为步进落点（锚点语义见 selectionAnchor），图序循环 wrap（末位后回
* 首位）。空图 undefined（命令 no-op）；图序=graph.nodes 序（确定稳定，票 47 裁 2）。 */
function traverseSelection(nodes, selected, step) {
	if (nodes.length === 0) return void 0;
	const anchor = selectionAnchor(nodes, selected);
	if (anchor === void 0) return /* @__PURE__ */ new Set([nodes[step === 1 ? 0 : nodes.length - 1].id]);
	const index = (nodes.indexOf(anchor) + step + nodes.length) % nodes.length;
	return /* @__PURE__ */ new Set([nodes[index].id]);
}
/** 两点→规范矩形（左上角+正宽高）；与渲染共用同一几何源（单一几何源先例同 nodeSize）。 */
function boxRect(gesture) {
	return {
		x: Math.min(gesture.anchor.x, gesture.current.x),
		y: Math.min(gesture.anchor.y, gesture.current.y),
		width: Math.abs(gesture.anchor.x - gesture.current.x),
		height: Math.abs(gesture.anchor.y - gesture.current.y)
	};
}
//#endregion
//#region src/kernel/edge-selection.ts
/** 选区 id 集→边对象投影（票 13，`selectedNodes` 的边侧姊妹）：图序保形（与点
* 选次序无关）、边对象同引用（图不可变值语义——store 面去抖依据）；空集空数组。 */
function selectedEdges(graph, selected) {
	return selected.size === 0 ? [] : graph.edges.filter((edge) => selected.has(edge.id));
}
/** 修剪消失的边（回退/重做/外部摄入/切容器后的选区恒 ⊆ 图边集）；全存活返回
* 原集引用（no-op 同引用契约），空集直通。 */
function pruneSelectedEdges(graph, selected) {
	return aliveIds(graph.edges, selected);
}
/** 选区修剪整单（票 13 起节点+边双集；pruneSelection 的实现体——selection.ts 只留
* 导出壳）：双集各自剔死 id、终止在途手势；双集与手势皆无变化返回原 state 引用。 */
function pruneSelectionState(state, graph) {
	const alive = [...state.selected].filter((id) => graph.nodes.some((node) => node.id === id));
	const selected = alive.length === state.selected.size ? state.selected : new Set(alive);
	const prevEdges = state.edges ?? EMPTY_EDGES;
	const edges = pruneSelectedEdges(graph, prevEdges);
	if (selected === state.selected && edges === prevEdges && state.gesture.kind === "idle") return state;
	return {
		selected,
		edges,
		gesture: { kind: "idle" }
	};
}
/** Delete 过滤面·边侧（`deletableIds` 的边侧姊妹）：锁定节点身上的边整条冻结
* （删冻结边=改锁定节点的关系），冻结者滤出；无锁原引用直通（零行为变化）。 */
function deletableEdgeIds(locks, graph, ids) {
	if (locks === void 0 || ids.size === 0) return ids;
	const doomed = new Set(ids);
	for (const edge of graph.edges) if (ids.has(edge.id) && isEdgeFrozen(locks, graph, edge)) doomed.delete(edge.id);
	return doomed;
}
function deleteSelectionObjects(locks, graph, nodes, edges) {
	if (nodes.size === 0 && edges.size === 0) return void 0;
	const doomedNodes = deletableIds(locks, graph, nodes);
	const doomedEdges = deletableEdgeIds(locks, graph, edges);
	let next = graph;
	if (doomedEdges.size > 0) {
		const kept = graph.edges.filter((edge) => !doomedEdges.has(edge.id));
		if (kept.length !== graph.edges.length) next = {
			...graph,
			edges: kept
		};
	}
	if (doomedNodes.size > 0) next = removeNodes(next, doomedNodes);
	if (next === graph) return void 0;
	return {
		graph: next,
		selected: aliveIds(next.nodes, nodes),
		edges: aliveIds(next.edges, edges)
	};
}
/** 宿主 selectEdge 的状态迁移（票 13）：未知边/无变化=undefined（门面据此零通知）；
* additive=边集切换且保留节点选区（共存），否则=边替换整选区（节点清空）。
* 选区是交互态——不产图效果零快照，手势一并落 idle（程序化选中不悬在拖动中）。 */
function selectEdgeSelection(state, graph, edgeId, additive = false) {
	if (!graph.edges.some((edge) => edge.id === edgeId)) return void 0;
	const current = state.edges ?? EMPTY_EDGES;
	if (additive) {
		const edges = new Set(current);
		if (edges.has(edgeId)) edges.delete(edgeId);
		else edges.add(edgeId);
		return {
			selected: state.selected,
			edges,
			gesture: { kind: "idle" }
		};
	}
	if (isSingleEdgeSelection(state, current, edgeId)) return void 0;
	return {
		selected: /* @__PURE__ */ new Set(),
		edges: /* @__PURE__ */ new Set([edgeId]),
		gesture: { kind: "idle" }
	};
}
function hitTestSelectableEdge(world, screen) {
	return hitTestEdgePath(world.viewport, world, screen)?.edgeId;
}
/** Escape 清选区（票 13 双集；实现体住本模块兼合 selection.ts 行数）：空闲且双空
* =undefined（no-op）；否则清空态+commit 信号（拖动半程仍 commit——快照队列 current
* 停在拖前，不 commit 会让下一次 undo 跳档）。 */
function escapeSelection(state) {
	if (state.gesture.kind === "idle" && state.selected.size === 0 && (state.edges?.size ?? 0) === 0) return;
	return {
		state: {
			selected: /* @__PURE__ */ new Set(),
			edges: EMPTY_EDGES,
			gesture: { kind: "idle" }
		},
		commit: state.gesture.kind === "drag"
	};
}
/** Escape 事件整单（票 13；selection.ts keyDown 单点委托——复杂度/行数收口）：
* 无变化返回原 state/graph 引用 + 不 commit；清空态携拖动半程 commit 信号。 */
function escapeResult(state, graph) {
	const escaped = escapeSelection(state);
	if (escaped === void 0) return {
		state,
		graph,
		commit: false
	};
	return {
		state: escaped.state,
		graph,
		commit: escaped.commit,
		guides: []
	};
}
/** Delete 事件整单（票 13；selection.ts keyDown 单点委托）：节点+边混合删除一张
* 图、恰一张 commit；空选区/全锁/全陈旧=原引用 no-op。 */
function deleteSelectionResult(state, graph, locks) {
	if (state.selected.size === 0 && (state.edges?.size ?? 0) === 0) return {
		state,
		graph,
		commit: false
	};
	const deletion = deleteSelectionObjects(locks, graph, state.selected, state.edges ?? EMPTY_EDGES);
	if (deletion === void 0) return {
		state,
		graph,
		commit: false
	};
	return {
		state: {
			selected: deletion.selected,
			edges: deletion.edges,
			gesture: { kind: "idle" }
		},
		graph: deletion.graph,
		commit: true
	};
}
/** 替换语义已成立（唯一选中边正是目标、无节点选中、手势空闲）——零变化。 */
function isSingleEdgeSelection(state, current, edgeId) {
	return state.gesture.kind === "idle" && state.selected.size === 0 && current.size === 1 && current.has(edgeId);
}
/** id 集按存活项投影：全存活返回原集引用（no-op 同引用契约）、否则新建。 */
function aliveIds(items, ids) {
	if (ids.size === 0) return ids;
	const alive = /* @__PURE__ */ new Set();
	for (const item of items) if (ids.has(item.id)) alive.add(item.id);
	return alive.size === ids.size ? ids : alive;
}
//#endregion
//#region src/kernel/snap-spacing.ts
/** 等间距同行/同列判定：交叉轴中心距容差（图坐标 px，票 09——行是图拓扑，不随缩放）。 */
var SNAP_SPACING_CROSS_TOLERANCE = 28;
/** 等间距最小间隙（图坐标 px，票 09）：居中后的间隙小于此值不吸附（防贴死）。 */
var SNAP_SPACING_MIN_GAP = 8;
/** 等间距最近候选对：两两候选在主轴夹出正空档、交叉轴同行/同列，移动盒居中；
* 严格小于才替换=同幅并列取先遇到的候选对（输入序稳定）。 */
function bestSpacing(query) {
	let best;
	let bestAbs = Infinity;
	for (let i = 0; i < query.candidates.length; i += 1) for (let j = i + 1; j < query.candidates.length; j += 1) {
		const pick = spacingPick(query, query.candidates[i], query.candidates[j]);
		if (pick === void 0) continue;
		const abs = Math.abs(pick.delta);
		if (abs < bestAbs) {
			best = pick;
			bestAbs = abs;
		}
	}
	return best;
}
/** 候选对→等间距胜出（票 09）：主轴正空档居中后的间隙 ≥ 最小间距、交叉轴中心距在
* 同行/同列容差内、修正量在屏幕阈值折图单位内，三者同时满足才成立。 */
function spacingPick(query, a, b) {
	const main = mainAxisOf(query.axis);
	const cross = crossAxisOf(query.axis);
	const ordered = startOf(a, main) <= startOf(b, main);
	const first = ordered ? a : b;
	const second = ordered ? b : a;
	const from = endOf(first, main);
	const to = startOf(second, main);
	const size = sizeOf(query.box, main);
	const gap = (to - from - size) / 2;
	if (gap < 8) return void 0;
	const row = (centerOf(first, cross) + centerOf(second, cross)) / 2;
	if (Math.abs(centerOf(query.box, cross) - row) > 28) return;
	const target = from + gap;
	const delta = target - startOf(query.box, main);
	if (Math.abs(delta) > query.threshold) return void 0;
	return {
		kind: "spacing",
		delta,
		guide: {
			kind: "spacing",
			axis: query.axis,
			distance: gap,
			crossPosition: row,
			segments: [{
				from,
				to: target
			}, {
				from: target + size,
				to
			}]
		}
	};
}
/** 间距方向→主轴：horizontal 间隙沿 x，vertical 间隙沿 y。 */
function mainAxisOf(axis) {
	return axis === "horizontal" ? "x" : "y";
}
/** 间距方向→交叉轴（行心/列心所在轴）。 */
function crossAxisOf(axis) {
	return axis === "horizontal" ? "y" : "x";
}
/** 矩形主轴起/止/尺寸/中心（spacing 几何四个小工具，免散落轴三元）。 */
function startOf(rect, axis) {
	return axis === "x" ? rect.x : rect.y;
}
function endOf(rect, axis) {
	return startOf(rect, axis) + sizeOf(rect, axis);
}
function sizeOf(rect, axis) {
	return axis === "x" ? rect.width : rect.height;
}
function centerOf(rect, axis) {
	return startOf(rect, axis) + sizeOf(rect, axis) / 2;
}
//#endregion
//#region src/kernel/snap.ts
/** 缺省屏幕阈值（px）。 */
var SNAP_DEFAULT_THRESHOLD_PX = 8;
var NO_GUIDES = [];
var NO_SNAP = {
	dx: 0,
	dy: 0,
	guides: NO_GUIDES
};
/** 选项归一：undefined/false=关（undefined）；true=全套缺省；对象档逐键取缺省。 */
function resolveSnapOptions(snap) {
	if (snap === void 0 || snap === false) return void 0;
	const options = snap === true ? {} : snap;
	return {
		thresholdPx: thresholdOf(options.thresholdPx),
		align: options.align === "edges" ? "edges" : "edges+centers",
		equalSpacing: options.equalSpacing !== false,
		multiSelect: options.multiSelect !== false,
		resize: options.resize !== false,
		guides: options.guides !== false
	};
}
/** 阈值解析：非有限/负数回落缺省（0 合法——只认精确对齐）。 */
function thresholdOf(raw) {
	return raw !== void 0 && Number.isFinite(raw) && raw >= 0 ? raw : 8;
}
/** 吸附求解：两轴独立取胜出候选（对齐/等间距同轴竞争）；无候选/关档/非法缩放=
* 零结果。整组拖动以 groupFrame 为主盒，内容并集只作对齐回落（票 09）。 */
function computeSnap(input) {
	const options = resolveSnapOptions(input.options ?? true);
	if (!solvable(input, options)) return NO_SNAP;
	if (!multiAllowed(input.moving, options)) return NO_SNAP;
	const candidates = withoutMoving(input.moving, input.candidates);
	const content = unionRect(input.moving);
	const primary = input.groupFrame ?? content;
	const fallback = input.groupFrame === void 0 ? void 0 : content;
	const threshold = options.thresholdPx / input.scale;
	const vertical = axisPick({
		primary,
		fallback,
		candidates,
		axis: "vertical",
		align: options.align,
		threshold
	});
	const horizontal = axisPick({
		primary,
		fallback,
		candidates,
		axis: "horizontal",
		align: options.align,
		threshold
	});
	const spacingX = options.equalSpacing ? bestSpacing({
		box: primary,
		candidates,
		axis: "horizontal",
		threshold
	}) : void 0;
	const spacingY = options.equalSpacing ? bestSpacing({
		box: primary,
		candidates,
		axis: "vertical",
		threshold
	}) : void 0;
	const xPick = preferAlignment(vertical, spacingX);
	const yPick = preferAlignment(horizontal, spacingY);
	return {
		dx: deltaOf(xPick),
		dy: deltaOf(yPick),
		guides: guidesFor(options, xPick, yPick)
	};
}
/** 可求解判定：关档/空移动集/非法缩放任一即零结果（类型谓词供 options 收窄）。 */
function solvable(input, options) {
	return options !== void 0 && input.moving.length > 0 && input.scale > 0;
}
/** 多矩形门：multiSelect=false 时多矩形拖动不吸附（单矩形照常）。 */
function multiAllowed(moving, options) {
	return moving.length <= 1 || options.multiSelect;
}
/** 胜出轴位移（未胜出轴 0）。 */
function deltaOf(pick) {
	return pick === void 0 ? 0 : pick.delta;
}
/** 参考线输出门：guides=false 仍吸附但不产线。 */
function guidesFor(options, xPick, yPick) {
	if (!options.guides) return NO_GUIDES;
	const guides = [];
	if (xPick !== void 0) guides.push(guideOf(xPick, "vertical"));
	if (yPick !== void 0) guides.push(guideOf(yPick, "horizontal"));
	return guides;
}
/** 胜出轴→参考线：对齐轴位由主/交叉轴给定；等间距自带完整标注（axis 是间距方向）。 */
function guideOf(pick, axis) {
	return pick.kind === "alignment" ? {
		kind: "alignment",
		axis,
		position: pick.position
	} : pick.guide;
}
/** 同轴对齐 vs 等间距：等间距严格更近才胜（同幅并列对齐优先——08 行为不漂移）。 */
function preferAlignment(alignment, spacing) {
	if (spacing === void 0) return alignment;
	if (alignment === void 0) return spacing;
	return Math.abs(spacing.delta) < Math.abs(alignment.delta) ? spacing : alignment;
}
/** 候选兜底过滤：跳过与移动矩形同 id 的候选（渲染层已剔除，重复喂入也不吸附自身）。 */
function withoutMoving(moving, candidates) {
	const movingIds = /* @__PURE__ */ new Set();
	for (const rect of moving) if (rect.id !== void 0) movingIds.add(rect.id);
	return candidates.filter((candidate) => candidate.id === void 0 || !movingIds.has(candidate.id));
}
/** 单轴对齐：组框主盒优先，无锚点时回落内容并集（票 09 组拖动 08 兼容兜底）。 */
function axisPick(query) {
	const primary = bestAxis(query, query.primary);
	if (primary !== void 0 || query.fallback === void 0) return primary;
	return bestAxis(query, query.fallback);
}
/** 单轴最近锚点：闭区间阈值；严格小于才替换=并列保留先遇到者（稳定顺序）。 */
function bestAxis(query, box) {
	let best;
	let bestAbs = Infinity;
	for (const candidate of query.candidates) for (const target of anchorsOf(candidate, query.axis, query.align)) for (const source of anchorsOf(box, query.axis, query.align)) {
		const delta = target - source;
		const abs = Math.abs(delta);
		if (abs <= query.threshold && abs < bestAbs) {
			best = {
				kind: "alignment",
				delta,
				position: target
			};
			bestAbs = abs;
		}
	}
	return best;
}
/** 轴锚点：min→center→max；'edges' 去掉中心。 */
function anchorsOf(rect, axis, align) {
	const start = axis === "vertical" ? rect.x : rect.y;
	const end = start + (axis === "vertical" ? rect.width : rect.height);
	return align === "edges" ? [start, end] : [
		start,
		start + (end - start) / 2,
		end
	];
}
//#endregion
//#region src/kernel/selection-drag.ts
/** 选区拖动帧的吸附落图（票 08，自 selection.ts 抽出守 400 行红线）：先扣除上一帧
* 已并入的吸附修正得到原始拖距，再求新修正；Alt/未开吸附=修正归零（松开后下帧
* 恢复）。图位移=原始拖距+修正差，写图前并入——选区机仍是唯一拖动手势写面，
* 快照仍归松手一张。纯函数零 DOM/零 Svelte；对 selection 只做 type-only 导入
* （运行时无环）。
* 票 09：整组拖动以候选场组框表里的组框为主吸附盒（成员内容并集只作对齐回落）；
* 组框来自 arena（渲染层搬运），按原始拖距平移后喂 computeSnap——与成员同位移，
* 不另立坐标系。 */
/** Alt 复制起拖死区（屏幕 px，票 03 复核 P0）：与 reroute 点击/拖动消歧同值——
* Alt 单击只选中、不克隆；指针越过 3px 才在按压点克隆并继续拖动。 */
var DUPLICATE_DRAG_THRESHOLD_PX = 3;
/** 零修正/空参考线的稳定引用（无吸附帧不分配）。 */
var ZERO_POINT = {
	x: 0,
	y: 0
};
var EMPTY_GUIDES = [];
/** 拖动帧落图（票 08）：已并入修正先从位移扣除，再在新原始位置求吸附；未开吸附/
* Alt 帧把修正归零（节点精确跟手），松开 Alt 后下一帧重新吸附。 */
function dragMove(state, world, gesture, step) {
	const applied = gesture.correction ?? ZERO_POINT;
	const rawDx = step.dx - applied.x;
	const rawDy = step.dy - applied.y;
	const arena = step.alt ? void 0 : world.snap;
	const raw = {
		x: rawDx,
		y: rawDy
	};
	const moved = movedRects(world, world.graph, gesture.ids, raw);
	const snapped = arena === void 0 ? void 0 : computeSnap({
		moving: moved,
		candidates: arena.candidates,
		scale: world.viewport.scale,
		options: arena.options,
		groupFrame: movingFrame(arena, gesture.ids, moved, raw)
	});
	const correction = snapped === void 0 ? ZERO_POINT : {
		x: snapped.dx,
		y: snapped.dy
	};
	const graph = moveNodes(world.graph, gesture.ids, step.dx + correction.x - applied.x, step.dy + correction.y - applied.y);
	return {
		state: {
			...state,
			gesture: {
				...gesture,
				last: step.point,
				correction
			}
		},
		graph,
		commit: false,
		guides: snapped?.guides ?? EMPTY_GUIDES
	};
}
/** Alt 待定越阈提升（票 03 复核 P0）：屏幕死区与 reroute 点击/拖动同值；越阈才在
* 按压点克隆（计划零偏移）并把副本按**自按压点的总位移**带离——与「按下即克隆再
* 逐帧拖」同形，只是推迟落账；未越阈/计划空=原引用 no-op（单击=纯选中，零图变零
* 快照）。越阈帧同吃 world.snap（选区派发给待定手势也备候选场）。 */
function moveDuplicatePending(state, world, start, event) {
	const graph = world.graph;
	if (world.readOnly) return {
		state,
		graph,
		commit: false
	};
	const dxScreen = event.x - start.x;
	const dyScreen = event.y - start.y;
	if (dxScreen * dxScreen + dyScreen * dyScreen <= DUPLICATE_DRAG_THRESHOLD_PX ** 2) return {
		state,
		graph,
		commit: false
	};
	const duplicate = world.duplicate;
	if (duplicate === void 0) return {
		state,
		graph,
		commit: false
	};
	const result = duplicate(graph, state.selected);
	if (result.newIds.size === 0) return {
		state,
		graph,
		commit: false
	};
	const last = screenToGraph(world.viewport, start);
	const point = screenToGraph(world.viewport, event);
	const gesture = {
		kind: "drag",
		last,
		ids: result.newIds,
		duplicate: true
	};
	return dragMove({
		selected: result.newIds,
		edges: EMPTY_EDGES,
		gesture
	}, {
		...world,
		graph: result.graph
	}, gesture, {
		point,
		dx: point.x - last.x,
		dy: point.y - last.y,
		alt: event.modifiers.includes("alt")
	});
}
/** 整组拖动的主吸附盒（票 09）：覆盖移动集的组框按原始拖距平移后取并集；组框外
* 的散选节点仍按内容矩形并入（多选含整组=组框 ∪ 散选内容）。未覆盖任何整组或
* 候选场无组框表=undefined（多选/单节点仍走内容并集，零变化）。 */
function movingFrame(arena, ids, rects, delta) {
	const covered = (arena.groups ?? []).filter((group) => group.memberIds.length > 0 && group.memberIds.every((id) => ids.has(id)));
	if (covered.length === 0) return void 0;
	const members = /* @__PURE__ */ new Set();
	for (const group of covered) for (const id of group.memberIds) members.add(id);
	const boxes = covered.map((group) => frameAt(group, delta));
	for (const rect of rects) if (rect.id === void 0 || !members.has(rect.id)) boxes.push(rect);
	return unionRect(boxes);
}
/** 组框按拖距平移（组框矩形与图内组记录同形）。 */
function frameAt(group, delta) {
	return {
		x: group.x + delta.x,
		y: group.y + delta.y,
		width: group.width,
		height: group.height
	};
}
/** 移动节点当前占位矩形（票 08）：按原始拖距平移（剔除已并入的吸附修正），
* 多选/整组由 computeSnap 取并集——候选场已排除这些 id。 */
function movedRects(world, graph, ids, delta) {
	const source = {
		registry: world.registry,
		subgraphs: world.subgraphs
	};
	const rects = [];
	for (const node of graph.nodes) {
		if (!ids.has(node.id)) continue;
		const rect = nodeRect(source, node);
		rects.push({
			id: node.id,
			...rect,
			x: rect.x + delta.x,
			y: rect.y + delta.y
		});
	}
	return rects;
}
//#endregion
//#region src/kernel/selection.ts
/** DOM button 语义：0=左键（选区手势专用键）。 */
var LEFT_BUTTON = 0;
var ESCAPE_KEY = "Escape";
var DELETE_KEY = "Delete";
/** 初始态：空节点/边选区、无在途手势。 */
function initialSelectionMachineState() {
	return {
		selected: /* @__PURE__ */ new Set(),
		edges: /* @__PURE__ */ new Set(),
		gesture: { kind: "idle" }
	};
}
/** 派发一个抽象输入事件：迁移手势/选区状态，产出图效果与 commit 信号；纯函数。 */
function reduceSelectionEvent(state, world, event) {
	const graph = world.graph;
	switch (event.type) {
		case "pointer-down": return pointerDown(state, world, event);
		case "pointer-move": return pointerMove(state, world, event);
		case "pointer-up": return pointerUp(state, world);
		case "key-down": return keyDown(state, world, event.key);
		default: return noOp(state, graph);
	}
}
/** 无变化返回：state/graph 原引用 + 不 commit（订阅去抖依据）。 */
function noOp(state, graph) {
	return {
		state,
		graph,
		commit: false
	};
}
function pointerDown(state, world, event) {
	const { graph, viewport } = world;
	if (event.button !== LEFT_BUTTON) return noOp(state, graph);
	const spot = {
		point: screenToGraph(viewport, event),
		screen: {
			x: event.x,
			y: event.y
		},
		additive: event.modifiers.includes("ctrl") || event.modifiers.includes("shift"),
		alt: event.modifiers.includes("alt"),
		hitId: hitTestNode(viewport, world, hittableNodes(graph), event)?.id
	};
	if (spot.hitId !== void 0) return downOnNode(state, world, spot, spot.hitId);
	const port = hitTestPort(viewport, {
		registry: world.registry,
		nodes: hittableNodes(graph),
		subgraphs: world.subgraphs
	}, event);
	if (port !== void 0) {
		if (world.readOnly) return downOnNode(state, world, spot, port.nodeId);
	} else {
		const edgeId = hitTestSelectableEdge(world, event);
		if (edgeId !== void 0) {
			const next = selectEdgeSelection(state, graph, edgeId, spot.additive);
			return next === void 0 ? noOp(state, graph) : {
				state: next,
				graph,
				commit: false
			};
		}
	}
	const group = hitTestGroup(viewport, graph.groups, event);
	if (group !== void 0) return downOnGroup(state, world, spot, group);
	return downOnEmpty(state, graph, spot);
}
/** 点组框（票 09）：普通=成员全选+起整组拖动（复用选区拖动路——moveNodes 的组面
* 不变量使组框随成员刚性平移）；增选键=成员并入现选不起拖（与点节点增选同构）。
* 只读（票 14）：成员照常选中，手势落 idle——按压选中、不起拖动。
* Alt（票 03）：组全体成员已在选区=复制起手（副本组随成员走），否则照旧拖原组。 */
function downOnGroup(state, world, spot, group) {
	const graph = world.graph;
	if (spot.additive) {
		const next = new Set(state.selected);
		for (const id of group.memberIds) next.add(id);
		return {
			state: {
				...state,
				selected: next,
				gesture: { kind: "idle" }
			},
			graph,
			commit: false
		};
	}
	const selected = new Set(group.memberIds);
	if (world.readOnly) return {
		state: {
			selected,
			edges: EMPTY_EDGES,
			gesture: { kind: "idle" }
		},
		graph,
		commit: false
	};
	if (group.memberIds.every((id) => state.selected.has(id))) {
		const duplicated = duplicateArmed(world, selected, spot);
		if (duplicated !== void 0) return duplicated;
	}
	return {
		state: {
			selected,
			edges: EMPTY_EDGES,
			gesture: dragAt(spot, selected)
		},
		graph,
		commit: false
	};
}
/** 点节点：增选键=切换成员（不起拖）；普通=未选中先独选、已选中保留整集——均起拖动。
* 只读（票 14）：选中语义照旧，手势落 idle（不写图）。
* Alt（票 03）：已选中节点=复制起手（克隆整选区并拖副本，原节点不动）。 */
function downOnNode(state, world, spot, nodeId) {
	const graph = world.graph;
	if (spot.additive) {
		const next = new Set(state.selected);
		if (next.has(nodeId)) next.delete(nodeId);
		else next.add(nodeId);
		return {
			state: {
				...state,
				selected: next,
				gesture: { kind: "idle" }
			},
			graph,
			commit: false
		};
	}
	const selected = state.selected.has(nodeId) ? state.selected : /* @__PURE__ */ new Set([nodeId]);
	if (world.readOnly) return {
		state: {
			selected,
			edges: EMPTY_EDGES,
			gesture: { kind: "idle" }
		},
		graph,
		commit: false
	};
	if (state.selected.has(nodeId)) {
		const duplicated = duplicateArmed(world, state.selected, spot);
		if (duplicated !== void 0) return duplicated;
	}
	return {
		state: {
			selected,
			edges: EMPTY_EDGES,
			gesture: dragAt(spot, selected)
		},
		graph,
		commit: false
	};
}
/** Alt 复制待定（票 03 复核 P0）：只记按压点、选中源，图零写入零快照——单击
* 未越阈松开=纯选中；越阈才在 move 相位按按压点克隆。计划未注入（世界无
* duplicate）=undefined（调用方回退普通拖动）。只读已在调用方短路。 */
function duplicateArmed(world, selected, spot) {
	if (!spot.alt || world.duplicate === void 0) return void 0;
	return {
		state: {
			selected,
			edges: EMPTY_EDGES,
			gesture: {
				kind: "duplicate-pending",
				start: spot.screen
			}
		},
		graph: world.graph,
		commit: false
	};
}
/** 选区拖动起手（节点/组两路同形收口）。 */
function dragAt(spot, ids) {
	return {
		kind: "drag",
		last: spot.point,
		ids
	};
}
/** 点空白：普通=即清现选（单击空白=清场，节点与边双清），增选键=现选保留为并集
* 基底（边集照旧保留——框选只改节点集）；均起框选。 */
function downOnEmpty(state, graph, spot) {
	const base = spot.additive ? state.selected : /* @__PURE__ */ new Set();
	return {
		state: {
			selected: base,
			edges: spot.additive ? state.edges : EMPTY_EDGES,
			gesture: {
				kind: "box",
				anchor: spot.point,
				current: spot.point,
				base
			}
		},
		graph,
		commit: false
	};
}
function pointerMove(state, world, event) {
	const { graph, viewport } = world;
	const gesture = state.gesture;
	if (gesture.kind === "box") {
		const next = {
			...gesture,
			current: screenToGraph(viewport, event)
		};
		return {
			state: {
				...state,
				gesture: next
			},
			graph,
			commit: false
		};
	}
	if (gesture.kind === "duplicate-pending") return moveDuplicatePending(state, world, gesture.start, event);
	if (gesture.kind !== "drag") return noOp(state, graph);
	if (world.readOnly) return noOp(state, graph);
	const p = screenToGraph(viewport, event);
	const dx = p.x - gesture.last.x;
	const dy = p.y - gesture.last.y;
	if (dx === 0 && dy === 0) return noOp(state, graph);
	return dragMove(state, world, gesture, {
		point: p,
		dx,
		dy,
		alt: event.modifiers.includes("alt")
	});
}
/** 松开不读坐标（取消路 pointercancel 视同本事件，同型安全）：拖动=手势完成 commit；
* 框选=基底∪相交者落选（普通模式基底空=替换语义）；Alt 待定未越阈=纯选中零快照。 */
function pointerUp(state, world) {
	const graph = world.graph;
	const gesture = state.gesture;
	if (gesture.kind === "drag") return {
		state: {
			...state,
			gesture: { kind: "idle" }
		},
		graph,
		commit: true,
		guides: []
	};
	if (gesture.kind === "duplicate-pending") return {
		state: {
			...state,
			gesture: { kind: "idle" }
		},
		graph,
		commit: false
	};
	if (gesture.kind === "box") {
		const selected = new Set(gesture.base);
		for (const node of nodesIntersectingRect(world, hittableNodes(graph), boxRect(gesture))) selected.add(node.id);
		return {
			state: {
				...state,
				selected,
				gesture: { kind: "idle" }
			},
			graph,
			commit: false
		};
	}
	return noOp(state, graph);
}
/** Delete（票 36 起经结构面锁过滤；票 13 同删节点与边）：混合选区一次图改写、
* 恰一张 commit，单源住 edge-selection（deleteSelectionResult）；Escape 双清同委托
* （escapeResult）。只读：Delete 忽略——选区是交互态，擦除是图写。 */
function keyDown(state, world, key) {
	const graph = world.graph;
	if (key === ESCAPE_KEY) return escapeResult(state, graph);
	if (key !== DELETE_KEY || world.readOnly) return noOp(state, graph);
	return deleteSelectionResult(state, graph, world.locks);
}
//#endregion
//#region src/kernel/edge-data.ts
/** 边数据浅合并（票 15）：patch 键覆写、其余键保留；同引用 no-op 契约——
* 未知边 id 或空 patch（无键）返回原图，门面据此零快照零通知。
* 返回新图时恰为新边对象（其余边结构共享），一次命令=一张快照由调用方收口。 */
function updateEdgeData(graph, edgeId, patch) {
	if (Object.keys(patch).length === 0) return graph;
	if (!graph.edges.some((edge) => edge.id === edgeId)) return graph;
	const edges = graph.edges.map((edge) => edge.id === edgeId ? {
		...edge,
		data: {
			...edge.data,
			...patch
		}
	} : edge);
	return {
		...graph,
		edges
	};
}
//#endregion
//#region src/kernel/batch-connect.ts
/** 批量连线（票 16，纯函数）：逐源建边、不兼容跳过、零条同引用 no-op。
* sourceIds 保序（选择集序）——边 id 与跳过计数稳定可重放；重复 id 各算一次。 */
function connectSelectionTo(graph, sourceIds, target, env) {
	const targetRef = resolveTargetPort(graph, target, env);
	if (targetRef === void 0) return zeroResult(graph, sourceIds.length);
	const world = ruleWorldOf(graph, env);
	const targetHit = {
		...targetRef,
		side: target.side ?? "input"
	};
	let next = graph;
	let created = 0;
	let skipped = 0;
	let seq = 0;
	for (const sourceId of sourceIds) {
		const from = firstAllowedOutput(graph, sourceId, targetHit, world);
		if (from === void 0 || hasEdgeBetween(next, from, portRefOf(targetHit))) {
			skipped += 1;
			continue;
		}
		let id;
		if (env.edgeId === void 0) {
			seq = nextEdgeSeq(seq, next);
			id = edgeIdOf(seq);
		} else id = env.edgeId(next);
		const edge = {
			id,
			from,
			to: portRefOf(targetHit)
		};
		next = addEdge(next, edge);
		created += 1;
	}
	return created === 0 ? {
		graph,
		created: 0,
		skipped
	} : {
		graph: next,
		created,
		skipped
	};
}
/** 目标端口解析（票 16）：显式 portId 直用；节点体=首个输入口声明；目标节点
* 缺位/无输入口=undefined（零条）。 */
function resolveTargetPort(graph, target, env) {
	if (target.portId !== void 0) return {
		nodeId: target.nodeId,
		portId: target.portId
	};
	const node = graph.nodes.find((n) => n.id === target.nodeId);
	if (node === void 0) return void 0;
	const port = effectiveNodeDef(env.registry, graph.subgraphs ?? [], node)?.inputs[0];
	return port === void 0 ? void 0 : {
		nodeId: node.id,
		portId: port.portId
	};
}
/** 源侧兼容输出口（票 16）：声明序首个 linkDropAllowed 放行的输出口；源缺位/
* 无词表项/全拒=undefined（该源计 skipped）。 */
function firstAllowedOutput(graph, sourceId, target, world) {
	const node = graph.nodes.find((n) => n.id === sourceId);
	if (node === void 0) return void 0;
	const def = effectiveNodeDef(world.registry, graph.subgraphs ?? [], node);
	for (const port of def?.outputs ?? []) {
		const origin = {
			nodeId: node.id,
			portId: port.portId,
			side: "output"
		};
		if (linkDropAllowed(world, origin, target)) return portRefOf(origin);
	}
}
/** 校验世界（link-rules 消费形——图/注册表/记录集/锁单/校验单同源）。 */
function ruleWorldOf(graph, env) {
	return {
		graph,
		registry: env.registry,
		subgraphs: graph.subgraphs ?? [],
		locks: env.locks,
		rules: env.rules
	};
}
/** 零条结果（同图引用——门面零快照依据）。 */
function zeroResult(graph, skipped) {
	return {
		graph,
		created: 0,
		skipped
	};
}
//#endregion
//#region src/kernel/clipboard.ts
/** 剪贴板格式版本（对外契约——增删字段必升版；可选加性键除外，见头注）。 */
var CLIPBOARD_FORMAT_VERSION = 1;
/** 连续粘贴的逐次偏移步长（图坐标 px；首次粘贴即偏移一档，不压原位叠放）。 */
var PASTE_OFFSET_PX = 20;
/** 选中集→载荷：集内节点+集内边，位置化为相对包围盒左上角的偏移；空选区 undefined。
* 剪贴板不携子图（票 10 票内裁定，票 09 组同款口径——票 05 契约面不动）：保留型
* 节点（子图占位/边界代理）不进载荷，相连边随「集外边不带入」规则自然丢弃。 */
function clipboardFromSelection(graph, selected) {
	const nodes = graph.nodes.filter((n) => selected.has(n.id) && !isReservedNode(n));
	if (nodes.length === 0) return void 0;
	const origin = {
		x: Math.min(...nodes.map((n) => n.x)),
		y: Math.min(...nodes.map((n) => n.y))
	};
	const ids = new Set(nodes.map((n) => n.id));
	return {
		version: 1,
		origin,
		nodes: nodes.map((n) => ({
			id: n.id,
			typeId: n.typeId,
			dx: n.x - origin.x,
			dy: n.y - origin.y,
			width: n.width,
			height: n.height,
			data: n.data
		})),
		edges: graph.edges.filter((e) => ids.has(e.from.nodeId) && ids.has(e.to.nodeId)).map((e) => {
			const edge = {
				from: { ...e.from },
				to: { ...e.to }
			};
			if (e.data !== void 0) edge.data = e.data;
			return edge;
		})
	};
}
/** 载荷→文本（对外契约的线上形：JSON）。 */
function serializeClipboard(payload) {
	return JSON.stringify(payload);
}
/** 文本→载荷：解析失败/形状坏/未知版本一律 undefined（拒绝不炸——环境数据不设信）。 */
function parseClipboard(text) {
	let raw;
	try {
		raw = JSON.parse(text);
	} catch {
		return;
	}
	return isPayload(raw) ? raw : void 0;
}
/** 粘贴计算：全量 id 重映射（分配器对累积图取号）+落点平移+集内边重挂；
* 重复边（同 from→to）不产生第二条（与连线机同一图不变量，手工坏载荷含重边时
* 净去重）；边端点指向载荷外节点（坏载荷）丢弃不炸；纯函数——传入图不被改动。 */
function pasteClipboard(payload, graph, at, alloc) {
	const idMap = /* @__PURE__ */ new Map();
	let next = graph;
	const nodes = [];
	for (const cn of payload.nodes) {
		const id = alloc.nodeId(next);
		idMap.set(cn.id, id);
		const node = {
			id,
			typeId: cn.typeId,
			x: at.x + cn.dx,
			y: at.y + cn.dy,
			width: cn.width,
			height: cn.height,
			data: cn.data
		};
		nodes.push(node);
		next = addNode(next, node);
	}
	const edges = [];
	for (const ce of payload.edges) {
		const from = idMap.get(ce.from.nodeId);
		const to = idMap.get(ce.to.nodeId);
		if (from === void 0 || to === void 0) continue;
		const fromRef = {
			nodeId: from,
			portId: ce.from.portId
		};
		const toRef = {
			nodeId: to,
			portId: ce.to.portId
		};
		if (hasEdgeBetween(next, fromRef, toRef)) continue;
		const edge = {
			id: alloc.edgeId(next),
			from: fromRef,
			to: toRef
		};
		if (ce.data !== void 0) edge.data = ce.data;
		edges.push(edge);
		next = addEdge(next, edge);
	}
	return {
		graph: next,
		nodes,
		edges,
		selected: new Set(nodes.map((n) => n.id))
	};
}
/** 第 seq 次连续粘贴（自上次复制起计，0 起）的落点：origin+(seq+1)×步长——
* 首贴即偏移可见（不压原位叠放），连续粘贴逐次再偏一档。 */
function pastedAt(origin, seq) {
	const step = (seq + 1) * 20;
	return {
		x: origin.x + step,
		y: origin.y + step
	};
}
function isPayload(raw) {
	if (!isRecord(raw)) return false;
	const p = raw;
	if (p.version !== 1) return false;
	if (!isPoint(p.origin) || !Array.isArray(p.nodes) || !Array.isArray(p.edges)) return false;
	return p.nodes.every(isNode) && p.edges.every(isEdge);
}
/** 守卫序言单点：五处形状守卫共用的「非空普通对象」判定。 */
function isRecord(raw) {
	return typeof raw === "object" && raw !== null && !Array.isArray(raw);
}
function isPoint(raw) {
	if (!isRecord(raw)) return false;
	const p = raw;
	return Number.isFinite(p.x) && Number.isFinite(p.y);
}
function isNode(raw) {
	if (!isRecord(raw)) return false;
	const n = raw;
	if (typeof n.id !== "string" || n.id === "" || typeof n.typeId !== "string") return false;
	if (!isOffset(n)) return false;
	return "data" in n;
}
/** 位置/尺寸域：dx/dy 必为有限数；width/height 可选（在则须有限数）。 */
function isOffset(n) {
	return Number.isFinite(n.dx) && Number.isFinite(n.dy) && (n.width === void 0 || Number.isFinite(n.width)) && (n.height === void 0 || Number.isFinite(n.height));
}
function isEdge(raw) {
	if (!isRecord(raw)) return false;
	const e = raw;
	if (e.data !== void 0 && !isRecord(e.data)) return false;
	return isRef(e.from) && isRef(e.to);
}
function isRef(raw) {
	if (!isRecord(raw)) return false;
	const r = raw;
	return typeof r.nodeId === "string" && typeof r.portId === "string";
}
//#endregion
//#region src/kernel/duplicate.ts
/** 机内零偏移（Alt 拖拽起手：副本压原位上，随后由拖动位移带离）。 */
var ZERO_OFFSET = {
	x: 0,
	y: 0
};
/** 复制计算（纯函数）：三趟分别落节点/内部边/完整组；空来源同引用 no-op。 */
function duplicateSelection(graph, selected, options) {
	const sources = graph.nodes.filter((n) => selected.has(n.id) && !isReservedNode(n));
	if (sources.length === 0) return {
		graph,
		newIds: /* @__PURE__ */ new Set()
	};
	const ctx = {
		offset: options.offset ?? ZERO_OFFSET,
		alloc: options.alloc
	};
	const copied = copyNodes(graph, sources, ctx);
	return {
		graph: copyGroups(copyInternalEdges(copied.graph, graph.edges, copied.idMap, ctx), graph.groups, copied.idMap, ctx),
		newIds: copied.newIds
	};
}
/** 节点趟：新 id + 平移；data 引用原样搬运（与 clipboardFromSelection 同口径）。 */
function copyNodes(graph, sources, ctx) {
	let next = graph;
	const idMap = /* @__PURE__ */ new Map();
	const newIds = /* @__PURE__ */ new Set();
	for (const node of sources) {
		const copy = {
			...node,
			id: ctx.alloc.nodeId(next),
			x: node.x + ctx.offset.x,
			y: node.y + ctx.offset.y
		};
		idMap.set(node.id, copy.id);
		newIds.add(copy.id);
		next = addNode(next, copy);
	}
	return {
		graph: next,
		idMap,
		newIds
	};
}
/** 边趟：两端都被复制的边才复制（内部边）；外部边静默跳过（不炸）。 */
function copyInternalEdges(graph, edges, idMap, ctx) {
	let next = graph;
	for (const edge of edges) {
		const from = idMap.get(edge.from.nodeId);
		const to = idMap.get(edge.to.nodeId);
		if (from === void 0 || to === void 0) continue;
		const copy = {
			...edge,
			id: ctx.alloc.edgeId(next),
			from: {
				nodeId: from,
				portId: edge.from.portId
			},
			to: {
				nodeId: to,
				portId: edge.to.portId
			}
		};
		if (edge.reroutes !== void 0) copy.reroutes = offsetPoints(edge.reroutes, ctx.offset);
		next = addEdge(next, copy);
	}
	return next;
}
/** 组趟：成员全体被复制才复制（部分选中的组不复制）；组框与成员同 offset 平移，
* 折叠组的展开框同步平移（票 10——副本展开不歪），让位移位表属原组重排记录不随
* 副本走（键指向原节点，摘除）。 */
function copyGroups(graph, groups, idMap, ctx) {
	let next = graph;
	for (const group of groups) {
		if (group.memberIds.length === 0 || !group.memberIds.every((id) => idMap.has(id))) continue;
		const copy = {
			...group,
			id: ctx.alloc.groupId(next),
			memberIds: group.memberIds.map((id) => idMap.get(id)),
			x: group.x + ctx.offset.x,
			y: group.y + ctx.offset.y
		};
		delete copy.collapseShifts;
		const shifted = shiftExpandedBounds(copy, ctx.offset.x, ctx.offset.y);
		next = {
			...next,
			groups: [...next.groups, shifted]
		};
	}
	return next;
}
/** 边中继点随副本平移（绝对图坐标——不随动会挂在原节点附近）。 */
function offsetPoints(points, offset) {
	return points.map((p) => ({
		x: p.x + offset.x,
		y: p.y + offset.y
	}));
}
//#endregion
//#region src/kernel/group.ts
/** 成组/适配的组框外扩留白（图坐标 px）。 */
var GROUP_PADDING = 20;
/** 机内/门面新建组的 id 前缀（顺序号；与既有组 id 撞号则跳号——宿主自定 id 不受控）。 */
var GROUP_ID_PREFIX = "flg-";
function groupIdOf(seq) {
	return `${GROUP_ID_PREFIX}${seq}`;
}
/** 取下一个不撞号的组 id 顺序号（对活图查重——与 link.ts 边取号同形制）。 */
function nextGroupSeq(startSeq, graph) {
	let seq = startSeq;
	do
		seq += 1;
	while (groupById(graph, groupIdOf(seq)) !== void 0);
	return seq;
}
function groupById(graph, groupId) {
	return graph.groups.find((g) => g.id === groupId);
}
/** 成组：新组框=成员包围盒+padding，成员从旧组偷走（互斥成员籍）、旧组被偷光即散。
* 不存在的成员 id 忽略；有效成员为空返回同引用（no-op）；组 id 撞号 fail-loud。 */
function groupNodes(source, graph, groupId, memberIds) {
	if (groupById(graph, groupId) !== void 0) throw new Error(`组 id 重复：${groupId}（换组 id——组框由成员名单派生不复用 id）`);
	const wanted = new Set(memberIds);
	const members = graph.nodes.filter((n) => wanted.has(n.id));
	if (members.length === 0) return graph;
	const bounding = nodesBounding(source, members);
	const group = {
		id: groupId,
		memberIds: members.map((n) => n.id),
		...padRect(bounding)
	};
	const groups = [...withoutMembers(graph.groups, new Set(group.memberIds)), group];
	return {
		...graph,
		groups
	};
}
/** 解组：组记录消散，成员节点原样保留；未知组 id 返回同引用（no-op）。 */
function ungroup(graph, groupId) {
	if (groupById(graph, groupId) === void 0) return graph;
	return {
		...graph,
		groups: graph.groups.filter((g) => g.id !== groupId)
	};
}
/** 组框适配内容（FitGroupToContents）：重算回成员包围盒+padding；组框已贴合或
* 组不存在返回同引用（no-op——门面零快照）。折叠组不参与（票 10）：其几何是固定
* 卡片盒，重算会撑破折叠态——展开后再 fit 才有效。 */
function fitGroupToContents(source, graph, groupId) {
	const group = groupById(graph, groupId);
	if (group === void 0 || group.collapsed === true) return graph;
	const members = graph.nodes.filter((n) => group.memberIds.includes(n.id));
	if (members.length === 0) return graph;
	const fitted = padRect(nodesBounding(source, members));
	if (group.x === fitted.x && group.y === fitted.y && group.width === fitted.width && group.height === fitted.height) return graph;
	return {
		...graph,
		groups: graph.groups.map((g) => g.id === groupId ? {
			...g,
			...fitted
		} : g)
	};
}
/** 解组分岔判定（Ctrl+G toggle）：选中集非空且 ⊆ 某组成员集 → 该组（成员籍互斥
* 至多命中一组）；跨组/选中含未分组节点 → undefined（走成组路）。 */
function groupContainingAll(graph, selected) {
	if (selected.size === 0) return void 0;
	return graph.groups.find((g) => {
		const members = new Set(g.memberIds);
		for (const id of selected) if (!members.has(id)) return false;
		return true;
	});
}
/** Ctrl+G 的图效果（票 09，命令式编辑——门面只持快照/订阅）：选中集 ⊆ 某组=解组
* 该组；否则非空即成组（互斥偷员），新组 id 经 nextGroupId 取（惰性——解组路不烧号；
* 取号回调注入同 pasteClipboard 形制，门面计数器不入 kernel）。空选区 undefined（no-op）。 */
function toggleGroup(source, graph, nextGroupId, selected) {
	const existing = groupContainingAll(graph, selected);
	if (existing !== void 0) return ungroup(graph, existing.id);
	if (selected.size === 0) return void 0;
	return groupNodes(source, graph, nextGroupId(graph), selected);
}
/** FitGroupToContents 的选集版图效果：对选中集涉及的组（任一成员被选中）逐一适配；
* 返回适配后图与实际适配组数（全贴合/无涉及=零改，graph 同引用——门面零快照）。 */
function fitSelectedGroupsToContents(source, graph, selected) {
	let next = graph;
	let changed = 0;
	for (const group of graph.groups) {
		if (!group.memberIds.some((id) => selected.has(id))) continue;
		const fitted = fitGroupToContents(source, next, group.id);
		if (fitted !== next) {
			changed += 1;
			next = fitted;
		}
	}
	return {
		graph: next,
		changed
	};
}
function padRect(rect) {
	return {
		x: rect.x - 20,
		y: rect.y - 20,
		width: rect.width + 40,
		height: rect.height + 40
	};
}
//#endregion
//#region src/kernel/group-reflow.ts
/** 同排/同列容差（图坐标 px；票 11 spec §4.3——reference ROW_TOLERANCE 同值）。 */
var GROUP_REFLOW_TOLERANCE = 28;
/** 位置相等判定容差（浮点加减的量化误差——实际位置不量化）。 */
var POSITION_EPSILON = 1e-6;
/** 折叠/展开 toggle 的图效果：未知组同引用 no-op；已折叠走展开反解。`options` 的
* 锁单/尺寸源只影响折叠候选与碰撞，展开只读锚点（组框尺寸差即可反解）。 */
function collapseGroupLayout(graph, groupId, options) {
	const group = graph.groups.find((g) => g.id === groupId);
	if (group === void 0) return {
		graph,
		movedIds: []
	};
	return group.collapsed === true ? restoreGroupLayout(graph, group) : reflowGroupCollapse(graph, group, options);
}
/** 折叠相位：候选识别 → 碰撞清轴 → 位移与锚点 → 压卡片盒（节点/成员/边结构共享）。 */
function reflowGroupCollapse(graph, group, options) {
	const tolerance = options.tolerance ?? 28;
	const deltaX = 220 - group.width;
	const deltaY = 64 - group.height;
	const peers = graph.nodes.filter((node) => !group.memberIds.includes(node.id));
	const rowPeers = deltaX === 0 ? [] : peers.filter((node) => isSameRow(node, group, tolerance));
	const colPeers = deltaY === 0 ? [] : peers.filter((node) => isSameColumn(node, group, tolerance));
	const plan = {
		movingX: new Set(movingAxisIds(rowPeers, "x", options.locks)),
		movingY: new Set(movingAxisIds(colPeers, "y", options.locks)),
		deltaX,
		deltaY
	};
	resolveCollisions(graph.nodes, {
		...plan,
		source: options.source
	});
	const shifted = shiftNodes(graph.nodes, plan);
	return {
		graph: withAnchors(collapseGroup({
			...graph,
			nodes: shifted.nodes
		}, group.id), group.id, shifted.anchors),
		movedIds: shifted.movedIds
	};
}
/** 同排后继：展开框右缘之外且顶层 y 与组框 y 差 ≤ 容差（票 11 行带）。 */
function isSameRow(node, group, tolerance) {
	return node.x >= group.x + group.width && Math.abs(node.y - group.y) <= tolerance;
}
/** 同列后继：展开框下缘之外且顶层 x 与组框 x 差 ≤ 容差（票 11 列带）。 */
function isSameColumn(node, group, tolerance) {
	return node.y >= group.y + group.height && Math.abs(node.x - group.x) <= tolerance;
}
/** 锁定屏障同轴取最小坐标：只有屏障之前的后继移动（锁定节点本身恒不入选）。
* 锁定节点是「空间不足不强推」的锚点，屏障之后的同排段整体保留。 */
function movingAxisIds(peers, axis, locks) {
	let barrier = Infinity;
	for (const node of peers) if (isNodeLocked(locks, node)) barrier = Math.min(barrier, node[axis]);
	return peers.filter((node) => !isNodeLocked(locks, node) && node[axis] < barrier).map((node) => node.id);
}
/** 迭代清轴：任一被移动节点与其它节点制造新重叠（原已重叠不算）即整轴放弃；清掉一轴
* 后按剩余轴重投影再查，直至稳定（两轴可能都放弃——折叠态仍成立）。 */
function resolveCollisions(nodes, ctx) {
	let changed = true;
	while (changed) {
		changed = false;
		for (const node of nodes) {
			if (!ctx.movingX.has(node.id) && !ctx.movingY.has(node.id)) continue;
			if (!createsOverlap(node, nodes, ctx)) continue;
			if (ctx.movingX.has(node.id)) {
				ctx.movingX.clear();
				changed = true;
			}
			if (ctx.movingY.has(node.id)) {
				ctx.movingY.clear();
				changed = true;
			}
		}
	}
}
/** 单节点新重叠判定：自身起点矩形与另一节点起点矩形原不重叠，但目标矩形相交。 */
function createsOverlap(node, nodes, ctx) {
	const before = nodeRect(ctx.source, node);
	const after = shiftedRect(node, ctx);
	for (const other of nodes) {
		if (other.id === node.id) continue;
		if (overlaps(before, nodeRect(ctx.source, other))) continue;
		if (overlaps(after, shiftedRect(other, ctx))) return true;
	}
	return false;
}
/** 目标矩形：按当前轴集合投影（另一轴可能已清——迭代重投影单点）。 */
function shiftedRect(node, ctx) {
	const rect = nodeRect(ctx.source, node);
	return {
		...rect,
		x: rect.x + (ctx.movingX.has(node.id) ? ctx.deltaX : 0),
		y: rect.y + (ctx.movingY.has(node.id) ? ctx.deltaY : 0)
	};
}
/** 矩形相交（票 13 复核 P1：几何单点=geometry.rectsIntersect 的 Bounds 闭区间
* 口径——贴边也算相交，让位判定更保守，不给邻居留零间隙贴边）。 */
function overlaps(a, b) {
	return rectsIntersect(rectToBounds(a), rectToBounds(b));
}
/** 位移落图：逐节点写目标坐标并记录折叠前锚点（图节点顺序= movedIds 顺序）。 */
function shiftNodes(nodes, plan) {
	const anchors = {};
	const movedIds = [];
	return {
		nodes: nodes.map((node) => {
			const dx = plan.movingX.has(node.id) ? plan.deltaX : 0;
			const dy = plan.movingY.has(node.id) ? plan.deltaY : 0;
			if (dx === 0 && dy === 0) return node;
			anchors[node.id] = {
				x: node.x,
				y: node.y
			};
			movedIds.push(node.id);
			return {
				...node,
				x: node.x + dx,
				y: node.y + dy
			};
		}),
		anchors,
		movedIds
	};
}
/** 让位锚点落住布局半边（空表不落键——噪声规避同票 26/10）；组外字段全共享。 */
function withAnchors(graph, groupId, anchors) {
	if (Object.keys(anchors).length === 0) return graph;
	return {
		...graph,
		groups: graph.groups.map((g) => g.id === groupId ? {
			...g,
			collapseShifts: anchors
		} : g)
	};
}
/** 展开相位：先复原组框（expandGroup 摘三字段），再用原始两相位尺寸差反解各节点。
* 组框损坏/缺 bounds 时 expandGroup 保留当前盒 ⇒ 位移差为 0 ⇒ 不还原任何节点。 */
function restoreGroupLayout(graph, group) {
	const anchors = group.collapseShifts ?? {};
	const expanded = expandGroup(graph, group.id);
	const restored = expanded.groups.find((g) => g.id === group.id);
	const deltaX = 220 - (restored?.width ?? 220);
	const deltaY = 64 - (restored?.height ?? 64);
	const moves = restoredNodes(expanded.nodes, anchors, deltaX, deltaY);
	if (moves.ids.length === 0) return {
		graph: expanded,
		movedIds: []
	};
	return {
		graph: {
			...expanded,
			nodes: moves.nodes
		},
		movedIds: moves.ids
	};
}
/** 逐节点反解：仍在折叠后位置（锚点 + 单轴/双轴位移组合）才回锚点；否则保留新位置
* （用户折叠后手动移动）。movedIds 按图节点顺序。 */
function restoredNodes(nodes, anchors, deltaX, deltaY) {
	const ids = [];
	return {
		nodes: nodes.map((node) => {
			const origin = anchors[node.id];
			if (origin === void 0 || !atCollapsedPhase(node, origin, deltaX, deltaY)) return node;
			ids.push(node.id);
			return {
				...node,
				x: origin.x,
				y: origin.y
			};
		}),
		ids
	};
}
/** 折叠后位置判定：原点 + x 轴 / y 轴 / 双轴位移任一组合相等即视为未手动移动。
* 组合检查也覆盖「某轴被碰撞放弃」的稀疏记录（只有实际轴组合会命中）。 */
function atCollapsedPhase(node, origin, deltaX, deltaY) {
	const xOnly = deltaX !== 0 && samePosition(node, origin.x + deltaX, origin.y);
	const yOnly = deltaY !== 0 && samePosition(node, origin.x, origin.y + deltaY);
	const both = deltaX !== 0 && deltaY !== 0 && samePosition(node, origin.x + deltaX, origin.y + deltaY);
	return xOnly || yOnly || both;
}
/** 位置相等（容差量化——实际坐标不量化）。 */
function samePosition(node, x, y) {
	return Math.abs(node.x - x) <= POSITION_EPSILON && Math.abs(node.y - y) <= POSITION_EPSILON;
}
//#endregion
//#region src/kernel/group-resize.ts
/** 组框缩放结算（票 12）：request.bounds 为图坐标新框；返回新图或同引用 no-op。 */
function resizeGroupToBounds(source, graph, request) {
	const group = groupById(graph, request.groupId);
	if (group === void 0 || group.collapsed === true) return graph;
	const rect = normalizedRect(request.bounds);
	if (rect === void 0) return graph;
	const memberIds = settledMembers(source, graph, {
		group,
		rect,
		locks: request.locks
	});
	if (sameRect(group, rect) && sameIds(group.memberIds, memberIds)) return graph;
	return {
		...graph,
		groups: graph.groups.map((g) => g.id === request.groupId ? {
			...g,
			...rect,
			memberIds
		} : g)
	};
}
/** bounds→正矩形（反向输入规范化；非有限数=undefined 拒收）。 */
function normalizedRect(bounds) {
	if (![
		bounds.minX,
		bounds.minY,
		bounds.maxX,
		bounds.maxY
	].every(Number.isFinite)) return void 0;
	return boundsToRect({
		minX: Math.min(bounds.minX, bounds.maxX),
		minY: Math.min(bounds.minY, bounds.maxY),
		maxX: Math.max(bounds.minX, bounds.maxX),
		maxY: Math.max(bounds.minY, bounds.maxY)
	});
}
/** 结算后的成员籍：旧成员保序（框内或锁定），新加入者按图序追加。
* 旧成员缺节点（坏档）原样保留——缩放不负责修剪悬空 id。 */
function settledMembers(source, graph, request) {
	const { group, rect, locks } = request;
	const old = new Set(group.memberIds);
	const byId = new Map(graph.nodes.map((n) => [n.id, n]));
	const kept = group.memberIds.filter((id) => {
		const node = byId.get(id);
		if (node === void 0) return true;
		return isNodeLocked(locks, node) || centerInside(source, node, rect);
	});
	const claimed = claimedIds(graph, group.id);
	const joined = [];
	for (const node of graph.nodes) {
		if (old.has(node.id) || claimed.has(node.id)) continue;
		if (isNodeLocked(locks, node) || !centerInside(source, node, rect)) continue;
		joined.push(node.id);
	}
	return [...kept, ...joined];
}
/** 其它组的成员 id 集（成员籍互斥：这些节点即使中心在框内也不被抢占）。 */
function claimedIds(graph, ownGroupId) {
	const ids = /* @__PURE__ */ new Set();
	for (const group of graph.groups) {
		if (group.id === ownGroupId) continue;
		for (const id of group.memberIds) ids.add(id);
	}
	return ids;
}
/** 节点中心是否落在框内（四边闭区间——票 12：边界算内）。 */
function centerInside(source, node, rect) {
	const box = nodeRect(source, node);
	const cx = box.x + box.width / 2;
	const cy = box.y + box.height / 2;
	return cx >= rect.x && cx <= rect.x + rect.width && cy >= rect.y && cy <= rect.y + rect.height;
}
/** 框几何同值判定（四字段全等）。 */
function sameRect(group, rect) {
	return group.x === rect.x && group.y === rect.y && group.width === rect.width && group.height === rect.height;
}
/** 成员籍同序判定（结算构造保序：同集合即同数组）。 */
function sameIds(before, after) {
	return before.length === after.length && before.every((id, index) => id === after[index]);
}
//#endregion
//#region src/kernel/subgraph.ts
/** 机内/门面新建子图的 id 前缀（顺序号；与既有记录/节点 id 撞号则跳号）。 */
var SUBGRAPH_ID_PREFIX = "fls-";
/** 转换时代理列与成员包围盒的横向间距（入列在左/出列在右——数据流向对齐）。 */
var PROXY_GAP = 80;
function subgraphIdOf(seq) {
	return `${SUBGRAPH_ID_PREFIX}${seq}`;
}
/** 新建子图默认名（面包屑/占位显示；改名归票 15 标题编辑）。 */
function subgraphDefaultName(seq) {
	return `子图 ${seq}`;
}
function subgraphById(root, id) {
	return root.subgraphs.find((s) => s.id === id);
}
/** 容器视图（门面镜头读）：path=自根的子图 id 链。视图的 nodes/edges/groups=该容器
* 三集、subgraphs 键=根记录集共享参照（占位名/面包屑/端口合成消费——记录无此键，
* 取视图时补）。根路径返回根态原引用。失活段 fail-loud（信任钳制方——clampNavPath
* 单点守，门面在 undo/restore 后必经）。 */
function containerViewAt(root, path) {
	let container = root;
	for (const id of path) {
		const sub = subgraphById(root, id);
		if (sub === void 0 || !container.nodes.some((n) => n.id === id)) throw new Error(`导航路径失活：${id}（经 getNavPath() 重取活路径——undo/外部变更后旧路径失活）`);
		container = {
			...sub,
			subgraphs: root.subgraphs
		};
	}
	return container;
}
/** 容器写回（门面镜头写）：替换 path 末段所指记录（扁平收纳——直达，中间段仅为
* 祖先链、合法性已由 clampNavPath 守）或根容器的三集（视图的 subgraphs 键忽略——
* 记录集经 root.subgraphs 专路改）。纯函数——root 不被改动。 */
function withContainer(root, path, container) {
	if (path.length === 0) return {
		...root,
		nodes: container.nodes,
		edges: container.edges,
		groups: container.groups
	};
	const target = path[path.length - 1];
	return {
		...root,
		subgraphs: root.subgraphs.map((s) => s.id === target ? {
			...s,
			nodes: container.nodes,
			edges: container.edges,
			groups: container.groups
		} : s)
	};
}
/** 导航路径钳制：逐段验活（记录存在且占位在容器内），截断到最长可存活前缀。 */
function clampNavPath(root, path) {
	let container = root;
	const alive = [];
	for (const id of path) {
		const sub = subgraphById(root, id);
		if (sub === void 0 || !container.nodes.some((n) => n.id === id)) break;
		alive.push(id);
		container = sub;
	}
	return alive;
}
function boundaryBins(edges, side, ids, bbox) {
	const seen = /* @__PURE__ */ new Set();
	const bins = [];
	for (const edge of edges) {
		const key = edge.from;
		const dedupe = `${key.nodeId}\u0000${key.portId}`;
		if (seen.has(dedupe)) continue;
		seen.add(dedupe);
		const portId = `${side}-${bins.length}`;
		const x = side === "in" ? bbox.x - PROXY_GAP - 160 : bbox.x + bbox.width + PROXY_GAP;
		const proxy = {
			id: ids.node(),
			typeId: side === "in" ? SUBGRAPH_INPUT_TYPE_ID : SUBGRAPH_OUTPUT_TYPE_ID,
			x,
			y: bbox.y + bins.length * 72,
			data: { portId }
		};
		bins.push({
			key,
			portId,
			proxy
		});
	}
	return bins;
}
function weaveBoundary(req) {
	const { edges, innerIds, ids, bbox, holderId } = req;
	const entering = edges.filter((e) => !innerIds.has(e.from.nodeId) && innerIds.has(e.to.nodeId));
	const exiting = edges.filter((e) => innerIds.has(e.from.nodeId) && !innerIds.has(e.to.nodeId));
	const inputs = boundaryBins(entering, "in", ids, bbox);
	const outputs = boundaryBins(exiting, "out", ids, bbox);
	return {
		inputs: binsToPorts(inputs),
		outputs: binsToPorts(outputs),
		proxies: [...inputs.map((b) => b.proxy), ...outputs.map((b) => b.proxy)],
		parentEdges: [...inputs.map(({ key, portId }) => parentEnteringEdge(ids, key, holderId, portId)), ...exiting.map((edge) => parentExitingEdge(ids, edge, outputs, holderId))],
		innerEdges: [...entering.map((edge) => innerEnteringEdge(ids, edge, inputs)), ...outputs.map(({ key, portId, proxy }) => ({
			id: ids.edge(),
			from: key,
			to: {
				nodeId: proxy.id,
				portId
			}
		}))]
	};
}
function binsToPorts(bins) {
	return bins.map(({ portId, proxy }) => ({
		portId,
		proxyNodeId: proxy.id
	}));
}
/** 归并键→分箱项（分箱单源查——重挂展开用；未命中=调用方键必在箱内）。 */
function binOf(bins, key) {
	return bins.find((b) => b.key.nodeId === key.nodeId && b.key.portId === key.portId);
}
function parentEnteringEdge(ids, key, holderId, portId) {
	return {
		id: ids.edge(),
		from: key,
		to: {
			nodeId: holderId,
			portId
		}
	};
}
function parentExitingEdge(ids, edge, outputs, holderId) {
	return {
		id: ids.edge(),
		from: {
			nodeId: holderId,
			portId: binOf(outputs, edge.from).portId
		},
		to: edge.to
	};
}
function innerEnteringEdge(ids, edge, inputs) {
	const bin = binOf(inputs, edge.from);
	return {
		id: ids.edge(),
		from: {
			nodeId: bin.proxy.id,
			portId: bin.portId
		},
		to: edge.to
	};
}
function conversionPartition(source, container, selected) {
	const members = container.nodes.filter((n) => selected.has(n.id) && !isReservedNode(n));
	if (members.length === 0) return void 0;
	const innerIds = new Set(members.map((n) => n.id));
	const innerGroups = container.groups.filter((g) => g.memberIds.every((id) => innerIds.has(id)));
	const parentGroups = withoutMembers(container.groups.filter((g) => !innerGroups.includes(g)), innerIds);
	return {
		members,
		innerIds,
		bbox: nodesBounding(source, members),
		innerGroups,
		parentGroups
	};
}
/** 选中集→子图（Ctrl+Shift+E 的图效果，票 10）：成员+内边迁入记录（id 原样）、
* 边界边按外侧口（入）/内侧口（出）去重合并拆为两条容器局部边（重挂边全部取新号
* ——原边界边 id 消亡；快照整体回退使 id churn 无外部影响）、组员 ⊆ 选中集的组
* 随迁入子图（跨选中集的组留父容器并修剪成员——票 09 转换路对账裁定：合并入口
* 不设，组随选中集走）、占位落成员包围盒左上（高度随口数生长）。有效成员为空
* 返回 undefined（no-op——门面零快照）；取号惰性（拒绝路不烧号，票 09 组同款）。 */
function convertSelectionToSubgraph(source, container, selected, ids) {
	const part = conversionPartition(source, container, selected);
	if (part === void 0) return void 0;
	const { id: holderId, name } = ids.subgraph();
	const { members, innerIds, bbox, innerGroups, parentGroups } = part;
	const weave = weaveBoundary({
		edges: container.edges,
		innerIds,
		ids,
		bbox,
		holderId
	});
	const holder = holderNode(bbox, holderId, Math.max(weave.inputs.length, weave.outputs.length));
	return {
		container: {
			...container,
			nodes: [...container.nodes.filter((n) => !innerIds.has(n.id)), holder],
			edges: [...container.edges.filter((e) => !innerIds.has(e.from.nodeId) && !innerIds.has(e.to.nodeId)), ...weave.parentEdges],
			groups: parentGroups
		},
		subgraph: {
			id: holderId,
			name,
			inputs: weave.inputs,
			outputs: weave.outputs,
			nodes: [...members, ...weave.proxies],
			edges: [...container.edges.filter((e) => innerIds.has(e.from.nodeId) && innerIds.has(e.to.nodeId)), ...weave.innerEdges],
			groups: innerGroups
		}
	};
}
/** 占位节点：落成员包围盒左上，高度随口数生长（口行高至少 SUBGRAPH_PORT_ROW）。 */
function holderNode(bbox, holderId, maxPorts) {
	return {
		id: holderId,
		typeId: SUBGRAPH_TYPE_ID,
		x: bbox.x,
		y: bbox.y,
		width: 160,
		height: Math.max(48, (maxPorts + 1) * 24),
		data: {}
	};
}
//#endregion
//#region src/kernel/viewport-memory.ts
/** LRU 容量缺省（容纳根+常见导航深度的容器镜头）。 */
var VIEWPORT_MEMORY_CAPACITY = 8;
function createViewportMemory(capacity = 8) {
	const cache = /* @__PURE__ */ new Map();
	const touch = (key, viewport) => {
		cache.delete(key);
		cache.set(key, viewport);
		if (cache.size > capacity) {
			const coldest = cache.keys().next().value;
			if (coldest !== void 0) cache.delete(coldest);
		}
	};
	return {
		remember: touch,
		recall(key) {
			const hit = cache.get(key);
			if (hit === void 0) return void 0;
			touch(key, hit);
			return hit;
		}
	};
}
//#endregion
//#region src/kernel/gap-layout.ts
/** 轴序（分布/手柄共用）：按轴位置稳定升序——平局保图序（排序稳定性契约）。 */
function orderedAxisNodes(nodes, axis) {
	const vertical = axis === "vertical";
	return [...nodes].sort((a, b) => vertical ? a.y - b.y : a.x - b.x);
}
/** 主轴尺寸（横向吃宽、纵向吃高——派生尺寸单源 nodeSize）。 */
function axisExtent(source, node, axis) {
	const size = nodeSize(source, node);
	return axis === "vertical" ? size.height : size.width;
}
/** 相邻两节点沿轴的边到边间隙（有符号：重叠为负——分布命令的等间隙反算与手柄
* 的间隙读数共用同一读数）。 */
function gapBetween(source, before, after, axis) {
	if (axis === "vertical") return after.y - (before.y + axisExtent(source, before, axis));
	return after.x - (before.x + axisExtent(source, before, axis));
}
/** 链式落位（分布/间距手柄单源）：轴序首节点轴位不动，其后每位=前位+前尺寸+gap；
* 非主轴原样。返回节点 id→目标绝对坐标（含首节点——调用方按需过滤实动）；
* 不足两节点无链可落=空表（no-op 面与单节点分布一致）。 */
function gapChain(source, ordered, axis, gap) {
	const targets = /* @__PURE__ */ new Map();
	if (ordered.length < 2) return targets;
	const vertical = axis === "vertical";
	let cursor = vertical ? ordered[0].y : ordered[0].x;
	for (const node of ordered) {
		targets.set(node.id, vertical ? {
			x: node.x,
			y: cursor
		} : {
			x: cursor,
			y: node.y
		});
		cursor += axisExtent(source, node, axis) + gap;
	}
	return targets;
}
/** 固定间隙分布（票 07 内核纯函数）：乱序节点按轴序链式落位（首节点轴位锚定），
* 相邻边到边间隙=给定 gap——与 distributeNodes 同一份几何（后者 gap=首末反算）。
* 返回目标坐标表；空集/单节点空表。 */
function distributeWithGap(source, nodes, axis, gap) {
	return gapChain(source, orderedAxisNodes(nodes, axis), axis, gap);
}
/** 拖动一段间隙（票 07 手势几何）：ordered 为轴序节点；第 segment 段（n_segment
* 与 n_segment+1 之间）目标 gap，前缀（含 n_segment）不动，后缀（n_segment+1 起）
* 整体平移 delta——后续各段间隙保持原样（「按顺序推移」而非重新均分）。返回目标
* 坐标表；越界段/delta=0=空表（门面据此零写零快照）。 */
function dragGapSegment(source, ordered, axis, options) {
	const index = options.segment;
	const before = ordered[index];
	const after = ordered[index + 1];
	if (before === void 0 || after === void 0) return /* @__PURE__ */ new Map();
	const delta = options.gap - gapBetween(source, before, after, axis);
	if (delta === 0) return /* @__PURE__ */ new Map();
	const vertical = axis === "vertical";
	const targets = /* @__PURE__ */ new Map();
	for (let i = index + 1; i < ordered.length; i++) {
		const node = ordered[i];
		targets.set(node.id, vertical ? {
			x: node.x,
			y: node.y + delta
		} : {
			x: node.x + delta,
			y: node.y
		});
	}
	return targets;
}
//#endregion
//#region src/kernel/layout.ts
/** 间隙常量随轴走（方向对调的轴义）：GAP_X=横向相邻间隙、GAP_Y=纵向相邻间隙
* （图坐标 px）。tb：层步进（纵向）吃 GAP_Y、层内打包（横向）吃 GAP_X；lr 对调。 */
var AUTO_LAYOUT_GAP_X = 60;
var AUTO_LAYOUT_GAP_Y = 80;
/** 六轴目标坐标计算表（轴向单实现数据面——水平三轴回 x、垂直三轴回 y，缺轴键
* 表示该轴原样）。 */
var ALIGN_TARGET = {
	left: (b) => ({ x: b.x }),
	right: (b, s) => ({ x: b.x + b.width - s.width }),
	"center-x": (b, s) => ({ x: b.x + (b.width - s.width) / 2 }),
	top: (b) => ({ y: b.y }),
	bottom: (b, s) => ({ y: b.y + b.height - s.height }),
	"center-y": (b, s) => ({ y: b.y + (b.height - s.height) / 2 })
};
/** 对齐：选中集按包围盒的对应边/中线对齐；无位移返回同引用。 */
function alignNodes(source, graph, ids, axis) {
	const members = graph.nodes.filter((n) => ids.has(n.id));
	if (members.length < 2) return graph;
	const bounds = nodesBounding(source, members);
	const target = ALIGN_TARGET[axis];
	const targets = /* @__PURE__ */ new Map();
	for (const node of members) {
		const { x = node.x, y = node.y } = target(bounds, nodeSize(source, node));
		if (x !== node.x || y !== node.y) targets.set(node.id, {
			x,
			y
		});
	}
	return applyMoves(source, graph, targets);
}
/** 分布：按当前边排序，首末不动，中间重排使相邻节点边到边间隙相等。几何与
* 间距手柄同源（票 07）：gap 反算后走 gapChain（单一份「尺寸+gap」链式落位）。 */
function distributeNodes(source, graph, ids, axis) {
	const members = graph.nodes.filter((n) => ids.has(n.id));
	if (members.length < 3) return graph;
	const vertical = axis === "vertical";
	const sorted = orderedAxisNodes(members, axis);
	const sizes = sorted.map((n) => axisExtent(source, n, axis));
	const lead = vertical ? sorted[0].y : sorted[0].x;
	const last = sorted[sorted.length - 1];
	const chain = gapChain(source, sorted, axis, ((vertical ? last.y : last.x) - lead - sizes.slice(0, -1).reduce((sum, s) => sum + s, 0)) / (sorted.length - 1));
	const targets = /* @__PURE__ */ new Map();
	for (const node of sorted) {
		const point = chain.get(node.id);
		if (point !== void 0 && (point.x !== node.x || point.y !== node.y)) targets.set(node.id, point);
	}
	return applyMoves(source, graph, targets);
}
/** 自动排布：scope 缺省=图内全部节点（整图），给集=选区排布（跨界边不参与——
* 域外端点不抬升域内层）；有效节点不足两枚返回同引用。方向缺省 L→R（票 23），
* {direction:'tb'} 显式回票 13 原纵向语义。落位外另清所涉边中继点（见头注）。 */
function autoLayoutNodes(source, graph, scope, options) {
	const nodes = scope === void 0 ? graph.nodes : graph.nodes.filter((n) => scope.has(n.id));
	if (nodes.length < 2) return graph;
	const ids = new Set(nodes.map((n) => n.id));
	const involved = graph.edges.filter((e) => ids.has(e.from.nodeId) && ids.has(e.to.nodeId));
	return clearReroutes(applyMoves(source, graph, rowTargets(source, nodes, layeredRows(nodes, involved), options?.direction ?? "lr")), new Set(involved));
}
/** 既有节点局部重码一列（票 16）：名单序即列序（绝不按图数组序）；首节点落
* (left ?? 首.x, top ?? 首.y)，其后 x 全员同点、y_i = y_{i-1} + 前驱实际高 +
* AUTO_LAYOUT_GAP_Y（与 below/autoLayout 同一份间隙与尺寸派生）。走 applyMoves
* （组框重适配随动）、不清 reroute（不同于 autoLayout 的分层清点）。死 id 跳过、
* 重复 id 去重保首见（external aliveMembers 同口径）；全在目标位=同引用 no-op，
* 空名单（含 options）=同引用。 */
function stackNodes(source, graph, ids, options) {
	const members = aliveInOrder(graph, ids);
	if (members.length === 0) return graph;
	const first = members[0];
	const x = options?.left ?? first.x;
	let y = options?.top ?? first.y;
	const targets = /* @__PURE__ */ new Map();
	for (const node of members) {
		if (x !== node.x || y !== node.y) targets.set(node.id, {
			x,
			y
		});
		y += nodeSize(source, node).height + 80;
	}
	return applyMoves(source, graph, targets);
}
/** 名单→活节点（死 id 跳过、重复去重保首见——aliveMembers 同口径）。 */
function aliveInOrder(graph, ids) {
	const seen = /* @__PURE__ */ new Set();
	const out = [];
	for (const id of ids) {
		if (seen.has(id)) continue;
		seen.add(id);
		const node = nodeById(graph, id);
		if (node !== void 0) out.push(node);
	}
	return out;
}
/** 所涉边（两端点皆在排布域内——autoLayoutNodes 单点已滤，边身份集传入免二次
* 谓词）中继点清空（票 23 owner 裁定）：排布后边随新分层直接走新路径，排版后再
* 手动插点照旧。清空=语义边投影形落回（reroute.ts 末点摘除单源共用）；无点可清
* =同引用（与位移 no-op 缩面合流，门面恰一张快照）。 */
function clearReroutes(graph, involved) {
	let changed = false;
	const edges = graph.edges.map((edge) => {
		if (!involved.has(edge) || edge.reroutes === void 0) return edge;
		changed = true;
		return semanticEdge(edge);
	});
	return changed ? {
		...graph,
		edges
	} : graph;
}
/** 批量落位收口（三命令共用）：绝对落位+涉及组重适配；targets 只收实动节点
* （三调用方同判 x/y 已变），空集=同引用 no-op。 */
function applyMoves(source, graph, targets) {
	if (targets.size === 0) return graph;
	return fitSelectedGroupsToContents(source, moveNodesTo(graph, targets), new Set(targets.keys())).graph;
}
/** 分层+层内定序：DFS 破环 → 最长路径分层 → 重心两轮扫描；返回层列表（层内为
* 节点索引序，初始序=节点数组序）。 */
function layeredRows(nodes, edges) {
	const indexOf = new Map(nodes.map((n, i) => [n.id, i]));
	const flow = edges.map((edge) => ({
		from: indexOf.get(edge.from.nodeId),
		to: indexOf.get(edge.to.nodeId)
	}));
	const out = nodes.map(() => []);
	const into = nodes.map(() => []);
	flow.forEach((f, i) => {
		out[f.from].push(i);
		into[f.to].push(i);
	});
	const back = findBackEdges(out, flow);
	const rows = [];
	layerDepths(flow, out, into, back).forEach((layer, v) => {
		(rows[layer] ??= []).push(v);
	});
	const sources = neighborsOf(nodes.length, flow, "in");
	const sinks = neighborsOf(nodes.length, flow, "out");
	for (let round = 0; round < 2; round++) {
		sweepRows(rows, sources, "down");
		sweepRows(rows, sinks, "up");
	}
	return rows;
}
/** DFS 破环（迭代实现——深图不烧调用栈）：途中命中灰点即回边；分层与定序剔除。
* 回边剔除后余边必无环（有向图 DFS 标准结论）——Kahn 分层因此可收敛。 */
function findBackEdges(out, flow) {
	const color = new Uint8Array(out.length);
	const back = /* @__PURE__ */ new Set();
	for (let start = 0; start < out.length; start++) {
		if (color[start] !== 0) continue;
		color[start] = 1;
		const stack = [[start, 0]];
		while (stack.length > 0) {
			const frame = stack[stack.length - 1];
			const frameOut = out[frame[0]];
			if (frame[1] < frameOut.length) {
				const fi = frameOut[frame[1]];
				frame[1] += 1;
				const next = flow[fi].to;
				if (color[next] === 1) back.add(fi);
				else if (color[next] === 0) {
					color[next] = 1;
					stack.push([next, 0]);
				}
			} else {
				color[frame[0]] = 2;
				stack.pop();
			}
		}
	}
	return back;
}
/** 最长路径分层（Kahn 迭代）：层(v)=非回边入边的 max(层(u)+1)，源层 0。 */
function layerDepths(flow, out, into, back) {
	const depths = new Array(into.length).fill(0);
	const pending = into.map((list) => list.filter((fi) => !back.has(fi)).length);
	const queue = pending.map((count, v) => count === 0 ? v : -1).filter((v) => v >= 0);
	for (let qi = 0; qi < queue.length; qi++) {
		const v = queue[qi];
		for (const fi of out[v]) {
			if (back.has(fi)) continue;
			const next = flow[fi].to;
			depths[next] = Math.max(depths[next], depths[v] + 1);
			pending[next] -= 1;
			if (pending[next] === 0) queue.push(next);
		}
	}
	return depths;
}
/** 节点级邻居表（去重保首见序——同节点对多边不重复计权）。 */
function neighborsOf(count, flow, kind) {
	const table = Array.from({ length: count }, () => []);
	for (const f of flow) {
		const owner = kind === "in" ? f.to : f.from;
		const other = kind === "in" ? f.from : f.to;
		if (!table[owner].includes(other)) table[owner].push(other);
	}
	return table;
}
/** 重心扫描一轮：down=自上而下按入邻居序均值排层、up=自下而上按出邻居；无邻居
* 者保原相对位（平局稳定——baryKey 落回原序号）。 */
function sweepRows(rows, neighbors, direction) {
	const layerIds = rows.map((_, l) => l);
	const seq = direction === "down" ? layerIds.slice(1) : layerIds.slice(0, -1).reverse();
	for (const l of seq) {
		const ref = rows[direction === "down" ? l - 1 : l + 1];
		const pos = new Map(ref.map((v, i) => [v, i]));
		rows[l] = rows[l].map((v, i) => ({
			v,
			i,
			key: baryKey(i, pos, neighbors[v])
		})).sort((a, b) => a.key - b.key || a.i - b.i).map((k) => k.v);
	}
}
/** 邻层邻居的序均值；无邻层邻居（孤点/跨层边）落回原序号。 */
function baryKey(i, pos, adjacent) {
	let sum = 0;
	let count = 0;
	for (const u of adjacent) {
		const p = pos.get(u);
		if (p !== void 0) {
			sum += p;
			count += 1;
		}
	}
	return count > 0 ? sum / count : i;
}
/** 层列坐标→目标集（方向缝）：主轴=层推进（步进=层内最大主尺寸+主间隙）、辅轴=
* 层内打包（辅间隙）+窄层居中；主/辅随方向映射 x/y（lr：主=x/辅=y，tb 对调——
* 间隙常量随轴走）。已在目标位的节点不进目标集（no-op 缩面）。 */
function rowTargets(source, nodes, rows, direction) {
	const bounds = nodesBounding(source, nodes);
	const lr = direction === "lr";
	const laid = rows.map((row) => packLayer(source, nodes, row, lr));
	let cursorMain = 0;
	let maxCross = 0;
	const mains = [];
	for (const layer of laid) {
		maxCross = Math.max(maxCross, layer.crossExtent);
		mains.push(cursorMain);
		cursorMain += layer.mainExtent + (lr ? 60 : 80);
	}
	const targets = /* @__PURE__ */ new Map();
	laid.forEach(({ slots, crossExtent }, l) => {
		const centering = (maxCross - crossExtent) / 2;
		for (const slot of slots) {
			const x = bounds.x + (lr ? mains[l] : slot.cross + centering);
			const y = bounds.y + (lr ? slot.cross + centering : mains[l]);
			if (x !== slot.node.x || y !== slot.node.y) targets.set(slot.node.id, {
				x,
				y
			});
		}
	});
	return targets;
}
/** 单层打包：辅轴从 0 依次排（间隙随辅轴），层主尺寸=层内最大主尺寸；尺寸经
* DefSource 派生（票 21 widget 长高/票 26 折叠高联动——层步进吃实际层尺寸）。 */
function packLayer(source, nodes, row, lr) {
	const gap = lr ? 80 : 60;
	let cross = 0;
	let mainExtent = 0;
	return {
		slots: row.map((v) => {
			const node = nodes[v];
			const size = nodeSize(source, node);
			const slot = {
				node,
				cross
			};
			cross += (lr ? size.height : size.width) + gap;
			mainExtent = Math.max(mainExtent, lr ? size.width : size.height);
			return slot;
		}),
		crossExtent: cross - gap,
		mainExtent
	};
}
//#endregion
//#region src/kernel/commands.ts
/** Tab 遍历条件名（票 02）：默认 Tab/Shift+Tab 两条绑定携带；宿主经
* setCondition 翻转即可——常量导出避免手写字符串。 */
var TAB_TRAVERSAL_CONDITION = "tabTraversal";
function createCommandTable(initialCommands = [], initialBindings = []) {
	const commands = /* @__PURE__ */ new Map();
	const byCombo = /* @__PURE__ */ new Map();
	/** 条件名→生效布尔（票 02）：空映射=全开；显式 false 才算关闭。 */
	const conditions = /* @__PURE__ */ new Map();
	for (const command of initialCommands) commands.set(command.id, command);
	for (const binding of initialBindings) byCombo.set(comboKey(binding), binding);
	return {
		register(command) {
			commands.set(command.id, command);
		},
		lookup(id) {
			return commands.get(id);
		},
		all() {
			return [...commands.values()].map((command) => ({ ...command }));
		},
		bind(binding) {
			byCombo.set(comboKey(binding), binding);
		},
		unbind(combo, scope) {
			byCombo.delete(comboKey({
				combo,
				scope
			}));
		},
		match(combo, scope) {
			return matchBinding(byCombo, conditions, combo, scope);
		},
		setCondition(name, enabled) {
			conditions.set(name, enabled);
		},
		isConditionEnabled(name) {
			return conditions.get(name) !== false;
		},
		bindings() {
			return [...byCombo.values()].map((binding) => ({
				...binding,
				combo: { ...binding.combo }
			}));
		}
	};
}
function comboKey({ combo, scope }) {
	return `${scope}|${combo.key}|${combo.ctrl}|${combo.alt}|${combo.shift}`;
}
/** 条件感知匹配（票 02）：命中组合键后，条件显式关闭的绑定视为未命中——绑定仍在
* 表里、可序列化；未声明的条件名恒开（含宿主自定义名）。 */
function matchBinding(byCombo, conditions, combo, scope) {
	const binding = byCombo.get(comboKey({
		combo,
		scope
	}));
	if (binding?.condition !== void 0 && conditions.get(binding.condition) === false) return;
	return binding;
}
/** 归一化键序列：内核事件域（key+规范修饰集）→组合键域（ctrl|meta 合并主修饰、
* 键名小写化——渲染层从 DOM 事件归一后经此单点入组合键域）。 */
function keyComboFrom(key, modifiers) {
	return {
		key: key.toLowerCase(),
		ctrl: modifiers.includes("ctrl") || modifiers.includes("meta"),
		alt: modifiers.includes("alt"),
		shift: modifiers.includes("shift")
	};
}
/** 默认键位表（v1）：M1 直连键位收编（票 05 剪贴板、票 04 Delete/Escape——后者语义
* 住交互机，命令是其绑定面别名）+命令式动作（undo/redo/fitView/autoLayout——宿主
* 键位自定义的公共面收口；L=自动排布票 23 入表，票 13「无默认键位」裁定随向转
* L→R 一并改）+M2 两键（票 09 分组/票 10 子图——两票接线记档归本票统一）+键盘
* 面十命令（票 50：Tab/方向/Enter/±——遍历/nudge/激活/缩放；Shift+方向=10px 档、
* '+'/'='/Shift+'+' 三形都指放大=US 布局 Shift+= 与非 US/小键盘直接+双覆盖）。 */
var DEFAULT_KEY_BINDINGS = [
	{
		combo: {
			key: "delete",
			ctrl: false,
			alt: false,
			shift: false
		},
		commandId: "fl:delete-selection",
		scope: "canvas"
	},
	{
		combo: {
			key: "escape",
			ctrl: false,
			alt: false,
			shift: false
		},
		commandId: "fl:cancel-gesture",
		scope: "canvas"
	},
	{
		combo: {
			key: "escape",
			ctrl: false,
			alt: false,
			shift: true
		},
		commandId: "fl:exit-canvas-backward",
		scope: "canvas"
	},
	{
		combo: {
			key: "c",
			ctrl: true,
			alt: false,
			shift: false
		},
		commandId: "fl:copy",
		scope: "canvas"
	},
	{
		combo: {
			key: "v",
			ctrl: true,
			alt: false,
			shift: false
		},
		commandId: "fl:paste",
		scope: "canvas"
	},
	{
		combo: {
			key: "d",
			ctrl: true,
			alt: false,
			shift: false
		},
		commandId: "fl:duplicate",
		scope: "canvas"
	},
	{
		combo: {
			key: "z",
			ctrl: true,
			alt: false,
			shift: false
		},
		commandId: "fl:undo",
		scope: "canvas"
	},
	{
		combo: {
			key: "z",
			ctrl: true,
			alt: false,
			shift: true
		},
		commandId: "fl:redo",
		scope: "canvas"
	},
	{
		combo: {
			key: "y",
			ctrl: true,
			alt: false,
			shift: false
		},
		commandId: "fl:redo",
		scope: "canvas"
	},
	{
		combo: {
			key: "f",
			ctrl: false,
			alt: false,
			shift: false
		},
		commandId: "fl:fit-view",
		scope: "canvas"
	},
	{
		combo: {
			key: "l",
			ctrl: false,
			alt: false,
			shift: false
		},
		commandId: "fl:auto-layout",
		scope: "canvas"
	},
	{
		combo: {
			key: "g",
			ctrl: true,
			alt: false,
			shift: false
		},
		commandId: "fl:group-toggle",
		scope: "canvas"
	},
	{
		combo: {
			key: "e",
			ctrl: true,
			alt: false,
			shift: true
		},
		commandId: "fl:convert-subgraph",
		scope: "canvas"
	},
	{
		combo: {
			key: "tab",
			ctrl: false,
			alt: false,
			shift: false
		},
		commandId: "fl:select-next",
		scope: "canvas",
		condition: TAB_TRAVERSAL_CONDITION
	},
	{
		combo: {
			key: "tab",
			ctrl: false,
			alt: false,
			shift: true
		},
		commandId: "fl:select-prev",
		scope: "canvas",
		condition: TAB_TRAVERSAL_CONDITION
	},
	{
		combo: {
			key: "arrowup",
			ctrl: false,
			alt: false,
			shift: false
		},
		commandId: "fl:nudge-up",
		scope: "canvas"
	},
	{
		combo: {
			key: "arrowdown",
			ctrl: false,
			alt: false,
			shift: false
		},
		commandId: "fl:nudge-down",
		scope: "canvas"
	},
	{
		combo: {
			key: "arrowleft",
			ctrl: false,
			alt: false,
			shift: false
		},
		commandId: "fl:nudge-left",
		scope: "canvas"
	},
	{
		combo: {
			key: "arrowright",
			ctrl: false,
			alt: false,
			shift: false
		},
		commandId: "fl:nudge-right",
		scope: "canvas"
	},
	{
		combo: {
			key: "arrowup",
			ctrl: false,
			alt: false,
			shift: true
		},
		commandId: "fl:nudge-up-large",
		scope: "canvas"
	},
	{
		combo: {
			key: "arrowdown",
			ctrl: false,
			alt: false,
			shift: true
		},
		commandId: "fl:nudge-down-large",
		scope: "canvas"
	},
	{
		combo: {
			key: "arrowleft",
			ctrl: false,
			alt: false,
			shift: true
		},
		commandId: "fl:nudge-left-large",
		scope: "canvas"
	},
	{
		combo: {
			key: "arrowright",
			ctrl: false,
			alt: false,
			shift: true
		},
		commandId: "fl:nudge-right-large",
		scope: "canvas"
	},
	{
		combo: {
			key: "enter",
			ctrl: false,
			alt: false,
			shift: false
		},
		commandId: "fl:activate-selection",
		scope: "canvas"
	},
	{
		combo: {
			key: "+",
			ctrl: false,
			alt: false,
			shift: false
		},
		commandId: "fl:zoom-in",
		scope: "canvas"
	},
	{
		combo: {
			key: "+",
			ctrl: false,
			alt: false,
			shift: true
		},
		commandId: "fl:zoom-in",
		scope: "canvas"
	},
	{
		combo: {
			key: "=",
			ctrl: false,
			alt: false,
			shift: false
		},
		commandId: "fl:zoom-in",
		scope: "canvas"
	},
	{
		combo: {
			key: "-",
			ctrl: false,
			alt: false,
			shift: false
		},
		commandId: "fl:zoom-out",
		scope: "canvas"
	}
];
/** 绑定存档的版本化文档形（独立键——裁定见模块头）。 */
var KEYBINDINGS_DOC_VERSION = 1;
function serializeKeyBindings(bindings) {
	const doc = {
		version: 1,
		bindings: bindings.map((b) => ({
			key: b.combo.key,
			ctrl: b.combo.ctrl,
			alt: b.combo.alt,
			shift: b.combo.shift,
			commandId: b.commandId,
			scope: b.scope,
			condition: b.condition
		}))
	};
	return JSON.stringify(doc);
}
/** 复原不设信：坏 JSON/非对象/未知版本/非数组 → undefined（宿主回退默认表）；
* 条目级坏形状丢弃（空 key/非串键/修饰位类型坏/缺命令 id/未知作用域），修饰位
* 缺省容忍为 false；键名小写化入规范域。 */
function parseKeyBindings(text) {
	let parsed;
	try {
		parsed = JSON.parse(text);
	} catch {
		return;
	}
	if (typeof parsed !== "object" || parsed === null) return void 0;
	const doc = parsed;
	if (doc.version !== 1 || !Array.isArray(doc.bindings)) return void 0;
	const out = [];
	for (const raw of doc.bindings) {
		const binding = reviveBinding(raw);
		if (binding !== void 0) out.push(binding);
	}
	return out;
}
function reviveBinding(raw) {
	if (typeof raw !== "object" || raw === null) return void 0;
	const entry = raw;
	if (!hasRequiredFields(entry)) return void 0;
	if (!hasValidOptionalFields(entry)) return void 0;
	if (!validFlags(entry)) return void 0;
	const binding = {
		combo: {
			key: entry.key.toLowerCase(),
			ctrl: flag(entry.ctrl),
			alt: flag(entry.alt),
			shift: flag(entry.shift)
		},
		commandId: entry.commandId,
		scope: "canvas"
	};
	if (entry.condition !== void 0) binding.condition = entry.condition;
	return binding;
}
/** 条目必填面（票 02 抽件守复杂度）：key/commandId 均为非空串。 */
function hasRequiredFields(entry) {
	return nonEmptyString(entry.key) && nonEmptyString(entry.commandId);
}
/** 条目可选面（票 02 抽件守复杂度）：scope 仅 'canvas'；condition 在场须非空串。 */
function hasValidOptionalFields(entry) {
	if (entry.scope !== void 0 && entry.scope !== "canvas") return false;
	return entry.condition === void 0 || nonEmptyString(entry.condition);
}
function nonEmptyString(value) {
	return typeof value === "string" && value !== "";
}
/** 修饰位三 Flag：缺省容忍（折 false），在场必须布尔——类型坏整条丢弃。 */
function validFlags(entry) {
	return [
		entry.ctrl,
		entry.alt,
		entry.shift
	].every((value) => value === void 0 || typeof value === "boolean");
}
function flag(value) {
	return typeof value === "boolean" ? value : false;
}
//#endregion
//#region src/kernel/context-menu.ts
/** 屏幕点→右键命中判别（纯函数；层叠序与各命中件同规则——数组后者在上）。 */
function resolveContextHit(viewport, world, screen) {
	const port = hitTestPort(viewport, portWorldOf(world), screen);
	if (port !== void 0) return {
		kind: "port",
		nodeId: port.nodeId,
		portId: port.portId,
		side: port.side
	};
	const node = hitTestNode(viewport, world, hittableNodes(world.graph), screen);
	if (node !== void 0) return {
		kind: "node",
		nodeId: node.id
	};
	const dot = hitTestReroutePoint(viewport, world, screen);
	if (dot !== void 0) return {
		kind: "reroute",
		edgeId: dot.edgeId,
		index: dot.index
	};
	const path = hitTestEdgePath(viewport, world, screen);
	if (path !== void 0) return {
		kind: "edge",
		edgeId: path.edgeId
	};
	const group = hitTestGroup(viewport, world.graph.groups, screen);
	if (group !== void 0) return {
		kind: "group",
		groupId: group.id
	};
	return { kind: "empty" };
}
/** LinkWorld→PortWorld 投影（端口合成查询面——hitTestPort 消费；reroute.ts
* 私有同形件的本地副本，两处无共享必要）。 */
function portWorldOf(world) {
	const nodes = hittableNodes(world.graph);
	return {
		registry: world.registry,
		nodes,
		subgraphs: world.subgraphs
	};
}
//#endregion
//#region src/kernel/external-guard.ts
var COLLECTION_KEYS = [
	"nodes",
	"edges",
	"groups"
];
/** 变更单全量守卫：未知栏/分栏形状/字段类型/同栏 id 重复/upsert∩remove 同 id。
* 错误可教性（票 58 立策）：每条消息三要素——病因+合法选项+恢复动词（报错文本=
* 写给 agent 的运行时文档——库不在 AI 训练语料内，猜错必撞上的就是这些字）。 */
function assertChangeSet(changes) {
	if (!isPlainObject(changes)) throw new Error("变更单形状坏：根须为对象（改递 { nodes?: { upsert, remove }, … } 分栏信封）");
	assertKnownColumns(changes);
	assertCollection(changes.nodes, "nodes", assertNodeChange);
	assertCollection(changes.edges, "edges", assertEdgeChange);
	assertCollection(changes.groups, "groups", assertGroupChange);
	assertNoColumnConflict(changes);
}
function assertKnownColumns(changes) {
	for (const key of Object.keys(changes)) if (!COLLECTION_KEYS.includes(key)) throw new Error(`变更单形状坏：未知栏「${key}」（栏名∈nodes/edges/groups；多余栏请剥离——机器面字段不入单）`);
}
/** 同栏 upsert∩remove 同 id=宿主矛盾（先删后加同一对象——拆两张单表达）。 */
function assertNoColumnConflict(changes) {
	for (const name of COLLECTION_KEYS) {
		const column = changes[name];
		const removed = new Set(column?.remove ?? []);
		for (const entry of column?.upsert ?? []) if (removed.has(entry.id)) throw new Error(`变更单形状坏：${name} 栏 id「${entry.id}」同时在 upsert 与 remove（先删后加请拆两张单或去掉一列）`);
	}
}
function assertCollection(raw, name, assertEntry) {
	if (raw === void 0) return;
	if (!isPlainObject(raw)) throw new Error(`变更单形状坏：${name} 栏须为对象（改递 { upsert: […], remove: […] }）`);
	assertKnownKeys(raw, `${name} 栏`, ["upsert", "remove"]);
	const seen = /* @__PURE__ */ new Set();
	if (raw.upsert !== void 0) {
		if (!Array.isArray(raw.upsert)) throw new Error(`变更单形状坏：${name}.upsert 须为数组（改递条目数组）`);
		raw.upsert.forEach((entry, i) => {
			const at = `${name}.upsert[${i}]`;
			assertEntry(entry, at);
			const id = entry.id;
			if (seen.has(id)) throw new Error(`变更单形状坏：${at} id「${id}」与同栏前项重复（同 id 变更请合并成一项）`);
			seen.add(id);
		});
	}
	if (raw.remove !== void 0) {
		if (!Array.isArray(raw.remove)) throw new Error(`变更单形状坏：${name}.remove 须为数组（改递 id 字符串数组）`);
		for (const id of raw.remove) assertId(id, `${name}.remove 项`);
	}
}
/** 节点项呈现派生字段（票 58 定向提示；票 04 收窄）：宽高已对 content 档开放
* （形状层合法、类型裁决在应用路），折叠仍由词表/视图派生，不由外部门写入。 */
var NODE_DERIVED_FIELDS = /* @__PURE__ */ new Set(["collapsed"]);
function assertNodeChange(raw, at) {
	if (!isPlainObject(raw)) throw new Error(`变更单形状坏：${at} 须为对象（改递条目对象）`);
	assertKnownKeys(raw, at, [
		"id",
		"typeId",
		"data",
		"x",
		"y",
		"width",
		"height",
		"near",
		"below"
	], NODE_DERIVED_FIELDS);
	assertId(raw.id, `${at}.id`);
	if (raw.typeId !== void 0) assertString(raw.typeId, `${at}.typeId`);
	if (raw.data !== void 0 && !isPlainObject(raw.data)) throw new Error(`变更单形状坏：${at}.data 须为对象（改递键值对象——data 是整包替换语义）`);
	if (raw.x !== void 0) assertFinite(raw.x, `${at}.x`);
	if (raw.y !== void 0) assertFinite(raw.y, `${at}.y`);
	assertSizeFields(raw, at);
	if (raw.near !== void 0) assertString(raw.near, `${at}.near`);
	if (raw.below !== void 0) assertId(raw.below, `${at}.below`);
	assertPlacementExclusive(raw, at);
}
/** 宽高形状（票 04）：正有限数——类型档位裁决在应用路（default 档携宽高由
* external.ts 抛教学错），守卫只验几何形状。 */
function assertSizeFields(raw, at) {
	if (raw.width !== void 0) assertPositive(raw.width, `${at}.width`);
	if (raw.height !== void 0) assertPositive(raw.height, `${at}.height`);
}
/** 落位提示互斥（票 16 §2）：near×below 与 y×below 同递=宿主矛盾——below 的 y 恒
* 从锚底算、near 是另一档提示，同时给出说明宿主以为两条路能叠加。 */
function assertPlacementExclusive(raw, at) {
	if (raw.near !== void 0 && raw.below !== void 0) throw new Error(`变更单形状坏：${at} near 与 below 互斥（落位提示二选一：near=锚右缘一步、below=锚正下方）——请去掉其一`);
	if (raw.y !== void 0 && raw.below !== void 0) throw new Error(`变更单形状坏：${at} y 与 below 互斥（below 的 y 恒从锚底算）——要钉 y 请 x+y 走坐标档，否则去掉 y`);
}
function assertEdgeChange(raw, at) {
	if (!isPlainObject(raw)) throw new Error(`变更单形状坏：${at} 须为对象（改递条目对象）`);
	assertKnownKeys(raw, at, [
		"id",
		"from",
		"to"
	]);
	assertId(raw.id, `${at}.id`);
	assertPortRef(raw.from, `${at}.from`);
	assertPortRef(raw.to, `${at}.to`);
}
function assertGroupChange(raw, at) {
	if (!isPlainObject(raw)) throw new Error(`变更单形状坏：${at} 须为对象（改递条目对象）`);
	assertKnownKeys(raw, at, ["id", "memberIds"]);
	assertId(raw.id, `${at}.id`);
	if (!Array.isArray(raw.memberIds)) throw new Error(`变更单形状坏：${at}.memberIds 须为数组（改递成员 id 数组）`);
	raw.memberIds.forEach((id, i) => assertId(id, `${at}.memberIds[${i}]`));
}
function assertPortRef(raw, at) {
	if (!isPlainObject(raw)) throw new Error(`变更单形状坏：${at} 须为对象（改递条目对象）`);
	assertKnownKeys(raw, at, ["nodeId", "portId"]);
	assertId(raw.nodeId, `${at}.nodeId`);
	assertString(raw.portId, `${at}.portId`);
}
/** 未知字段拒绝（笔误面）：已知键集外的字段大声报错——静默吞=猜着修。命中呈现
* 派生字段名单（collapsed）时给定向指引（票 58——折叠由词表/视图派生不外摄）。 */
function assertKnownKeys(raw, at, allowed, derivedFields) {
	for (const key of Object.keys(raw)) {
		if (allowed.includes(key)) continue;
		if (derivedFields?.has(key)) throw new Error(`变更单形状坏：${at} 未知字段「${key}」（折叠是词表派生的呈现字段不由外摄——字段∈${allowed.join("/")}）`);
		throw new Error(`变更单形状坏：${at} 未知字段「${key}」（字段∈${allowed.join("/")}；多余字段请剥离）`);
	}
}
function assertId(raw, at) {
	if (typeof raw !== "string" || raw === "") throw new Error(`变更单形状坏：${at} 须为非空字符串（改递非空 id 字符串）`);
}
function assertString(raw, at) {
	if (typeof raw !== "string") throw new Error(`变更单形状坏：${at} 须为字符串（改递字符串值）`);
}
function assertFinite(raw, at) {
	if (typeof raw !== "number" || !Number.isFinite(raw)) throw new Error(`变更单形状坏：${at} 须为有限数（改递有限数值）`);
}
/** 宽高形状（票 04）：正有限数——零/负数宽高是坏几何，不猜着修（类型档位裁决在
* 应用路：default 档携宽高由 external.ts 抛教学错）。 */
function assertPositive(raw, at) {
	if (typeof raw !== "number" || !Number.isFinite(raw) || raw <= 0) throw new Error(`变更单形状坏：${at} 须为正有限数（改递 >0 的数——宽高是节点几何）`);
}
function isPlainObject(raw) {
	return typeof raw === "object" && raw !== null && !Array.isArray(raw);
}
//#endregion
//#region src/kernel/external-place.ts
/** 近旁/默认档的「一步」间距（图坐标 px——与 AUTO_LAYOUT_GAP_X 同值的横向呼吸位）。 */
var EXTERNAL_PLACE_GAP = 60;
/** 四级阶梯造节点：坐标照用（存储坐标=左上角）→below→近旁→确定性默认。width/
* height（票 04 content 档）=新客自带尺寸：落存储形并作阶梯候选尺寸（重叠检查/
* 垂直居中按该尺寸算——未递的一侧走词表缺省）。below 档只吃锚尺寸（既有算法）。 */
function externalNode(source, graph, entry, typeId) {
	const size = sizeFields(entry);
	if (entry.x !== void 0 && entry.y !== void 0) return {
		id: entry.id,
		typeId,
		x: entry.x,
		y: entry.y,
		...size,
		data: { ...entry.data ?? {} }
	};
	const below = entry.below === void 0 ? void 0 : nodeById(graph, entry.below);
	if (below !== void 0) {
		const spot = belowSpot(source, below, entry.x);
		return {
			id: entry.id,
			typeId,
			x: spot.x,
			y: spot.y,
			...size,
			data: { ...entry.data ?? {} }
		};
	}
	const anchor = entry.near === void 0 ? void 0 : nodeById(graph, entry.near);
	const candidate = candidateSize(source, typeId, size);
	const spot = anchor === void 0 ? defaultSpot(source, graph, candidate) : nearSpot(source, graph, anchor, candidate);
	return {
		id: entry.id,
		typeId,
		x: spot.x,
		y: spot.y,
		...size,
		data: { ...entry.data ?? {} }
	};
}
/** 节点单宽高键投影（只取递单字段——未递的一侧走词表缺省/常量）。 */
function sizeFields(entry) {
	const size = {};
	if (entry.width !== void 0) size.width = entry.width;
	if (entry.height !== void 0) size.height = entry.height;
	return size;
}
/** 阶梯第 2 档：锚正下方一档——x=宿主 x ?? 锚左缘、y=锚底+纵向间隙；不扫占用
* （重叠=宿主把两客挂同锚的可见 bug，不报错）。 */
function belowSpot(source, anchor, hostX) {
	const rect = nodeRect(source, anchor);
	return {
		x: hostX ?? rect.x,
		y: rect.y + rect.height + 80
	};
}
/** 候选新客尺寸（注册表+递单尺寸驱动——未注册型/未递尺寸走词表缺省同放置路）。 */
function candidateSize(source, typeId, size) {
	return nodeSize(source, {
		id: "",
		typeId,
		x: 0,
		y: 0,
		...size,
		data: {}
	});
}
/** 阶梯第 3 档：锚右缘一步、垂直居中锚心；落点被占沿 +x 步进（步幅=新宽+一步）。 */
function nearSpot(source, graph, anchor, size) {
	const rect = nodeRect(source, anchor);
	let x = rect.x + rect.width + 60;
	const y = rect.y + rect.height / 2 - size.height / 2;
	const stride = size.width + 60;
	while (graph.nodes.some((n) => rectsOverlap(nodeRect(source, n), {
		x,
		y,
		...size
	}))) x += stride;
	return {
		x,
		y
	};
}
/** 阶梯第 4 档：内容包围盒右外缘一步、垂直居中（右缘之外无客必空免占检查）；空图
* 落原点。确定性：只吃图内容不吃镜头/时间——同态同单重放恒同。 */
function defaultSpot(source, graph, size) {
	if (graph.nodes.length === 0) return {
		x: 0,
		y: 0
	};
	const bounds = nodesBounding(source, graph.nodes);
	return {
		x: bounds.x + bounds.width + 60,
		y: bounds.y + bounds.height / 2 - size.height / 2
	};
}
function rectsOverlap(a, b) {
	return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}
//#endregion
//#region src/kernel/external-node-patch.ts
/** 既有节点写入裁决（票 04）：content 档可写宽高；default 档严格路抛教学错、
* resilient 路跳尺寸仍应用 data。返回新节点或原引用（全同值 no-op）。 */
function patchExistingNode(source, existing, entry, resilient) {
	return patchedNode(existing, entry, sizeWritable(source, existing, entry, resilient));
}
/** 宽高写入裁决（票 04 §6）：content 档=富节点几何归宿主；default 档仍词表派生
* （严格路 fail-loud，resilient 栈再锚路跳过尺寸）。 */
function sizeWritable(source, node, entry, resilient) {
	if (entry.width === void 0 && entry.height === void 0) return false;
	if (nodeChrome(source, node) === "content") return true;
	if (resilient) return false;
	throw new Error(`变更单 nodes.upsert「${entry.id}」：宽高只对 content 档节点开放（「${node.typeId}」是 default 档，尺寸由词表派生）——改词表项声明 chrome:'content'，或改用 defaultSize 表达缺省尺寸`);
}
/** data 与/或宽高的最小差分写入（data 浅拷贝防宿主对象别名——不可变值语义）。 */
function patchedNode(existing, entry, writeSizes) {
	const data = { ...entry.data ?? {} };
	const patched = dataEquals(existing.data, data) ? existing : {
		...existing,
		data
	};
	if (!writeSizes) return patched;
	const width = entry.width ?? existing.width;
	const height = entry.height ?? existing.height;
	if (width === existing.width && height === existing.height) return patched;
	const next = { ...patched };
	if (entry.width !== void 0) next.width = entry.width;
	if (entry.height !== void 0) next.height = entry.height;
	return next;
}
/** 同引用图返回（写入无命中——no-op 契约的单点收口，供调用方无需再判）。 */
function withPatchedNode(graph, existing, patched) {
	if (patched === existing) return graph;
	return {
		...graph,
		nodes: graph.nodes.map((n) => n.id === existing.id ? patched : n)
	};
}
//#endregion
//#region src/kernel/external-remove.ts
function removeExternal(graph, changes, resilient) {
	const nodeIds = filterRemovable(changes.nodes?.remove ?? [], (id) => isReservedMember(graph, id), "nodes.remove", resilient);
	const base = nodeIds.size > 0 ? removeNodes(graph, nodeIds) : graph;
	const edgeIds = filterRemovable(changes.edges?.remove ?? [], machineEdgeOf(graph), "edges.remove", resilient);
	const edges = withoutIds(base.edges, edgeIds, (e) => e.id);
	const groups = withoutIds(base.groups, new Set(changes.groups?.remove ?? []), (g) => g.id);
	if (edges === base.edges && groups === base.groups) return base;
	return {
		...base,
		edges,
		groups
	};
}
/** 删除列保留型守卫（单实现：节点面=占位销账级联毁子图记录、边面=机器边销账拆
* 边界配对）——严格路 fail-loud 指明 id、resilient 路剔出保留型余照删。 */
function filterRemovable(ids, offending, column, resilient) {
	const hit = ids.filter(offending);
	if (hit.length === 0) return new Set(ids);
	if (!resilient) throw new Error(`变更单 ${column}：保留型不得经外部门销账（${hit.join("、")}）——子图占位/代理是画布机器面，名单请自剥离（删子图走画布内删占位）`);
	return new Set(ids.filter((id) => !hit.includes(id)));
}
/** 机器边判定（任一端挂保留型节点——子图边界配对的内侧/外侧两条腿）。 */
function machineEdgeOf(graph) {
	return (id) => {
		const edge = edgeById(graph, id);
		return edge !== void 0 && (isReservedMember(graph, edge.from.nodeId) || isReservedMember(graph, edge.to.nodeId));
	};
}
/** 按 id 集过滤（无命中保原数组引用——no-op 契约）。 */
function withoutIds(items, ids, idOf) {
	if (!items.some((item) => ids.has(idOf(item)))) return items;
	return items.filter((item) => !ids.has(idOf(item)));
}
/** 保留型成员判定（图上查节点——节点/边/组三面守卫共用）。 */
function isReservedMember(graph, nodeId) {
	const node = graph.nodes.find((n) => n.id === nodeId);
	return node !== void 0 && isReservedNode(node);
}
//#endregion
//#region src/kernel/external.ts
/** 应用变更单（纯函数）：先 remove 后 upsert（节点→边→组）；no-op 同引用。 */
function applyExternalChangeSet(source, graph, changes, options) {
	assertChangeSet(changes);
	const resilient = options?.resilient === true;
	let next = removeExternal(graph, changes, resilient);
	next = upsertNodes(source, next, changes.nodes?.upsert ?? [], resilient);
	next = upsertEdges(next, changes.edges?.upsert ?? [], resilient);
	return upsertGroups(source, next, changes.groups?.upsert ?? [], resilient);
}
/** 节点 upsert：既有=data 整包替换+content 档宽高写入（同值保引用）；保留型拒绝
* 涂写；新客=阶梯落位（external-node-patch.ts 分持既有写入裁决）。 */
function upsertNodes(source, graph, entries, resilient) {
	let next = graph;
	for (const entry of entries) {
		const existing = nodeById(next, entry.id);
		if (existing === void 0) {
			next = addExternalNode(source, next, entry, resilient);
			continue;
		}
		if (isReservedNode(existing)) {
			next = rejectReservedWrite(next, existing, entry, resilient);
			continue;
		}
		next = withPatchedNode(next, existing, patchExistingNode(source, existing, entry, resilient));
	}
	return next;
}
/** 保留型节点写入拒绝（严格路 fail-loud；resilient 栈再锚路跳过该条）。 */
function rejectReservedWrite(graph, existing, entry, resilient) {
	if (resilient) return graph;
	throw new Error(`变更单 nodes.upsert「${entry.id}」：保留型节点不得经外部门涂写（${existing.typeId}）——真源请勿混入画布生成的占位/代理 id`);
}
/** 剥宽高（resilient 路 default 档新客照落——尺寸不设信）。 */
function withoutSize(entry) {
	const next = { ...entry };
	delete next.width;
	delete next.height;
	return next;
}
/** 新客落位（三重 fail-loud 守卫：typeId 缺位/子图辖域冲突/保留型铸造）+阶梯几何
* （external-place.ts——坐标照用→近旁→确定性默认）。 */
function addExternalNode(source, graph, entry, resilient) {
	if (entry.typeId === void 0) {
		if (resilient) return graph;
		throw new Error(`变更单 nodes.upsert「${entry.id}」：节点不存在且未给 typeId（外部更新目标缺位）——新建请携 typeId、更新请核对 id 拼写`);
	}
	if (globalNodeIds(graph).has(entry.id)) {
		if (resilient) return graph;
		throw new Error(`变更单 nodes.upsert「${entry.id}」：id 与子图容器内节点冲突（外部门辖域=根容器）——节点/边 id 全局唯一，请换 id`);
	}
	if (isReservedNode({ typeId: entry.typeId })) {
		if (resilient) return graph;
		throw new Error(`变更单 nodes.upsert「${entry.id}」：保留型 typeId 不得经外部门铸造（${entry.typeId}）——fl: 前缀归画布，请用宿主词表 typeId`);
	}
	return addNode(graph, externalNode(source, graph, newSizeEntry(source, entry, entry.typeId, resilient), entry.typeId));
}
/** 新客尺寸裁决（票 04 §6）：content 档=尺寸入存储形；default 档严格路抛教学错、
* resilient 路剥尺寸仍落节点与 data。形状（正有限数）由守卫先行。 */
function newSizeEntry(source, entry, typeId, resilient) {
	if (!(entry.width !== void 0 || entry.height !== void 0) || source.registry.lookup(typeId)?.chrome === "content") return entry;
	if (!resilient) throw new Error(`变更单 nodes.upsert「${entry.id}」：新建节点携宽高但类型「${typeId}」不是 content 档——宽高只对富内容节点开放；改词表项声明 chrome:'content'，或改用 defaultSize`);
	return withoutSize(entry);
}
/** 边 upsert：既有同端点=同引用；换端点=替换且旧拐点消亡；新边端点须在根容器。
* 平行边（同 from→to 异 id）放行——真源权威（重复边防第二条是手势护栏非不变量）。 */
function upsertEdges(graph, entries, resilient) {
	let next = graph;
	for (const entry of entries) {
		const existing = edgeById(next, entry.id);
		if (existing !== void 0 && samePortRef(existing.from, entry.from) && samePortRef(existing.to, entry.to)) continue;
		if (!edgeApplicable(next, entry, existing, resilient)) continue;
		const edge = {
			id: entry.id,
			from: { ...entry.from },
			to: { ...entry.to }
		};
		if (existing === void 0) next = addEdge(next, edge);
		else next = {
			...next,
			edges: next.edges.map((e) => e.id === entry.id ? edge : e)
		};
	}
	return next;
}
/** 边单可应用性（三重：端点缺位/涂写挂保留型的机器边/子图辖域冲突）；resilient
* 跳过返回 false，严格路抛错指明 id。 */
function edgeApplicable(graph, entry, existing, resilient) {
	const fail = (message) => {
		if (resilient) return false;
		throw new Error(message);
	};
	if (!rootNodeExists(graph, entry.from.nodeId) || !rootNodeExists(graph, entry.to.nodeId)) return fail(`变更单 edges.upsert「${entry.id}」：端点节点不在根容器——子图容器内节点请换根容器 id（外部门辖域=根容器）`);
	if (existing !== void 0 && (isReservedMember(graph, existing.from.nodeId) || isReservedMember(graph, existing.to.nodeId))) return fail(`变更单 edges.upsert「${entry.id}」：既有边挂保留型节点（画布机器面不得涂写）——子图边界配对边归画布，请改连普通节点`);
	if (existing === void 0 && globalEdgeIds(graph).has(entry.id)) return fail(`变更单 edges.upsert「${entry.id}」：id 与子图容器内边冲突（外部门辖域=根容器）——请换 id`);
	return true;
}
function rootNodeExists(graph, nodeId) {
	return graph.nodes.some((n) => n.id === nodeId);
}
/** 组 upsert：名单过滤（死 id 剔除+保留型随旧籍保留）→真源名单空=组空即散（新组
* 不立、既有组拆散——机器面成员不撑组）→名单集合同值=同引用→偷员写入+框自适应。 */
function upsertGroups(source, graph, entries, resilient) {
	let next = graph;
	for (const entry of entries) {
		const existing = groupById(next, entry.id);
		if (existing === void 0 && hasSubgraphGroup(next, entry.id)) {
			if (resilient) continue;
			throw new Error(`变更单 groups.upsert「${entry.id}」：id 与子图容器内组冲突（外部门辖域=根容器）——请换组 id`);
		}
		const alive = aliveMembers(next, entry.memberIds);
		if (alive.length === 0) {
			next = withoutGroup(next, entry.id);
			continue;
		}
		const members = existing === void 0 ? alive : [...alive, ...carryReserved(next, existing, alive)];
		if (existing !== void 0 && sameMemberSet(existing.memberIds, members)) continue;
		next = writeGroup(source, next, entry.id, members);
	}
	return next;
}
/** 名单过滤：死 id 剔除（宿主数据不设信——serialize reviveGroups 同口径）+去重保序。 */
function aliveMembers(graph, memberIds) {
	const out = [];
	for (const id of memberIds) if (rootNodeExists(graph, id) && !out.includes(id)) out.push(id);
	return out;
}
/** 既有组的保留型成员（占位等画布机器面）随旧籍保留——真源不识保留型。 */
function carryReserved(graph, existing, alive) {
	return existing.memberIds.filter((id) => isReservedMember(graph, id) && !alive.includes(id));
}
/** 名单集合比较（序不敏感——external-diff 对账共用单源）。 */
function sameMemberSet(a, b) {
	if (a.length !== b.length) return false;
	return a.every((id) => b.includes(id));
}
function hasSubgraphGroup(graph, groupId) {
	return graph.subgraphs.some((sub) => sub.groups.some((g) => g.id === groupId));
}
/** 组写入收口：新成员自他组偷走（成员籍互斥、被偷光即散——withoutMembers 单实
* 现）、框=成员包围盒+GROUP_PADDING；既有组原位替换保层叠序、新组尾插。 */
function writeGroup(source, graph, groupId, memberIds) {
	const steal = new Set(memberIds);
	const members = graph.nodes.filter((n) => steal.has(n.id));
	const bounds = nodesBounding(source, members);
	const record = {
		id: groupId,
		memberIds: members.map((n) => n.id),
		x: bounds.x - 20,
		y: bounds.y - 20,
		width: bounds.width + 40,
		height: bounds.height + 40
	};
	const stripped = withoutMembers(graph.groups, steal);
	const groups = stripped.some((g) => g.id === groupId) ? stripped.map((g) => g.id === groupId ? record : g) : [...stripped, record];
	return {
		...graph,
		groups
	};
}
function withoutGroup(graph, groupId) {
	if (!graph.groups.some((g) => g.id === groupId)) return graph;
	return {
		...graph,
		groups: graph.groups.filter((g) => g.id !== groupId)
	};
}
//#endregion
//#region src/kernel/external-diff.ts
function diffExternalGraph(graph, incoming) {
	assertExternalGraph(incoming);
	const reserved = reservedIds(graph);
	const changes = {};
	const nodes = diffNodes(graph, incoming.nodes, reserved);
	const edges = diffEdges(graph, incoming.edges, reserved);
	const groups = diffGroups(graph, incoming.groups, reserved);
	if (nodes !== void 0) changes.nodes = nodes;
	if (edges !== void 0) changes.edges = edges;
	if (groups !== void 0) changes.groups = groups;
	return changes;
}
function reservedIds(graph) {
	return new Set(graph.nodes.filter(isReservedNode).map((n) => n.id));
}
function diffNodes(graph, incoming, reserved) {
	const upsert = [];
	const current = new Map(graph.nodes.filter((n) => !isReservedNode(n)).map((n) => [n.id, n]));
	const ids = /* @__PURE__ */ new Set();
	for (const node of incoming) {
		if (reserved.has(node.id)) continue;
		ids.add(node.id);
		const cur = current.get(node.id);
		if (cur === void 0) upsert.push(newNodeChange(node));
		else if (!dataEquals(cur.data, node.data ?? {})) upsert.push({
			id: node.id,
			data: { ...node.data ?? {} }
		});
	}
	return pack(upsert, removesOf(current.keys(), ids));
}
function newNodeChange(node) {
	const entry = {
		id: node.id,
		typeId: node.typeId,
		data: { ...node.data ?? {} }
	};
	if (node.x !== void 0 && node.y !== void 0) {
		entry.x = node.x;
		entry.y = node.y;
	}
	if (node.width !== void 0) entry.width = node.width;
	if (node.height !== void 0) entry.height = node.height;
	return entry;
}
function diffEdges(graph, incoming, reserved) {
	const upsert = [];
	const machine = new Set(graph.edges.filter((e) => reserved.has(e.from.nodeId) || reserved.has(e.to.nodeId)).map((e) => e.id));
	const current = new Map(graph.edges.filter((e) => !machine.has(e.id)).map((e) => [e.id, e]));
	const ids = /* @__PURE__ */ new Set();
	for (const edge of incoming) {
		if (machine.has(edge.id)) continue;
		if (reserved.has(edge.from.nodeId) || reserved.has(edge.to.nodeId)) continue;
		ids.add(edge.id);
		const cur = current.get(edge.id);
		if (cur !== void 0 && samePortRef(cur.from, edge.from) && samePortRef(cur.to, edge.to)) continue;
		upsert.push({
			id: edge.id,
			from: { ...edge.from },
			to: { ...edge.to }
		});
	}
	return pack(upsert, removesOf(current.keys(), ids));
}
function diffGroups(graph, incoming, reserved) {
	const upsert = [];
	const ids = /* @__PURE__ */ new Set();
	for (const group of incoming) {
		ids.add(group.id);
		const cur = groupById(graph, group.id);
		const members = dedupe(group.memberIds.filter((id) => !reserved.has(id)));
		if (cur === void 0) {
			if (members.length > 0) upsert.push({
				id: group.id,
				memberIds: members
			});
			continue;
		}
		if (!sameMemberSet(dedupe(cur.memberIds.filter((id) => !reserved.has(id))), members)) upsert.push({
			id: group.id,
			memberIds: members
		});
	}
	return pack(upsert, graph.groups.filter((g) => !ids.has(g.id)).map((g) => g.id));
}
function removesOf(current, incoming) {
	const remove = [];
	for (const id of current) if (!incoming.has(id)) remove.push(id);
	return remove;
}
function pack(upsert, remove) {
	if (upsert.length === 0 && remove.length === 0) return void 0;
	const column = {};
	if (upsert.length > 0) column.upsert = upsert;
	if (remove.length > 0) column.remove = remove;
	return column;
}
function dedupe(ids) {
	return [...new Set(ids)];
}
/** 图态已知键（票 58 定向识别）：getState()/toUiFormat() 直喂的真实失误路面
* （消费者反馈 F2——subgraphs 拒收+catch 吞错=图装载无声失败）。高频小名单非
* CanvasGraphState 理论全集（票内小裁：全名单提示准但随图态演进而漂移、维护面
* 大；小名单覆盖两条实测失误路即止）。命中给定向提示，未命中走通用消息。 */
var GRAPH_STATE_KEYS = /* @__PURE__ */ new Set([
	"subgraphs",
	"selection",
	"version",
	"semantic",
	"layout",
	"viewport"
]);
function assertExternalGraph(graph) {
	if (!isPlainObject(graph)) throw new Error("整图形状坏：根须为对象（改递 { nodes, edges, groups } 三集全量）");
	for (const key of Object.keys(graph)) {
		if (COLLECTION_KEYS.includes(key)) continue;
		if (GRAPH_STATE_KEYS.has(key)) throw new Error(`整图形状坏：未知键「${key}」（键∈nodes/edges/groups）——疑似喂了 getState()/toUiFormat() 图态形：机器面字段请投影剥离、不镜像的集显式递 []（增量源改走 applyExternal 变更单门）`);
		throw new Error(`整图形状坏：未知键「${key}」（键∈${COLLECTION_KEYS.join("/")}；多余键请剥离）`);
	}
	for (const key of COLLECTION_KEYS) if (!Array.isArray(graph[key])) throw new Error(`整图形状坏：${key} 列缺失（三集皆全量——不镜像的集请显式 [] 或改走变更单门）`);
	graph.nodes.forEach((node, i) => {
		assertNodeChange(node, `nodes[${i}]`);
		const typeId = isPlainObject(node) ? node.typeId : void 0;
		if (typeof typeId !== "string" || typeId === "") throw new Error(`整图形状坏：nodes[${i}].typeId 须为非空字符串（新客面必填——更新既有节点请走变更单门）`);
	});
	graph.edges.forEach((edge, i) => assertEdgeChange(edge, `edges[${i}]`));
	graph.groups.forEach((group, i) => assertGroupChange(group, `groups[${i}]`));
}
//#endregion
//#region src/kernel/animation-config.ts
/** 缓动词表值域（枚举守卫用）。 */
var EASE_NAMES = [
	"linear",
	"outCubic",
	"inOutCubic",
	"spring"
];
var MODES = [
	"full",
	"none",
	"system"
];
var REVEALS = ["endpoint", "dash"];
var ENTRY_STYLES = ["opacity", "offset"];
var CAMERA_DELAYS = [
	"parallel",
	"afterEdges",
	"afterNodes"
];
var CAMERA_WHENS = ["always", "ifNeeded"];
var CAMERA_MODES = ["pan", "zoom"];
var LIFT_SHAPES = [
	"flip",
	"grow",
	"center"
];
var ANIMATION_CONFIG_VERSION = 2;
/** 缺省 == 06 定稿 params（逐字）+ 21 lift 缺省。 */
var ANIMATION_DEFAULTS = {
	version: 2,
	mode: "full",
	entryDelay: 320,
	edge: {
		duration: 600,
		reveal: "endpoint",
		easing: "outCubic",
		arrowFade: .12
	},
	node: {
		duration: 340,
		style: "opacity",
		offset: 14,
		easing: "linear",
		overlap: .35,
		stagger: 0,
		exitDuration: 340
	},
	camera: {
		enabled: true,
		when: "always",
		mode: "zoom",
		scale: .86,
		anchor: .5,
		duration: 1e3,
		easing: "outCubic",
		delay: "parallel",
		focusDuration: 460
	},
	lift: {
		shape: "flip",
		duration: 640,
		easing: "spring",
		exitDuration: 160,
		fromScale: .94
	}
};
/** 有限负值归零（NaN/Infinity/非数回落缺省——坏值不设信）。 */
function nonNegative(value, fallback) {
	return typeof value === "number" && Number.isFinite(value) ? Math.max(0, value) : fallback;
}
/** 比例 clamp [0,1]（坏值回落缺省）。 */
function ratio(value, fallback) {
	return typeof value === "number" && Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : fallback;
}
/** 枚举守卫（坏字面量/缺位回落缺省）。 */
function pick(value, allowed, fallback) {
	return typeof value === "string" && allowed.includes(value) ? value : fallback;
}
function bool(value, fallback) {
	return typeof value === "boolean" ? value : fallback;
}
function resolveEdge(config) {
	const d = ANIMATION_DEFAULTS.edge;
	return {
		duration: nonNegative(config?.duration, d.duration),
		reveal: pick(config?.reveal, REVEALS, d.reveal),
		easing: pick(config?.easing, EASE_NAMES, d.easing),
		arrowFade: ratio(config?.arrowFade, d.arrowFade)
	};
}
function resolveNode(config) {
	const d = ANIMATION_DEFAULTS.node;
	const duration = nonNegative(config?.duration, d.duration);
	return {
		duration,
		style: pick(config?.style, ENTRY_STYLES, d.style),
		offset: nonNegative(config?.offset, d.offset),
		easing: pick(config?.easing, EASE_NAMES, d.easing),
		overlap: ratio(config?.overlap, d.overlap),
		stagger: nonNegative(config?.stagger, d.stagger),
		exitDuration: nonNegative(config?.exitDuration, duration)
	};
}
function resolveCamera(config) {
	const d = ANIMATION_DEFAULTS.camera;
	return {
		enabled: bool(config?.enabled, d.enabled),
		when: pick(config?.when, CAMERA_WHENS, d.when),
		mode: pick(config?.mode, CAMERA_MODES, d.mode),
		scale: nonNegative(config?.scale, d.scale),
		anchor: ratio(config?.anchor, d.anchor),
		duration: nonNegative(config?.duration, d.duration),
		easing: pick(config?.easing, EASE_NAMES, d.easing),
		delay: pick(config?.delay, CAMERA_DELAYS, d.delay),
		focusDuration: nonNegative(config?.focusDuration, d.focusDuration)
	};
}
/** lift 组归一（duration/exit 负数 clamp 0；fromScale 夹 [0.05,1]）。 */
function resolveLift(config) {
	const d = ANIMATION_DEFAULTS.lift;
	const fromScale = config?.fromScale;
	return {
		shape: pick(config?.shape, LIFT_SHAPES, d.shape),
		duration: nonNegative(config?.duration, d.duration),
		easing: pick(config?.easing, EASE_NAMES, d.easing),
		exitDuration: nonNegative(config?.exitDuration, d.exitDuration),
		fromScale: typeof fromScale === "number" && Number.isFinite(fromScale) ? Math.min(1, Math.max(.05, fromScale)) : d.fromScale
	};
}
/** 缺省合并 + 枚举守卫 + 数值 clamp。不读 matchMedia；`version` 旧值照收（v2 是
* 加性扩展），归一结果恒 v2。 */
function resolveAnimationConfig(config) {
	return {
		version: 2,
		mode: pick(config?.mode, MODES, ANIMATION_DEFAULTS.mode),
		entryDelay: nonNegative(config?.entryDelay, ANIMATION_DEFAULTS.entryDelay),
		edge: resolveEdge(config?.edge),
		node: resolveNode(config?.node),
		camera: resolveCamera(config?.camera),
		lift: resolveLift(config?.lift)
	};
}
//#endregion
//#region src/kernel/animation.ts
/** 镜头轨起点（三档：与边并行 / 边收尾后 / 节点收尾后）。 */
function cameraStart(delay, edgeStart, edgeEnd, nodeEnd) {
	if (delay === "afterEdges") return edgeEnd;
	if (delay === "afterNodes") return nodeEnd;
	return edgeStart;
}
/** 时间线编译（纯算术，05 §4 逐式）：`n = max(0, nodeCount)`——零新增节点时节点轨
* 仍占一个窗口（不产生负延迟；总长由边/镜头决定）。 */
function compileEntryTimeline(config, nodeCount) {
	const edgeStart = config.entryDelay;
	const edgeEnd = edgeStart + config.edge.duration;
	const nodeStart = edgeStart + config.edge.duration * config.node.overlap;
	const spacing = config.node.stagger;
	const nodeEnd = nodeStart + spacing * Math.max(0, nodeCount - 1) + config.node.duration;
	const camStart = cameraStart(config.camera.delay, edgeStart, edgeEnd, nodeEnd);
	const camEnd = camStart + config.camera.duration;
	return {
		edgeStart,
		edgeEnd,
		nodeStart,
		nodeSpacing: spacing,
		nodeEnd,
		camStart,
		camEnd,
		total: Math.max(edgeEnd, nodeEnd, camEnd)
	};
}
/** 缓动表（ANIM_EASING.spring == 06 原型公式：阻尼比约 0.7、约 4% 过冲）。 */
var ANIM_EASING = {
	linear: (t) => t,
	outCubic: (t) => 1 - (1 - t) ** 3,
	inOutCubic: (t) => t < .5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2,
	spring: (t) => 1 - Math.exp(-6.3 * t) * (Math.cos(6.42 * t) + .98 * Math.sin(6.42 * t))
};
/** 缩放夹取（镜头目标恒在视口限内——与 zoomAt/fitView 同源）。 */
function clampScale(scale, limits) {
	return Math.min(limits.maxScale, Math.max(limits.minScale, scale));
}
/** 矩形是否完整可见（when:'ifNeeded' 的判据：四边皆在容器内——不校验缩放档）。 */
function rectVisible(rect, current, size) {
	const left = (rect.minX - current.offsetX) * current.scale;
	const top = (rect.minY - current.offsetY) * current.scale;
	const right = (rect.maxX - current.offsetX) * current.scale;
	const bottom = (rect.maxY - current.offsetY) * current.scale;
	return left >= 0 && top >= 0 && right <= size.width && bottom <= size.height;
}
/** 定心落点：包围盒中心放到屏幕 (anchor × 宽, 0.5 × 高)；offset = 中心 − 落点屏幕/scale
* （视口变换单点约定见 viewport.ts 文件头）。 */
function focusViewport(rect, scale, anchor, size) {
	const center = {
		x: (rect.minX + rect.maxX) / 2,
		y: (rect.minY + rect.maxY) / 2
	};
	return {
		scale,
		offsetX: center.x - size.width * anchor / scale,
		offsetY: center.y - size.height / 2 / scale
	};
}
/** 入场镜头目标（05 §2）：mode='zoom' 吃**绝对** camera.scale，'pan' 保持当前缩放；
* 结果夹 viewportLimits；`when:'ifNeeded'` 且目标已完整可见 → undefined（不立镜头轨）。 */
function entryCameraViewport(input) {
	const { rect, size, current, config, limits } = input;
	if (size.width <= 0 || size.height <= 0) return void 0;
	if (config.camera.when === "ifNeeded" && rectVisible(rect, current, size)) return void 0;
	return focusViewport(rect, clampScale(config.camera.mode === "pan" ? current.scale : config.camera.scale, limits), config.camera.anchor, size);
}
/** 任意飞行的目标视口（点/矩形/并集矩形同一条路）：scale 缺省=保持当前（纯平移，Q7），
* anchor 缺省=camera.anchor；结果夹 limits；零容器 undefined。 */
function viewportFocus(input) {
	const { rect, size, current, config, limits } = input;
	if (size.width <= 0 || size.height <= 0) return void 0;
	return focusViewport(rect, clampScale(input.scale ?? current.scale, limits), input.anchor ?? config.camera.anchor, size);
}
/** 视口插值（屏幕平移空间 cam = −offset × scale 线性——与 06 原型同一条路径；
* **不是** offset 空间插值：那个在有缩放差时会走出弧线）。端点精确回原值。 */
function tweenViewport(from, to, t) {
	if (t <= 0) return { ...from };
	if (t >= 1) return { ...to };
	const camFromX = -from.offsetX * from.scale;
	const camFromY = -from.offsetY * from.scale;
	const camToX = -to.offsetX * to.scale;
	const camToY = -to.offsetY * to.scale;
	const scale = from.scale + (to.scale - from.scale) * t;
	const camX = camFromX + (camToX - camFromX) * t;
	const camY = camFromY + (camToY - camFromY) * t;
	return {
		scale,
		offsetX: -camX / scale,
		offsetY: -camY / scale
	};
}
/** 矩形中心（位移向量的原/目标点）。 */
function rectCenter(rect) {
	return {
		x: rect.x + rect.width / 2,
		y: rect.y + rect.height / 2
	};
}
/** offset 档出发方向（05 §2）：本批入边的邻居节点中心质心 → 本节点中心的方向
* 单位向量；无入边/质心与中心重合 → (-1,0)（向左飞入的确定性兜底）。边端点按
* 当前容器边的 to.nodeId 认；邻居缺位（孤儿边）跳过。 */
function entryOffsetVector(node, graph, source) {
	const center = rectCenter(nodeRect(source, node));
	let sumX = 0;
	let sumY = 0;
	let count = 0;
	for (const edge of graph.edges) {
		if (edge.to.nodeId !== node.id) continue;
		const neighbour = graph.nodes.find((n) => n.id === edge.from.nodeId);
		if (neighbour === void 0) continue;
		const point = rectCenter(nodeRect(source, neighbour));
		sumX += point.x;
		sumY += point.y;
		count += 1;
	}
	if (count === 0) return {
		x: -1,
		y: 0
	};
	const dx = sumX / count - center.x;
	const dy = sumY / count - center.y;
	const length = Math.hypot(dx, dy);
	return length === 0 ? {
		x: -1,
		y: 0
	} : {
		x: dx / length,
		y: dy / length
	};
}
/** 贝塞尔前缀采样段数（06 原型 96 点折线的库侧档：64 段在本仓缩放档下已无棱）。 */
var PARTIAL_BEZIER_SAMPLES = 64;
/** 折线累计长度（前缀计算）。 */
function walkedLength(points, count) {
	let total = 0;
	for (let i = 1; i < count; i++) total += Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
	return total;
}
/** 段内插值尾点（比例 r；零长段返回起点）。 */
function segmentTail(a, b, r) {
	return {
		x: a.x + (b.x - a.x) * r,
		y: a.y + (b.y - a.y) * r
	};
}
/** 折线按弧长比例取前缀：尾点落在目标长度的段内（线性插值），逐点累计。
* `ratio ≤ 0` 单点、`ratio ≥ 1` 全点；零长折线返回首点。 */
function prefixPolyline(points, ratio) {
	const first = points[0];
	if (ratio <= 0 || points.length < 2) return [first];
	if (ratio >= 1) return [...points];
	const total = walkedLength(points, points.length);
	if (total === 0) return [first];
	const target = total * ratio;
	const out = [first];
	let walked = 0;
	for (let i = 1; i < points.length; i++) {
		const previous = points[i - 1];
		const next = points[i];
		const segment = Math.hypot(next.x - previous.x, next.y - previous.y);
		if (walked + segment < target) {
			walked += segment;
			out.push(next);
			continue;
		}
		const r = segment === 0 ? 0 : (target - walked) / segment;
		out.push(segmentTail(previous, next, r));
		return out;
	}
	return out;
}
/** 边生长端点档（05 §5）：按弧长取折线前缀（bezier 采样 64 段，折线族原样）；
* t=0 单点、t=1 全点、前缀长度/点数随 t 不减。渲染层用 `M/L` 拼接前缀串——
* 逐帧重写 `d`，终态写回整条 `d`。 */
function partialEdgePoints(a, b, shape, t) {
	return prefixPolyline(shapePolyline(a, b, shape, PARTIAL_BEZIER_SAMPLES), t);
}
//#endregion
export { ANIMATION_CONFIG_VERSION, ANIMATION_DEFAULTS, ANIM_EASING, AUTO_LAYOUT_GAP_X, AUTO_LAYOUT_GAP_Y, CLIPBOARD_FORMAT_VERSION, COLLECTION_KEYS, DEFAULT_EDGE_SHAPE, DEFAULT_KEY_BINDINGS, DEFAULT_VIEWPORT_LIMITS, EDGE_CULL_PAD_PX, EDGE_SHAPES, EMPTY_EDGES, EXTERNAL_PLACE_GAP, FIT_VIEW_MARGIN, GROUP_COLLAPSED_HEIGHT, GROUP_COLLAPSED_WIDTH, GROUP_ID_PREFIX, GROUP_PADDING, GROUP_REFLOW_TOLERANCE, INPUT_EVENT_CONTRACT_VERSION, KEYBINDINGS_DOC_VERSION, KEYBOARD_PAN_STEP_PX, LINK_EDGE_ID_PREFIX, LOD_DEFAULT_LOW_BELOW_SCALE, LOD_DEFAULT_MID_BELOW_SCALE, NODE_DEFAULT_HEIGHT, NODE_DEFAULT_WIDTH, NODE_HEADER_HEIGHT, PASTE_OFFSET_PX, PORT_HIT_RADIUS, PORT_ROW_HEIGHT, REROUTE_CLICK_THRESHOLD_PX, REROUTE_HIT_RADIUS, SNAP_DEFAULT_THRESHOLD_PX, SNAP_SPACING_CROSS_TOLERANCE, SNAP_SPACING_MIN_GAP, SUBGRAPH_ID_PREFIX, SUBGRAPH_INPUT_TYPE_ID, SUBGRAPH_OUTPUT_TYPE_ID, SUBGRAPH_PORT_ROW, SUBGRAPH_TYPE_ID, TAB_TRAVERSAL_CONDITION, TITLE_DATA_KEY, VIEWPORT_MEMORY_CAPACITY, WHEEL_ZOOM_RATE, WIDGET_BLOCK_TAIL, WIDGET_COLLAPSED_HEIGHT, WIDGET_MIN_WIDTH, WIDGET_ROW_HEIGHT, WIDGET_TEXTAREA_ROWS, addEdge, addNode, alignNodes, applyExternalChangeSet, assertChangeSet, assertEdgeChange, assertGroupChange, assertNodeChange, autoLayoutNodes, axisExtent, bestSpacing, bezierPointAt, boundsToRect, boxRect, centerViewportOn, clampNavPath, clipboardFromSelection, collapseGroup, collapseGroupLayout, collapsedEdgeAnchor, collapsedGroupOfMember, collapsedMemberIds, compatiblePortOn, compileEntryTimeline, computeSnap, connectSelectionTo, containerViewAt, convertSelectionToSubgraph, createCommandTable, createGraph, createNodeRegistry, createSnapshotStore, createViewportMemory, dataEquals, deletableEdgeIds, deletableIds, deleteSelectionObjects, deleteSelectionResult, describeChange, diffExternalGraph, displayNodeTitle, distributeNodes, distributeWithGap, dragGapSegment, duplicateSelection, edgeArrowDirection, edgeById, edgeIdOf, edgeShapeOf, edgeWaypoints, effectiveNodeDef, entryCameraViewport, entryOffsetVector, escapeResult, escapeSelection, expandGroup, exportBounds, externalNode, firstAllowedPortOn, fitGroupToContents, fitSelectedGroupsToContents, fitView, fromUiFormat, gapBetween, gapChain, globalEdgeIds, globalNodeIds, graphBounds, graphToScreen, groupById, groupContainingAll, groupIdOf, groupNodes, hasEdgeBetween, hitTestEdgePath, hitTestGroup, hitTestGroupHeader, hitTestNode, hitTestPort, hitTestReroutePoint, hitTestSelectableEdge, hittableEdges, hittableNodes, initialLinkMachineState, initialRerouteMachineState, initialSelectionMachineState, initialViewportMachineState, insertReroute, isEdgeFrozen, isEdgeShape, isInternalCollapsedEdge, isNodeLocked, isNodeLockedById, isPlainObject, isReservedNode, isValidBounds, keyComboFrom, linkControlPoints, linkDropAllowed, linkDropCompatible, moveNode, moveNodes, moveNodesTo, moveReroute, nextEdgeSeq, nextGroupSeq, nodeById, nodeCategoryColor, nodeChrome, nodeContentSize, nodeCustomTitle, nodeLowTier, nodePorts, nodeRect, nodeRectsOf, nodeSize, nodeWidgets, nodesBounding, nodesIntersectingRect, orderedAxisNodes, panBy, parseClipboard, parseKeyBindings, partialEdgePoints, pasteClipboard, pastedAt, portAnchor, portPositions, portRefOf, portRowCount, portRowPairs, pruneBoundaryPorts, pruneSelectedEdges, pruneSelectionState as pruneSelection, pruneSelectionState, pruneSubgraphCascades, pruneSubgraphs, rectToBounds, rectsIntersect, reduceLinkEvent, reduceRerouteEvent, reduceSelectionEvent, reduceViewportEvent, removeEdge, removeNode, removeNodes, removeReroute, resizeGroupToBounds, resolveAnimationConfig, resolveConnectionRules, resolveContextHit, resolveEdgeShape, resolveLodThresholds, resolveLodTier, resolveNodeLocks, resolveSnapOptions, sameMemberSet, samePortRef, screenToGraph, selectEdgeSelection, selectedEdges, selectedNodes, selectionAnchor, semanticEdge, semanticHash, serializeClipboard, serializeKeyBindings, shapePolyline, shiftExpandedBounds, stackNodes, stepCorners, subgraphById, subgraphConversionLocked, subgraphDefaultName, subgraphIdOf, toUiFormat, toggleGroup, toggleGroupCollapse, toggleNodeCollapse, topmostFirst, traverseSelection, tweenViewport, ungroup, unionRect, updateEdgeData, updateNodeData, viewportFocus, visibleEdges, visibleGraphRect, visibleGroups, visibleNodes, widgetBlockHeight, widgetRowHeight, withContainer, withoutCollapsedMembers, withoutMembers, zoomAt, zoomTo };
