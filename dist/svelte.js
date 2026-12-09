import { ANIM_EASING, DEFAULT_EDGE_SHAPE, DEFAULT_KEY_BINDINGS, DEFAULT_VIEWPORT_LIMITS, EMPTY_EDGES, FIT_VIEW_MARGIN, NODE_HEADER_HEIGHT, PASTE_OFFSET_PX, PORT_ROW_HEIGHT, SUBGRAPH_TYPE_ID, TAB_TRAVERSAL_CONDITION, TAB_TRAVERSAL_CONDITION as TAB_TRAVERSAL_CONDITION$1, TITLE_DATA_KEY, WIDGET_BLOCK_TAIL, addEdge, addNode, alignNodes, applyExternalChangeSet, autoLayoutNodes, bezierPointAt, boundsToRect, boxRect, centerViewportOn, clampNavPath, clipboardFromSelection, collapseGroupLayout, collapsedMemberIds, compileEntryTimeline, computeSnap, connectSelectionTo, containerViewAt, convertSelectionToSubgraph, createCommandTable, createGraph, createSnapshotStore, createViewportMemory, describeChange, diffExternalGraph, displayNodeTitle, distributeNodes, dragGapSegment, duplicateSelection, edgeArrowDirection, edgeIdOf, edgeShapeOf, edgeWaypoints, effectiveNodeDef, entryCameraViewport, entryOffsetVector, exportBounds, firstAllowedPortOn, fitSelectedGroupsToContents, fitView, gapBetween, globalNodeIds, graphBounds, graphToScreen, groupContainingAll, groupIdOf, hasEdgeBetween, hitTestEdgePath, hitTestGroup, hitTestGroupHeader, hitTestNode, hitTestPort, hitTestSelectableEdge, hittableNodes, initialLinkMachineState, initialRerouteMachineState, initialSelectionMachineState, initialViewportMachineState, isEdgeFrozen, isInternalCollapsedEdge, isNodeLocked, isReservedNode, keyComboFrom, linkControlPoints, moveNode, moveNodes, moveNodesTo, nextEdgeSeq, nextGroupSeq, nodeById, nodeCategoryColor, nodeChrome, nodeContentSize, nodeCustomTitle, nodeLowTier, nodeRect, nodeRectsOf, nodeSize, nodeWidgets, nodesBounding, orderedAxisNodes, parseClipboard, partialEdgePoints, pasteClipboard, pastedAt, portAnchor, portPositions, portRefOf, portRowPairs, pruneSelection, pruneSubgraphCascades, rectToBounds, rectsIntersect, reduceLinkEvent, reduceRerouteEvent, reduceSelectionEvent, reduceViewportEvent, removeEdge, removeNode, resizeGroupToBounds, resolveAnimationConfig, resolveConnectionRules, resolveContextHit, resolveLodThresholds, resolveLodTier, resolveNodeLocks, resolveSnapOptions, screenToGraph, selectEdgeSelection, selectedEdges, selectedNodes, selectionAnchor, serializeClipboard, shapePolyline, stackNodes, stepCorners, subgraphById, subgraphConversionLocked, subgraphDefaultName, subgraphIdOf, toUiFormat, toggleGroup, toggleNodeCollapse, traverseSelection, tweenViewport, updateEdgeData, updateNodeData, viewportFocus, visibleEdges, visibleGraphRect, visibleGroups, visibleNodes, widgetRowHeight, withContainer, withoutCollapsedMembers, zoomAt, zoomTo } from "./kernel.js";
import { readable } from "svelte/store";
import "svelte/internal/disclose-version";
import * as $ from "svelte/internal/client";
import { onDestroy, untrack } from "svelte";
import { SvelteSet } from "svelte/reactivity";
//#region src/svelte/ids.ts
/** 图对象 id 分配器（门面私有）：节点/边/组/子图四类取号的单点——kernel 持取号纯函数
* （边 fle-/组 flg-/子图 fls- 前缀与查重跳号住各自模块），节点 id 政策（fl-N 前缀+
* 活图查重跳号）随本模块收编；计数器是有状态面，住门面侧不入 kernel（kernel 纯函数
* 红线）。票 10 起 id 空间全局唯一（跨容器同命名空间）——查重域=根态全部容器
* ∪ 累积图（粘贴/转换在途产出的新对象尚未写回根态时经 extra 参数补入查重域）。 */
/** 自动落位节点的 id 前缀（顺序号；与宿主自定 id 撞号则跳过）。 */
var NODE_ID_PREFIX = "fl-";
function createGraphIdSource() {
	let nodeSeq = 0;
	let edgeSeq = 0;
	let groupSeq = 0;
	let subgraphSeq = 0;
	return {
		node(root, extra) {
			const taken = globalNodeIds(root);
			if (extra !== void 0) for (const n of extra.nodes) taken.add(n.id);
			let id = `${NODE_ID_PREFIX}${nodeSeq += 1}`;
			while (taken.has(id)) id = `${NODE_ID_PREFIX}${nodeSeq += 1}`;
			return id;
		},
		edge(root, extra) {
			edgeSeq = nextEdgeSeq(edgeSeq, { edges: edgeProbe(root, extra) });
			return edgeIdOf(edgeSeq);
		},
		group(root, extra) {
			groupSeq = nextGroupSeq(groupSeq, { groups: groupProbe(root, extra) });
			return groupIdOf(groupSeq);
		},
		subgraph(root) {
			const nodeTaken = globalNodeIds(root);
			const recordTaken = new Set(root.subgraphs.map((s) => s.id));
			let seq = subgraphSeq;
			let id;
			do {
				seq += 1;
				id = subgraphIdOf(seq);
			} while (nodeTaken.has(id) || recordTaken.has(id));
			subgraphSeq = seq;
			return {
				id,
				seq
			};
		}
	};
}
/** 边查重域（根+累积图的全容器边集）。 */
function edgeProbe(root, extra) {
	const edges = [...root.edges, ...extra?.edges ?? []];
	for (const sub of root.subgraphs) edges.push(...sub.edges);
	return edges;
}
/** 组查重域（根+累积图的全容器组集）。 */
function groupProbe(root, extra) {
	const groups = [...root.groups, ...extra?.groups ?? []];
	for (const sub of root.subgraphs) groups.push(...sub.groups);
	return groups;
}
//#endregion
//#region src/svelte/command-actions.ts
/** 命令面（票 14）：controller 的命令注册制门面——kernel 命令表（数据+纯查询，
* commands.ts）+内建命令执行体（宿主回调注入——layout-actions/dispatch-loop 先例）
* +绑定改写。命令与绑定分离（spec 命令注册制契约）：绑定只指命令 id，可先于命令
* 注册存在（恢复存档次序自由）。
* 内建执行体两类：无头可执行（undo/redo/剪贴板内存路/分组/子图/Delete·Escape=
* 机内别名——重派发同一内核事件，交互机仍是语义单源）；量测/系统桥类（fit-view
* 量容器、copy/paste 桥系统剪贴板）无头缺省为 no-op 占位，CanvasView 挂载时经
* setRunner 覆写（渲染层职责——门面无头零 DOM）。 */
/** 键盘缩放步进因子（票 50 票内定）：×1.2/按——与滚轮一档 1.105 相邻偏粗的键面档。 */
var KEYBOARD_ZOOM_FACTOR = 1.2;
/** 内建命令 id 常量（宿主覆写/绑定的引用面；默认键位表指涉同款）。 */
var BUILTIN_COMMANDS = {
	undo: "fl:undo",
	redo: "fl:redo",
	copy: "fl:copy",
	paste: "fl:paste",
	duplicate: "fl:duplicate",
	deleteSelection: "fl:delete-selection",
	cancelGesture: "fl:cancel-gesture",
	fitView: "fl:fit-view",
	autoLayout: "fl:auto-layout",
	groupToggle: "fl:group-toggle",
	convertSubgraph: "fl:convert-subgraph",
	selectNext: "fl:select-next",
	selectPrev: "fl:select-prev",
	nudgeUp: "fl:nudge-up",
	nudgeDown: "fl:nudge-down",
	nudgeLeft: "fl:nudge-left",
	nudgeRight: "fl:nudge-right",
	nudgeUpLarge: "fl:nudge-up-large",
	nudgeDownLarge: "fl:nudge-down-large",
	nudgeLeftLarge: "fl:nudge-left-large",
	nudgeRightLarge: "fl:nudge-right-large",
	activateSelection: "fl:activate-selection",
	zoomIn: "fl:zoom-in",
	zoomOut: "fl:zoom-out",
	/** 画布出口（票 03）：DOM 焦点转移；无头 no-op，CanvasView 挂载时覆写。 */
	exitCanvas: "fl:exit-canvas",
	exitCanvasBackward: "fl:exit-canvas-backward"
};
/** 只读姿态下按 id 拦死的内建编辑命令（票 14 §4，票 08 定稿；票 03 增 duplicate）：
* undo/redo/paste/duplicate/delete/group-toggle/convert-subgraph/auto-layout+nudge×8。
* **按 id 拦**——即便宿主 setRunner/register 覆写了执行体也拦（返回 false=未执行）；
* 其余命令（copy/fit-view/cancel-gesture/遍历/激活/缩放）与一切宿主注册命令照跑
* （宿主可查 isReadOnly() 自定处置）。 */
var READ_ONLY_BLOCKED_IDS = /* @__PURE__ */ new Set([
	BUILTIN_COMMANDS.undo,
	BUILTIN_COMMANDS.redo,
	BUILTIN_COMMANDS.paste,
	BUILTIN_COMMANDS.duplicate,
	BUILTIN_COMMANDS.deleteSelection,
	BUILTIN_COMMANDS.groupToggle,
	BUILTIN_COMMANDS.convertSubgraph,
	BUILTIN_COMMANDS.autoLayout,
	BUILTIN_COMMANDS.nudgeUp,
	BUILTIN_COMMANDS.nudgeDown,
	BUILTIN_COMMANDS.nudgeLeft,
	BUILTIN_COMMANDS.nudgeRight,
	BUILTIN_COMMANDS.nudgeUpLarge,
	BUILTIN_COMMANDS.nudgeDownLarge,
	BUILTIN_COMMANDS.nudgeLeftLarge,
	BUILTIN_COMMANDS.nudgeRightLarge
]);
/** 无头占位（fit-view 量容器/activate-selection 需屏幕坐标——CanvasView setRunner 覆写）。 */
var noMeasure = () => {};
/** 命令面基座十命令（票 14/23；无头可执行体=门面闭包，Delete/Escape=机内别名）。 */
function commandBuiltins(host) {
	return [
		{
			id: BUILTIN_COMMANDS.undo,
			label: "撤销",
			run: () => host.undo()
		},
		{
			id: BUILTIN_COMMANDS.redo,
			label: "重做",
			run: () => host.redo()
		},
		{
			id: BUILTIN_COMMANDS.copy,
			label: "复制选区",
			run: () => host.copySelection()
		},
		{
			id: BUILTIN_COMMANDS.paste,
			label: "粘贴",
			run: () => host.paste()
		},
		{
			id: BUILTIN_COMMANDS.duplicate,
			label: "复制选区并偏移",
			run: () => host.duplicateSelection()
		},
		{
			id: BUILTIN_COMMANDS.deleteSelection,
			label: "删除选中",
			run: () => host.dispatchKey("Delete")
		},
		{
			id: BUILTIN_COMMANDS.cancelGesture,
			label: "取消手势/清空选区",
			run: () => host.dispatchKey("Escape")
		},
		{
			id: BUILTIN_COMMANDS.fitView,
			label: "适配全图",
			run: noMeasure
		},
		{
			id: BUILTIN_COMMANDS.exitCanvas,
			label: "离开画布（向前）",
			run: noMeasure
		},
		{
			id: BUILTIN_COMMANDS.exitCanvasBackward,
			label: "离开画布（向后）",
			run: noMeasure
		},
		{
			id: BUILTIN_COMMANDS.autoLayout,
			label: "自动排布",
			run: () => host.autoLayout()
		},
		{
			id: BUILTIN_COMMANDS.groupToggle,
			label: "成组/解组",
			run: () => host.toggleGroupSelection()
		},
		{
			id: BUILTIN_COMMANDS.convertSubgraph,
			label: "转为子图",
			run: () => host.convertSelectionToSubgraph()
		}
	];
}
/** nudge 基档四命令（票 50：方向键无修饰=1px——**固定行为命令**，Shift 大步语义在
* 绑定表非执行体；锁定节点让位同拖动面放行——票 36 布局半边）。 */
function nudgeBuiltins(host) {
	return [
		{
			id: BUILTIN_COMMANDS.nudgeUp,
			label: `上移 1px`,
			run: () => host.nudgeSelection(0, -1)
		},
		{
			id: BUILTIN_COMMANDS.nudgeDown,
			label: `下移 1px`,
			run: () => host.nudgeSelection(0, 1)
		},
		{
			id: BUILTIN_COMMANDS.nudgeLeft,
			label: `左移 1px`,
			run: () => host.nudgeSelection(-1, 0)
		},
		{
			id: BUILTIN_COMMANDS.nudgeRight,
			label: `右移 1px`,
			run: () => host.nudgeSelection(1, 0)
		}
	];
}
/** nudge 大步四命令（票 50：Shift+方向=10px 档——RF 同款肌肉记忆，票 47 裁 3）。 */
function nudgeLargeBuiltins(host) {
	return [
		{
			id: BUILTIN_COMMANDS.nudgeUpLarge,
			label: `上移 10px`,
			run: () => host.nudgeSelection(0, -10)
		},
		{
			id: BUILTIN_COMMANDS.nudgeDownLarge,
			label: `下移 10px`,
			run: () => host.nudgeSelection(0, 10)
		},
		{
			id: BUILTIN_COMMANDS.nudgeLeftLarge,
			label: `左移 10px`,
			run: () => host.nudgeSelection(-10, 0)
		},
		{
			id: BUILTIN_COMMANDS.nudgeRightLarge,
			label: `右移 10px`,
			run: () => host.nudgeSelection(10, 0)
		}
	];
}
/** 遍历/激活/缩放命令（票 50：Tab/Enter/± 的执行体；激活无头占位待渲染层覆写）。 */
function keyboardNavBuiltins(host) {
	return [
		{
			id: BUILTIN_COMMANDS.selectNext,
			label: "选中下一节点",
			run: () => host.selectAdjacent(1)
		},
		{
			id: BUILTIN_COMMANDS.selectPrev,
			label: "选中上一节点",
			run: () => host.selectAdjacent(-1)
		},
		{
			id: BUILTIN_COMMANDS.activateSelection,
			label: "激活选中（双击等效）",
			run: noMeasure
		},
		{
			id: BUILTIN_COMMANDS.zoomIn,
			label: "放大",
			run: () => host.zoomBy(KEYBOARD_ZOOM_FACTOR)
		},
		{
			id: BUILTIN_COMMANDS.zoomOut,
			label: "缩小",
			run: () => host.zoomBy(1 / KEYBOARD_ZOOM_FACTOR)
		}
	];
}
var CommandActions = class {
	table;
	host;
	constructor(host) {
		this.host = host;
		this.table = createCommandTable([
			...commandBuiltins(host),
			...nudgeBuiltins(host),
			...nudgeLargeBuiltins(host),
			...keyboardNavBuiltins(host)
		], DEFAULT_KEY_BINDINGS);
	}
	/** 声明/覆写命令（同 id=替换整条记录——宿主覆写内建或自家命令不碰库码）。 */
	register(command) {
		this.table.register(command);
	}
	/** 只换执行体（元数据不动）——渲染层覆写量测/系统桥类执行体的单点；未知 id
	* fail-loud（id 拼错必须在覆写期暴露）。 */
	setRunner(id, run) {
		const record = this.table.lookup(id);
		if (record === void 0) throw new Error(`命令未注册：${id}（先 commands.register 注册或核对 id 拼写）`);
		this.table.register({
			...record,
			run
		});
	}
	/** 执行命令：命中即跑（返回 true）；未注册 id 返回 false（绑定先于注册的路）。
	* 只读姿态下内建编辑命令按 id 拦（返回 false，setRunner 覆写亦拦——票 14）。 */
	executeCommand(id) {
		if (this.host.isReadOnly?.() === true && READ_ONLY_BLOCKED_IDS.has(id)) return false;
		const record = this.table.lookup(id);
		if (record === void 0) return false;
		record.run();
		return true;
	}
	all() {
		return this.table.all();
	}
	/** 声明/改写绑定（同组合键+作用域=覆写——宿主换键位单点；作用域缺省画布聚焦域；
	* condition 缺省=恒生效，给条件名则受 setCondition 开关约束——票 02）。 */
	bind(combo, commandId, scope = "canvas", condition) {
		const binding = {
			combo,
			commandId,
			scope
		};
		if (condition !== void 0) binding.condition = condition;
		this.table.bind(binding);
	}
	unbind(combo, scope = "canvas") {
		this.table.unbind(combo, scope);
	}
	match(combo, scope = "canvas") {
		return this.table.match(combo, scope);
	}
	/** 条件生效开关（票 02）：缺省全开；关闭只让携该条件的绑定不参与 match，
	* 绑定仍在表里（bindings() 照列）、executeCommand 不受影响。 */
	setCondition(name, enabled) {
		this.table.setCondition(name, enabled);
	}
	isConditionEnabled(name) {
		return this.table.isConditionEnabled(name);
	}
	/** 当前绑定表（拷贝——serializeKeyBindings 存档单源）。 */
	bindings() {
		return this.table.bindings();
	}
};
//#endregion
//#region src/svelte/dispatch-guard.ts
/** 指针三式判定：对版本化可辨识联合显式列举（不做事由前缀字符串嗅探）。 */
function isPointerEvent(event) {
	return event.type === "pointer-down" || event.type === "pointer-move" || event.type === "pointer-up";
}
/** 镜头手势占用指针判定（选区机/连线机共用的分流守卫单点）：
* 空格按住或平移中的按下/移动归镜头；结束平移的那次松开归镜头（多键交错不串结算）。 */
function panOccupied(event, prevMachine, nextMachine) {
	if (!isPointerEvent(event)) return false;
	if (event.type !== "pointer-up") return nextMachine.spaceDown || nextMachine.panning;
	return prevMachine.panning || nextMachine.panning;
}
//#endregion
//#region src/svelte/dispatch-context.ts
var ESCAPE_KEY = "Escape";
var ContextMenuObserver = class {
	host;
	/** 开面态（渲染层经 DispatchLoop.contextMenu 观察读；undefined=未开）。 */
	state;
	constructor(host) {
		this.host = host;
	}
	/** 旁路路由：contextmenu 归本观察面；开面期 Escape 归关菜单。返回是否终局处置。 */
	route(event) {
		if (event.type === "contextmenu") {
			this.open(event);
			return true;
		}
		if (event.type === "key-down" && event.key === ESCAPE_KEY && this.state !== void 0) {
			this.close();
			return true;
		}
		return false;
	}
	/** 菜单开面收场（渲染层关闭交互的外点/Esc/点项终局都汇此单点；未开 no-op）。 */
	close() {
		if (this.state === void 0) return;
		this.state = void 0;
		this.host.notify();
	}
	/** 静默收场（票 31/13 复核 P1：只读翻转等程序化收场用）：只清开面态、不通知——
	* 通知归调用方合并一次发（settleReadOnly 契约），调用方不必伸手改 state。 */
	closeSilent() {
		this.state = void 0;
	}
	/** contextmenu 观察（让位两吞→命中解析→Windows 改选→开面；不改图零快照）。 */
	open(event) {
		if (this.yielded()) return;
		const hit = resolveContextHit(this.host.viewport(), this.host.world(this.host.view()), event);
		this.reselect(event, hit);
		this.state = {
			hit,
			screen: {
				x: event.x,
				y: event.y
			}
		};
		this.host.notify();
	}
	/** 让位两吞（票 31 件 4）：四机手势在途（对齐 ComfyUI 拖动不弹）+空格平移态。 */
	yielded() {
		return this.host.machine().panning || this.host.machine().spaceDown || this.host.selection().gesture.kind !== "idle" || this.host.link().gesture.kind !== "idle" || this.host.reroute().gesture.kind !== "idle";
	}
	/** 右键改选 Windows 规则（票 31 件 5，票 27 追加裁定）：命中节点/端口且在选区
	* 外→喂既有 select 面一次左键点选（按下+松开一对——松开收拖动手势；同坐标同
	* 几何源必中同一节点，端口锚点在节点矩形内）；命中空白/边/reroute/组框不动
	* 选区。无位移零快照（commit 同引用被忽略）、零 semanticHash 扰动——选区=交互态。
	* 增选修饰随事件（ctrl 右键=并入，与左键同语义）。 */
	reselect(event, hit) {
		if (hit.kind !== "node" && hit.kind !== "port") return;
		if (this.host.selection().selected.has(hit.nodeId)) return;
		this.host.applySelection({
			type: "pointer-down",
			x: event.x,
			y: event.y,
			button: 0,
			modifiers: event.modifiers
		});
		this.host.applySelection({
			type: "pointer-up",
			x: event.x,
			y: event.y,
			modifiers: event.modifiers
		});
	}
};
//#endregion
//#region src/svelte/selection-dispatch.ts
/** 选区机派发世界（票 08 自 dispatch-loop 抽出守 400 行红线）：镜头手势占用指针时
* 不喂（panOccupied 单点守卫——多键交错不串结算，其余松开照喂防空格中途按下滞留
* 手势）。图效果按手势级快照粒度落账：容器写回（含级联 prune）逐帧进行；commit
* =true 恰 commit 一张快照（否则暂存不入队）。票 08：拖动帧先取候选场喂 world.snap，
* 结果参考线写回协作者槽（与图同批通知）。zero 依赖注入（host/视口/锁/只读一包）
* ——派发环只留一行委托。 */
/** 选区机单事件落账：返回新选区机状态（图/快照副作用经 host）。 */
function applySelectionEvent(context, dispatch) {
	const { host } = context;
	const { event } = dispatch;
	if (panOccupied(event, dispatch.prevMachine, dispatch.nextMachine)) return dispatch.state;
	if (event.type === "pointer-down") host.setSnapGuides([]);
	const view = host.view();
	const gesture = dispatch.state.gesture;
	const movingIds = gesture.kind === "drag" ? gesture.ids : gesture.kind === "duplicate-pending" ? dispatch.state.selected : void 0;
	const snap = event.type === "pointer-move" && movingIds !== void 0 ? host.snapArena(movingIds) : void 0;
	const result = reduceSelectionEvent(dispatch.state, {
		graph: view,
		viewport: context.viewport,
		registry: host.registry,
		subgraphs: view.subgraphs,
		locks: context.locks,
		readOnly: context.readOnly,
		edgeShape: context.edgeShape,
		duplicate: host.duplicate,
		snap
	}, event);
	if (result.graph !== view) host.writeView(result.graph);
	if (result.guides !== void 0) host.setSnapGuides(result.guides);
	if (result.commit) host.commit();
	return result.state;
}
//#endregion
//#region src/svelte/input-props.ts
/** 指针缺省（spec §4.1）：plain 空画布拖=平移，框选修饰键=Ctrl。 */
var DEFAULT_INPUT_POINTER = {
	emptyDrag: "pan",
	boxModifier: "ctrl"
};
/** 部分对象→完整配置：**未指定的键取缺省，不沿用上一次值**（声明式语义——
* 部分指定只覆盖指定项，其余按缺省解析；显式 `undefined` 同未指定）。 */
function resolveInputPointer(pointer) {
	return {
		emptyDrag: pointer?.emptyDrag ?? DEFAULT_INPUT_POINTER.emptyDrag,
		boxModifier: pointer?.boxModifier ?? DEFAULT_INPUT_POINTER.boxModifier
	};
}
//#endregion
//#region src/svelte/dispatch-loop.ts
var DispatchLoop = class {
	host;
	machineState = initialViewportMachineState();
	selectionState = initialSelectionMachineState();
	linkState = initialLinkMachineState();
	rerouteState = initialRerouteMachineState();
	viewport;
	/** 右键菜单旁挂观察（票 31；票 13 抽件守 400 行——开面态/旁路路由归 dispatch-context）。 */
	context;
	/** 结构面锁单解析形（票 36 旁边声明）：连线/选区机喂机世界与命令面共读；
	* reroute 机不消费（拐点=布局半边照旧）。setNodeLocks 单点写入，零通知零快照。 */
	locks;
	/** 连接校验单（票 51 旁边声明）：连线机喂机世界与落位命令面共读（合法判单源
	* linkDropAllowed 的注入面）；reroute 机不消费。setConnectionRules 单点写入，
	* 零通知零快照。 */
	rules;
	/** 边形状全局缺省（票 52 旁边带）：reroute 机命中跟形状连带消费（每边生效形状
	* =from 侧词表>此缺省>'bezier'）；连线机不消费。setEdgeShape 单点写入零通知。 */
	edgeShape;
	/** 只读姿态（票 14 旁边声明）：真源在 controller（setReadOnly 单点写入本镜像）；
	* 喂三机世界作 readOnly 参数——机保持纯函数。翻转收场见 settleReadOnly。 */
	readOnly = false;
	/** 缩放锁定镜像（票 04 旁边声明）：真源在 ViewportCommands（setZoomLocked 单点
	* 写入本镜像）；锁定中 wheel 事件（含触控板捏合的 ctrl+wheel）不喂视口机——
	* 缩放被拦，其余三机本就不认 wheel。平移/框选/节点定位不经 wheel，照旧。 */
	zoomLocked = false;
	/** 输入指针配置（票 04 旁边声明）：渲染层声明式槽写入、空白拖动路由只读；缺省
	* pan/ctrl。setInputPointer 单点写入零通知零快照（setEdgeShape 同款——输入配置
	* 非图数据）。 */
	inputPointer = resolveInputPointer(void 0);
	constructor(initialViewport, host) {
		this.host = host;
		this.viewport = initialViewport;
		this.context = new ContextMenuObserver({
			view: () => this.host.view(),
			viewport: () => this.viewport,
			world: (view) => this.machineWorld(view),
			machine: () => this.machineState,
			selection: () => this.selectionState,
			link: () => this.linkState,
			reroute: () => this.rerouteState,
			applySelection: (event) => this.applySelectionEvent(event, this.machineState, this.machineState),
			notify: () => this.host.notify()
		});
	}
	/** 右键菜单开面态（getContextMenuState 观察读；undefined=未开）。 */
	get contextMenu() {
		return this.context.state;
	}
	/** 锁单写入（两形归一；undefined/空形状=无锁 opt-out——交互零变化基线）。 */
	setLocks(input) {
		this.locks = resolveNodeLocks(input);
	}
	/** 校验单写入（空形状归一；undefined=opt-out 交互零变化——setLocks 同款零通知）。 */
	setRules(input) {
		this.rules = resolveConnectionRules(input);
	}
	/** 边形状全局缺省写入（undefined='bezier' 基线——零通知零快照，渲染配置非图数据）。 */
	setEdgeShape(shape) {
		this.edgeShape = shape;
	}
	/** 输入指针配置写入（票 04）：部分对象按缺省归一（未指定键取缺省非沿用旧值）；
	* undefined=缺省 pan/ctrl。零通知零快照（输入配置非图数据）。 */
	setInputPointer(pointer) {
		this.inputPointer = resolveInputPointer(pointer);
	}
	/** 左键空白判定（票 04）：与右键菜单同源复合命中（端口→节点→中继点→边→组→
	* 空白），喂完整 machineWorld（锁单/校验单/边形状齐全）——不另建部分 LinkWorld，
	* 免边形状/锁面漂移误判。 */
	contextHitAt(x, y) {
		return resolveContextHit(this.viewport, this.machineWorld(this.host.view()), {
			x,
			y
		});
	}
	/** 边选中查询（票 13）：图序投影（图序非点选序、边对象同引用；空集空数组）。 */
	getSelectedEdges() {
		return selectedEdges(this.host.view(), this.selectionState.edges ?? EMPTY_EDGES);
	}
	/** 程序化边选中（票 13）：迁移单源 selectEdgeSelection——未知/无变化 false（零通知）；恒零图变零快照。 */
	selectEdge(edgeId, additive = false) {
		const next = selectEdgeSelection(this.selectionState, this.host.view(), edgeId, additive);
		if (next === void 0) return false;
		this.selectionState = next;
		this.host.notify();
		return true;
	}
	/** 清空边选中（票 14 edgeHidden 进入路）：只清边集、节点选区与在途手势保留；
	* 选区是交互态——零图变零快照，确有变化才通知一次。 */
	clearEdgeSelection() {
		if ((this.selectionState.edges?.size ?? 0) === 0) return false;
		this.selectionState = {
			...this.selectionState,
			edges: EMPTY_EDGES
		};
		this.host.notify();
		return true;
	}
	/** 静默落镜头（导航复原/适配路——通知归导航收口一次发）。 */
	setViewportSilent(viewport) {
		this.viewport = viewport;
	}
	/** 只读翻转收场（票 14 §3「立即生效并收场」）：不偷偷改图、也不偷偷吞掉已经
	* 发生的改动——拖动/reroute 按「松手」语义收尾（已产生位移落恰一张快照，
	* reroute 新插点保留）；连线手势直接中止（全程零写入）；框选取消（选区不变）；
	* 右键菜单静默关闭。通知归 controller.setReadOnly 合并一次发（本方法零通知）。 */
	settleReadOnly() {
		this.host.setSnapGuides([]);
		const selection = this.selectionState;
		if (selection.gesture.kind === "drag") {
			this.selectionState = {
				...selection,
				gesture: { kind: "idle" }
			};
			this.host.commit();
		} else if (selection.gesture.kind === "box" || selection.gesture.kind === "duplicate-pending") this.selectionState = {
			...selection,
			gesture: { kind: "idle" }
		};
		if (this.rerouteState.gesture.kind !== "idle") this.settleReroute();
		if (this.linkState.gesture.kind === "drag") this.linkState = {
			...this.linkState,
			gesture: { kind: "idle" }
		};
		this.context.closeSilent();
	}
	/** reroute 收场（松手语义单源=既有 pointer-up 分支：新插留点/抓点未动删点/
	* 拖动过保留，均恰一次 commit 信号）。 */
	settleReroute() {
		const view = this.host.view();
		const result = reduceRerouteEvent(this.rerouteState, this.machineWorld(view), {
			type: "pointer-up",
			x: 0,
			y: 0,
			modifiers: []
		});
		this.rerouteState = result.state;
		if (result.graph !== view) this.host.writeView(result.graph);
		if (result.commit) this.host.commit();
	}
	/** 归一化输入事件派发进内核交互机（票 01 起唯一入口；通知去抖单点）。
	* contextmenu（契约 v2）与菜单开面期的 Escape 经 bypass 旁路——四机不认前者、
	* 菜单开着时后者归关菜单（不清选区）。缩放锁定（票 04）在旁路后拦 wheel：滚轮/
	* 捏合不进视口机（零视口变化零通知），平移/框选/节点定位照旧。 */
	dispatch(event) {
		if (this.context.route(event)) return;
		if (this.zoomBlocked(event)) return;
		const before = this.snapshot();
		const viewResult = reduceViewportEvent(before.machine, before.viewport, event, this.host.limits);
		this.machineState = viewResult.state;
		this.viewport = viewResult.viewport;
		if (!this.applyRerouteEvent(event, before.machine, viewResult.state)) {
			if (!this.applyLinkEvent(event, before.machine, viewResult.state)) this.applySelectionEvent(event, before.machine, viewResult.state);
		}
		if (this.changedSince(before)) this.host.notify();
	}
	/** 派发前六引用快照（graph/viewport/四机态——通知去抖对照面）。 */
	snapshot() {
		return {
			graph: this.host.view(),
			viewport: this.viewport,
			machine: this.machineState,
			selection: this.selectionState,
			link: this.linkState,
			reroute: this.rerouteState
		};
	}
	/** 任一引用变化才通知（无变化零通知——订阅去抖契约）。 */
	changedSince(before) {
		return this.host.view() !== before.graph || this.viewport !== before.viewport || this.machineState !== before.machine || this.selectionState !== before.selection || this.linkState !== before.link || this.rerouteState !== before.reroute;
	}
	/** reroute 机派发（票 11，链首）：镜头手势占用指针时不喂（panOccupied 单点守卫）。
	* 返回是否「消费」本事件——边路径/中继点按压起拖即消费（link/selection 不得
	* 同一下：按压不落框选）；手势存续期指针流与 Escape 均归本机；按压命中节点/
	* 端口自查让位（选区机/连线机域）。图效果按手势级快照粒度落账。 */
	applyRerouteEvent(event, prevMachine, nextMachine) {
		const before = this.rerouteState.gesture.kind;
		if (panOccupied(event, prevMachine, nextMachine)) return before !== "idle";
		const view = this.host.view();
		const result = reduceRerouteEvent(this.rerouteState, this.machineWorld(view), event);
		const after = result.state.gesture.kind;
		this.rerouteState = result.state;
		if (result.graph !== view) this.host.writeView(result.graph);
		if (result.commit) this.host.commit();
		if (before === "pending" && after === "drag") this.cancelBoxSelection();
		if (before === "pending" && event.type === "key-down") return true;
		return result.consumed === true || after === "drag" || before === "drag";
	}
	/** pending 越阈转 drag：选区机若因未注册回退边按压起了框选，立即收场（拖点期间
	* 不滞留框选手势；可选中边的选区机手势本就 idle——票 13）。 */
	cancelBoxSelection() {
		if (this.selectionState.gesture.kind !== "box") return;
		this.selectionState = {
			...this.selectionState,
			gesture: { kind: "idle" }
		};
	}
	/** 喂机世界（连线机/reroute 机共用的容器视图投影——同形单点；类型标注
	* LinkWorld——与 placement.linkWorldOf 同形由类型契约钉死防漂移；票 51 增校验单
	* 贯入——连线机吃、reroute 机不吃[LinkWorld 可选带]；票 52 增边形状缺省——
	* reroute 机命中跟形状吃、连线机不吃）。 */
	machineWorld(view) {
		return {
			graph: view,
			viewport: this.viewport,
			registry: this.host.registry,
			subgraphs: view.subgraphs,
			locks: this.locks,
			rules: this.rules,
			edgeShape: this.edgeShape,
			readOnly: this.readOnly
		};
	}
	/** 连线机派发（票 03）：镜头手势占用指针时不喂（panOccupied 单点守卫）。
	* 返回是否「消费」本事件——端口热区的 pointer-down 起连线手势即消费（选区机
	* 不得同一下，点端口不落节点拖动）；手势存续期指针流与 Escape 均归连线机
	* （中止优先于清选区；Delete 等其余键不致图在手势中途被改）。空白落点终局经
	* onLinkEmptyDrop 钩子交渲染层开搜索面板（拖线落位路）。 */
	applyLinkEvent(event, prevMachine, nextMachine) {
		const active = this.linkState.gesture.kind === "drag";
		if (panOccupied(event, prevMachine, nextMachine)) return active;
		const view = this.host.view();
		const result = reduceLinkEvent(this.linkState, this.machineWorld(view), event);
		this.linkState = result.state;
		if (result.graph !== view) this.host.writeView(result.graph);
		if (result.commit) this.host.commit();
		if (result.outcome?.kind === "empty") this.host.onLinkEmptyDrop()?.(result.outcome.origin, result.outcome.at);
		return active || this.linkState.gesture.kind === "drag";
	}
	/** 选区机派发（票 08 委托 selection-dispatch.ts——世界装配/参考线写入同批落账）：
	* 镜头手势占用指针时不喂；图效果按手势级快照粒度（容器写回逐帧、commit 一张）。 */
	applySelectionEvent(event, prevMachine, nextMachine) {
		this.selectionState = applySelectionEvent({
			host: this.host,
			viewport: this.viewport,
			locks: this.locks,
			readOnly: this.readOnly,
			edgeShape: this.edgeShape
		}, {
			state: this.selectionState,
			event,
			prevMachine,
			nextMachine
		});
	}
	/** 缩放锁定拦截（票 04）：wheel（含触控板捏合的 ctrl+wheel）不进视口机；其余
	* 事件不受锁定影响（平移/框选/节点定位不经 wheel）。 */
	zoomBlocked(event) {
		return this.zoomLocked && event.type === "wheel";
	}
	/** 菜单开面收场（票 31 渲染层汇点——实现归 dispatch-context，未开 no-op）。 */
	closeContextMenu() {
		this.context.close();
	}
};
//#endregion
//#region src/svelte/keyboard-actions.ts
/** 键盘面命令执行体（票 50，票 47 裁 6 命令表路径）：遍历（fl:select-next/prev）/
* nudge（fl:nudge-*, 1px 与 10px 两档）两族的门面侧实现——LayoutCommands 同款 deps
* 注入模块（kernel 纯函数住 selection.ts，本层收口选区写/快照粒度）。缩放（fl:zoom-
* in/out）票 04 起归视口命令协作件（ViewportCommands.zoomBy），命令面直连门面
* zoomBy——键位/按钮/宿主 API 同一实现，本类不再持第二套锚点数学。
* 两面快照口径：遍历=零快照零图变化（选区=交互态）；nudge=恰一张快照可撤销（命令
* 式位移，与拖动面同粒度）。锁定节点 nudge 让位语义同拖动面（票 36 布局半边放行
* ——锁拦存在性/连接不拦挪位，moveNodes 全集平移）。 */
var KeyboardActions = class {
	deps;
	constructor(deps) {
		this.deps = deps;
	}
	/** Tab/Shift+Tab 遍历：kernel traverseSelection 单源（图序末位锚步进、循环 wrap、
	* 无选区=图序首/末）；结果与现选区同内容=零写零通知（单节点环回自身档）。 */
	selectAdjacent(step) {
		const current = this.deps.selected();
		const next = traverseSelection(this.deps.view().nodes, current, step);
		if (next === void 0) return false;
		if (next.size === current.size && [...next].every((id) => current.has(id))) return false;
		this.deps.setSelection(next);
		this.deps.notify();
		return true;
	}
	/** 方向键 nudge：选中集整体位移（图坐标域增量），恰一张快照可撤销（拖动面同
	* 让位语义——锁定者照移）；空选区/零位移零快照零通知返回 false。 */
	nudgeSelection(dx, dy) {
		const selected = this.deps.selected();
		if (selected.size === 0 || dx === 0 && dy === 0) return false;
		const view = this.deps.view();
		const next = moveNodes(view, selected, dx, dy);
		if (next === view) return false;
		this.deps.mutate(next);
		return true;
	}
};
//#endregion
//#region src/svelte/layout-actions.ts
var LayoutCommands = class {
	host;
	constructor(host) {
		this.host = host;
	}
	/** 六轴对齐（选区包围盒基准）。 */
	align(axis) {
		return this.commit(alignNodes(this.host.source(), this.host.view(), this.host.selected(), axis));
	}
	/** 等间隙分布（水平/垂直，首末不动）。 */
	distribute(axis) {
		return this.commit(distributeNodes(this.host.source(), this.host.view(), this.host.selected(), axis));
	}
	/** 整图自动排布（当前容器全部节点）：默认 L→R（票 23 owner 裁定——ComfyUI 流
	* 向）；{direction:'tb'} 显式回票 13 原纵向语义。 */
	autoLayout(options) {
		return this.commit(autoLayoutNodes(this.host.source(), this.host.view(), void 0, options));
	}
	/** 选区自动排布（分组域=点组框选全体成员后走此路，不设第三方法——票内裁定）；
	* 方向语义同 autoLayout。 */
	autoLayoutSelection(options) {
		return this.commit(autoLayoutNodes(this.host.source(), this.host.view(), this.host.selected(), options));
	}
	/** 既有节点局部重码一列（票 16）：名单序即列序、只动名单内、不清 reroute；
	* 命令式收口同 align/distribute（no-op 同引用、零快照返回 false）。 */
	stack(ids, options) {
		return this.commit(stackNodes(this.host.source(), this.host.view(), ids, options));
	}
	/** Ctrl+G 分岔（选中集 ⊆ 某组=解组；否则非空成组偷员）；空选区 false 零快照。 */
	toggleGroup() {
		const next = toggleGroup(this.host.source(), this.host.view(), (g) => this.host.nextGroupId(g), this.host.selected());
		if (next === void 0) return false;
		this.host.mutate(next);
		return true;
	}
	/** 涉及组重适配（FitGroupToContents 选集版）；返回适配组数（0=零快照）。 */
	fitGroups() {
		const { graph, changed } = fitSelectedGroupsToContents(this.host.source(), this.host.view(), this.host.selected());
		if (changed > 0) this.host.mutate(graph);
		return changed;
	}
	/** 分组折叠/展开 toggle（票 10，折叠钮/双击组头两入口共用；票 11 并入让位）：
	* 图效果 = collapseGroupLayout 纯函数——折叠按 28px 行/列带推动同排右侧/同列下方
	* 后继（锁定不推、碰撞放弃该轴），展开从压缩相位反解并保留手动位置；折叠态与让位
	* 记录同一次 mutate ⇒ 恰一张快照（undo 回相位+原位）。未知组同引用=零快照 false。
	* 只读姿态由门面拦截（命令式方法不进内核输入契约）。 */
	toggleGroupCollapsed(groupId) {
		return this.commit(collapseGroupLayout(this.host.view(), groupId, {
			source: this.host.source(),
			locks: this.host.locks()
		}).graph);
	}
	/** 组框缩放与成员归属结算（票 12）：框几何+成员籍一次同值提交（恰一张快照），
	* 锁定/他组/容器域规则归内核；折叠组/未知组/无变化同引用=零快照 false。 */
	resizeGroup(groupId, bounds) {
		return this.commit(resizeGroupToBounds(this.host.source(), this.host.view(), {
			groupId,
			bounds,
			locks: this.host.locks?.()
		}));
	}
	/** no-op 同引用契约：零快照零订阅返回 false。 */
	commit(next) {
		if (next === this.host.view()) return false;
		this.host.mutate(next);
		return true;
	}
};
//#endregion
//#region src/svelte/subgraph-actions.ts
/** 取号分配→记录名分器（subgraph-N 命名——kernel subgraphDefaultName 单源；
* 门面装配行瘦身助手）。 */
function subgraphAllocOf(alloc) {
	return {
		id: alloc.id,
		name: subgraphDefaultName(alloc.seq)
	};
}
var SubgraphCommands = class {
	host;
	constructor(host) {
		this.host = host;
	}
	/** 选中集→转换 plan（kernel 纯函数；空选区/全保留型 undefined；票 36 涉锁
	* undefined——过滤转换会重构冻结边界边[跨界存储边必拆配对]，无法只转可转的）。 */
	plan() {
		const view = this.host.view();
		if (subgraphConversionLocked(this.host.locks(), view, this.host.selected())) return void 0;
		return convertSelectionToSubgraph(this.host.source(), view, this.host.selected(), {
			subgraph: () => this.host.allocSubgraph(),
			node: () => this.host.allocNode(),
			edge: () => this.host.allocEdge()
		});
	}
};
//#endregion
//#region src/svelte/clipboard.ts
var MSG_WRITE_FAILED = "flowloom: 选区复制写入系统剪贴板失败（本页内部缓存仍可粘贴）";
var MSG_READ_FAILED = "flowloom: 系统剪贴板读取失败（回退本页内部复制缓存）";
function systemClipboard() {
	return typeof navigator !== "undefined" ? navigator.clipboard : void 0;
}
/** fl:copy 执行体：文本既写系统剪贴板（跨标签页粘贴的桥）也存门面内部缓存（本页
* 粘贴回退源）。写失败（权限拒绝等）记日志不中断——内部缓存已存，本页粘贴不受影响。 */
function copyToSystemClipboard(controller) {
	const text = controller.copySelection();
	if (text === void 0) return;
	const clipboard = systemClipboard();
	if (clipboard === void 0) return;
	clipboard.writeText(text).catch((cause) => console.warn(MSG_WRITE_FAILED, { cause }));
}
/** fl:paste 执行体：系统剪贴板文本优先（跨标签页/跨应用），读不到才回退门面内部
* 缓存；读得到的内容（含空串/非本库格式）原样交门面——拒绝面自收束为 no-op 不炸。 */
async function pasteFromSystemClipboard(controller) {
	let text;
	const clipboard = systemClipboard();
	if (clipboard === void 0) {
		controller.paste();
		return;
	}
	try {
		text = await clipboard.readText();
	} catch (cause) {
		console.warn(MSG_READ_FAILED, { cause });
	}
	controller.paste(text);
}
/** 剪贴板状态对（票 05 立面，票 21 自 controller 搬入本模块守 400 行红线）：
* 本页复制缓存（copySelection 存文本——系统剪贴板不可得时的粘贴回退源）与
* 连续粘贴计数（落点逐次偏移的序号，复制时归零、undo 不回退——票 05 契约）。 */
var Pasteboard = class {
	host;
	text;
	seq = 0;
	constructor(host) {
		this.host = host;
	}
	/** 复制选中集→版本化 JSON 文本（空选区 undefined）；缓存+计数归零。 */
	copy() {
		const payload = clipboardFromSelection(this.host.view(), this.host.selected());
		if (payload === void 0) return void 0;
		const text = serializeClipboard(payload);
		this.text = text;
		this.seq = 0;
		return text;
	}
	/** 粘贴（缺省读内部缓存）：坏载荷/空节点 no-op；新集即选区；恰一张快照可撤销
	* （undo 后选区随 pruneSelection 清空——新 id 皆死）。 */
	paste(text) {
		const source = text ?? this.text;
		if (source === void 0) return void 0;
		const payload = parseClipboard(source);
		if (payload === void 0 || payload.nodes.length === 0) return void 0;
		const result = pasteClipboard(payload, this.host.view(), pastedAt(payload.origin, this.seq), {
			nodeId: (g) => this.host.allocNode(g),
			edgeId: (g) => this.host.allocEdge(g)
		});
		this.seq += 1;
		this.host.setSelection(result.selected);
		this.host.mutate(result.graph);
		return result.selected;
	}
};
//#endregion
//#region src/svelte/duplicate-actions.ts
/** 选区复制协作者（票 03，controller 公开面 duplicateSelection 的实现体）：
* 命令/程序化路=默认一档偏移（PASTE_OFFSET_PX 同档 20px）、新集即选区、恰一张
* 快照；Alt 拖拽起手路=plan 零偏移克隆（副本压原位，随后的 pointer-move 由选区
* 机带离，快照仍只在松手落一张——手势级粒度策略票 04）。两路共用 kernel
* duplicateSelection 与同一分配器注入（ids.ts 全局查重跳号——组 id 同域）。
* 只读姿态：本协作者不判——程序化/命令放行归门面策略（命令面按 id 拦），
* 用户手势拦截住选区机（readOnly 在 pointer-down 前短路）。 */
/** 默认复制偏移（图坐标 px）：与粘贴首档同值——Mod+D 副本可见、不压原位叠放。 */
var DUPLICATE_OFFSET_PX = PASTE_OFFSET_PX;
/** 复制协作者（剪贴板 Pasteboard 同构：状态无，只持宿主闭包）。 */
var DuplicateActions = class {
	host;
	constructor(host) {
		this.host = host;
	}
	/** Alt 拖拽起手：零偏移克隆（原节点不动）；空来源=空新集（选区机回退普通拖动）。 */
	plan = (graph, selected) => duplicateSelection(graph, selected, {
		offset: ZERO_OFFSET,
		alloc: this.alloc()
	});
	/** 命令/程序化路：默认一档偏移；空选区 undefined（零快照零通知）；成功恰一张快照。 */
	run(offset) {
		const result = duplicateSelection(this.host.view(), this.host.selected(), {
			offset: offset ?? {
				x: DUPLICATE_OFFSET_PX,
				y: DUPLICATE_OFFSET_PX
			},
			alloc: this.alloc()
		});
		if (result.newIds.size === 0) return void 0;
		this.host.setSelection(result.newIds);
		this.host.mutate(result.graph);
		return result.newIds;
	}
	/** 分配器单点（plan/run 同源——门面 ids.ts 查重域含累积图，组 id 同域）。 */
	alloc() {
		return {
			nodeId: (graph) => this.host.allocNode(graph),
			edgeId: (graph) => this.host.allocEdge(graph),
			groupId: (graph) => this.host.allocGroup(graph)
		};
	}
};
/** 拖拽起手零偏移（副本压原位上，随后由拖动位移带离——Alt 语义）。 */
var ZERO_OFFSET = {
	x: 0,
	y: 0
};
//#endregion
//#region src/svelte/placement.ts
var Placement = class {
	host;
	constructor(host) {
		this.host = host;
	}
	/** 落节点到图坐标：id 自动生成、节点中心对准落点。 */
	place(typeId, x, y) {
		const node = this.record(typeId, x, y);
		this.host.mutate(addNode(this.host.view(), node));
		return node;
	}
	/** 复合落位（票 03）：place+自动连兼容端口，恰一张快照（一次 undo 连点带线全消）。
	* 票 36：自动连边遵守锁单——origin 端或新节点（谓词视角）任一锁定只落节点不连线。
	* 票 51：候选端口刷卡（firstAllowedPortOn——锁/矩阵/谓词三面单源），校验不过的
	* 端口域内过滤，全不过=只落节点（与「无兼容端口只落节点」合流）。 */
	placeConnected(typeId, x, y, origin) {
		const node = this.record(typeId, x, y);
		const view = this.host.view();
		const port = firstAllowedPortOn({
			graph: view,
			registry: this.host.registry,
			subgraphs: view.subgraphs,
			locks: this.host.locks(),
			rules: this.host.rules()
		}, node, origin);
		let next = addNode(view, node);
		let edge;
		if (port !== void 0) {
			const ref = {
				nodeId: node.id,
				portId: port.portId
			};
			const from = origin.side === "output" ? portRefOf(origin) : ref;
			const to = origin.side === "output" ? ref : portRefOf(origin);
			if (!hasEdgeBetween(next, from, to)) {
				edge = {
					id: this.host.edgeId(next),
					from,
					to
				};
				next = addEdge(next, edge);
			}
		}
		this.host.mutate(next);
		return {
			node,
			edge
		};
	}
	/** 落位记录（id 自动生成+中心对准落点——按派生尺寸折半，widget 长高节点照常
	* 居中；place 与 placeConnected 共用）。词表播种（票 59，消费者反馈 F6）：词表项声明
	* initialData 工厂则落位调用播种（工厂非裸值——每次调用产新引用；未声明/未注册
	* 型照旧 data:{}；entry.data ?? {} 外部门同款 nullish 兜底；工厂抛错透传）。 */
	record(typeId, x, y) {
		const node = {
			id: this.host.nodeId(),
			typeId,
			x,
			y,
			data: this.host.registry.lookup(typeId)?.initialData?.() ?? {}
		};
		const source = {
			registry: this.host.registry,
			subgraphs: this.host.view().subgraphs
		};
		const size = nodeSize(source, node);
		return {
			...node,
			x: x - size.width / 2,
			y: y - size.height / 2
		};
	}
};
//#endregion
//#region src/svelte/external-actions.ts
var ExternalGate = class {
	host;
	constructor(host) {
		this.host = host;
	}
	/** 变更单门（原语主名，票 29 裁 7）：无返回值以通知为准。 */
	apply(changes) {
		const root = this.host.root();
		const source = this.host.sizeSource();
		const next = applyExternalChangeSet(source, root, changes);
		this.host.rebase((state) => pruneSubgraphCascades(applyExternalChangeSet(source, state, changes, { resilient: true })));
		if (next !== root) this.host.absorb(next);
	}
	/** 整图门（糖）：进门差分走同一条执行路。 */
	applyGraph(graph) {
		this.apply(diffExternalGraph(this.host.root(), graph));
	}
};
//#endregion
//#region src/svelte/node-edge-actions.ts
var NodeEdgeCommands = class {
	host;
	constructor(host) {
		this.host = host;
	}
	addNode(node) {
		this.host.mutate(addNode(this.host.view(), node));
	}
	removeNode(nodeId) {
		this.host.mutate(removeNode(this.host.view(), nodeId));
	}
	/** 单边删除（票 14 悬停剪断的命令面）：未知边同引用 no-op 返回 false（经
	* host.mutate 会白落一张快照——先自查）；删成恰一张快照，选区经 mutate 修剪。
	* 只读姿态只拦用户手势（渲染层隐藏剪断钮），程序化面恒放行（removeNode 同款）。 */
	removeEdge(edgeId) {
		const view = this.host.view();
		const next = removeEdge(view, edgeId);
		if (next === view) return false;
		this.host.mutate(next);
		return true;
	}
	/** 边冻结查询（票 14 剪断工具**渲染层内部缝**）：与 Delete 同一 isEdgeFrozen
	* 单点（任一端节点锁定=冻结）；只读查询零通知零快照。 */
	isEdgeLocked(edgeId) {
		const view = this.host.view();
		const edge = view.edges.find((candidate) => candidate.id === edgeId);
		return edge !== void 0 && isEdgeFrozen(this.host.locks(), view, edge);
	}
	addEdge(edge) {
		this.host.mutate(addEdge(this.host.view(), edge));
	}
	moveNode(nodeId, x, y) {
		this.host.mutate(moveNode(this.host.view(), nodeId, x, y));
	}
	/** 数据浅合并：同引用 no-op 零快照（kernel updateNodeData 契约）。 */
	setNodeData(nodeId, patch) {
		const next = updateNodeData(this.host.view(), nodeId, patch);
		if (next === this.host.view()) return;
		this.host.mutate(next);
	}
	/** 边宿主数据浅合并（票 15，spec §4.6/D2）：同引用 no-op 零快照（未知边/空
	* patch——kernel updateEdgeData 契约）；否则恰一张快照。只读姿态不拦程序化面
	* （repo 纪律：只读只拦用户手势），边数据外部写入面 v1 不开放（applyExternal
	* 不变——宿主经本方法走用户手势快照）。 */
	setEdgeData(edgeId, patch) {
		const next = updateEdgeData(this.host.view(), edgeId, patch);
		if (next === this.host.view()) return false;
		this.host.mutate(next);
		return true;
	}
	/** 折叠 toggle（票 26）：content 档无折叠档=no-op 零快照 false；未知节点同 false。 */
	toggleNodeCollapsed(nodeId) {
		const node = this.host.view().nodes.find((n) => n.id === nodeId);
		if (node !== void 0 && nodeChrome(this.host.source(), node) === "content") return false;
		const next = toggleNodeCollapse(this.host.view(), nodeId);
		if (next === this.host.view()) return false;
		this.host.mutate(next);
		return true;
	}
};
//#endregion
//#region src/svelte/gap-actions.ts
var GapActions = class {
	host;
	/** 自上次收口以来是否有未落账的预览位移（多次预览合并为一张快照）。 */
	pending = false;
	constructor(host) {
		this.host = host;
	}
	/** 预览帧：整批绝对坐标写视图、不落快照；无实际位移=同引用零写零通知。 */
	preview(positions) {
		const view = this.host.view();
		const next = moveNodesTo(view, positions);
		if (next === view) return;
		this.host.writeView(next);
		this.pending = true;
		this.host.notify();
	}
	/** 松手收口：有未落账位移恰一张快照；否则 false（无空快照噪声）。 */
	commit() {
		if (!this.pending) return false;
		this.pending = false;
		this.host.commit();
		this.host.notify();
		return true;
	}
};
//#endregion
//#region src/svelte/viewport-actions.ts
/** 视口命令协作件（票 01/04）：setViewport=静默写+通知（视口不入 undo）；
* fit=渲染层尺寸读数后的全图适配（空图/零尺寸 no-op false，零通知）；setZoom/
* zoomBy=同一夹取+锚点数学；锁定为旁挂布尔（值语义通知）。 */
var ViewportCommands = class {
	host;
	/** 缩放锁定真源（票 04——派发环镜像与门面查询共读此处）。 */
	zoomLocked = false;
	constructor(host) {
		this.host = host;
	}
	set(viewport) {
		this.host.write(viewport);
		this.host.notify();
	}
	/** 全图适配（票 04 锁定时只居中不缩放）：目标仍由 kernel fitView 算（同一包围盒
	* 中心），锁定中取目标中心 + 当前 scale 重组视口——导航不因锁死镜头而失效。 */
	fit(width, height, margin = FIT_VIEW_MARGIN) {
		const view = this.host.view();
		const next = fitView({
			registry: this.host.registry,
			subgraphs: view.subgraphs
		}, view.nodes, {
			width,
			height
		}, {
			margin,
			limits: this.host.limits
		});
		if (next === void 0) return false;
		if (this.zoomLocked) {
			const center = screenToGraph(next, {
				x: width / 2,
				y: height / 2
			});
			this.set(centerViewportOn(this.host.viewport(), center, width, height));
			return true;
		}
		this.set(next);
		return true;
	}
	/** 绝对缩放（票 04）：锁定/无效/同值 no-op false；夹取+锚点委托 kernel zoomTo。 */
	setZoom(scale, options) {
		if (this.zoomLocked || !(scale > 0)) return false;
		const anchor = options?.anchor ?? this.centerAnchor();
		return this.apply(zoomTo(this.host.viewport(), anchor, scale, this.host.limits));
	}
	/** 相对缩放（票 04）：缺省锚=视口中心（viewSize 槽）；滚轮同款 kernel zoomAt。 */
	zoomBy(factor) {
		if (this.zoomLocked || !(factor > 0) || factor === 1) return false;
		const anchor = this.centerAnchor();
		return this.apply(zoomAt(this.host.viewport(), anchor, factor, this.host.limits));
	}
	/** 锁定翻转（票 04）：值语义恰一次通知（组件订阅重渲）；镜像进派发环。 */
	setZoomLocked(locked) {
		const value = !!locked;
		if (value === this.zoomLocked) return;
		this.zoomLocked = value;
		this.host.setZoomLocked(value);
		this.host.notify();
	}
	isZoomLocked() {
		return this.zoomLocked;
	}
	/** 缩放落账：同引用=no-op false（贴限/同值——订阅去抖）；实际变化静默写+通知。 */
	apply(next) {
		if (next === this.host.viewport()) return false;
		this.set(next);
		return true;
	}
	/** 缩放缺省锚：视口中心（viewSize 槽已发布且非零尺寸）；否则屏幕原点（无头回退
	* ——票 47 裁 5 的键盘缩放回退语义，键位/按钮/宿主 API 三面一致）。 */
	centerAnchor() {
		const size = this.host.viewSize.get();
		if (size !== void 0 && size.width > 0 && size.height > 0) return {
			x: size.width / 2,
			y: size.height / 2
		};
		return {
			x: 0,
			y: 0
		};
	}
};
//#endregion
//#region src/svelte/controller-wiring.ts
/** WiringHost 构造（票 56 自 controller.ts 搬入——行为零迁移）：私有成员的函数式
* 视图，装配期闭包惰性求值（成员初始化序不敏感：调用时点读当前值）。 */
function wiringHostOf(impl) {
	return {
		registry: impl.registry,
		limits: impl.limits,
		view: () => impl.graph,
		root: () => impl.root,
		selected: () => impl.loop.selectionState.selected,
		setSelection: (ids) => {
			impl.loop.selectionState = {
				selected: ids,
				edges: /* @__PURE__ */ new Set(),
				gesture: { kind: "idle" }
			};
		},
		writeView: (next) => impl.writeView(next),
		mutate: (next) => impl.mutate(next),
		commit: () => impl.snapshots.commit(impl.root),
		rebase: (transform) => impl.snapshots.rebase(transform),
		absorb: (next) => impl.absorbExternal(next),
		notify: () => impl.notify(),
		sizeSource: () => impl.sizeSource(),
		onLinkEmptyDrop: () => impl.onLinkEmptyDrop,
		ids: () => impl.ids,
		locks: () => impl.loop.locks,
		rules: () => impl.loop.rules,
		readOnly: () => impl.loop.readOnly,
		allocEdge: (graph) => impl.ids.edge(impl.root, graph),
		viewSize: impl.viewSize,
		snapArena: (movingIds) => impl.snapArena(movingIds),
		setSnapGuides: (guides) => impl.setSnapGuides(guides)
	};
}
/** 七模块装配（初始视口缺省原点单位缩放——票 10 既有语义零迁移；票 03 增复制
* 协作者：先建实例以便派发环取 plan 闭包，命令模块再复用同一实例）。 */
function wireController(initialViewport, host) {
	const duplicate = new DuplicateActions({
		view: host.view,
		selected: host.selected,
		setSelection: host.setSelection,
		allocNode: (graph) => host.ids().node(host.root(), graph),
		allocEdge: (graph) => host.ids().edge(host.root(), graph),
		allocGroup: (graph) => host.ids().group(host.root(), graph),
		mutate: host.mutate
	});
	const loop = wireLoop(initialViewport, host, duplicate.plan);
	return {
		loop,
		keyboard: new KeyboardActions({
			view: host.view,
			selected: host.selected,
			setSelection: host.setSelection,
			mutate: host.mutate,
			notify: host.notify
		}),
		duplicate,
		...wireCommandModules(host, loop)
	};
}
/** 三机派发环装配（票 10 既有语义）：初始视口缺省原点单位缩放；duplicate=票 03
* Alt 起手计划（不改图不提交——结果并入选区机同一手势）。 */
function wireLoop(initialViewport, host, duplicate) {
	return new DispatchLoop(initialViewport ?? {
		scale: 1,
		offsetX: 0,
		offsetY: 0
	}, {
		registry: host.registry,
		limits: host.limits,
		view: host.view,
		writeView: host.writeView,
		commit: host.commit,
		onLinkEmptyDrop: host.onLinkEmptyDrop,
		duplicate,
		snapArena: (movingIds) => host.snapArena(movingIds),
		setSnapGuides: (guides) => host.setSnapGuides(guides),
		notify: host.notify
	});
}
/** 排布命令装配（票 12 抽件）：锁单贯入成员结算后 wireCommandModules 守 40 行红线。 */
function wireLayout(host) {
	return new LayoutCommands({
		view: host.view,
		source: host.sizeSource,
		selected: host.selected,
		nextGroupId: (g) => host.ids().group(host.root(), g),
		locks: host.locks,
		mutate: host.mutate
	});
}
/** 落位/排布/子图/剪贴板/外部门/直连/视口七模块装配（锁单贯入落位与子图两命令面
* ——票 36；校验单贯入落位命令面——票 51，读派发环旁边位[装配期已持 loop，不扩
* host 缝]）。直连/视口两协作件票 01 自门面构造迁入——门面构造器留行数余量。 */
function wireCommandModules(host, loop) {
	const root = host.root;
	const selected = host.selected;
	return {
		placement: new Placement({
			registry: host.registry,
			view: host.view,
			locks: host.locks,
			rules: () => loop.rules,
			nodeId: () => host.ids().node(root()),
			edgeId: (graph) => host.ids().edge(root(), graph),
			mutate: host.mutate
		}),
		layout: wireLayout(host),
		subgraph: wireSubgraph(host, root, selected),
		pasteboard: wirePasteboard(host, root, selected),
		external: new ExternalGate({
			root,
			sizeSource: host.sizeSource,
			rebase: host.rebase,
			absorb: host.absorb
		}),
		gap: new GapActions({
			view: host.view,
			writeView: host.writeView,
			commit: host.commit,
			notify: host.notify
		}),
		...wireNodeEdgeViewport(host, loop)
	};
}
/** 直连节点/边与视口两协作件装配（票 01 自门面构造迁入）：host 闭包惰性求值，
* 装配期 this.graph 尚未落地也不影响——首次调用在构造完成后。 */
function wireNodeEdgeViewport(host, loop) {
	return {
		edits: new NodeEdgeCommands({
			view: host.view,
			source: host.sizeSource,
			locks: host.locks,
			mutate: host.mutate
		}),
		viewports: new ViewportCommands({
			view: host.view,
			registry: host.registry,
			limits: host.limits,
			viewport: () => loop.viewport,
			viewSize: host.viewSize,
			write: (viewport) => loop.setViewportSilent(viewport),
			notify: host.notify,
			setZoomLocked: (locked) => {
				loop.zoomLocked = locked;
			}
		})
	};
}
/** 命令面装配（票 36 自 controller 搬入守行数红线——行为零迁移）：内建执行体=
* 门面方法闭包（Delete/Escape=机内键别名重派发，语义单源在内核交互机）+键盘面
* 两族（票 50——KeyboardActions 模块注入，遍历/nudge）；缩放命令（票 04）直连
* 门面 zoomBy——与卫星按钮同一公共方法（键位/按钮不分叉）。 */
function wireCommands(facade, keyboard) {
	return new CommandActions({
		undo: () => facade.undo(),
		redo: () => facade.redo(),
		copySelection: () => facade.copySelection(),
		paste: (text) => facade.paste(text),
		duplicateSelection: () => facade.duplicateSelection(),
		dispatchKey: (key) => facade.dispatchInput({
			type: "key-down",
			key,
			modifiers: []
		}),
		toggleGroupSelection: () => facade.toggleGroupSelection(),
		convertSelectionToSubgraph: () => facade.convertSelectionToSubgraph(),
		autoLayout: () => facade.autoLayout(),
		selectAdjacent: (step) => keyboard.selectAdjacent(step),
		nudgeSelection: (dx, dy) => keyboard.nudgeSelection(dx, dy),
		zoomBy: (factor) => facade.zoomBy(factor),
		isReadOnly: () => facade.isReadOnly()
	});
}
/** 子图转换模块装配（取号惰性——拒绝路不烧号；锁单贯入票 36 转换拦）。 */
function wireSubgraph(host, root, selected) {
	return new SubgraphCommands({
		view: host.view,
		source: host.sizeSource,
		selected,
		locks: host.locks,
		allocSubgraph: () => subgraphAllocOf(host.ids().subgraph(root())),
		allocNode: () => host.ids().node(root()),
		allocEdge: () => host.ids().edge(root())
	});
}
/** 剪贴板状态对装配（粘贴后新集即选区）。 */
function wirePasteboard(host, root, selected) {
	return new Pasteboard({
		view: host.view,
		root,
		selected,
		setSelection: host.setSelection,
		allocNode: (g) => host.ids().node(root(), g),
		allocEdge: (g) => host.ids().edge(root(), g),
		mutate: host.mutate
	});
}
//#endregion
//#region src/svelte/view-size.ts
function createViewSizeSlot() {
	let size;
	const listeners = /* @__PURE__ */ new Set();
	return {
		set(next) {
			if (next === void 0 && size === void 0 || next !== void 0 && size !== void 0 && size.width === next.width && size.height === next.height) return;
			size = next === void 0 ? void 0 : {
				width: next.width,
				height: next.height
			};
			for (const listener of [...listeners]) listener();
		},
		get() {
			return size;
		},
		subscribe(listener) {
			listeners.add(listener);
			listener();
			return () => listeners.delete(listener);
		}
	};
}
/** CanvasView 侧发布接线：挂载即量自身容器（clientWidth/Height——fitView 同款读数）
* 写旁挂缓存；resize 经 ResizeObserver 随动重发（jsdom 无实现，容错跳过——挂载期
* 一次发布已足）；**兜底复量**：槽空或 0×0（布局晚到的嵌入环境——无头工具视口
* 实测 RO 零投递）时随 controller 通知复量（下次交互即对，票 12 已知边界同款降
* 级级；槽已有实际尺寸则零 DOM 读零成本）；卸载清空（未挂 CanvasView 时 Minimap
* 缺省回退不炸）。返回清理面。 */
function attachViewSizePublish(controller, el) {
	if (el === void 0) return () => {};
	const publish = () => {
		controller.viewSize.set({
			width: el.clientWidth,
			height: el.clientHeight
		});
	};
	publish();
	const observer = typeof ResizeObserver === "undefined" ? void 0 : new ResizeObserver(publish);
	observer?.observe(el);
	const off = controller.subscribe(() => {
		const cur = controller.viewSize.get();
		if (cur === void 0 || cur.width === 0 && cur.height === 0) publish();
	});
	return () => {
		off();
		observer?.disconnect();
		controller.viewSize.set(void 0);
	};
}
//#endregion
//#region src/svelte/read-only-slot.ts
var ReadOnlySlot = class {
	loop;
	notify;
	readOnly = false;
	constructor(loop, notify) {
		this.loop = loop;
		this.notify = notify;
	}
	get value() {
		return this.readOnly;
	}
	set(next) {
		const value = !!next;
		if (value === this.readOnly) return;
		this.readOnly = value;
		const loop = this.loop();
		loop.readOnly = value;
		if (value) loop.settleReadOnly();
		this.notify();
	}
};
//#endregion
//#region src/svelte/lift-props.ts
/** 可抬升判据（21 §1）：非保留型 + `chrome:'content'`。控制器侧车（有效性）与
* 渲染触发（内建手势）共用同一实现——分派口径不另立第二份。 */
function isLiftableNode(source, node) {
	return !isReservedNode(node) && nodeChrome(source, node) === "content";
}
/** 上限框缺省（21 §3 裁定：560×420 含标题条）。 */
var LIFT_DEFAULT_MAX_SIZE = {
	width: 560,
	height: 420
};
/** 单维上限框归一：非有限/≤0 回落缺省。 */
function limitOf(value, fallback) {
	return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : fallback;
}
/** 边距归一：非有限回落缺省、负值 clamp 0（0=贴边仍合法）。 */
function marginOf(value) {
	if (typeof value !== "number" || !Number.isFinite(value)) return 24;
	return Math.max(0, value);
}
/** 缺省合并 + 坏值回落（undefined/false/true 皆取缺省——false 的面由消费方先判）。 */
function resolveLiftOptions(option) {
	const opts = typeof option === "object" && option !== null ? option : void 0;
	return {
		maxSize: {
			width: limitOf(opts?.maxSize?.width, LIFT_DEFAULT_MAX_SIZE.width),
			height: limitOf(opts?.maxSize?.height, LIFT_DEFAULT_MAX_SIZE.height)
		},
		margin: marginOf(opts?.margin)
	};
}
//#endregion
//#region src/svelte/lift-slot.ts
/** 开场 run 返回的 instant 收口（关档/无驱动/无 lift 视图面）。 */
var INSTANT = {
	completed: true,
	instant: true
};
/** 无效 lift 的 noop 收口（零状态变化零通知）。 */
var NOOP = {
	completed: false,
	reason: "noop"
};
var LiftSlot = class {
	deps;
	lifted;
	run;
	pending = false;
	constructor(deps) {
		this.deps = deps;
	}
	get liftedId() {
		return this.lifted;
	}
	lift(nodeId) {
		const node = this.deps.view().nodes.find((candidate) => candidate.id === nodeId);
		if (node === void 0 || !isLiftableNode(this.deps.source(), node)) return Promise.resolve(NOOP);
		if (this.lifted === nodeId) return this.repeat();
		return this.open(nodeId, node);
	}
	/** 收起：立即清侧车（退场窗口归视图层），在途开场 run `aborted`；已关 no-op。 */
	close() {
		if (this.lifted === void 0) return;
		this.lifted = void 0;
		this.abort("aborted");
		this.deps.notify();
	}
	/** 失效清场（节点删除/切容器/undo 移除）：节点不存在或不再可抬升 → 清侧车 +
	* 在途 run `aborted`；通知归触发本次变更的 controller 通知（不另发）。 */
	reconcile() {
		if (this.lifted === void 0) return;
		const node = this.deps.view().nodes.find((candidate) => candidate.id === this.lifted);
		if (node !== void 0 && isLiftableNode(this.deps.source(), node)) return;
		this.lifted = void 0;
		this.abort("aborted");
	}
	/** 重激活同一节点 no-op：在途开场 run 的 finished，已终态 instant。 */
	repeat() {
		return this.pending && this.run !== void 0 ? this.run.finished : Promise.resolve(INSTANT);
	}
	/** 开卡/切节点：切节点顶替旧开场 run（superseded）且不起新 run（瞬时换内容）。 */
	open(nodeId, node) {
		const previous = this.pending ? this.run : void 0;
		const switching = this.lifted !== void 0;
		this.lifted = nodeId;
		previous?.abort("superseded");
		const started = switching ? void 0 : this.start(node);
		this.deps.notify();
		return started?.finished ?? Promise.resolve(INSTANT);
	}
	start(node) {
		const run = this.deps.driver()?.openLift?.(node);
		if (run === void 0) return void 0;
		this.run = run;
		this.pending = true;
		run.finished.then(() => {
			if (this.run !== run) return;
			this.run = void 0;
			this.pending = false;
		});
		return run;
	}
	abort(reason) {
		const run = this.run;
		this.run = void 0;
		this.pending = false;
		run?.abort(reason);
	}
};
//#endregion
//#region src/svelte/animation-gate.ts
/** 入场目标差集（纯函数）：before/after=吸收后根态；矩形按派生尺寸并集。 */
function entryTargets(before, after, source) {
	const reserved = /* @__PURE__ */ new Set();
	for (const node of [...before.nodes, ...after.nodes]) if (isReservedNode(node)) reserved.add(node.id);
	const beforeNodes = new Set(before.nodes.map((node) => node.id));
	const afterNodes = new Set(after.nodes.map((node) => node.id));
	const beforeEdges = new Set(before.edges.map((edge) => edge.id));
	const afterEdges = new Set(after.edges.map((edge) => edge.id));
	const added = after.nodes.filter((node) => !beforeNodes.has(node.id) && !isReservedNode(node));
	const removed = before.nodes.filter((node) => !afterNodes.has(node.id) && !isReservedNode(node));
	const edges = after.edges.filter((edge) => !beforeEdges.has(edge.id) && !machineEdge(edge, reserved));
	const removedEdges = before.edges.filter((edge) => !afterEdges.has(edge.id) && !machineEdge(edge, reserved));
	const rect = added.length === 0 ? void 0 : boundsOf(source, added);
	return {
		nodes: added.map((node) => node.id),
		edges: edges.map((edge) => edge.id),
		removedNodes: removed.map((node) => node.id),
		removedEdges: removedEdges.map((edge) => edge.id),
		rect
	};
}
/** 机器边：任一端点是保留型节点（占位/代理）——不得入场。 */
function machineEdge(edge, ids) {
	return ids.has(edge.from.nodeId) || ids.has(edge.to.nodeId);
}
function boundsOf(source, nodes) {
	const rect = nodesBounding(source, nodes);
	return {
		minX: rect.x,
		minY: rect.y,
		maxX: rect.x + rect.width,
		maxY: rect.y + rect.height
	};
}
function isEmptyTargets(targets) {
	return targets.nodes.length === 0 && targets.edges.length === 0 && targets.removedNodes.length === 0 && targets.removedEdges.length === 0;
}
/** 单条 Promise 收口：signal 取消 → 就地 abort 本 run（不碰其他频道），resolve
*  aborted；run 结束后摘监听（不留悬空 listener）。 */
function settleWithSignal(run, signal) {
	if (signal === void 0) return run.finished;
	const onAbort = () => run.abort("aborted");
	if (signal.aborted) {
		onAbort();
		return run.finished;
	}
	signal.addEventListener("abort", onAbort, { once: true });
	return run.finished.finally(() => signal.removeEventListener("abort", onAbort));
}
/** 入场入口（05 §2）：空目标/已取消/无驱动层直接 instant；否则武装 run 并等它。 */
function startEntry(driver, targets, options) {
	if (isEmptyTargets(targets)) return Promise.resolve({
		completed: true,
		instant: true
	});
	if (options.signal?.aborted === true) return Promise.resolve({
		completed: false,
		reason: "aborted"
	});
	if (driver === void 0) return Promise.resolve({
		completed: true,
		instant: true
	});
	return settleWithSignal(driver.entry(targets, options.animate === true ? {} : options.animate), options.signal);
}
/** 飞行入口（05 §2）：无驱动层 instant；signal 同款收口。 */
function startFly(driver, plan, signal) {
	if (signal?.aborted === true) return Promise.resolve({
		completed: false,
		reason: "aborted"
	});
	if (driver === void 0) return Promise.resolve({
		completed: true,
		instant: true
	});
	return settleWithSignal(driver.fly(plan), signal);
}
/** 触发面方法族（门面 extends；external 门/根态/尺寸源/驱动缝由子类提供）。 */
var AnimationFacade = class {
	/** 视口缩放上下限的只读公共面（票 12，05 §2：镜头目标夹取用）。 */
	get viewportLimits() {
		return this.limits;
	}
	applyExternal(changes, options) {
		if (options === void 0) {
			this.external.apply(changes);
			return;
		}
		const before = this.root;
		this.external.apply(changes);
		const targets = entryTargets(before, this.root, this.sizeSource());
		return startEntry(this.animationDriver, targets, options);
	}
	applyExternalGraph(graph, options) {
		if (options === void 0) {
			this.external.applyGraph(graph);
			return;
		}
		const before = this.root;
		this.external.applyGraph(graph);
		const targets = entryTargets(before, this.root, this.sizeSource());
		return startEntry(this.animationDriver, targets, options);
	}
	applyGraph(graph, options) {
		return options === void 0 ? this.applyExternalGraph(graph) : this.applyExternalGraph(graph, options);
	}
	animate(plan, opts) {
		return startFly(this.animationDriver, plan, opts?.signal);
	}
	/** 抬升查看（票 22，21 §7）：状态+开场 run 全归侧车；语义见 lift-slot.ts。 */
	lift(nodeId) {
		return this.liftSlot.lift(nodeId);
	}
	/** 收起细节卡（立即清状态；退场淡出归视图层，不 await）。 */
	closeLift() {
		this.liftSlot.close();
	}
	/** 当前抬升节点（关闭开始时立即 undefined；退场窗口内 DOM 仍在）。 */
	getLiftedId() {
		return this.liftSlot.liftedId;
	}
};
//#endregion
//#region src/svelte/edge-jump.ts
/** 共享锚点邻域（世界 px——票内小裁：3× 端口点半径 4；同锚扇出退化交叉排除面）。 */
var ANCHOR_EPSILON = 12;
/** bezier 检测折线采样密度（shapePolyline 缺省 12 同步——段 index↔参数映射面）。 */
var BEZIER_SAMPLES = 12;
/** 全边交叉裁定（票 53 主检测）：返回 边 id → 沿程排序去重的跳段表（无跳边不设键）。
* 两两包围盒预筛 O(E²)，重叠对才做逐段精确线段测试；平行/共线不交（重叠不画弧）。 */
function detectEdgeJumps(edges) {
	const cuts = /* @__PURE__ */ new Map();
	if (edges.length < 2) return cuts;
	const prepared = edges.map((input) => {
		const polyline = detectionPolyline(input.waypoints, input.shape);
		return {
			input,
			polyline,
			box: boxOf(polyline)
		};
	});
	for (let i = 0; i < prepared.length; i++) for (let j = i + 1; j < prepared.length; j++) collectPairCuts(prepared[i], prepared[j], cuts);
	for (const [id, list] of cuts) {
		list.sort((p, q) => p.segment - q.segment || p.t - q.t);
		const deduped = list.filter((cut, i) => i === 0 || dist$2(list[i - 1].point, cut.point) >= 1);
		if (deduped.length === 0) cuts.delete(id);
		else cuts.set(id, deduped);
	}
	return cuts;
}
/** 检测折线：shapePolyline 逐段展开去共享端点——直/折线族=发射顶点同列（段 index
* 直通发射器）；bezier=每段 12 弦（段 index→参数=floor(k/12) 映射）。 */
function detectionPolyline(waypoints, shape) {
	const pts = [];
	for (let i = 0; i + 1 < waypoints.length; i++) {
		const seg = shapePolyline(waypoints[i], waypoints[i + 1], shape, BEZIER_SAMPLES);
		pts.push(...pts.length === 0 ? seg : seg.slice(1));
	}
	return pts;
}
function boxOf(pts) {
	const box = {
		minX: Infinity,
		minY: Infinity,
		maxX: -Infinity,
		maxY: -Infinity
	};
	for (const p of pts) {
		box.minX = Math.min(box.minX, p.x);
		box.minY = Math.min(box.minY, p.y);
		box.maxX = Math.max(box.maxX, p.x);
		box.maxY = Math.max(box.maxY, p.y);
	}
	return box;
}
/** 闭域重叠（真 X 恒有内部重叠；贴边相切=退化不进线段测试）。 */
function boxesOverlap(a, b) {
	return a.minX < b.maxX && b.minX < a.maxX && a.minY < b.maxY && b.minY < a.maxY;
}
function dist$2(a, b) {
	return Math.hypot(b.x - a.x, b.y - a.y);
}
/** 精确线段相交（denom≈0 平行/共线=无交；端点相接 t/u∈[0,1] 闭域算交）。 */
function segmentCross(p1, p2, p3, p4) {
	const d1x = p2.x - p1.x;
	const d1y = p2.y - p1.y;
	const d2x = p4.x - p3.x;
	const d2y = p4.y - p3.y;
	const denom = d1x * d2y - d1y * d2x;
	if (Math.abs(denom) < 1e-9) return void 0;
	const ex = p3.x - p1.x;
	const ey = p3.y - p1.y;
	const t = (ex * d2y - ey * d2x) / denom;
	const u = (ex * d1y - ey * d1x) / denom;
	if (t < 0 || t > 1 || u < 0 || u > 1) return void 0;
	return {
		point: {
			x: p1.x + t * d1x,
			y: p1.y + t * d1y
		},
		t,
		u
	};
}
/** 两折线端点对中相近者（世界 epsilon 内=共享锚候选——同端口扇出/近距端口）。 */
function sharedAnchors(a, b) {
	const anchors = [];
	for (const p of [a[0], a[a.length - 1]]) for (const q of [b[0], b[b.length - 1]]) if (dist$2(p, q) < ANCHOR_EPSILON) anchors.push(p);
	return anchors;
}
function nearAnchor(anchors, at) {
	return anchors.some((s) => dist$2(s, at) < ANCHOR_EPSILON);
}
/** 单对边裁定：预筛→逐段测试→同锚排除→记在跳边（id 字典序大者）名下——
* jumper/grounded 定序后交叉参数恒取跳边侧（cutOn 单形）。 */
function collectPairCuts(a, b, cuts) {
	if (!boxesOverlap(a.box, b.box)) return;
	const [jumper, grounded] = a.input.id > b.input.id ? [a, b] : [b, a];
	const own = cuts.get(jumper.input.id) ?? [];
	cuts.set(jumper.input.id, own);
	const anchors = sharedAnchors(a.polyline, b.polyline);
	for (let si = 0; si + 1 < jumper.polyline.length; si++) for (let sj = 0; sj + 1 < grounded.polyline.length; sj++) {
		const cross = segmentCross(jumper.polyline[si], jumper.polyline[si + 1], grounded.polyline[sj], grounded.polyline[sj + 1]);
		if (cross === void 0 || nearAnchor(anchors, cross.point)) continue;
		own.push(cutOn(jumper.polyline, si, cross.t, cross.point));
	}
}
/** 跳边侧的跳段规格（段方向=行进单位向量）。 */
function cutOn(polyline, segment, t, point) {
	const from = polyline[segment];
	const to = polyline[segment + 1];
	const len = dist$2(from, to);
	return {
		point,
		direction: len === 0 ? {
			x: 1,
			y: 0
		} : {
			x: (to.x - from.x) / len,
			y: (to.y - from.y) / len
		},
		segment,
		t
	};
}
//#endregion
//#region src/svelte/edge-jump-path.ts
/** 带跳段的边路径 d 串：四型各自重建。cuts 出自 detectEdgeJumps 的同边表项。 */
function jumpEdgePathD(waypoints, shape, radii, cuts) {
	if (shape === "bezier") return bezierJumpD(waypoints, radii.jump, cuts);
	const verts = detectionPolyline(waypoints, shape);
	return shape === "smoothstep" ? roundedJumpD(verts, cuts, radii.corner, radii.jump) : polylineJumpD(verts, cuts, radii.jump);
}
/** cuts 按折线段分组（段内按 t 升序——沿程插弧序）。 */
function cutsBySegment(cuts) {
	const map = /* @__PURE__ */ new Map();
	for (const cut of cuts) {
		const list = map.get(cut.segment) ?? [];
		list.push(cut);
		map.set(cut.segment, list);
	}
	for (const list of map.values()) list.sort((a, b) => a.t - b.t);
	return map;
}
/** 腿上弧串：按序插半圆弧（钳 cursor/limit 防溢段端与弧叠）；半腿 <0.5 的退化
* 不产弧（顶点零距交叉）。 */
function legArcs(cuts, cursor, limit, jumpRadius) {
	let d = "";
	for (const cut of cuts) {
		const half = Math.min(jumpRadius, dist$1(cut.point, cursor), dist$1(cut.point, limit));
		if (half < .5) continue;
		d += arcD(cut, half);
		cursor = {
			x: cut.point.x + half * cut.direction.x,
			y: cut.point.y + half * cut.direction.y
		};
	}
	return d;
}
/** 单跳段命令流：L 弧起点 + 恰半圆 A（rx=半腿长、sweep=1 凸行进方向左侧）。 */
function arcD(cut, half) {
	const a = {
		x: cut.point.x - half * cut.direction.x,
		y: cut.point.y - half * cut.direction.y
	};
	const b = {
		x: cut.point.x + half * cut.direction.x,
		y: cut.point.y + half * cut.direction.y
	};
	return ` L ${a.x} ${a.y} A ${half} ${half} 0 0 1 ${b.x} ${b.y}`;
}
/** straight/step：顶点直落（与 edgePathD radius=0 形逐字同构）+腿上切弧。 */
function polylineJumpD(verts, cuts, jumpRadius) {
	const bySegment = cutsBySegment(cuts);
	let d = `M ${verts[0].x} ${verts[0].y}`;
	for (let i = 0; i + 1 < verts.length; i++) {
		d += legArcs(bySegment.get(i) ?? [], verts[i], verts[i + 1], jumpRadius);
		d += ` L ${verts[i + 1].x} ${verts[i + 1].y}`;
	}
	return d;
}
/** smoothstep：内顶点 Q 切角保留（切入/切出钳半腿长——roundedPathD 同式）+腿上
* 插弧；弧与切角相邻的极窄腿=退化观感记档（钳制保不溢）。 */
function roundedJumpD(verts, cuts, cornerRadius, jumpRadius) {
	const bySegment = cutsBySegment(cuts);
	let d = `M ${verts[0].x} ${verts[0].y}`;
	let cursor = verts[0];
	for (let i = 0; i + 1 < verts.length; i++) {
		const to = verts[i + 1];
		const inner = i + 2 < verts.length;
		const limit = inner ? toward$1(to, verts[i], Math.min(cornerRadius, dist$1(verts[i], to) / 2)) : to;
		d += legArcs(bySegment.get(i) ?? [], cursor, limit, jumpRadius);
		d += ` L ${limit.x} ${limit.y}`;
		if (inner) {
			const out = toward$1(to, verts[i + 2], Math.min(cornerRadius, dist$1(to, verts[i + 2]) / 2));
			d += ` Q ${to.x} ${to.y}, ${out.x} ${out.y}`;
			cursor = out;
		} else cursor = limit;
	}
	return d;
}
function dist$1(a, b) {
	return Math.hypot(b.x - a.x, b.y - a.y);
}
/** 自 from 朝 to 行进 length 的点（零段=from 原样——roundedPathD 同式私有副本）。 */
function toward$1(from, to, length) {
	const len = dist$1(from, to);
	if (len === 0) return {
		x: from.x,
		y: from.y
	};
	return {
		x: from.x + (to.x - from.x) / len * length,
		y: from.y + (to.y - from.y) / len * length
	};
}
/** bezier：逐 waypoint 段——无 cuts 段恒原 C 串；有 cuts 段=弧长定位切窗、de
* Casteljau 依窗劈段、切点桥接半圆弧（curve(t_a)≈A 桥接差采样量级、不可见）。 */
function bezierJumpD(waypoints, jumpRadius, cuts) {
	let d = `M ${waypoints[0].x} ${waypoints[0].y}`;
	for (let i = 0; i + 1 < waypoints.length; i++) {
		const a = waypoints[i];
		const b = waypoints[i + 1];
		const segCuts = cuts.filter((c) => Math.floor(c.segment / 12) === i);
		d += segCuts.length === 0 ? bezierPlainD(a, b) : bezierCutD(a, b, segCuts, jumpRadius);
	}
	return d;
}
function bezierPlainD(a, b) {
	const [c1, c2] = linkControlPoints(a, b);
	return ` C ${c1.x} ${c1.y}, ${c2.x} ${c2.y}, ${b.x} ${b.y}`;
}
/** 弧长表（折线累积长）。 */
function cumulativeLengths(poly) {
	const lens = [0];
	for (let i = 1; i < poly.length; i++) lens.push(lens[i - 1] + dist$1(poly[i - 1], poly[i]));
	return lens;
}
/** 点到折线最近投影的弧长（交叉点回读定位）。 */
function arcLengthAt(poly, lens, at) {
	let best = 0;
	let bestDist = Infinity;
	for (let i = 0; i + 1 < poly.length; i++) {
		const proj = projectOnChord(at, poly[i], poly[i + 1]);
		const dd = dist$1(at, proj);
		if (dd < bestDist) {
			bestDist = dd;
			best = lens[i] + dist$1(poly[i], proj);
		}
	}
	return best;
}
function projectOnChord(at, p, q) {
	const dx = q.x - p.x;
	const dy = q.y - p.y;
	const len2 = dx * dx + dy * dy;
	if (len2 === 0) return {
		x: p.x,
		y: p.y
	};
	const t = Math.max(0, Math.min(1, ((at.x - p.x) * dx + (at.y - p.y) * dy) / len2));
	return {
		x: p.x + t * dx,
		y: p.y + t * dy
	};
}
/** 弧长→bezier 参数（折线累积长线性回读）。 */
function paramAtLength(lens, target) {
	const clamped = Math.max(0, Math.min(target, lens[lens.length - 1]));
	for (let i = 1; i < lens.length; i++) if (lens[i] >= clamped) {
		const segLen = lens[i] - lens[i - 1];
		const frac = segLen === 0 ? 0 : (clamped - lens[i - 1]) / segLen;
		return (i - 1 + frac) / 12;
	}
	return 1;
}
/** 有 cuts 的 bezier 段发射：切窗（弧长定位、钳段端与窗叠）→依序劈段→桥接弧。 */
function bezierCutD(a, b, cuts, jumpRadius) {
	const [cp1, cp2] = linkControlPoints(a, b);
	const curve = [
		a,
		cp1,
		cp2,
		b
	];
	const poly = shapePolyline(a, b, "bezier", 12);
	const lens = cumulativeLengths(poly);
	const total = lens[lens.length - 1];
	const hits = cuts.map((cut) => ({
		cut,
		s: arcLengthAt(poly, lens, cut.point)
	})).sort((p, q) => p.s - q.s).filter((hit) => Math.min(jumpRadius, hit.s, total - hit.s) >= .5);
	if (hits.length === 0) return bezierPlainD(a, b);
	const spans = cutSpans(lens, hits, jumpRadius);
	const pieces = bezierSplitAt(curve, spans.flatMap((sp) => [sp.ta, sp.tb]));
	let d = cubicD(pieces[0]);
	spans.forEach((sp, i) => {
		const bridge = bezierPointAt(curve, sp.tb);
		d += `${arcD(sp.cut, sp.half)} L ${bridge.x} ${bridge.y}`;
		d += cubicD(pieces[2 * i + 2]);
	});
	return d;
}
/** 切窗参数组（弧长定位；cursor 单调钳制防窗叠）。 */
function cutSpans(lens, hits, jumpRadius) {
	let cursor = 0;
	return hits.map((hit) => {
		const half = Math.min(jumpRadius, hit.s, lens[lens.length - 1] - hit.s);
		const ta = Math.min(Math.max(paramAtLength(lens, hit.s - half), cursor), 1);
		const tb = Math.max(paramAtLength(lens, hit.s + half), Math.min(ta + 1e-6, 1));
		cursor = tb;
		return {
			cut: hit.cut,
			half,
			ta,
			tb
		};
	});
}
function cubicD(piece) {
	const [, c1, c2, end] = piece;
	return ` C ${c1.x} ${c1.y}, ${c2.x} ${c2.y}, ${end.x} ${end.y}`;
}
/** de Casteljau 单劈（t∈[0,1]）。 */
function bezierSplit(curve, t) {
	const mix = (p, q) => ({
		x: p.x + (q.x - p.x) * t,
		y: p.y + (q.y - p.y) * t
	});
	const [p0, p1, p2, p3] = curve;
	const q0 = mix(p0, p1);
	const q1 = mix(p1, p2);
	const q2 = mix(p2, p3);
	const r0 = mix(q0, q1);
	const r1 = mix(q1, q2);
	const s = mix(r0, r1);
	return [[
		p0,
		q0,
		r0,
		s
	], [
		s,
		r1,
		q2,
		p3
	]];
}
/** 依序劈多刀（ts 升序；每刀参数重映射到余段）。 */
function bezierSplitAt(curve, ts) {
	const pieces = [];
	let rest = curve;
	let prev = 0;
	for (const raw of ts) {
		const t = Math.max(Math.min(raw, 1), 0);
		const local = prev >= 1 ? 0 : (t - prev) / (1 - prev);
		const [head, tail] = bezierSplit(rest, local);
		pieces.push(head);
		rest = tail;
		prev = Math.max(prev, t);
	}
	pieces.push(rest);
	return pieces;
}
//#endregion
//#region src/svelte/link-path.ts
/** 端口锚定曲线路径：两端水平切线的三次贝塞尔（节点编辑器连线形制）。 */
function linkPathD(a, b) {
	return edgePathD([a, b]);
}
/** 分段路径串（形状分派，票 52）：bezier=既有水平切线贝塞尔（逐段 C）；折线族=
* waypoints 逐段展开顶点（step/smoothstep 段插 stepCorners 中点拐点）后单条命令流。
* radius>0 且 smoothstep 时内顶点 quadratic 切角圆角（世界域半径——屏幕恒定由调用
* 方按镜头 1/scale 折算；钳半腿长防短腿过冲；共线/回折顶点切角退化为直线无害）。 */
function edgePathD(waypoints, shape = "bezier", radius = 0) {
	if (shape === "bezier") {
		let d = `M ${waypoints[0].x} ${waypoints[0].y}`;
		for (let i = 0; i + 1 < waypoints.length; i++) {
			const [c1, c2] = linkControlPoints(waypoints[i], waypoints[i + 1]);
			d += ` C ${c1.x} ${c1.y}, ${c2.x} ${c2.y}, ${waypoints[i + 1].x} ${waypoints[i + 1].y}`;
		}
		return d;
	}
	return roundedPathD(polylineVertices(waypoints, shape), shape === "smoothstep" ? radius : 0);
}
/** 折线族全程顶点：waypoints 逐段展开（step 段插中点拐点对）；reroute 顶点原样
* 保留（固定必经拐点——票 40 裁 4，拖到哪拐点就在哪）。 */
function polylineVertices(waypoints, shape) {
	const verts = [waypoints[0]];
	for (let i = 0; i + 1 < waypoints.length; i++) {
		const a = waypoints[i];
		const b = waypoints[i + 1];
		if (shape === "step" || shape === "smoothstep") {
			const [c1, c2] = stepCorners(a, b);
			verts.push(c1, c2);
		}
		verts.push(b);
	}
	return verts;
}
/** 折线命令流（内顶点 quadratic 切角）：M 首点→逐内顶点 L 切入点+Q 拐点+切出点
* →末点 L 收；radius=0 纯折线。切角长=min(radius, 半腿长)——短腿自适应防过冲。 */
function roundedPathD(verts, radius) {
	let d = `M ${verts[0].x} ${verts[0].y}`;
	for (let i = 1; i < verts.length - 1; i++) {
		const prev = verts[i - 1];
		const corner = verts[i];
		const next = verts[i + 1];
		if (radius <= 0) {
			d += ` L ${corner.x} ${corner.y}`;
			continue;
		}
		const pIn = toward(corner, prev, Math.min(radius, dist(prev, corner) / 2));
		const pOut = toward(corner, next, Math.min(radius, dist(corner, next) / 2));
		d += ` L ${pIn.x} ${pIn.y} Q ${corner.x} ${corner.y}, ${pOut.x} ${pOut.y}`;
	}
	const last = verts[verts.length - 1];
	return `${d} L ${last.x} ${last.y}`;
}
function dist(a, b) {
	return Math.hypot(b.x - a.x, b.y - a.y);
}
/** 自 from 朝 to 行进 length 的点（切角端点；零段=from 原样）。 */
function toward(from, to, length) {
	const len = dist(from, to);
	if (len === 0) return {
		x: from.x,
		y: from.y
	};
	return {
		x: from.x + (to.x - from.x) / len * length,
		y: from.y + (to.y - from.y) / len * length
	};
}
/** 箭头常量（票 35 owner 原型裁定）：实心三角、屏幕恒定长 11px（配 3px 不缩线宽
* ≈3.7:1）、高=长×0.55（真浏览器长短边/缩放档对比定形——载体页记档）。 */
var ARROW_LENGTH = 11;
var ARROW_HEIGHT_RATIO = .55;
/** to 端实心三角箭头 d 串（票 35；票 52 朝向泛化）：尖在 to 锚、底边朝回。朝向=
* 末段进锚切向向量（kernel edgeArrowDirection 形状感知——bezier 与既有水平特例
* 恒同值含退化回落朝右；straight 任意角；step/smoothstep 末腿水平）。scale=镜头
* 缩放——屏幕恒定=世界长 11/scale 补偿（世界层 CSS 缩放会被同倍放大）；非正数
* 回落 1。 */
function arrowPathD(waypoints, scale = 1, shape = "bezier") {
	const to = waypoints[waypoints.length - 1];
	const prev = waypoints[waypoints.length - 2] ?? to;
	const u = edgeArrowDirection(prev, to, shape);
	const n = {
		x: u.y,
		y: -u.x
	};
	const length = ARROW_LENGTH / (scale > 0 ? scale : 1);
	const half = length * ARROW_HEIGHT_RATIO;
	const bx = to.x - length * u.x;
	const by = to.y - length * u.y;
	const c1 = {
		x: bx + half * n.x,
		y: by + half * n.y
	};
	const c2 = {
		x: bx - half * n.x,
		y: by - half * n.y
	};
	const [p, q] = c1.y < c2.y || c1.y === c2.y && c1.x <= c2.x ? [c1, c2] : [c2, c1];
	return `M ${to.x} ${to.y} L ${p.x} ${p.y} L ${q.x} ${q.y} Z`;
}
//#endregion
//#region src/svelte/link-render.ts
function linkRenderModel(source, graph, gesture, extras = {}) {
	const nodeIndex = new Map(graph.nodes.map((node) => [node.id, node]));
	const world = {
		...source,
		nodes: graph.nodes,
		nodeIndex,
		groups: graph.groups
	};
	const hiddenNodes = collapsedMemberIds(graph.groups);
	const scale = extras.scale ?? 1;
	const shapes = {
		...world,
		edgeShape: extras.edgeShape
	};
	const radius = 6 / (scale > 0 ? scale : 1);
	const movedEdgeId = gesture.kind === "drag" ? gesture.movedEdgeId : void 0;
	const reroute = extras.reroute ?? { kind: "idle" };
	const { edges, reroutes } = edgeViews(world, graph, {
		movedEdgeId,
		grabKey: reroute.kind === "drag" ? `${reroute.edgeId}:${reroute.index}` : void 0,
		selected: extras.selected ?? /* @__PURE__ */ new Set(),
		scale,
		shapes,
		radii: {
			corner: radius,
			jump: extras.edgeJump === true ? 7 / (scale > 0 ? scale : 1) : 0
		},
		edgeJump: extras.edgeJump === true,
		cull: extras.cull,
		low: extras.lod === "low",
		hiddenNodes
	});
	return {
		edges,
		reroutes,
		preview: previewView(world, gesture, previewShape(shapes, gesture), radius),
		ports: portDotViews(world, graph, extras, hiddenNodes)
	};
}
/** 既有边分段曲线+箭头+中继点 dots（形状分派：每边生效形状=from 侧词表>全局缺省；
* 跨线桥=可见边集一趟两两裁定——有跳段的边走 edge-jump 发射器重建 d；剔除开启时
* 粗筛**先于** waypoints/锚点/路径串，桥随之只吃可见集）。 */
function edgeViews(world, graph, filters) {
	const edges = [];
	const dots = [];
	const candidates = candidateEdges(world, graph, filters);
	const outputTypeIds = outputTypeIdIndex$1(world, candidates);
	const visible = edgeWaypointsOf(world, candidates, filters.shapes);
	const cuts = filters.edgeJump && !filters.low ? detectEdgeJumps(visible.map(({ edge, waypoints, shape }) => ({
		id: edge.id,
		waypoints,
		shape
	}))) : void 0;
	for (const { edge, waypoints, shape } of visible) {
		const edgeCuts = cuts?.get(edge.id);
		edges.push({
			id: edge.id,
			d: edgeCuts === void 0 ? edgePathD(waypoints, shape, filters.radii.corner) : jumpEdgePathD(waypoints, shape, filters.radii, edgeCuts),
			arrow: filters.low ? void 0 : arrowPathD(waypoints, filters.scale, shape),
			highlighted: filters.selected.has(edge.from.nodeId) || filters.selected.has(edge.to.nodeId),
			typeId: outputTypeIds.get(`${edge.from.nodeId}:${edge.from.portId}`)
		});
		if (!filters.low) dots.push(...rerouteDotViews(edge, filters.grabKey));
	}
	return {
		edges,
		reroutes: dots
	};
}
/** 候选边：剔除粗筛先行（bbox 相交，**先于**锚点/路径串），再摘改连在途的隐藏边
* （曲线与中继点一并隐藏）与折叠组相关边（票 10）。 */
function candidateEdges(world, graph, filters) {
	return (filters.cull === void 0 ? graph.edges : visibleEdges(world, graph.edges, filters.cull.rect, filters.cull)).filter((edge) => edge.id !== filters.movedEdgeId && !isInternalCollapsedEdge(edge, graph.groups));
}
/** 候选边 → waypoints/生效形状（唯一的几何展开点——剔除后只对候选边调用）。 */
function edgeWaypointsOf(world, edges, shapes) {
	return edges.map((edge) => ({
		edge,
		waypoints: edgeWaypoints(world, edge),
		shape: edgeShapeOf(shapes, edge)
	}));
}
/** 输出端口→词表 typeId 索引（键=`nodeId:portId`）——portPositions 单一几何源
* 顺带投影；只展开候选边实际引用到的源节点（剔除开启时随可见集收缩）。 */
function outputTypeIdIndex$1(world, edges) {
	const index = /* @__PURE__ */ new Map();
	const seen = /* @__PURE__ */ new Set();
	for (const edge of edges) {
		const nodeId = edge.from.nodeId;
		if (seen.has(nodeId)) continue;
		seen.add(nodeId);
		const node = nodeOf(world, nodeId);
		if (node === void 0) continue;
		for (const port of portPositions(world, node)) if (port.side === "output" && port.typeId !== void 0) index.set(`${node.id}:${port.portId}`, port.typeId);
	}
	return index;
}
/** 节点查找（票 15 裁定 B）：索引优先、未收录回退线性 find。 */
function nodeOf(world, id) {
	return world.nodeIndex?.get(id) ?? world.nodes.find((node) => node.id === id);
}
function rerouteDotViews(edge, grabKey) {
	return (edge.reroutes ?? []).map((point, i) => {
		const key = `${edge.id}:${i}`;
		return {
			key,
			x: point.x,
			y: point.y,
			active: key === grabKey
		};
	});
}
/** 拖线预览形状（票 52 连带）：起线端口所属节点型词表声明 > 全局缺省（同解析
* 优先级——预览与落成边同形，所见即所连）。 */
function previewShape(shapes, gesture) {
	if (gesture.kind !== "drag") return DEFAULT_EDGE_SHAPE;
	return edgeShapeOf(shapes, { from: portRefOf$1(gesture.origin) });
}
/** 拖动预览（origin 端口→指针图坐标；形状=previewShape 解析；valid=机内合法判
* 单源读数[票 51]，渲染层零重算零校验单注入——锁面/矩阵/谓词红档自然并入）。 */
function previewView(world, gesture, shape, radius) {
	if (gesture.kind !== "drag") return void 0;
	return {
		d: edgePathD([portAnchor(world, portRefOf$1(gesture.origin), gesture.origin.side), gesture.current], shape, radius),
		valid: gesture.valid
	};
}
/** 端口点（注册表驱动，逐节点展开——typeId 词表可选透传随行；nodeId/nodeTypeId
* 为宿主样式钩随行）。剔除开启时只展开与剔除矩形相交的节点（被剔除节点的端口点
* 不可能在视口内——09 §3）。低配档（票 20，19 §5）只给逐节点回全量的节点：
* 低配块无端口点，回全量节点保留「先点选、再拉线」路径。 */
function portDotViews(world, graph, extras, hiddenNodes) {
	const ports = [];
	if (extras.lod === "low" && (extras.lodFullNodeIds?.size ?? 0) === 0) return ports;
	for (const node of graph.nodes) {
		if (hiddenNodes.has(node.id)) continue;
		if (!portNodeVisible(world, node, extras)) continue;
		for (const port of portPositions(world, node)) ports.push({
			key: `${node.id}:${port.side}:${port.portId}`,
			nodeId: node.id,
			nodeTypeId: node.typeId,
			x: port.x,
			y: port.y,
			side: port.side,
			typeId: port.typeId
		});
	}
	return ports;
}
/** 端口点候选节点：剔除矩形相交，且低配档只给逐节点回全量集（19 §5）。 */
function portNodeVisible(world, node, extras) {
	if (extras.cull !== void 0 && !nodeInRect(world, node, extras.cull)) return false;
	return extras.lod !== "low" || extras.lodFullNodeIds?.has(node.id) === true;
}
/** 节点是否与剔除矩形相交（nodeRects 命中免第二次 nodeSize；闭区间同口径）。 */
function nodeInRect(world, node, cull) {
	const known = cull.nodeRects?.get(node.id);
	if (known !== void 0) return rectsIntersect({
		minX: known.x,
		minY: known.y,
		maxX: known.x + known.width,
		maxY: known.y + known.height
	}, cull.rect);
	const rect = nodeRect(world, node);
	return rectsIntersect({
		minX: rect.x,
		minY: rect.y,
		maxX: rect.x + rect.width,
		maxY: rect.y + rect.height
	}, cull.rect);
}
/** 命中面 PortRef 换算（预览固定端锚定用）。 */
function portRefOf$1(hit) {
	return {
		nodeId: hit.nodeId,
		portId: hit.portId
	};
}
//#endregion
//#region src/svelte/export-tokens.ts
var LIGHT_TOKENS = {
	canvasBg: "#f6f7f9",
	link: "#64748b",
	linkValid: "#16a34a",
	linkInvalid: "#dc2626",
	selection: "#2563eb",
	groupBorder: "#c6d0dd",
	groupBg: "rgb(100 116 139 / 6%)",
	subgraphBg: "rgb(37 99 235 / 4%)",
	subgraphFg: "#475569",
	nodeBg: "#ffffff",
	nodeBorder: "#cbd5e1",
	nodeFg: "#334155",
	nodeHeaderFg: "#334155",
	shadowColor: "#0f172a",
	shadowOpacity: .08,
	catMix: .4,
	fgMuted: "#64748b",
	port: "#64748b",
	reroute: "#64748b",
	rerouteBg: "#ffffff"
};
var DARK_TOKENS = {
	canvasBg: "#10131a",
	link: "#94a3b8",
	linkValid: "#4ade80",
	linkInvalid: "#f87171",
	selection: "#60a5fa",
	groupBorder: "#475569",
	groupBg: "rgb(148 163 184 / 5%)",
	subgraphBg: "rgb(96 165 250 / 8%)",
	subgraphFg: "#a8b3c4",
	nodeBg: "#1e293b",
	nodeBorder: "#3c4a5f",
	nodeFg: "#e2e8f0",
	nodeHeaderFg: "#e2e8f0",
	shadowColor: "#000000",
	shadowOpacity: .4,
	catMix: .3,
	fgMuted: "#94a3b8",
	port: "#94a3b8",
	reroute: "#a8b3c4",
	rerouteBg: "#334155"
};
/** 两档 token 表（测试对账面——shadow 族自 CSS 阴影串取值，见测试）。 */
function exportTokensOf(theme) {
	return theme === "dark" ? DARK_TOKENS : LIGHT_TOKENS;
}
var FOG_OPACITY = .55;
function statusStyle(tokens, status) {
	switch (status) {
		case "running": return {
			border: tokens.selection,
			badge: tokens.selection
		};
		case "done": return {
			border: tokens.linkValid,
			badge: tokens.linkValid
		};
		case "error": return {
			border: tokens.linkInvalid,
			badge: tokens.linkInvalid
		};
		case "todo": return {
			badge: tokens.fgMuted,
			hollow: true,
			fog: FOG_OPACITY
		};
		default: return {};
	}
}
//#endregion
//#region src/svelte/node-states.ts
/** 键形状守卫（票 22 typeId 先例）：属性/变量名注入面的唯一闸——不合规键整对
* 跳过不设信（不炸不漏名）。 */
var STATE_KEY = /^[A-Za-z0-9_-]+$/;
/** 进度条结构位约定键（票 28）：机械键在场检查非值解释（collapsed 不渲染端口行
* 同款）——vars.progress 在场才渲染位，fill 消费 var(--fl-state-progress)。 */
function hasProgressVar(state) {
	return state?.vars !== void 0 && "progress" in state.vars;
}
/** data 袋→节点根属性：逐键 diff（新键 set/退场键拆；不合规键跳过不进账）。 */
function transportData(el, data, prev) {
	const next = /* @__PURE__ */ new Set();
	for (const [key, value] of Object.entries(data)) {
		if (!STATE_KEY.test(key)) continue;
		el.setAttribute(`data-fl-state-${key}`, String(value));
		next.add(key);
	}
	for (const key of prev) if (!next.has(key)) el.removeAttribute(`data-fl-state-${key}`);
	return next;
}
/** vars 袋→节点根 inline 变量（同款 diff；setProperty 怪值 CSSOM 惰性拒绝）。 */
function transportVars(el, vars, prev) {
	const next = /* @__PURE__ */ new Set();
	for (const [key, value] of Object.entries(vars)) {
		if (!STATE_KEY.test(key)) continue;
		el.style.setProperty(`--fl-state-${key}`, String(value));
		next.add(key);
	}
	for (const key of prev) if (!next.has(key)) el.style.removeProperty(`--fl-state-${key}`);
	return next;
}
/** 运输 action（票 33）：袋→节点根。只落根（结构位不重复携带——宿主 CSS 后代
* 选择器命位）；update 逐键 diff（键退场即拆）；元素销毁随 DOM 走。宿主活图
* 更新姿势=替换袋对象（nodeStates[id] 换新引用）——action 参数变即重跑。 */
function nodeStateTransport(el, state) {
	let dataKeys = /* @__PURE__ */ new Set();
	let varKeys = /* @__PURE__ */ new Set();
	function apply(next) {
		dataKeys = transportData(el, next?.data ?? {}, dataKeys);
		varKeys = transportVars(el, next?.vars ?? {}, varKeys);
	}
	apply(state);
	return { update: apply };
}
//#endregion
//#region src/svelte/widgets.ts
/** 控件显示文本：undefined/null 显空串，其余 String 化（input value 域皆字符串）。 */
function widgetTextValue(value) {
	return value === void 0 || value === null ? "" : String(value);
}
/** number 控件提交解析：空串/非有限数拒绝为 undefined（调用方不写不炸、回显现值）；
* 合法值按描述约束钳制进 [min,max]（宿主词表约束在提交口生效）。 */
function parseWidgetNumber(def, raw) {
	if (raw.trim() === "") return void 0;
	const value = Number(raw);
	if (!Number.isFinite(value)) return void 0;
	let clamped = value;
	if (def.min !== void 0) clamped = Math.max(clamped, def.min);
	if (def.max !== void 0) clamped = Math.min(clamped, def.max);
	return clamped;
}
//#endregion
//#region src/svelte/export-node.ts
/** XML 转义（宿主标题/标签/值文本进 <text> 内容面）。 */
function esc(text) {
	return text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}
/** 坐标/尺寸数字字面量化（两位小数内——可读产物，可 grep 可 diff）。 */
function fmt$1(n) {
	return String(Math.round(n * 100) / 100);
}
/** 类别色染色带（票 22 tint 档的导出预混）：#hex → rgba 字面量（color-mix 的字面
* 量化）；非 hex 色值不染（宿主数据不设信——无效 color-mix 交互面回落透明的镜像）。 */
function tintFill(color, mix) {
	const hit = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.exec(color?.trim() ?? "");
	if (hit === null) return void 0;
	const hex = hit[1].length === 3 ? [...hit[1]].map((c) => c + c).join("") : hit[1];
	return `rgba(${parseInt(hex.slice(0, 2), 16)}, ${parseInt(hex.slice(2, 4), 16)}, ${parseInt(hex.slice(4, 6), 16)}, ${mix})`;
}
/** 自定义 widget JSON 短文本截断帽（票内小裁「短文本」：80 字符+省略号，越界长值
* 另由节点矩形裁剪兜底）。 */
var JSON_CAP = 80;
function jsonShortText(value) {
	const json = JSON.stringify(value ?? null);
	return json.length > JSON_CAP ? `${json.slice(0, 79)}…` : json;
}
/** enum 值文本：选项名（离群值=空串——select 空显镜像）。 */
function enumText(def, value) {
	return typeof value === "string" && def.options?.includes(value) === true ? value : "";
}
/** widget 值显示文本（票 48 裁 5）：内建型按型格式化（toggle→是/否、enum→选项名、
* textarea 折行归一）；自定义型=JSON 短文本（交互面 WidgetControl 只读回退的同源
* 姿势——诚实呈现而非空缺）。 */
function widgetValueText(def, value) {
	switch (def.kind) {
		case "boolean": return value === true ? "是" : "否";
		case "enum": return enumText(def, value);
		case "textarea": return widgetTextValue(value).replace(/\s+/g, " ").trim();
		case "text":
		case "number": return widgetTextValue(value);
		default: return jsonShortText(value);
	}
}
/** 进度条宽比例：vars.progress 约定键的百分数读数（非百分形/坏值=0——CSS width 对
* 非法值零宽的机械镜像），0..1 钳制。 */
function progressRatio(state) {
	const raw = state?.vars?.progress;
	if (raw === void 0) return 0;
	const hit = /^([\d.]+)\s*%$/.exec(String(raw));
	const pct = hit === null ? NaN : Number(hit[1]);
	if (!Number.isFinite(pct)) return 0;
	return Math.min(100, Math.max(0, pct)) / 100;
}
var SUBGRAPH_TYPES = /* @__PURE__ */ new Set([
	"fl:subgraph",
	"fl:subgraph-input",
	"fl:subgraph-output"
]);
/** 标题条左 padding 10（票 22 chrome 布局）；三段形标题起点=padding+折叠钮 16+gap 4。 */
var TITLE_X = 10;
var TITLE_X_RICH = 30;
var FONT = {
	family: "system-ui, sans-serif",
	size: 13,
	mono: "ui-monospace, monospace"
};
function nodeCtxOf(input, node, tokens) {
	const state = input.nodeStates?.[node.id];
	return {
		input,
		node,
		size: nodeSize(input.source, node),
		tokens,
		status: statusStyle(tokens, state?.data?.status),
		state,
		subgraph: SUBGRAPH_TYPES.has(node.typeId),
		locked: isNodeLocked(input.locks, node)
	};
}
function nodeSvg(ctx, index) {
	const { node, size, tokens, status } = ctx;
	const fill = ctx.subgraph ? tokens.subgraphBg : tokens.nodeBg;
	const dash = ctx.subgraph ? " stroke-dasharray=\"5 3\"" : "";
	const lines = [`<g${status.fog !== void 0 ? ` opacity="${status.fog}"` : ""}>`];
	lines.push(`<rect x="${fmt$1(node.x)}" y="${fmt$1(node.y)}" width="${fmt$1(size.width)}" height="${fmt$1(size.height)}" rx="6" fill="${fill}" stroke="${status.border ?? tokens.nodeBorder}" stroke-width="1"${dash} filter="url(#fl-export-shadow)"/>`);
	lines.push(`<g clip-path="url(#fl-export-clip-${index})">`);
	lines.push(headerSvg(ctx));
	if (nodeChrome(ctx.input.source, node) === "default" && node.collapsed !== true) {
		lines.push(portRowsSvg(ctx));
		lines.push(widgetRowsSvg(ctx));
	}
	if (hasProgressVar(ctx.state)) lines.push(progressSvg(ctx));
	lines.push("</g></g>");
	return lines.join("\n");
}
/** 标题条：染色带（类别色 tint 预混）+chevron（三段形——折叠态右指）+标题字面。 */
function headerSvg(ctx) {
	const { node, size, tokens } = ctx;
	const lines = [];
	const band = tintFill(nodeCategoryColor(ctx.input.source, node), tokens.catMix);
	if (band !== void 0) lines.push(`<rect x="${fmt$1(node.x)}" y="${fmt$1(node.y)}" width="${fmt$1(size.width)}" height="${NODE_HEADER_HEIGHT}" fill="${band}"/>`);
	const cy = node.y + NODE_HEADER_HEIGHT / 2;
	const fg = ctx.subgraph ? tokens.subgraphFg : tokens.nodeHeaderFg;
	const rich = nodeChrome(ctx.input.source, node) === "default" && nodeWidgets(ctx.input.source, node).length > 0;
	if (rich) {
		const left = node.x + TITLE_X;
		const points = node.collapsed === true ? `${left + 6},${cy - 3} ${left},${cy + 1} ${left + 6},${cy + 5}` : `${left},${cy - 2} ${left + 5},${cy + 2} ${left + 10},${cy - 2}`;
		lines.push(`<polyline points="${points}" fill="none" stroke="${fg}" stroke-width="1.5"/>`);
	}
	const title = displayNodeTitle(ctx.input.source.registry, ctx.input.graph.subgraphs, node);
	lines.push(textSvg({
		x: node.x + (rich ? TITLE_X_RICH : TITLE_X),
		y: cy,
		size: FONT.size,
		fill: fg,
		text: esc(title),
		bold: true
	}));
	lines.push(headerMarksSvg(ctx, cy, fg));
	return lines.join("\n");
}
/** 标题条右端角标：锁角标（🔒 文本 glyph）+状态徽章（四态色点/空心圈）。 */
function headerMarksSvg(ctx, cy, fg) {
	const { node, size, status } = ctx;
	const lines = [];
	if (ctx.locked) lines.push(textSvg({
		x: node.x + size.width - 8,
		y: cy,
		size: 11,
		fill: fg,
		text: "&#128274;",
		anchor: "end"
	}));
	if (status.badge !== void 0) {
		const cx = node.x + size.width - 12.5 - (ctx.locked ? 16 : 0);
		const paint = status.hollow === true ? ` fill="none" stroke="${status.badge}" stroke-width="1.5"` : ` fill="${status.badge}"`;
		lines.push(`<circle cx="${fmt$1(cx)}" cy="${fmt$1(cy)}" r="4.5"${paint}/>`);
	}
	return lines.join("\n");
}
/** 端口标签行（行心=端口锚点同一几何源 kernel portRowPairs 配对；左入右出对排）。 */
function portRowsSvg(ctx) {
	const { node, size, tokens } = ctx;
	const lines = [];
	portRowPairs(ctx.input.source, node).forEach((row, i) => {
		const cy = node.y + NODE_HEADER_HEIGHT + i * PORT_ROW_HEIGHT + PORT_ROW_HEIGHT / 2;
		if (row.input !== void 0) lines.push(textSvg({
			x: node.x + 8,
			y: cy,
			size: 12,
			fill: tokens.fgMuted,
			text: esc(row.input.label)
		}));
		if (row.output !== void 0) lines.push(textSvg({
			x: node.x + size.width - 8,
			y: cy,
			size: 12,
			fill: tokens.fgMuted,
			text: esc(row.output.label),
			anchor: "end"
		}));
	});
	return lines.join("\n");
}
var BUILTIN_WIDGET_KINDS = /* @__PURE__ */ new Set([
	"text",
	"number",
	"boolean",
	"enum",
	"textarea"
]);
/** widget 行：标签（muted）+值文本（右对齐——行布局与 kernel 派生 nodeSize 同源：
* 同一份词表行数据 widgetRowHeight 驱动两侧；自定义型走 JSON 短文本=mono 面镜像）。 */
function widgetRowsSvg(ctx) {
	const { node, input, size, tokens } = ctx;
	const lines = [];
	const rows = portRowPairs(input.source, node).length;
	let top = node.y + NODE_HEADER_HEIGHT + rows * PORT_ROW_HEIGHT;
	for (const def of nodeWidgets(input.source, node)) {
		const height = widgetRowHeight(def);
		const cy = top + height / 2;
		lines.push(textSvg({
			x: node.x + 10,
			y: cy,
			size: 12,
			fill: tokens.fgMuted,
			text: esc(def.label ?? def.name)
		}));
		const value = widgetValueText(def, node.data[def.name]);
		if (value !== "") {
			const mono = !BUILTIN_WIDGET_KINDS.has(def.kind);
			lines.push(textSvg({
				x: node.x + size.width - 10,
				y: cy,
				size: mono ? 11 : FONT.size,
				fill: mono ? tokens.fgMuted : tokens.nodeFg,
				text: esc(value),
				anchor: "end",
				mono
			}));
		}
		top += height;
	}
	return lines.join("\n");
}
function textSvg(spec) {
	const attrs = `${spec.anchor !== void 0 ? ` text-anchor="${spec.anchor}"` : ""} font-family="${spec.mono === true ? FONT.mono : FONT.family}" font-size="${spec.size}"${spec.bold === true ? " font-weight=\"600\"" : ""} fill="${spec.fill}"`;
	return `<text x="${fmt$1(spec.x)}" y="${fmt$1(spec.y)}" dominant-baseline="central"${attrs}>${spec.text}</text>`;
}
/** 底缘进度条（票 33 结构位的导出侧：4px 高、fill=选区色、宽=vars.progress 百分数）。 */
function progressSvg(ctx) {
	const { node, size, tokens } = ctx;
	const width = size.width * progressRatio(ctx.state);
	return `<rect x="${fmt$1(node.x)}" y="${fmt$1(node.y + size.height - 4)}" width="${fmt$1(width)}" height="4" fill="${tokens.selection}"/>`;
}
/** 节点矩形裁剪域（文本溢出的免测量截断——行级省略号的节点矩形级近似，票内小裁）。 */
function clipDef(input, node, index) {
	const size = nodeSize(input.source, node);
	return `<clipPath id="fl-export-clip-${index}"><rect x="${fmt$1(node.x)}" y="${fmt$1(node.y)}" width="${fmt$1(size.width)}" height="${fmt$1(size.height)}" rx="6"/></clipPath>`;
}
//#endregion
//#region src/svelte/export-image.ts
/** 主入口：整图自包含 SVG（层序镜像交互面：组框→边/箭头→端口点→中继点→节点；
* 域=exportBounds[节点∪组框∪中继点+margin]；空图=margin 盒空白图恒可用）。 */
function buildExportSvg(input) {
	const tokens = exportTokensOf(input.theme);
	const bounds = exportBounds(input.source, input.graph);
	const width = bounds.maxX - bounds.minX;
	const height = bounds.maxY - bounds.minY;
	const links = linkRenderModel(input.source, input.graph, { kind: "idle" }, {
		scale: 1,
		edgeShape: input.edgeShape
	});
	const out = [
		`<svg xmlns="http://www.w3.org/2000/svg" width="${fmt$1(width)}" height="${fmt$1(height)}" viewBox="0 0 ${fmt$1(width)} ${fmt$1(height)}">`,
		"<defs>",
		`<filter id="fl-export-shadow" x="-30%" y="-30%" width="160%" height="160%"><feDropShadow dx="0" dy="1" stdDeviation="1" flood-color="${tokens.shadowColor}" flood-opacity="${tokens.shadowOpacity}"/></filter>`,
		...input.graph.nodes.map((node, i) => clipDef(input, node, i)),
		"</defs>"
	];
	if (input.background !== "transparent") out.push(`<rect x="0" y="0" width="${fmt$1(width)}" height="${fmt$1(height)}" fill="${input.background ?? tokens.canvasBg}"/>`);
	out.push(`<g transform="translate(${fmt$1(-bounds.minX)} ${fmt$1(-bounds.minY)})">`);
	out.push(...groupSvgs(input.graph, tokens));
	out.push(...edgeSvgs(links.edges, tokens));
	out.push(...dotSvgs(links, tokens));
	input.graph.nodes.forEach((node, i) => out.push(nodeSvg(nodeCtxOf(input, node, tokens), i)));
	out.push("</g></svg>");
	return {
		svg: out.join("\n"),
		width,
		height
	};
}
function groupSvgs(graph, tokens) {
	return graph.groups.map((group) => `<rect x="${fmt$1(group.x)}" y="${fmt$1(group.y)}" width="${fmt$1(group.width)}" height="${fmt$1(group.height)}" rx="8" fill="${tokens.groupBg}" stroke="${tokens.groupBorder}" stroke-width="1"/>`);
}
function edgeSvgs(edges, tokens) {
	const out = [];
	for (const edge of edges) {
		out.push(`<path d="${edge.d}" fill="none" stroke="${tokens.link}" stroke-width="3"/>`);
		if (edge.arrow !== void 0) out.push(`<path d="${edge.arrow}" fill="${tokens.link}"/>`);
	}
	return out;
}
/** 端口点+中继点 dots（交互面 CanvasLinks 层序镜像：端口在中继点之下）。 */
function dotSvgs(links, tokens) {
	const out = links.ports.map((dot) => `<circle cx="${fmt$1(dot.x)}" cy="${fmt$1(dot.y)}" r="4" fill="${tokens.port}" stroke="${tokens.canvasBg}" stroke-width="1"/>`);
	out.push(...links.reroutes.map((dot) => `<circle cx="${fmt$1(dot.x)}" cy="${fmt$1(dot.y)}" r="4" fill="${tokens.rerouteBg}" stroke="${tokens.reroute}" stroke-width="2"/>`));
	return out;
}
//#endregion
//#region src/svelte/export-actions.ts
function createExportEnvSlot() {
	let theme;
	let states;
	return {
		setTheme(next) {
			theme = next;
		},
		getTheme: () => theme,
		setStates(next) {
			states = next;
		},
		getStates: () => states
	};
}
function exportHostOf(source) {
	return {
		registry: source.registry,
		view: () => source.graph,
		locks: () => source.loop.locks,
		edgeShape: () => source.loop.edgeShape,
		env: source.exportEnv
	};
}
var ExportActions = class {
	host;
	constructor(host) {
		this.host = host;
	}
	svg(options) {
		return buildExportSvg(this.inputOf(options)).svg;
	}
	png(options) {
		const { svg, width, height } = buildExportSvg(this.inputOf(options));
		return rasterizePng(svg, width, height, options?.pixelRatio ?? 1);
	}
	/** 主题解析单点：显式 options.theme > 旁挂槽 > 'light'（显式恒覆盖）。 */
	inputOf(options) {
		const view = this.host.view();
		return {
			source: {
				registry: this.host.registry,
				subgraphs: view.subgraphs
			},
			graph: view,
			theme: options?.theme ?? this.host.env.getTheme() ?? "light",
			background: options?.background,
			locks: this.host.locks(),
			edgeShape: this.host.edgeShape(),
			nodeStates: this.host.env.getStates()
		};
	}
};
/** 光栅化四步（票 48 裁 2）：fail-loud 单点——headless（无 document）与 jsdom（无
* canvas 实现，getContext null）皆同步拒绝，消息面指路 exportSVG。 */
function rasterizePng(svg, width, height, pixelRatio) {
	if (typeof document === "undefined") return Promise.reject(new Error(PNG_HEADLESS_MSG));
	const canvas = document.createElement("canvas");
	const ctx = canvas.getContext("2d");
	if (ctx === null) return Promise.reject(new Error(PNG_HEADLESS_MSG));
	const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml;charset=utf-8" }));
	const img = new Image();
	const loaded = new Promise((resolve, reject) => {
		img.onload = () => resolve();
		img.onerror = () => reject(/* @__PURE__ */ new Error("flowloom: exportPNG 光栅化失败——SVG 载入即拒（产物串见 exportSVG 排查）"));
		img.src = url;
	});
	return (async () => {
		try {
			await loaded;
			canvas.width = Math.max(1, Math.round(width * pixelRatio));
			canvas.height = Math.max(1, Math.round(height * pixelRatio));
			ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
			return await new Promise((resolve, reject) => {
				canvas.toBlob((blob) => {
					if (blob === null) reject(new Error(PNG_HEADLESS_MSG));
					else resolve(blob);
				}, "image/png");
			});
		} finally {
			URL.revokeObjectURL(url);
		}
	})();
}
var PNG_HEADLESS_MSG = "flowloom: exportPNG 需要 DOM 光栅化环境（Blob URL/Image/canvas）——headless 下不可用；改用 exportSVG（headless 全可用）或在浏览器环境调用";
/** CanvasView 侧导出环境发布接线（票 56）：nodeStates props 透传+挂载读
* documentElement 的 data-fl-theme（absent→matchMedia prefers-color-scheme——镜像
* tokens.css 三段级联：显式属性>系统偏好>light；无 matchMedia 环境[jsdom] 回落
* light）。已知边界：主题读取在发布时点（挂载+nodeStates 变更触发的重发布顺带重读
* ——幂等）——宿主后翻属性不保证随动（导出时显式传 theme 恒可用）；卸载清空（回退
* light/无状态袋）。props 在 effect 内读取——袋替换即重发布。 */
function attachExportEnvPublish(controller, nodeStates) {
	controller.exportEnv.setStates(nodeStates);
	controller.exportEnv.setTheme(readDocumentTheme());
	return () => {
		controller.exportEnv.setStates(void 0);
		controller.exportEnv.setTheme(void 0);
	};
}
function readDocumentTheme() {
	if (typeof document === "undefined") return void 0;
	const attr = document.documentElement.getAttribute("data-fl-theme");
	if (attr === "dark" || attr === "light") return attr;
	if (typeof matchMedia === "function" && matchMedia("(prefers-color-scheme: dark)").matches) return "dark";
	return "light";
}
//#endregion
//#region src/svelte/subgraph-navigation.ts
/** 子图导航核心（票 10）：导航路径+回溯栈+视口 LRU 记忆的状态面——controller 的
* 状态副手（无 DOM，node 环境可单测）。织入口径：导航=视口域关注点（不入 undo——
* 快照只收图编辑）；离开容器即 remember 当前镜头、进入容器先 recall（LRU touch），
* 无记忆且调用方给了容器尺寸则对目标容器节点适配兜底（fitView 放大封顶 1）。
* 路径合法性由 clampNavPath 单点守（kernel）——undo/restore 后由 controller 调
* clamp() 静默钳制（不入回溯栈）。 */
/** 容器的镜头记忆键（根=''/子图=其 id）。 */
function containerKey(path) {
	return path.length === 0 ? "" : path[path.length - 1];
}
var SubgraphNavigation = class {
	host;
	path = [];
	backStack = [];
	memory = createViewportMemory();
	constructor(host) {
		this.host = host;
	}
	get current() {
		return this.path;
	}
	canBack() {
		return this.backStack.length > 0;
	}
	/** 进入当前容器内的子图占位（失活段被钳制=无效果 false）。 */
	enter(id, fitSize) {
		return this.go([...this.path, id], fitSize);
	}
	/** 退到父容器（根上 false）。 */
	exit(fitSize) {
		return this.go(this.path.slice(0, -1), fitSize);
	}
	/** 面包屑/宿主跳转：自根子图 id 链（失活段自动钳制——钳后与现路径同则 no-op）。 */
	navigateTo(target, fitSize) {
		return this.go(target, fitSize);
	}
	/** 导航栈回溯一步（弹栈即走——不再入栈）。死栈项弹掉弃置：栈不随 undo 清理，
	* 项内子图可能已被 undo 消灭——弹出目标先钳制，钳后与现路径重合即丢弃该步
	* 续弹（回溯永不抛、永不落到死段）。 */
	back() {
		while (this.backStack.length > 0) {
			const target = this.backStack.pop();
			const next = clampNavPath(this.host.root(), target);
			if (samePath(next, this.path)) continue;
			this.apply(next);
			return true;
		}
		return false;
	}
	/** undo/restore 后的路径钳制（静默——不入回溯栈）。返回是否发生了钳制。 */
	clamp() {
		const alive = clampNavPath(this.host.root(), this.path);
		if (alive.length === this.path.length) return false;
		this.path = alive;
		return true;
	}
	go(target, fitSize) {
		const next = clampNavPath(this.host.root(), target);
		if (samePath(next, this.path)) return false;
		this.backStack.push(this.path);
		this.apply(next, fitSize);
		return true;
	}
	/** 落位一条已验证路径：离开记忆+进入复原/适配。 */
	apply(path, fitSize) {
		this.memory.remember(containerKey(this.path), this.host.viewport());
		this.path = [...path];
		const recalled = this.memory.recall(containerKey(this.path));
		if (recalled !== void 0) this.host.setViewport(recalled);
		else if (fitSize !== void 0) {
			const fitted = fitView(this.host.source(), containerViewAt(this.host.root(), this.path).nodes, {
				width: fitSize.width,
				height: fitSize.height
			});
			if (fitted !== void 0) this.host.setViewport(fitted);
		}
	}
};
function samePath(a, b) {
	return a.length === b.length && a.every((id, i) => id === b[i]);
}
/** 面包屑数据（票 25 自 controller 下沉——导航域纯函数）：[根]+路径各段 {id,name}
* （根段 id=''/name=''——显示名归宿主渲染层；段名=记录名兜底 id）。 */
function breadcrumbOf(root, path) {
	return [{
		id: "",
		name: ""
	}, ...path.map((id) => ({
		id,
		name: subgraphById(root, id)?.name ?? id
	}))];
}
//#endregion
//#region src/svelte/navigation-actions.ts
function navigationHostOf(impl) {
	return {
		nav: () => impl.nav,
		root: () => impl.root,
		view: () => impl.graph,
		refreshView: () => impl.refreshView(),
		selection: () => impl.loop.selectionState,
		setSelection: (state) => impl.loop.selectionState = state,
		notify: () => impl.notify()
	};
}
var NavigationCommands = class {
	host;
	constructor(host) {
		this.host = host;
	}
	enter(id, fitSize) {
		return this.settle(() => this.host.nav().enter(id, fitSize));
	}
	exit(fitSize) {
		return this.settle(() => this.host.nav().exit(fitSize));
	}
	navigateTo(path, fitSize) {
		return this.settle(() => this.host.nav().navigateTo(path, fitSize));
	}
	back() {
		return this.settle(() => this.host.nav().back());
	}
	/** 当前导航路径（自根子图 id 链——面包屑/测试消费）。 */
	path() {
		return this.host.nav().current;
	}
	/** 面包屑数据：[根]+路径各段 {id,name}（根段 id=''/name=''）。 */
	breadcrumb() {
		return breadcrumbOf(this.host.root(), this.host.nav().current);
	}
	/** 导航后收口：视图重取+选区跨容器修剪+一次订阅通知（导航本身零快照）。 */
	settle(attempt) {
		if (!attempt()) return false;
		this.host.refreshView();
		this.host.setSelection(pruneSelection(this.host.selection(), this.host.view()));
		this.host.notify();
		return true;
	}
};
//#endregion
//#region src/svelte/subgraph-convert.ts
function convertSelectionToSubgraph$1(plan, host) {
	if (plan === void 0) return false;
	const written = withContainer(host.root(), host.path(), plan.container);
	host.setRoot(pruneSubgraphCascades({
		...written,
		subgraphs: [...written.subgraphs, plan.subgraph]
	}));
	host.refreshView();
	host.setSelection({
		selected: /* @__PURE__ */ new Set([plan.subgraph.id]),
		edges: /* @__PURE__ */ new Set(),
		gesture: { kind: "idle" }
	});
	host.commit();
	host.notify();
	return true;
}
//#endregion
//#region src/svelte/history-actions.ts
/** 首格无前驱：空图→首态差分（预置图=初始内容；空图得 data 0 哨兵）。
* 模块级常量零分配——describeChange 纯只读，不持有图值。 */
var EMPTY_GRAPH = createGraph();
var HistoryCommands = class {
	host;
	constructor(host) {
		this.host = host;
	}
	/** 撤销栈状态查询（纯转发 SnapshotStore）：栈空 false。 */
	canUndo() {
		return this.host.snapshots.canUndo();
	}
	/** 重做栈状态查询（纯转发 SnapshotStore）：无 redo 队列 false。 */
	canRedo() {
		return this.host.snapshots.canRedo();
	}
	/** 撤销一步：栈空 false 零状态变化零通知；成功=还原+恰一次通知（不落快照）。 */
	undo() {
		return this.restore(this.host.snapshots.undo());
	}
	/** 重做一步：语义同 undo（redo 队列空 false）。 */
	redo() {
		return this.restore(this.host.snapshots.redo());
	}
	/** 时间线只读快照（票 05）：逐格标签=前驱→本格 diff（首格对空图）——读取时
	* 现算，故外部 rebase 后描述的是真实差异；输出永不挟图快照。 */
	getHistory() {
		const history = [];
		let previous = EMPTY_GRAPH;
		for (const entry of this.host.snapshots.entries()) {
			history.push({
				index: entry.index,
				label: describeChange(previous, entry.state),
				current: entry.current
			});
			previous = entry.state;
		}
		return history;
	}
	/** 跳转任意历史格（票 05，spec §4.7）：先取目标格（同格 true 零通知），再由
	* SnapshotStore.goTo 移动指针——不提交、不清 redo，终态与连续 undo/redo 等价。
	* 越界 false 零状态零通知；成功=还原落图+恰一次通知（undo/redo 同款收口）。 */
	jumpToHistory(index) {
		const target = this.host.snapshots.entries()[index];
		if (target === void 0 || !this.host.snapshots.goTo(index)) return false;
		if (target.current) return true;
		this.host.restoreRoot(target.state);
		this.host.notify();
		return true;
	}
	/** 还原收口：undefined=空栈 no-op；还原落图归 host（导航/选区收场同源）。 */
	restore(state) {
		if (state === void 0) return false;
		this.host.restoreRoot(state);
		this.host.notify();
		return true;
	}
};
/** 空参考线稳定引用（清空路径不分配）。 */
var EMPTY_SNAP_GUIDES = [];
var SnapActions = class {
	viewSize;
	options;
	/** 当前参考线（拖动帧写入；手势结束由选区机空数组清空）。 */
	guides = EMPTY_SNAP_GUIDES;
	constructor(viewSize) {
		this.viewSize = viewSize;
	}
	/** 配置写入（CanvasView.snap 声明式绑定）：归一后关档清参考线；零通知零快照。 */
	setOptions(snap) {
		this.options = resolveSnapOptions(snap);
		if (this.options === void 0) this.guides = EMPTY_SNAP_GUIDES;
	}
	/** 参考线写入（派发环选区结果单点）。 */
	setGuides(guides) {
		this.guides = guides;
	}
	/** 渲染层读面（票 08）：只有拖动手势中才暴露当前参考线；空闲/框选/手势结束=
	* 空集稳定引用（不泄漏上一次拖动的线）。 */
	visibleGuides(dragging) {
		return dragging ? this.guides : EMPTY_SNAP_GUIDES;
	}
	/** 拖动候选场：视口剔除→排除移动 id→矩形表；关档 undefined（拖动零变化）。
	* 候选只取 hittableNodes（票 10 复核 P0）：折叠组的隐藏成员不吸引吸附——它们
	* 没有挂载面，吸附到看不见的边会让拖动「凭空跳」。 */
	arena(graph, viewport, source, movingIds) {
		const options = this.options;
		if (options === void 0) return void 0;
		const size = this.viewSize();
		const rect = size === void 0 ? void 0 : visibleGraphRect(viewport, size, 200);
		const nodes = hittableNodes(graph);
		const visible = rect === void 0 ? nodes : visibleNodes(source, nodes, rect);
		const candidates = [];
		for (const node of visible) {
			if (movingIds.has(node.id)) continue;
			candidates.push({
				id: node.id,
				...nodeRect(source, node)
			});
		}
		return {
			options,
			candidates,
			groups: graph.groups.map(groupFrameOf)
		};
	}
};
/** 组记录→组框吸附代理（成员名单+组框矩形；组框=成员包围盒+padding）。 */
function groupFrameOf(group) {
	return {
		id: group.id,
		memberIds: group.memberIds,
		x: group.x,
		y: group.y,
		width: group.width,
		height: group.height
	};
}
//#endregion
//#region src/svelte/batch-connect-actions.ts
/** 批量连线命令：只读=零结果；零条=同引用 no-op；成功=一次 mutate 一张快照。 */
function runBatchConnect(host, target) {
	const graph = host.view();
	if (host.readOnly()) return {
		graph,
		created: 0,
		skipped: 0
	};
	const result = connectSelectionTo(graph, [...host.selected()], target, {
		registry: host.registry,
		locks: host.locks(),
		rules: host.rules(),
		edgeId: (next) => host.allocEdge(next)
	});
	if (result.created === 0) return result;
	host.mutate(result.graph);
	return {
		...result,
		graph: host.view()
	};
}
//#endregion
//#region src/svelte/controller.ts
var CanvasControllerImpl = class extends AnimationFacade {
	registry;
	/** 根态（快照/序列化/记录集持有面）。装配面公开（ControllerInternals 内部缝——类不出模块）。 */
	root;
	/** 当前容器视图缓存（交互面——getState/交互机/命令的镜头）。 */
	graph;
	limits;
	snapshots;
	listeners = /* @__PURE__ */ new Set();
	/** 节点/边/组/子图四类 id 取号单点（计数器住门面——kernel 只持纯函数，见 ids.ts）。 */
	ids = createGraphIdSource();
	/** 子图导航状态面（路径+回溯栈+视口 LRU——视口域不入 undo）。装配面公开
	* （ControllerInternals 内部缝——类不出模块）。 */
	nav;
	/** 导航命令委托壳（集成期抽件：四导航方法+路径/面包屑查询——零快照域）。 */
	navigator;
	/** 落位/排布与分组/子图转换/外部摄入命令面——placement/layout-actions/subgraph-actions/external-actions。 */
	placement;
	layout;
	subgraph;
	external;
	/** 票 01 拆件腾行三协作件：历史还原/节点边直连/视口命令——门面只留委托，
	* 后续历史时间线（票 05）、边数据（票 15）、缩放控制（票 04）在协作件扩面。 */
	history;
	edits;
	viewports;
	/** 批量位置预览/收口面（票 07 间距手柄手势路——拖动帧不落快照）。 */
	gap;
	/** 票 14 起命令注册制面（命令表+绑定表+内建命令执行体——command-actions.ts）。 */
	commands;
	viewSize = createViewSizeSlot();
	/** 吸附协作者（票 08）：CanvasView.snap 配置槽+参考线+候选场（内部缝）。 */
	snapActions = new SnapActions(() => this.viewSize.get());
	/** 只读姿态旁挂槽（票 14）：真源住本槽，派发环与命令面只读镜像。 */
	readOnlySlot = new ReadOnlySlot(() => this.loop, () => this.notify());
	/** 抬升侧车（票 22）：liftedId+开场 run——旁挂纪律见 lift-slot.ts（零快照零序列化）。 */
	liftSlot = new LiftSlot({
		view: () => this.graph,
		source: () => this.sizeSource(),
		driver: () => this.animationDriver,
		notify: () => this.notify()
	});
	/** 三机派发环（视口机+连线机+选区机状态与 dispatchInput 织入——dispatch-loop.ts）。 */
	loop;
	/** 票 05 粘贴状态对（票 21 起 Pasteboard 承载——clipboard.ts）。 */
	pasteboard;
	/** 票 03 选区复制协作者（命令/程序化/Alt 拖拽三路共用——duplicate-actions.ts）。 */
	duplicate;
	/** 导出面（票 56）：exportSVG/exportPNG 实现体+导出环境旁挂槽（export-actions.ts）。 */
	exportEnv = createExportEnvSlot();
	exports;
	onLinkEmptyDrop;
	/** 动画驱动缝（票 12；渲染层挂/卸赋值/清空——语义见 controller-types）。 */
	animationDriver;
	onNodeDoubleClick;
	constructor(options) {
		super();
		this.registry = options.registry;
		const initial = options.initialGraph ?? createGraph();
		this.root = initial.subgraphs ? initial : {
			...initial,
			subgraphs: []
		};
		this.limits = options.viewportLimits ?? DEFAULT_VIEWPORT_LIMITS;
		this.nav = new SubgraphNavigation({
			root: () => this.root,
			viewport: () => this.loop.viewport,
			setViewport: (viewport) => this.loop.setViewportSilent(viewport),
			source: () => this.sizeSource()
		});
		this.navigator = new NavigationCommands(navigationHostOf(this));
		const wired = wireController(options.initialViewport, wiringHostOf(this));
		this.loop = wired.loop;
		this.placement = wired.placement;
		this.layout = wired.layout;
		this.subgraph = wired.subgraph;
		this.pasteboard = wired.pasteboard;
		this.duplicate = wired.duplicate;
		this.external = wired.external;
		this.edits = wired.edits;
		this.viewports = wired.viewports;
		this.gap = wired.gap;
		this.graph = containerViewAt(this.root, []);
		this.snapshots = createSnapshotStore(this.root, options.undoLimit ?? 100);
		this.history = new HistoryCommands({
			snapshots: this.snapshots,
			notify: () => this.notify(),
			restoreRoot: (state) => {
				this.root = state;
				this.nav.clamp();
				this.refreshView();
				this.loop.selectionState = pruneSelection(this.loop.selectionState, this.graph);
			}
		});
		this.commands = wireCommands(this, wired.keyboard);
		this.exports = new ExportActions(exportHostOf(this));
	}
	getState = () => this.graph;
	getViewport = () => this.loop.viewport;
	getViewportMachineState = () => this.loop.machineState;
	getSelectionState = () => this.loop.selectionState;
	getSelectedNodes = () => selectedNodes(this.graph, this.loop.selectionState.selected);
	/** 选中边对象数组（票 13）：投影与状态单源归派发环（选区态持有者）。 */
	getSelectedEdges = () => this.loop.getSelectedEdges();
	/** 程序化边选中（票 13）：迁移/通知归派发环；零图变零快照（选区是交互态）。 */
	selectEdge(edgeId, options) {
		return this.loop.selectEdge(edgeId, options?.additive === true);
	}
	/** 清空边选中（票 14 edgeHidden 进入路）：零图变零快照——见 controller-types。 */
	clearEdgeSelection = () => this.loop.clearEdgeSelection();
	getLinkState = () => this.loop.linkState;
	getRerouteState = () => this.loop.rerouteState;
	getNavPath = () => this.navigator.path();
	getBreadcrumb = () => this.navigator.breadcrumb();
	subscribe(listener) {
		this.listeners.add(listener);
		return () => this.listeners.delete(listener);
	}
	addNode = (node) => this.edits.addNode(node);
	placeNode(typeId, x, y) {
		return this.placement.place(typeId, x, y);
	}
	placeNodeConnected(typeId, x, y, origin) {
		return this.placement.placeConnected(typeId, x, y, origin);
	}
	removeNode = (nodeId) => this.edits.removeNode(nodeId);
	addEdge = (edge) => this.edits.addEdge(edge);
	/** 多选批量连线（票 16）：恰一张快照；只读拦命令路，纯内核面恒放行——见接口 JSDoc。 */
	connectSelectionTo = (target) => runBatchConnect(wiringHostOf(this), target);
	/** 单边删除（票 14 剪断）：恰一张快照/未知 false——语义见 controller-types。 */
	removeEdge = (edgeId) => this.edits.removeEdge(edgeId);
	/** 边冻结查询（票 14 剪断工具内部缝）：与 Delete 同一 isEdgeFrozen——见 controller-types。 */
	isEdgeLocked = (edgeId) => this.edits.isEdgeLocked(edgeId);
	moveNode = (nodeId, x, y) => this.edits.moveNode(nodeId, x, y);
	/** 边宿主数据浅合并（票 15）：恰一张快照/未知与空 patch false——见 controller-types。 */
	setEdgeData = (edgeId, patch) => this.edits.setEdgeData(edgeId, patch);
	setNodeData = (nodeId, patch) => this.edits.setNodeData(nodeId, patch);
	toggleNodeCollapsed = (nodeId) => this.edits.toggleNodeCollapsed(nodeId);
	copySelection = () => this.pasteboard.copy();
	paste = (text) => this.pasteboard.paste(text);
	duplicateSelection = (offset) => this.duplicate.run(offset);
	toggleGroupSelection = () => this.layout.toggleGroup();
	fitGroupsToContents = () => this.layout.fitGroups();
	/** 分组折叠/展开 toggle（票 10）：程序化恒放行（只读拦手势不拦程序写）；效果归排布件。 */
	toggleGroupCollapsed = (groupId) => this.layout.toggleGroupCollapsed(groupId);
	/** 组框缩放+成员结算（票 12）：恰一张快照——语义见 controller-types。 */
	resizeGroup = (groupId, bounds) => this.layout.resizeGroup(groupId, bounds);
	alignSelection(axis) {
		return this.layout.align(axis);
	}
	distributeSelection(axis) {
		return this.layout.distribute(axis);
	}
	/** 批量位置预览帧（票 07 间距手柄）：写视图不落快照——语义见 controller-types。 */
	previewNodePositions(positions) {
		this.gap.preview(positions);
	}
	/** 批量位置松手收口（票 07）：有未落账位移恰一张快照——语义见 controller-types。 */
	commitNodePositions() {
		return this.gap.commit();
	}
	autoLayout(options) {
		return this.layout.autoLayout(options);
	}
	autoLayoutSelection(options) {
		return this.layout.autoLayoutSelection(options);
	}
	stackNodes(ids, options) {
		return this.layout.stack(ids, options);
	}
	convertSelectionToSubgraph = () => convertSelectionToSubgraph$1(this.subgraph.plan(), {
		root: () => this.root,
		setRoot: (root) => this.root = root,
		path: () => this.nav.current,
		refreshView: () => this.refreshView(),
		setSelection: (state) => this.loop.selectionState = state,
		commit: () => this.snapshots.commit(this.root),
		notify: () => this.notify()
	});
	enterSubgraph = (id, fitSize) => this.navigator.enter(id, fitSize);
	exitSubgraph = (fitSize) => this.navigator.exit(fitSize);
	navigateTo = (path, fitSize) => this.navigator.navigateTo(path, fitSize);
	navigateBack = () => this.navigator.back();
	setViewport = (viewport) => this.viewports.set(viewport);
	fitView = (width, height, margin) => this.viewports.fit(width, height, margin);
	setZoom = (scale, options) => this.viewports.setZoom(scale, options);
	zoomBy = (factor) => this.viewports.zoomBy(factor);
	setZoomLocked = (locked) => this.viewports.setZoomLocked(locked);
	isZoomLocked = () => this.viewports.isZoomLocked();
	dispatchInput(event) {
		this.loop.dispatch(event);
	}
	/** 只读姿态（票 14）：旁挂开关/查询——语义见 controller-types 同名 JSDoc。 */
	setReadOnly(readOnly) {
		this.readOnlySlot.set(readOnly);
	}
	isReadOnly = () => this.readOnlySlot.value;
	setNodeLocks = (locks) => this.loop.setLocks(locks);
	setConnectionRules = (rules) => this.loop.setRules(rules);
	setEdgeShape = (shape) => this.loop.setEdgeShape(shape);
	setInputPointer = (pointer) => this.loop.setInputPointer(pointer);
	getInputPointer = () => this.loop.inputPointer;
	/** 吸附配置/参考线/候选场（票 08 渲染层内部缝——宿主只经 CanvasView.snap 配置）。 */
	setSnapOptions(snap) {
		this.snapActions.setOptions(snap);
	}
	getSnapGuides() {
		return this.snapActions.visibleGuides(this.loop.selectionState.gesture.kind === "drag");
	}
	snapArena(movingIds) {
		return this.snapActions.arena(this.graph, this.loop.viewport, this.sizeSource(), movingIds);
	}
	setSnapGuides(guides) {
		this.snapActions.setGuides(guides);
	}
	getContextHitAt = (x, y) => this.loop.contextHitAt(x, y);
	getContextMenuState = () => this.loop.contextMenu;
	closeContextMenu = () => this.loop.closeContextMenu();
	canUndo = () => this.history.canUndo();
	canRedo = () => this.history.canRedo();
	undo = () => this.history.undo();
	redo = () => this.history.redo();
	/** 历史时间线条目（票 05）：标签读取时差分，不暴露图快照。 */
	getHistory = () => this.history.getHistory();
	/** 跳转任意历史格（票 05）：与连续 undo/redo 等价；越界 false。 */
	jumpToHistory = (index) => this.history.jumpToHistory(index);
	toUiFormat = () => toUiFormat(this.root, this.loop.viewport);
	exportSVG = (options) => this.exports.svg(options);
	exportPNG = (options) => this.exports.png(options);
	/** 命令式变更收口（票 01-10 各命令路）：容器写回+级联 prune+视图重取+选区修剪+恰一张快照+通知。 */
	mutate(next) {
		this.writeView(next);
		this.loop.selectionState = pruneSelection(this.loop.selectionState, this.graph);
		this.snapshots.commit(this.root);
		this.notify();
	}
	/** 外部摄入收口（票 34）：写根态+级联 prune+视图重取+选区修剪+通知——恒零快照（栈再锚归 ExternalGate 先行）。 */
	absorbExternal(next) {
		this.root = pruneSubgraphCascades(next);
		this.refreshView();
		this.loop.selectionState = pruneSelection(this.loop.selectionState, this.graph);
		this.notify();
	}
	/** 派生尺寸查询源（票 21 单点）：注册表+根态记录集——视图无关，容器切换/根态变更后恒新鲜重建。 */
	sizeSource() {
		return {
			registry: this.registry,
			subgraphs: this.root.subgraphs
		};
	}
	/** 容器写回收口：withContainer 落三集→级联 prune→路径钳制→视图缓存重取；快照/通知归调用方（手势帧 vs 命令的粒度差异）。 */
	writeView(next) {
		this.root = pruneSubgraphCascades(withContainer(this.root, this.nav.current, next));
		this.nav.clamp();
		this.refreshView();
	}
	/** 视图缓存重取（路径已钳制——containerViewAt 不抛）。 */
	refreshView() {
		this.graph = containerViewAt(this.root, this.nav.current);
	}
	notify() {
		this.liftSlot.reconcile();
		for (const listener of [...this.listeners]) listener();
	}
};
/** 泛型槽（票 55）：TNode=判别联合节点型；实现恒宽断言归工厂；界=CanvasNode 宽形（ReturnType 按约束实例化——详 controller-types 头注）。 */
function createCanvasController(options) {
	return new CanvasControllerImpl(options);
}
//#endregion
//#region src/svelte/selection-store.ts
/** 选区只读 store（票 44 宿主人体工学 P2）：宿主侧栏跟随「当前选中」的接缝——
* Svelte 宿主 $store 直用（零 tick 咒语），非 Svelte 宿主照常 subscribe。形状基线
* （票 38 裁 6）：svelte/store readable() 落普通 .ts（运行时件非 runes——完全绕开
* .svelte.ts 源码消费编译坑；src 首个 svelte/store 依赖为新落点）；订阅源=既有
* controller.subscribe 零第二真源（store 是投影非副本：每次通知现读 getSelectedNodes，
* 不持独立状态机）；只读纪律=readable 面仅 subscribe（不暴露 set）。 */
/** 元素级同值判定（发射去抖）：图不可变值语义下节点未变=同对象引用；数组每次
* 现建故逐位比——无关通知（视口/未涉选区图变）重读后同值零发射。 */
function sameSelection(prev, next) {
	return prev.length === next.length && prev.every((node, i) => node === next[i]);
}
/** 选中节点对象只读 store：值=kernel selectedNodes 投影（图序保形）。选中节点
* 的 data/坐标变更（含 PropertiesPanel 编辑回写）=节点对象换新——发射（侧栏跟随
* 的成立条件）；删除选中节点经选区 prune——发射新值不悬空。
*
* 泛型槽（票 55）：TNode 自 controller 入参推导（窄 controller 出窄节点流），
* 缺省宽形零变化。 */
function createSelectionStore(controller) {
	let current = controller.getSelectedNodes();
	const refresh = (set) => {
		const next = controller.getSelectedNodes();
		if (sameSelection(current, next)) return;
		current = next;
		set(next);
	};
	return readable(current, (set) => {
		refresh(set);
		return controller.subscribe(() => refresh(set));
	});
}
//#endregion
//#region src/svelte/focus-props.ts
/** 成员查表（节点根/边轨道共用）：id 在名单内→空串（属性在场），否则 undefined
* （属性不渲染）——逐元素自查，不拿 id 找元素；无效 id 自然落空。 */
function focusMark(ids, id) {
	return ids?.includes(id) === true ? "" : void 0;
}
/** 画布根激活旗标：prop 在场（非 null/undefined）即亮，空集也亮——要不要「全场
* 调暗」是宿主的数据决定，库不替它拿主意。 */
function focusActive(focus) {
	return focus === null || focus === void 0 ? void 0 : "";
}
//#endregion
//#region src/svelte/BreadcrumbBar.svelte
var root$28 = $.from_html(`<span class="fl-breadcrumb-sep svelte-195b9vh">›</span>`);
var root_1$18 = $.from_html(`<!> <button type="button"> </button>`, 1);
var root_2$11 = $.from_html(`<nav class="fl-breadcrumb svelte-195b9vh" data-fl-breadcrumb="" aria-label="子图导航"></nav>`);
var $$css$28 = {
	hash: "svelte-195b9vh",
	code: ".fl-breadcrumb.svelte-195b9vh {position:absolute;top:8px;left:8px;z-index:1;display:flex;gap:4px;align-items:center;padding:2px 6px;border:1px solid var(--fl-group-border, #c6d0dd);border-radius:6px;background:var(--fl-canvas-bg, #f6f7f9);font:12px/1.6 system-ui, sans-serif;box-shadow:0 1px 2px rgb(15 23 42 / 8%);}.fl-breadcrumb-item.svelte-195b9vh {border:none;background:none;padding:0 4px;font:inherit;color:var(--fl-subgraph-fg, #475569);cursor:pointer;}.fl-breadcrumb-item.svelte-195b9vh:not([disabled]):hover {color:var(--fl-selection, #2563eb);text-decoration:underline;}.fl-breadcrumb-current.svelte-195b9vh {font-weight:600;cursor:default;}.fl-breadcrumb-sep.svelte-195b9vh {color:var(--fl-group-border, #c6d0dd);}"
};
function BreadcrumbBar($$anchor, $$props) {
	$.push($$props, true);
	$.append_styles($$anchor, $$css$28);
	var nav = root_2$11();
	$.each(nav, 23, () => $$props.crumbs, (crumb) => crumb.id, ($$anchor, crumb, index) => {
		var fragment = root_1$18();
		var node = $.first_child(fragment);
		var consequent = ($$anchor) => {
			var span = root$28();
			$.append($$anchor, span);
		};
		$.if(node, ($$render) => {
			if ($.get(index) > 0) $$render(consequent);
		});
		var button = $.sibling(node, 2);
		let classes;
		var text = $.only_child(button, true);
		$.template_effect(() => {
			classes = $.set_class(button, 1, "fl-breadcrumb-item svelte-195b9vh", null, classes, { "fl-breadcrumb-current": $.get(index) === $$props.crumbs.length - 1 });
			$.set_attribute(button, "data-fl-crumb", $.get(crumb).id);
			button.disabled = $.get(index) === $$props.crumbs.length - 1;
			$.set_text(text, $.get(crumb).name === "" ? "根" : $.get(crumb).name);
		});
		$.delegated("pointerdown", button, (e) => e.stopPropagation());
		$.delegated("click", button, () => $$props.onNavigate($.get(index)));
		$.append($$anchor, fragment);
	});
	$.reset(nav);
	$.append($$anchor, nav);
	$.pop();
}
$.delegate(["pointerdown", "click"]);
/** 每种形态的 `size` 缺省（屏幕 px）——点=直径、线=线宽、十字=臂粗。 */
var DEFAULT_SIZES = {
	dots: 2,
	grid: 1,
	cross: 2
};
/** 形态配色 token（tokens.css 已有座位；组件内保留浅色 fallback）。 */
var BG_COLORS = {
	dots: "var(--fl-bg-dot, #cbd5e1)",
	grid: "var(--fl-bg-line, #e2e8f0)",
	cross: "var(--fl-bg-cross, #94a3b8)"
};
/** 视口倍率的防御夹取：视口限位远窄于该范围，仅防病态输入拖死步进循环。 */
var MIN_GRID_SCALE = 1e-6;
var MAX_GRID_SCALE = 1e6;
function positiveOr(value, fallback) {
	return value !== void 0 && Number.isFinite(value) && value > 0 ? value : fallback;
}
/** 自适应格距（票 02）：世界格距从 gap 出发按 2 的幂加粗/细分，使屏幕格距回到
* [gap, 2×gap)——缩小时世界格距加倍（不糊成实心），放大时减半（不稀成孤点）。
* 返回屏幕格距与世界格距同源，组件据此定 `background-size` 与平移相位。 */
function backgroundGridMetrics(scale, gap = 24) {
	const safeGap = positiveOr(gap, 24);
	const safeScale = Number.isFinite(scale) && scale > 0 ? Math.min(MAX_GRID_SCALE, Math.max(MIN_GRID_SCALE, scale)) : 1;
	let step = 1;
	while (safeGap * safeScale * step < safeGap) step *= 2;
	while (safeGap * safeScale * step >= safeGap * 2) step /= 2;
	return {
		step,
		worldGap: safeGap * step,
		screenGap: safeGap * safeScale * step
	};
}
function finiteOr(value, fallback) {
	return value !== void 0 && Number.isFinite(value) ? value : fallback;
}
function scaleOf(viewport) {
	return viewport.scale > 0 && Number.isFinite(viewport.scale) ? viewport.scale : 1;
}
function variantOf(background) {
	return background.variant === "grid" || background.variant === "cross" ? background.variant : "dots";
}
function sizeOf(background) {
	return positiveOr(background.size, DEFAULT_SIZES[variantOf(background)]);
}
function round(value, digits = 3) {
	return Number(value.toFixed(digits)).toString();
}
/** 正模：把平移相位折回 [0, period)——CSS 背景图相位只认正值。 */
function wrap(value, period) {
	const remainder = value % period;
	return remainder < 0 ? remainder + period : remainder;
}
/** 逐形态渐变串：颜色只引用 token（宿主 CSS 覆盖即可），尺寸均为屏幕 px。
* 点/十字画在瓦片中心——四分之一圆/臂若画在角上，背景瓦片各自裁切后不会跨瓦片
* 拼回整图（相邻瓦片的图案锚在各自左上角），会退化成小角块。 */
function imageOf(variant, size) {
	const color = BG_COLORS[variant];
	if (variant === "dots") {
		const radius = round(size / 2);
		return `radial-gradient(circle at 50% 50%, ${color} 0 ${radius}px, transparent ${radius}px)`;
	}
	if (variant === "grid") {
		const width = round(size);
		return `linear-gradient(to right, ${color} 0 ${width}px, transparent ${width}px), linear-gradient(to bottom, ${color} 0 ${width}px, transparent ${width}px)`;
	}
	const arm = round(size * 3);
	const half = round(size / 2);
	return `radial-gradient(ellipse ${arm}px ${half}px at 50% 50%, ${color} 0 100%, transparent 100%), radial-gradient(ellipse ${half}px ${arm}px at 50% 50%, ${color} 0 100%, transparent 100%)`;
}
/** 背景层样式（票 02）：元素挂在 `.fl-world` 首子，自身用 1/scale 反缩放铺满视口，
* 因而背景渐变在屏幕坐标里重复——`background-size` 直接是自适应屏幕格距；平移相位
* 取世界位移的屏幕量取模，图案随内容平移；pointer-events: none 交给画布手势。 */
function backgroundLayerOf(background, viewport) {
	const variant = variantOf(background);
	const gap = positiveOr(background.gap, 24);
	const scale = scaleOf(viewport);
	const offsetX = finiteOr(viewport.offsetX, 0);
	const offsetY = finiteOr(viewport.offsetY, 0);
	const metrics = backgroundGridMetrics(scale, gap);
	const screenGap = round(metrics.screenGap);
	return {
		variant,
		style: [
			"position: absolute",
			"pointer-events: none",
			`left: ${round(offsetX)}px`,
			`top: ${round(offsetY)}px`,
			"width: 100%",
			"height: 100%",
			"transform-origin: 0 0",
			`transform: scale(${round(1 / scale, 6)})`,
			"background-repeat: repeat",
			`background-image: ${imageOf(variant, sizeOf(background))}`,
			`background-size: ${screenGap}px ${screenGap}px`,
			`background-position: ${round(wrap(-offsetX * scale, metrics.screenGap))}px ${round(wrap(-offsetY * scale, metrics.screenGap))}px`
		].join("; ")
	};
}
//#endregion
//#region src/svelte/CanvasBackground.svelte
var root$27 = $.from_html(`<div class="fl-background" aria-hidden="true"></div>`);
function CanvasBackground($$anchor, $$props) {
	$.push($$props, true);
	/** 点阵/网格/十字背景（票 02，spec §4.10）：挂在 `.fl-world` 首子的纯呈现层——
	* 缺省 `background` undefined 不渲染任何元素（1.34.0 DOM 不变）；开启后自身按
	* 1/scale 反变换铺满视口，渐变在屏幕坐标重复并随世界位移取相位，因而平移缩放
	* 都跟随内容；屏幕格距由 background-props.ts 的 2 的幂步进夹在 [gap, 2×gap)。
	* `pointer-events: none`：不合成也不拦截画布手势；颜色/尺寸只走 --fl-bg-* token。
	* 背景不进图/undo/序列化/semanticHash，PNG/SVG 导出走独立生成器保持中性底。 */
	/** 缺省 undefined=关闭（零背景元素）；对象=开启（variant 必填）。 */
	/** 视口（平移/缩放随动与自适应格距的唯一输入）。 */
	const layer = $.derived(() => $$props.background === void 0 ? void 0 : backgroundLayerOf($$props.background, $$props.viewport));
	var fragment = $.comment();
	var node = $.first_child(fragment);
	var consequent = ($$anchor) => {
		var div = root$27();
		$.template_effect(() => {
			$.set_attribute(div, "data-fl-background", $.get(layer).variant);
			$.set_style(div, $.get(layer).style);
		});
		$.append($$anchor, div);
	};
	$.if(node, ($$render) => {
		if ($.get(layer) !== void 0) $$render(consequent);
	});
	$.append($$anchor, fragment);
	$.pop();
}
//#endregion
//#region src/svelte/canvas-bitmap.ts
/** 位图像素上限（CSS 面积 × DPR² 超限即 capped；spec §4.15 建议 8M）。 */
var CANVAS_BITMAP_MAX_PIXELS = 8e6;
/** 当前 devicePixelRatio：无 window（node/SSR）回退 1。绘制时点读取。 */
function canvasDevicePixelRatio() {
	return typeof window === "undefined" ? 1 : window.devicePixelRatio;
}
/** DPR 位图尺寸：非法 DPR 归 1；超像素上限按面积比降采样（capped=true）。
* 调用方保证 CSS 尺寸为正有限数（零尺寸=不可绘制，各消费面先短路）。 */
function canvasBitmapMetrics(css, dpr = 1) {
	const safeDpr = Number.isFinite(dpr) && dpr > 0 ? dpr : 1;
	const cssWidth = Number.isFinite(css.width) && css.width > 0 ? css.width : 1;
	const cssHeight = Number.isFinite(css.height) && css.height > 0 ? css.height : 1;
	const desired = cssWidth * cssHeight * safeDpr * safeDpr;
	const ratio = desired > 8e6 ? safeDpr * Math.sqrt(CANVAS_BITMAP_MAX_PIXELS / desired) : safeDpr;
	let width = Math.max(1, Math.round(cssWidth * ratio));
	let height = Math.max(1, Math.round(cssHeight * ratio));
	if (width * height > 8e6) {
		const shrink = Math.sqrt(CANVAS_BITMAP_MAX_PIXELS / (width * height));
		width = Math.max(1, Math.floor(width * shrink));
		height = Math.max(1, Math.floor(height * shrink));
	}
	return {
		cssWidth,
		cssHeight,
		width,
		height,
		pixelRatio: ratio,
		capped: ratio < safeDpr
	};
}
//#endregion
//#region src/svelte/minimap-canvas.ts
/** Canvas 取色回退（票 06）：与 tokens.css 浅色缺省同值；宿主可经 token 覆盖。 */
var MINIMAP_FALLBACK_COLORS = {
	node: "#cbd5e1",
	edge: "#64748b",
	group: "#e2e8f0"
};
/** 当前 DPR（票 06）：无 window（node/SSR）回退 1。绘制时点读取——底图重画才取。
* 实现体住 canvas-bitmap（小地图与 2D 边层共用单点）。 */
function minimapDevicePixelRatio() {
	return canvasDevicePixelRatio();
}
/** CSS token 取色（票 06）：Canvas 不认 var()——从根元素 computed style 取字符串，
* 空值回退浅色缺省（jsdom 无级联时同缺省）。 */
function minimapCanvasColors(root) {
	return {
		node: resolveColor(root, "--fl-minimap-node", MINIMAP_FALLBACK_COLORS.node),
		edge: resolveColor(root, "--fl-minimap-link", MINIMAP_FALLBACK_COLORS.edge),
		group: resolveColor(root, "--fl-minimap-border", MINIMAP_FALLBACK_COLORS.group)
	};
}
function resolveColor(root, name, fallback) {
	if (root === void 0 || typeof getComputedStyle !== "function") return fallback;
	const value = getComputedStyle(root).getPropertyValue(name).trim();
	return value === "" ? fallback : value;
}
/** DPR 位图尺寸（票 06）：非法 DPR 归 1；超像素上限按面积比降采样。实现体住
* canvas-bitmap（与 2D 边层同口径；本包装保留 MinimapBitmapMetrics 形状）。 */
function minimapBitmapMetrics(css, dpr = 1) {
	return canvasBitmapMetrics(css, dpr);
}
/** 底图重画键（票 06）：几何+盒尺寸+位图尺寸的 32 位 FNV 摘要。图不变（含仅视口
* 变化——画布模式底图投影冻结）→ 同键 → 复用位图；MOVE/RESIZE/增删/盒/DPR 变 → 换键。
* 只摘要几何不摘要 id：同几何换 id 的位图逐像素相同，重画无意义。 */
function minimapBaseKey(model, box, metrics) {
	let hash = 2166136261;
	const add = (value) => {
		hash ^= Math.round(value * 100) >>> 0;
		hash = Math.imul(hash, 16777619) >>> 0;
	};
	add(box.width);
	add(box.height);
	add(metrics.width);
	add(metrics.height);
	add(model.nodes.length);
	add(model.groups.length);
	add(model.edges.length);
	for (const node of model.nodes) addRect(add, node);
	for (const group of model.groups) addRect(add, group);
	for (const edge of model.edges) {
		add(edge.x1);
		add(edge.y1);
		add(edge.x2);
		add(edge.y2);
	}
	const counts = `${model.nodes.length}:${model.groups.length}:${model.edges.length}`;
	return `${hash.toString(36)}:${counts}`;
}
function addRect(add, rect) {
	add(rect.x);
	add(rect.y);
	add(rect.width);
	add(rect.height);
}
/** 单趟绘制底图（票 06）：清底→按 pixelRatio 缩放→组框描边/连线/节点填充三批路径。
* 批量化=一个 path 多次 rect/moveTo 后一次 fill/stroke（5000 节点不逐次提交）。 */
function paintMinimapBitmap(ctx, model, metrics, colors) {
	ctx.setTransform(1, 0, 0, 1, 0, 0);
	ctx.clearRect(0, 0, metrics.width, metrics.height);
	ctx.scale(metrics.pixelRatio, metrics.pixelRatio);
	ctx.lineWidth = 1;
	paintRects(ctx, model.groups, colors.group, false);
	paintEdges(ctx, model.edges, colors.edge);
	paintRects(ctx, model.nodes, colors.node, true);
}
function paintRects(ctx, rects, color, fill) {
	if (rects.length === 0) return;
	ctx.beginPath();
	for (const rect of rects) ctx.rect(rect.x, rect.y, rect.width, rect.height);
	if (fill) {
		ctx.fillStyle = color;
		ctx.fill();
	} else {
		ctx.strokeStyle = color;
		ctx.stroke();
	}
}
function paintEdges(ctx, edges, color) {
	if (edges.length === 0) return;
	ctx.beginPath();
	for (const edge of edges) {
		ctx.moveTo(edge.x1, edge.y1);
		ctx.lineTo(edge.x2, edge.y2);
	}
	ctx.strokeStyle = color;
	ctx.stroke();
}
/** 2D 上下文可用性（票 06）：先看接口构造器——jsdom 有 getContext 方法但无 2D 实现
* （直接 probe 会刷 "Not implemented" 噪声），构造器缺席即判不可用；有构造器的环境
* 再真实 probe 一次。不缓存：模块级可变绑定违反多实例隔离静态红线（零共享模块态）。 */
function canRenderCanvas() {
	if (typeof document === "undefined") return false;
	if (typeof CanvasRenderingContext2D === "undefined") return false;
	try {
		return document.createElement("canvas").getContext("2d") !== null;
	} catch {
		return false;
	}
}
//#endregion
//#region src/svelte/edge-layer-paths.ts
/** 几何修订路径缓存（票 18）：键不变返回上一数组（同引用=零重建）；键变整批重算
* 并记 `rebuilds`（读数/测试面）。实例住 CanvasView 接线闭包，不落模块态。 */
var EdgeCanvasPathCache = class {
	key;
	entries = [];
	rebuildCount = 0;
	hitCount = 0;
	/** 取路径（同几何同引用返回）。 */
	paths(input) {
		if (this.key !== void 0 && sameGeometry(this.key, input)) {
			this.hitCount += 1;
			return this.entries;
		}
		this.rebuildCount += 1;
		this.key = {
			registry: input.source.registry,
			subgraphs: input.source.subgraphs,
			graph: input.graph,
			edgeShape: input.edgeShape,
			scale: input.scale
		};
		this.entries = buildPaths(input);
		return this.entries;
	}
	/** 重建次数（测试/浏览器读数）。 */
	get rebuilds() {
		return this.rebuildCount;
	}
	/** 缓存命中次数。 */
	get hits() {
		return this.hitCount;
	}
};
function sameGeometry(key, input) {
	return key.registry === input.source.registry && key.subgraphs === input.source.subgraphs && key.graph === input.graph && key.edgeShape === input.edgeShape && key.scale === input.scale;
}
/** 单批路径装配（票 18）：中继边不入画布（复杂边 SVG）；中继点缺省时 waypoints
* 只有两端锚点，与 SVG 基础曲线逐字同形。 */
function buildPaths(input) {
	const world = {
		...input.source,
		nodes: input.graph.nodes,
		nodeIndex: new Map(input.graph.nodes.map((node) => [node.id, node])),
		groups: input.graph.groups
	};
	const shapes = {
		...world,
		edgeShape: input.edgeShape
	};
	const rects = nodeRectsOf(world, input.graph.nodes);
	const typeIds = outputTypeIdIndex(world, input.graph.edges);
	const radius = 6 / (input.scale > 0 ? input.scale : 1);
	const paths = [];
	for (const edge of input.graph.edges) {
		if (isInternalCollapsedEdge(edge, input.graph.groups)) continue;
		if ((edge.reroutes?.length ?? 0) > 0) continue;
		const waypoints = edgeWaypoints(world, edge);
		paths.push({
			id: edge.id,
			d: edgePathD(waypoints, edgeShapeOf(shapes, edge), radius),
			typeId: typeIds.get(`${edge.from.nodeId}:${edge.from.portId}`),
			bbox: edgeBBox(edge, rects)
		});
	}
	return paths;
}
/** 输出端口→词表 typeId 索引（与 link-render 同口径；只展开边实际引用到的源节点）。 */
function outputTypeIdIndex(world, edges) {
	const index = /* @__PURE__ */ new Map();
	const seen = /* @__PURE__ */ new Set();
	for (const edge of edges) {
		const nodeId = edge.from.nodeId;
		if (seen.has(nodeId)) continue;
		seen.add(nodeId);
		const node = world.nodeIndex?.get(nodeId) ?? world.nodes.find((item) => item.id === nodeId);
		if (node === void 0) continue;
		for (const port of portPositions(world, node)) if (port.side === "output" && port.typeId !== void 0) index.set(`${node.id}:${port.portId}`, port.typeId);
	}
	return index;
}
/** 边包围盒（两端节点矩形并集，图坐标）：贝塞尔控制点/step 拐点都落在端点矩形
* 并集内（水平切线控制点取半程）——保守裁剪不漏边；悬边 undefined=恒描。 */
function edgeBBox(edge, rects) {
	let minX = Infinity;
	let minY = Infinity;
	let maxX = -Infinity;
	let maxY = -Infinity;
	for (const nodeId of [edge.from.nodeId, edge.to.nodeId]) {
		const rect = rects.get(nodeId);
		if (rect === void 0) continue;
		minX = Math.min(minX, rect.x);
		minY = Math.min(minY, rect.y);
		maxX = Math.max(maxX, rect.x + rect.width);
		maxY = Math.max(maxY, rect.y + rect.height);
	}
	return minX === Infinity ? void 0 : {
		minX,
		minY,
		maxX,
		maxY
	};
}
/** 中性描边色回退（票 18）：`--fl-link` 缺席时与 tokens.css 浅色缺省同值。 */
var EDGE_CANVAS_FALLBACK_COLOR = "#64748b";
/** 简单边判定（票 18）：无中继点且未被任何 SVG 钩子/装饰面提升。复杂边恒走 SVG。 */
function isSimpleEdge(edge, context = {}) {
	if ((edge.reroutes?.length ?? 0) > 0) return false;
	if (context.hasEdgeComponent === true || context.edgeJump === true) return false;
	if (context.focusActive === true) return false;
	if (isPromotedEdge(edge.id, context)) return false;
	return !adjacentToSelection(edge, context.selectedNodes);
}
/** SVG 自有钩子面提升：悬停/选中/动画中/手势隐藏（逐边集合查表）。 */
function isPromotedEdge(id, context) {
	if (context.hoveredEdgeId === id) return true;
	if (context.selectedEdges?.has(id) === true) return true;
	if (context.animatedEdgeIds?.has(id) === true) return true;
	return context.hiddenEdgeIds?.has(id) === true;
}
/** 邻接选中节点（票 19 高亮类）：高亮光晕是 SVG 样式面，canvas 不画。 */
function adjacentToSelection(edge, selected) {
	if (selected === void 0) return false;
	return selected.has(edge.from.nodeId) || selected.has(edge.to.nodeId);
}
/** 模式解析（票 18）：显式档优先；auto 在简单边数达到阈值且 2D 上下文可用时切
* canvas；无可画简单边或环境不可用恒 svg（缺省=1.34.0 行为不变）。 */
function resolveEdgeLayerMode(layer, eligibleCount, canvasAvailable = true) {
	if (eligibleCount <= 0) return "svg";
	if (layer === "canvas") return canvasAvailable ? "canvas" : "svg";
	if (layer === "auto" && canvasAvailable && eligibleCount >= 1e3) return "canvas";
	return "svg";
}
function edgeCanvasBitmap(css, dpr = 1) {
	const safeDpr = Number.isFinite(dpr) && dpr > 0 ? dpr : 1;
	const cssWidth = Number.isFinite(css.width) && css.width > 0 ? css.width : 0;
	const cssHeight = Number.isFinite(css.height) && css.height > 0 ? css.height : 0;
	if (cssWidth === 0 || cssHeight === 0) return {
		ok: false,
		width: 1,
		height: 1,
		pixelRatio: safeDpr
	};
	const metrics = canvasBitmapMetrics({
		width: cssWidth,
		height: cssHeight
	}, safeDpr);
	return {
		ok: metrics.capped !== true,
		width: metrics.width,
		height: metrics.height,
		pixelRatio: metrics.pixelRatio
	};
}
/** 当前环境 2D 边层可用性（票 18）：Path2D 与 2D 上下文缺一不可（jsdom 无
* CanvasRenderingContext2D → minimap 同款构造器探测先短路，不刷 "Not implemented"）。
* 不缓存模块态：多实例各自探测，环境在挂载时已定型。 */
function canUseEdgeCanvas() {
	if (typeof Path2D === "undefined") return false;
	return canRenderCanvas();
}
/** 当前 devicePixelRatio（票 18）：无 window（node/SSR）回退 1；绘制时点读取。
* 实现体住 canvas-bitmap（与 minimap 共用单点）。 */
function edgeCanvasDevicePixelRatio() {
	return canvasDevicePixelRatio();
}
var SVG_PLAN = {
	mode: "svg",
	canvasEdgeIds: /* @__PURE__ */ new Set(),
	paths: []
};
/** 计划装配（票 18）：分类 → 模式 → 尺寸/位图/裁剪面可用性 → 缓存路径。任何一
* 项不可判定（尺寸未发布/jsdom/超上限）都回退 SVG（调用方零特判）。 */
function planEdgeCanvas(scene, cache) {
	const ids = simpleEdgeIds(scene);
	const mode = resolveEdgeLayerMode(scene.layer, ids.size, scene.canvasAvailable);
	if (mode === "svg") return SVG_PLAN;
	const size = scene.viewSize;
	if (size === void 0) return SVG_PLAN;
	const bitmap = edgeCanvasBitmap(size, scene.dpr);
	if (!bitmap.ok) return SVG_PLAN;
	const rect = visibleGraphRect(scene.viewport, size, 0);
	if (rect === void 0) return SVG_PLAN;
	return {
		mode,
		canvasEdgeIds: ids,
		paths: cache.paths({
			source: scene.source,
			graph: scene.graph,
			edgeShape: scene.edgeShape,
			scale: scene.viewport.scale
		}),
		bitmap,
		rect,
		cssSize: size,
		rebuilds: cache.rebuilds
	};
}
/** 简单边 id 集（票 18）：场景归一成分类上下文一趟筛。 */
function simpleEdgeIds(scene) {
	const context = {
		selectedNodes: scene.selectedNodes,
		selectedEdges: scene.selectedEdges,
		hoveredEdgeId: scene.hoveredEdgeId,
		animatedEdgeIds: scene.animatedEdgeIds,
		hiddenEdgeIds: scene.hiddenEdgeIds,
		hasEdgeComponent: scene.hasEdgeComponent,
		edgeJump: scene.edgeJump,
		focusActive: scene.focusActive
	};
	const ids = /* @__PURE__ */ new Set();
	for (const edge of scene.graph.edges) if (isSimpleEdge(edge, context)) ids.add(edge.id);
	return ids;
}
/** 视口裁剪（票 18）：与剔除矩形闭区间相交才描；无包围盒保守保留（悬边）。 */
function visibleCanvasPaths(paths, rect) {
	return paths.filter((path) => path.bbox === void 0 || rectsIntersect(path.bbox, rect));
}
/** 单趟描边（票 18）：清底 → 世界→设备变换（canvas 盒住图坐标 offset、内部按
* scale×DPR 放大）→ 线宽 3/scale 世界单位（屏幕恒定）→ 按色批量 stroke。 */
function paintEdgeCanvas(input) {
	const { ctx, bitmap, viewport } = input;
	ctx.setTransform(1, 0, 0, 1, 0, 0);
	ctx.clearRect(0, 0, bitmap.width, bitmap.height);
	const scale = input.scale > 0 ? input.scale : 1;
	const ratio = bitmap.pixelRatio;
	ctx.setTransform(ratio * scale, 0, 0, ratio * scale, -viewport.offsetX * scale * ratio, -viewport.offsetY * scale * ratio);
	ctx.lineWidth = 3 / scale;
	const visible = visibleCanvasPaths(input.paths, input.rect).filter((path) => input.ids.has(path.id));
	const groups = colorGroups(visible, input.colorOf);
	for (const [color, segments] of groups) {
		ctx.strokeStyle = color;
		ctx.stroke(input.pathOf(segments.join(" ")));
	}
	return {
		drawn: visible.length,
		groups: groups.size
	};
}
/** 按色分组（票 18）：同色边的 d 串合成一条命令流——路径子串可多段串联。 */
function colorGroups(paths, colorOf) {
	const groups = /* @__PURE__ */ new Map();
	for (const path of paths) {
		const color = colorOf(path.typeId);
		const bucket = groups.get(color);
		if (bucket === void 0) groups.set(color, [path.d]);
		else bucket.push(path.d);
	}
	return groups;
}
/** 描边色解析（票 18）：逐 typeId 取 `--fl-link-{typeId}`，缺省回退 `--fl-link`，
* 再回退中性色。**组件按 typeId 记忆化**——取色只在首次遇到该型或挂载时读
* computed style，不逐帧读（宿主主题变更需重挂或换型，已知限制）。 */
function readEdgeCanvasColor(root, typeId) {
	if (root === void 0 || typeof getComputedStyle !== "function") return EDGE_CANVAS_FALLBACK_COLOR;
	const style = getComputedStyle(root);
	if (typeId !== void 0 && /^[A-Za-z0-9_-]+$/.test(typeId)) {
		const typed = style.getPropertyValue(`--fl-link-${typeId}`).trim();
		if (typed !== "") return typed;
	}
	const base = style.getPropertyValue("--fl-link").trim();
	return base === "" ? EDGE_CANVAS_FALLBACK_COLOR : base;
}
/** 描边色记忆表（票 18）：按 typeId 首次读 computed style、之后查表——绘制帧不摸
* DOM 样式（组件持实例，不落模块态）。主题变更不感知（需重挂，已知限制）。 */
var EdgeCanvasColorCache = class {
	colors = /* @__PURE__ */ new Map();
	/** 取色（root 只用于首次解析；换根/换主题不刷新）。 */
	colorOf(root, typeId) {
		const known = this.colors.get(typeId);
		if (known !== void 0) return known;
		const color = readEdgeCanvasColor(root, typeId);
		this.colors.set(typeId, color);
		return color;
	}
};
//#endregion
//#region src/svelte/CanvasEdgeLayer.svelte
var root$26 = $.from_html(`<canvas class="fl-edge-canvas svelte-16dtzt5" data-fl-edge-canvas="" aria-hidden="true"></canvas>`);
var $$css$27 = {
	hash: "svelte-16dtzt5",
	code: "\n  /* 位图盒（票 18）：世界坐标绝对定位、不吃指针；世界层 CSS 变换负责随动。 */.fl-edge-canvas.svelte-16dtzt5 {position:absolute;pointer-events:none;}"
};
function CanvasEdgeLayer($$anchor, $$props) {
	$.push($$props, true);
	$.append_styles($$anchor, $$css$27);
	/** CanvasEdgeLayer 内部件（票 18，spec §4.15）：简单边基础描边的单张 2D 位图。
	* 层序住 .fl-world 内、组框之后、SVG 连线层之前——基础描边在箭头/端口点/复杂边
	* 之下；`pointer-events:none` 不合成画布手势。canvas 盒住图坐标 offset、CSS 尺寸
	* =视口/scale（world 层 CSS 变换后正好落满视口，位图像素按 DPR 放大不糊）。
	*
	* 绘制面全在 edge-layer-canvas.ts（假 context 可直测）；本件只读环境、拿 context、
	* 调 paintEdgeCanvas。真 getContext 返回 null（探测通过但环境残缺）→ `onFail` 让
	* 接线层翻回 SVG（简单边轨道在 SVG 侧重新挂载，不空白）。色值按 typeId 记忆化
	* ——首次遇到该型读 computed style，不逐帧读（宿主主题变更需重挂，已知限制）。 */
	/** 2D 上下文实测失败回调（接线层翻回 SVG 档）。 */
	let canvas = $.state(void 0);
	/** typeId→描边色记忆表（undefined=中性 --fl-link；实例住组件，不落模块态）。 */
	const colors = new EdgeCanvasColorCache();
	let failedReported = false;
	/** 画布盒世界定位/尺寸（world 坐标）：左上角=图坐标 offset，宽高=视口/scale。 */
	const box = $.derived(() => {
		const css = $$props.plan.cssSize;
		if (css === void 0) return void 0;
		const scale = $$props.viewport.scale > 0 ? $$props.viewport.scale : 1;
		return {
			left: `${$$props.viewport.offsetX}px`,
			top: `${$$props.viewport.offsetY}px`,
			width: `${css.width / scale}px`,
			height: `${css.height / scale}px`
		};
	});
	/** 描边色（类型色 token 链；缺失回退中性色；按 typeId 记忆化）。 */
	const colorOf = (typeId) => colors.colorOf($.get(canvas)?.parentElement ?? void 0, typeId);
	$.user_effect(() => {
		const el = $.get(canvas);
		const bitmap = $$props.plan.bitmap;
		const rect = $$props.plan.rect;
		if (el === void 0 || bitmap === void 0 || rect === void 0) return;
		if (el.width !== bitmap.width) el.width = bitmap.width;
		if (el.height !== bitmap.height) el.height = bitmap.height;
		const ctx = el.getContext("2d");
		if (ctx === null) {
			if (!failedReported) {
				failedReported = true;
				$$props.onFail();
			}
			return;
		}
		const stats = paintEdgeCanvas({
			ctx,
			bitmap,
			scale: $$props.viewport.scale,
			viewport: $$props.viewport,
			rect,
			paths: $$props.plan.paths,
			ids: $$props.plan.canvasEdgeIds,
			colorOf,
			pathOf: (d) => new Path2D(d)
		});
		el.dataset.flCanvasDrawn = String(stats.drawn);
	});
	var canvas_1 = root$26();
	let styles;
	$.bind_this(canvas_1, ($$value) => $.set(canvas, $$value), () => $.get(canvas));
	$.template_effect(() => {
		$.set_attribute(canvas_1, "data-fl-canvas-edge-count", $$props.plan.canvasEdgeIds.size);
		$.set_attribute(canvas_1, "data-fl-canvas-rebuilds", $$props.plan.rebuilds ?? 0);
		styles = $.set_style(canvas_1, "", styles, {
			left: $.get(box)?.left,
			top: $.get(box)?.top,
			width: $.get(box)?.width,
			height: $.get(box)?.height
		});
	});
	$.append($$anchor, canvas_1);
	$.pop();
}
//#endregion
//#region src/svelte/canvas-surface.ts
/** world 层 CSS 变换（屏幕 = (图 − offset) × scale 单源口径）。 */
function worldTransformOf(viewport) {
	return `translate(${(-viewport.offsetX * viewport.scale).toFixed(2)}px, ${(-viewport.offsetY * viewport.scale).toFixed(2)}px) scale(${viewport.scale})`;
}
/** 画布根 class 串（平移态/空格平移态两枚修饰类）。 */
function canvasClassOf(machine) {
	return [
		"fl-canvas",
		machine.panning ? "fl-panning" : "",
		machine.spaceDown ? "fl-pan-mode" : ""
	].filter(Boolean).join(" ");
}
/** 组框选中态（票 09）：组全成员皆在选区=整组被选中（点组框即成员全选的面）。 */
function groupSelectedOf(memberIds, selected) {
	return memberIds.length > 0 && memberIds.every((id) => selected.has(id));
}
//#endregion
//#region src/svelte/pointer-capture.ts
/** 指针捕获容错（复核 I）：平移/选区/连线/reroute 起拖捕获后，拖出画布仍持续收
* 事件；jsdom 无实现、指针已失效等环境一律静默跳过（捕获失败不影响主路）。 */
/** 起拖捕获（pointerId 缺省=无指针语义，跳过）。 */
function capturePointer(root, pointerId) {
	try {
		if (pointerId !== void 0) root?.setPointerCapture(pointerId);
	} catch {}
}
/** 松手释放：仅在确持有捕获时释放（hasPointerCapture 缺失的环境静默跳过）。 */
function releasePointer(root, pointerId) {
	try {
		if (pointerId !== void 0 && root?.hasPointerCapture(pointerId)) root.releasePointerCapture(pointerId);
	} catch {}
}
//#endregion
//#region src/svelte/SnapGuides.svelte
var root$25 = $.from_html(`<div class="fl-snap-guide svelte-1it0ivo"></div>`);
var root_1$17 = $.from_html(`<div class="fl-snap-spacing-segment svelte-1it0ivo" data-fl-snap-spacing-segment=""></div>`);
var root_2$10 = $.from_html(`<div class="fl-snap-spacing-tick svelte-1it0ivo" data-fl-snap-spacing-tick=""></div>`);
var root_3$8 = $.from_html(`<div class="fl-snap-spacing-label svelte-1it0ivo" data-fl-snap-spacing-label=""> </div>`);
var root_4$5 = $.from_html(`<div class="fl-snap-spacing svelte-1it0ivo"><!> <!> <!></div>`);
var root_5$4 = $.from_html(`<div class="fl-snap-guides svelte-1it0ivo" data-fl-snap-guides="" aria-hidden="true"><!> <!></div>`);
var $$css$26 = {
	hash: "svelte-1it0ivo",
	code: "\n  /* 世界坐标图层：绝对定位满铺世界层、不吃指针（票 08 §4.2——参考线不拦手势）。 */.fl-snap-guides.svelte-1it0ivo {position:absolute;inset:0;pointer-events:none;}\n  /* 线体：1px 实线，颜色走 token（库零内建色也可用缺省值）。 */.fl-snap-guide.svelte-1it0ivo {position:absolute;background:var(--fl-guide, #ec4899);pointer-events:none;}\n  /* 等间距分组层：满铺世界层，子元素仍用世界坐标定位（票 09）。 */.fl-snap-spacing.svelte-1it0ivo {position:absolute;inset:0;pointer-events:none;}\n  /* 括号线段与端点刻度：与对齐线同色（--fl-guide）。 */.fl-snap-spacing-segment.svelte-1it0ivo,\n  .fl-snap-spacing-tick.svelte-1it0ivo {position:absolute;background:var(--fl-guide, #ec4899);pointer-events:none;}\n  /* 距离标签：段中点居中，背景/前景走 label token；不吃指针。 */.fl-snap-spacing-label.svelte-1it0ivo {position:absolute;transform:translate(-50%, -50%);padding:2px 4px;border-radius:3px;background:var(--fl-guide-label-bg, #ec4899);color:var(--fl-guide-label-fg, #ffffff);font-size:11px;font-variant-numeric:tabular-nums;line-height:1;white-space:nowrap;pointer-events:none;}"
};
function SnapGuides($$anchor, $$props) {
	$.push($$props, true);
	$.append_styles($$anchor, $$css$26);
	/** 吸附参考线世界坐标渲染层（票 08，spec §4.2）：挂 `.fl-world` 变换层内、
	* 节点之后——参考线位置=图坐标，随平移缩放单一 transform 随动。层与每条线恒
	* `pointer-events:none`（inline+CSS 双保险），不合成画布事件、不进图/undo/
	* 序列化；视觉走 `--fl-guide` token（宿主可覆盖，库给缺省色）。空集零 DOM
	* （CanvasView.snap 缺省关=逐字零变化）。
	*
	* 线长按当前视口图矩形裁（world 层布局盒≠可视图范围，缩放/平移后必须显式
	* 取 visibleGraphRect）；视口尺寸未发布（jsdom/首帧）退化为零长线——DOM 钩子
	* 与位置仍可断言。
	* 票 09 增等间距标注：`spacing` 参考线画两段括号（主轴线段+端点短刻度）与
	* 距离标签（两段同值，标签背景/前景走 `--fl-guide-label-bg/-fg` token）；位置
	* 全图坐标，标签按段中点居中。 */
	/** 一条线：图坐标左/上+宽高（竖线 width=1、横线 height=1，另轴取视口图范围）。 */
	/** 世界坐标矩形（括号线段/端点刻度共用）。 */
	/** 距离标签：段中点（CSS translate(-50%,-50%) 居中）。 */
	/** 一条等间距参考线的渲染几何（两段等长间隙）。 */
	/** 端点刻度长（图坐标 px——随世界层缩放，与线体同域）。 */
	const TICK_LENGTH = 6;
	/** 零范围（视口尺寸未发布：jsdom/首帧——线长 0 但 DOM 钩子与位置照常）。 */
	const ZERO_EXTENT = {
		minX: 0,
		minY: 0,
		maxX: 0,
		maxY: 0
	};
	/** 当前可视世界范围（线长按此裁——world 层布局盒≠可视图范围）。 */
	function extentOf(view, size) {
		if (size === void 0) return ZERO_EXTENT;
		const rect = visibleGraphRect(view, size, 0);
		return rect === void 0 ? ZERO_EXTENT : rect;
	}
	/** 单条对齐线几何：竖线 1px 宽、横线 1px 高，另一轴取视口范围。 */
	function lineOf(guide, extent) {
		return guide.axis === "vertical" ? {
			axis: "vertical",
			x: guide.position,
			y: extent.minY,
			width: 1,
			height: extent.maxY - extent.minY
		} : {
			axis: "horizontal",
			x: extent.minX,
			y: guide.position,
			width: extent.maxX - extent.minX,
			height: 1
		};
	}
	/** 参考线→对齐线行（只认 alignment；spacing 走 spacingsOf）。 */
	function linesOf(list, view, size) {
		const extent = extentOf(view, size);
		const lines = [];
		for (const guide of list) {
			if (guide.kind !== "alignment") continue;
			lines.push(lineOf(guide, extent));
		}
		return lines;
	}
	/** 单段括号线：横排=沿 x 的 1px 线，竖排=沿 y 的 1px 线，交叉轴取 crossPosition。 */
	function segmentOf(axis, cross, segment) {
		return axis === "horizontal" ? {
			x: segment.from,
			y: cross,
			width: segment.to - segment.from,
			height: 1
		} : {
			x: cross,
			y: segment.from,
			width: 1,
			height: segment.to - segment.from
		};
	}
	/** 端点短刻度（垂直于间距方向的 6px 线，两端各一）。 */
	function tickAt(x, y, width, height) {
		return {
			x: x - width / 2,
			y: y - height / 2,
			width,
			height
		};
	}
	/** 单段两端刻度：横排=段起止处的竖刻度，竖排=段起止处的横刻度。 */
	function ticksOf(axis, cross, segment) {
		return axis === "horizontal" ? [tickAt(segment.from, cross, 1, TICK_LENGTH), tickAt(segment.to, cross, 1, TICK_LENGTH)] : [tickAt(cross, segment.from, TICK_LENGTH, 1), tickAt(cross, segment.to, TICK_LENGTH, 1)];
	}
	/** 距离文本：图单位取整（与节点坐标同域；不做小数噪声）。 */
	function distanceText(distance) {
		return String(Math.round(distance));
	}
	/** 单段距离标签位置：段中点落在括号线上（横排 y=cross，竖排 x=cross）。 */
	function labelOf(axis, cross, segment, text) {
		const middle = (segment.from + segment.to) / 2;
		return axis === "horizontal" ? {
			x: middle,
			y: cross,
			text
		} : {
			x: cross,
			y: middle,
			text
		};
	}
	/** 单条 spacing 参考线→渲染几何（段/刻度/标签三段同源）。 */
	function spacingOf(guide) {
		const segments = guide.segments.map((segment) => segmentOf(guide.axis, guide.crossPosition, segment));
		const ticks = guide.segments.flatMap((segment) => ticksOf(guide.axis, guide.crossPosition, segment));
		const text = distanceText(guide.distance);
		const labels = guide.segments.map((segment) => labelOf(guide.axis, guide.crossPosition, segment, text));
		return {
			axis: guide.axis,
			segments,
			ticks,
			labels
		};
	}
	/** 参考线→等间距渲染行（只认 spacing）。 */
	function spacingsOf(list) {
		const spacings = [];
		for (const guide of list) if (guide.kind === "spacing") spacings.push(spacingOf(guide));
		return spacings;
	}
	const lines = $.derived(() => linesOf($$props.guides, $$props.viewport, $$props.viewSize));
	const spacings = $.derived(() => spacingsOf($$props.guides));
	var fragment = $.comment();
	var node = $.first_child(fragment);
	var consequent = ($$anchor) => {
		var div = root_5$4();
		$.set_style(div, "", {}, { "pointer-events": "none" });
		var node_1 = $.child(div);
		$.each(node_1, 19, () => $.get(lines), (line, index) => `${line.axis}-${index}`, ($$anchor, line) => {
			var div_1 = root$25();
			let styles;
			$.template_effect(() => {
				$.set_attribute(div_1, "data-fl-snap-guide", $.get(line).axis);
				styles = $.set_style(div_1, "", styles, {
					left: `${$.get(line).x ?? ""}px`,
					top: `${$.get(line).y ?? ""}px`,
					width: `${$.get(line).width ?? ""}px`,
					height: `${$.get(line).height ?? ""}px`
				});
			});
			$.append($$anchor, div_1);
		});
		var node_2 = $.sibling(node_1, 2);
		$.each(node_2, 19, () => $.get(spacings), (spacing, index) => `spacing-${spacing.axis}-${index}`, ($$anchor, spacing) => {
			var div_2 = root_4$5();
			var node_3 = $.child(div_2);
			$.each(node_3, 19, () => $.get(spacing).segments, (segment, segmentIndex) => `segment-${segmentIndex}`, ($$anchor, segment) => {
				var div_3 = root_1$17();
				let styles_1;
				$.template_effect(() => styles_1 = $.set_style(div_3, "", styles_1, {
					left: `${$.get(segment).x ?? ""}px`,
					top: `${$.get(segment).y ?? ""}px`,
					width: `${$.get(segment).width ?? ""}px`,
					height: `${$.get(segment).height ?? ""}px`
				}));
				$.append($$anchor, div_3);
			});
			var node_4 = $.sibling(node_3, 2);
			$.each(node_4, 19, () => $.get(spacing).ticks, (tick, tickIndex) => `tick-${tickIndex}`, ($$anchor, tick) => {
				var div_4 = root_2$10();
				let styles_2;
				$.template_effect(() => styles_2 = $.set_style(div_4, "", styles_2, {
					left: `${$.get(tick).x ?? ""}px`,
					top: `${$.get(tick).y ?? ""}px`,
					width: `${$.get(tick).width ?? ""}px`,
					height: `${$.get(tick).height ?? ""}px`
				}));
				$.append($$anchor, div_4);
			});
			var node_5 = $.sibling(node_4, 2);
			$.each(node_5, 19, () => $.get(spacing).labels, (label, labelIndex) => `label-${labelIndex}`, ($$anchor, label) => {
				var div_5 = root_3$8();
				let styles_3;
				var text_1 = $.only_child(div_5, true);
				$.template_effect(() => {
					styles_3 = $.set_style(div_5, "", styles_3, {
						left: `${$.get(label).x ?? ""}px`,
						top: `${$.get(label).y ?? ""}px`
					});
					$.set_text(text_1, $.get(label).text);
				});
				$.append($$anchor, div_5);
			});
			$.reset(div_2);
			$.template_effect(() => $.set_attribute(div_2, "data-fl-snap-spacing-guide", $.get(spacing).axis));
			$.append($$anchor, div_2);
		});
		$.reset(div);
		$.append($$anchor, div);
	};
	$.if(node, ($$render) => {
		if ($.get(lines).length > 0 || $.get(spacings).length > 0) $$render(consequent);
	});
	$.append($$anchor, fragment);
	$.pop();
}
//#endregion
//#region src/svelte/group-resize-gesture.ts
/** 组框八向缩放手势几何（票 12）：屏幕位移→图坐标新框、拖动边锚点吸附（只对边，
* 复用票 08 computeSnap）与最小尺寸夹取。纯函数零 DOM/零 Svelte，jsdom 与 node 均
* 可直接测；手势状态与快照收口留在 CanvasGroups。
*
* 吸附口径（spec §4.2）：缩放只让**被拖动的边/角**参与对齐——移动矩形退化为零尺
* 寸锚点（边手柄取边中点、角手柄取角点），computeSnap 的 align 强制 'edges'（不对
* 中心）；SnapOptions.resize=false 时整段跳过（开关归 CanvasView.snap 对象档）。 */
var GROUP_RESIZE_HANDLES = [
	"nw",
	"n",
	"ne",
	"e",
	"se",
	"s",
	"sw",
	"w"
];
var EMPTY_GUIDES = [];
/** 组框→Bounds（拖动起点快照；规范换算住 kernel geometry）。 */
function groupBounds(group) {
	return rectToBounds(group);
}
/** Bounds→渲染矩形（预览帧套组框样式用；规范换算住 kernel geometry）。 */
function boundsRect(bounds) {
	return boundsToRect(bounds);
}
/** 拖动帧：起框+屏幕位移折图单位→新框（只动被拖的边/角，最小尺寸夹取）。 */
function resizeBounds(start, handle, dx, dy) {
	return clampBounds({
		minX: start.minX + (handle.includes("w") ? dx : 0),
		maxX: start.maxX + (handle.includes("e") ? dx : 0),
		minY: start.minY + (handle.includes("n") ? dy : 0),
		maxY: start.maxY + (handle.includes("s") ? dy : 0)
	}, handle);
}
/** 缩放吸附：候选场关档/resize=false 原样返回；否则被拖边/角对候选节点边对齐。 */
function snapResizeBounds(arena, bounds, handle, scale) {
	if (arena === void 0 || !arena.options.resize) return {
		bounds,
		guides: EMPTY_GUIDES
	};
	const result = computeSnap({
		moving: [anchorOf(bounds, handle)],
		candidates: arena.candidates,
		scale,
		options: edgesOnly(arena.options)
	});
	return {
		bounds: applySnap(bounds, handle, result.dx, result.dy),
		guides: result.guides
	};
}
/** 被拖边/角的零尺寸锚点：computeSnap 只看该点的边锚（min=max=点）。 */
function anchorOf(bounds, handle) {
	return {
		x: handle.includes("w") ? bounds.minX : handle.includes("e") ? bounds.maxX : (bounds.minX + bounds.maxX) / 2,
		y: handle.includes("n") ? bounds.minY : handle.includes("s") ? bounds.maxY : (bounds.minY + bounds.maxY) / 2,
		width: 0,
		height: 0
	};
}
/** 只认边的吸附选项（缩放不对中心——spec §4.2）。 */
function edgesOnly(options) {
	return {
		...options,
		align: "edges",
		equalSpacing: false
	};
}
/** 吸附修正只落到被拖的边/角（另一轴不动），再夹最小尺寸。 */
function applySnap(bounds, handle, dx, dy) {
	return clampBounds({
		minX: bounds.minX + (handle.includes("w") ? dx : 0),
		maxX: bounds.maxX + (handle.includes("e") ? dx : 0),
		minY: bounds.minY + (handle.includes("n") ? dy : 0),
		maxY: bounds.maxY + (handle.includes("s") ? dy : 0)
	}, handle);
}
/** 最小尺寸夹取：固定对侧边，移动被拖边（角手柄两轴各自独立）。 */
function clampBounds(bounds, handle) {
	const next = { ...bounds };
	if (next.maxX - next.minX < 24) {
		if (handle.includes("w")) next.minX = next.maxX - 24;
		else next.maxX = next.minX + 24;
	}
	if (next.maxY - next.minY < 24) {
		if (handle.includes("n")) next.minY = next.maxY - 24;
		else next.maxY = next.minY + 24;
	}
	return next;
}
//#endregion
//#region src/svelte/CanvasGroups.svelte
var root$24 = $.from_html(`<span class="fl-group-count svelte-10bt4kv" data-fl-group-member-count=""> </span> <span class="fl-group-arrow svelte-10bt4kv" aria-hidden="true">▸</span>`, 1);
var root_1$16 = $.from_html(`<button type="button" class="fl-group-toggle svelte-10bt4kv" data-fl-group-toggle=""><span aria-hidden="true"> </span></button>`);
var root_2$9 = $.from_html(`<button type="button" class="fl-group-resize svelte-10bt4kv"></button>`);
var root_3$7 = $.from_html(`<div><!> <!> <!></div>`);
var root_4$4 = $.from_html(`<!> <!>`, 1);
var $$css$25 = {
	hash: "svelte-10bt4kv",
	code: "\n  /* 帧族 border-box（票 18）：kernel 矩形是命中/端口锚定/包围盒的单一几何源，\n   * 装饰（padding/border）必须含在 kernel width/height 内——DOM 盒=kernel 矩形。\n   * 规则随组框渲染层迁入（票 01）；CanvasView 保留 :global 帧族规则供静态审计\n   * （票 18 盒模型红线扫描面不扩——两处声明同值，非第二数值源）。 */.fl-group.svelte-10bt4kv {box-sizing:border-box;position:absolute;border:1px solid var(--fl-group-border, #c6d0dd);border-radius:8px;background:var(--fl-group-bg, rgb(100 116 139 / 6%));\n    /* 命中判定在内核坐标面（点组框=选成员走选区机），DOM 面不吞事件——卫星隔离不破 */pointer-events:none;}.fl-group.fl-group-selected.svelte-10bt4kv {border-color:var(--fl-selection, #2563eb);}\n  /* 折叠卡片（票 10）：固定盒的文件夹观感；色走 token（表由集成阶段维护，\n   * 本票只带 fallback）。 */.fl-group.fl-group-collapsed.svelte-10bt4kv {background:var(--fl-group-collapse-bg, #eef2f7);color:var(--fl-group-collapse-fg, #334155);}.fl-group-count.svelte-10bt4kv {position:absolute;top:50%;left:32px;font:var(--fl-node-font-size, 13px)/1.4 system-ui, sans-serif;transform:translateY(-50%);}.fl-group-arrow.svelte-10bt4kv {position:absolute;top:50%;right:10px;transform:translateY(-50%);}\n  /* 折叠钮（票 10）：组框悬浮/成员选中时显现；按钮是唯一吃指针的 DOM 件\n   * （自身事件 stopPropagation——不偷画布手势）。 */.fl-group-toggle.svelte-10bt4kv {position:absolute;top:4px;left:4px;display:inline-flex;align-items:center;justify-content:center;width:20px;height:20px;padding:0;border:1px solid var(--fl-group-border, #c6d0dd);border-radius:4px;background:var(--fl-group-collapse-bg, #ffffff);color:var(--fl-group-collapse-fg, #334155);font:12px/1 system-ui, sans-serif;cursor:pointer;pointer-events:auto;}\n  /* 缩放手柄（票 12）：八向小方块，定位/光标走内联（动态方位），色走 token\n   * （--fl-group-resize-bg/-border 表由集成阶段维护，本票只带 fallback）。 */.fl-group-resize.svelte-10bt4kv {position:absolute;box-sizing:border-box;width:8px;height:8px;padding:0;border:1px solid var(--fl-group-resize-border, #64748b);border-radius:2px;background:var(--fl-group-resize-bg, #ffffff);pointer-events:auto;}"
};
function CanvasGroups($$anchor, $$props) {
	$.push($$props, true);
	$.append_styles($$anchor, $$css$25);
	/** 组框渲染层（票 01 自 CanvasView 抽出——渲染层位独立件先例 CanvasNodes/
	* CanvasLinks）：DOM 基线逐字不变（class/data-fl-group/内联几何/样式随迁），仅取数
	* 面收窄为 groups+selected，宿主与控制器零感知。层级仍由父层插入点钉死（边/节点
	* 之下）；命中判定在内核坐标面，DOM 面不吞事件（票 09 口径）。
	* 票 10 增折叠卡片与折叠钮：折叠组=固定卡片盒（几何已由内核压好——渲染不另算），
	* 盒内显示成员数与展开箭头；折叠钮在组框悬浮或任一成员选中时出现在左上角
	* （aria-expanded 同步），仅按钮自身吃指针（pointer-events:auto+stopPropagation
	* ——画布手势/命中不被偷），只读姿态不渲染。双击组头同义走 CanvasView 双击面
	* （placement.svelte.ts hitTestGroupHeader），不在此重复接线。
	*
	* 票 12 增八向缩放手柄：选中组（全体成员选中）且未折叠/非只读时出现；拖动只写
	* 本地预览框（组图坐标不落、零快照），松手一次 controller.resizeGroup 提交框+
	* 成员结算（恰一张快照——undo 同时回尺寸与归属）。缩放吸附复用票 08 候选场/参考
	* 线，但只对**被拖动的边/角**取边锚（align='edges'，不对中心），SnapOptions.resize
	* 关档即整段跳过。折叠组禁用缩放（手柄不渲染，门面亦拒）。 */
	let readOnly = $.prop($$props, "readOnly", 3, false);
	/** 折叠/缩放命令入口（票 10/12）：一次手势恰一张快照。 */
	/** 悬浮组 id（票 10 接线层 group-hover.svelte.ts 命中派生）：决定折叠钮显现。 */
	/** 只读姿态（票 14）：折叠钮/缩放手柄不渲染（门面亦拦折叠）。 */
	/** 当前视口（票 12）：缩放位移折算与参考线随动。 */
	/** 视口尺寸（票 12）：参考线按可视范围裁长（未发布退化零长线）。 */
	/** 缩放手势在途态（票 12）：起框/起点/指针起点全在本地，图面零写入。 */
	let drag = $.state(null);
	let guides = $.state($.proxy([]));
	/** 手柄方位文案（aria-label 与 title 同源）。 */
	const HANDLE_LABELS = {
		nw: "左上角",
		n: "上边",
		ne: "右上角",
		e: "右边",
		se: "右下角",
		s: "下边",
		sw: "左下角",
		w: "左边"
	};
	/** 手柄定位/光标（内联——动态类名走 CSS 会被 Svelte 作用域裁剪误判未用）。 */
	const HANDLE_STYLES = {
		nw: "left:-4px;top:-4px;cursor:nwse-resize",
		n: "left:50%;top:-4px;transform:translateX(-50%);cursor:ns-resize",
		ne: "right:-4px;top:-4px;cursor:nesw-resize",
		e: "right:-4px;top:50%;transform:translateY(-50%);cursor:ew-resize",
		se: "right:-4px;bottom:-4px;cursor:nwse-resize",
		s: "left:50%;bottom:-4px;transform:translateX(-50%);cursor:ns-resize",
		sw: "left:-4px;bottom:-4px;cursor:nesw-resize",
		w: "left:-4px;top:50%;transform:translateY(-50%);cursor:ew-resize"
	};
	/** 按钮自身事件自吞（票 10）：指针事件不冒泡到画布根——不点选/不起拖/不开快照。 */
	function swallow(e) {
		e.stopPropagation();
	}
	/** 折叠钮点击=分组 toggle（票 10）；stopPropagation 防 click 冒泡进双击/菜单旁挂。 */
	function toggle(groupId, e) {
		e.stopPropagation();
		$$props.controller.toggleGroupCollapsed(groupId);
	}
	/** 手柄按下起拖（票 12）：只记起点/起框，图与快照都不动；捕获失败环境靠冒泡。 */
	function startResize(group, handle, event) {
		event.preventDefault();
		event.stopPropagation();
		if (readOnly() || group.collapsed === true || event.button !== 0) return;
		const start = groupBounds(group);
		$.set(drag, {
			groupId: group.id,
			handle,
			memberIds: new Set(group.memberIds),
			start,
			current: start,
			originX: event.clientX,
			originY: event.clientY,
			scale: $$props.controller.getViewport().scale || 1
		}, true);
		$.set(guides, [], true);
		capturePointer(event.currentTarget ?? void 0, event.pointerId);
	}
	/** 拖动帧（票 12）：屏幕位移折图→新框→仅边吸附；只写预览/参考线，零图零快照。
	* Alt（spec §4.2 复核 P0）：按住 Alt 临时关吸附——预览框精确跟手、零参考线，
	* 与节点拖动同一语义（松开后下一帧恢复吸附）。 */
	function moveResize(event) {
		const current = $.get(drag);
		if (current === null) return;
		event.preventDefault();
		event.stopPropagation();
		const dx = (event.clientX - current.originX) / current.scale;
		const dy = (event.clientY - current.originY) / current.scale;
		const raw = resizeBounds(current.start, current.handle, dx, dy);
		const snapped = snapResizeBounds(event.altKey ? void 0 : $$props.controller.snapArena(current.memberIds), raw, current.handle, current.scale);
		$.set(drag, {
			...current,
			current: snapped.bounds
		}, true);
		$.set(guides, snapped.guides, true);
	}
	/** 松手/取消（票 12）：up 才提交（框+成员籍一张快照）；cancel 丢弃预览零写。 */
	function finishResize(event, commit) {
		const current = $.get(drag);
		if (current === null) return;
		event.stopPropagation();
		$.set(drag, null);
		$.set(guides, [], true);
		releasePointer(event.currentTarget ?? void 0, event.pointerId);
		if (commit) $$props.controller.resizeGroup(current.groupId, current.current);
	}
	onDestroy(() => {
		$.set(drag, null);
		$.set(guides, [], true);
	});
	var fragment = root_4$4();
	var node = $.first_child(fragment);
	$.each(node, 17, () => $$props.groups, (group) => group.id, ($$anchor, group) => {
		const collapsed = $.derived(() => $.get(group).collapsed === true);
		const selectedMembers = $.derived(() => groupSelectedOf($.get(group).memberIds, $$props.selected));
		const showToggle = $.derived(() => !readOnly() && ($.get(selectedMembers) || $$props.hoveredGroupId === $.get(group).id));
		const resizable = $.derived(() => !readOnly() && !$.get(collapsed) && $.get(selectedMembers));
		const frame = $.derived(() => $.get(drag) !== null && $.get(drag).groupId === $.get(group).id ? boundsRect($.get(drag).current) : $.get(group));
		var div = root_3$7();
		let classes;
		let styles;
		var node_1 = $.child(div);
		var consequent = ($$anchor) => {
			var fragment_1 = root$24();
			var span = $.first_child(fragment_1);
			var text = $.only_child(span);
			$.next(2);
			$.template_effect(() => $.set_text(text, `${$.get(group).memberIds.length ?? ""} 个成员`));
			$.append($$anchor, fragment_1);
		};
		$.if(node_1, ($$render) => {
			if ($.get(collapsed)) $$render(consequent);
		});
		var node_2 = $.sibling(node_1, 2);
		var consequent_1 = ($$anchor) => {
			var button = root_1$16();
			var span_1 = $.child(button);
			var text_1 = $.only_child(span_1, true);
			$.reset(button);
			$.template_effect(() => {
				$.set_attribute(button, "aria-expanded", $.get(collapsed) ? "false" : "true");
				$.set_attribute(button, "aria-label", $.get(collapsed) ? "展开分组" : "折叠分组");
				$.set_text(text_1, $.get(collapsed) ? "▸" : "▾");
			});
			$.delegated("pointerdown", button, swallow);
			$.delegated("pointerup", button, swallow);
			$.delegated("click", button, (e) => toggle($.get(group).id, e));
			$.delegated("dblclick", button, swallow);
			$.append($$anchor, button);
		};
		$.if(node_2, ($$render) => {
			if ($.get(showToggle)) $$render(consequent_1);
		});
		var node_3 = $.sibling(node_2, 2);
		var consequent_2 = ($$anchor) => {
			var fragment_2 = $.comment();
			var node_4 = $.first_child(fragment_2);
			$.each(node_4, 16, () => GROUP_RESIZE_HANDLES, (handle) => handle, ($$anchor, handle) => {
				var button_1 = root_2$9();
				$.template_effect(() => {
					$.set_attribute(button_1, "data-fl-group-resize", handle);
					$.set_attribute(button_1, "aria-label", `缩放分组：${HANDLE_LABELS[handle]}`);
					$.set_attribute(button_1, "title", `缩放分组：${HANDLE_LABELS[handle]}`);
					$.set_style(button_1, HANDLE_STYLES[handle]);
				});
				$.delegated("pointerdown", button_1, (event) => startResize($.get(group), handle, event));
				$.delegated("pointermove", button_1, moveResize);
				$.delegated("pointerup", button_1, (event) => finishResize(event, true));
				$.event("pointercancel", button_1, (event) => finishResize(event, false));
				$.delegated("click", button_1, swallow);
				$.delegated("dblclick", button_1, swallow);
				$.append($$anchor, button_1);
			});
			$.append($$anchor, fragment_2);
		};
		$.if(node_3, ($$render) => {
			if ($.get(resizable)) $$render(consequent_2);
		});
		$.reset(div);
		$.template_effect(() => {
			classes = $.set_class(div, 1, "fl-group svelte-10bt4kv", null, classes, {
				"fl-group-selected": $.get(selectedMembers),
				"fl-group-collapsed": $.get(collapsed)
			});
			$.set_attribute(div, "data-fl-group", $.get(group).id);
			$.set_attribute(div, "data-fl-group-collapsed", $.get(collapsed) ? "true" : void 0);
			styles = $.set_style(div, "", styles, {
				left: `${$.get(frame).x ?? ""}px`,
				top: `${$.get(frame).y ?? ""}px`,
				width: `${$.get(frame).width ?? ""}px`,
				height: `${$.get(frame).height ?? ""}px`
			});
		});
		$.append($$anchor, div);
	});
	SnapGuides($.sibling(node, 2), {
		get guides() {
			return $.get(guides);
		},
		get viewport() {
			return $$props.viewport;
		},
		get viewSize() {
			return $$props.viewSize;
		}
	});
	$.append($$anchor, fragment);
	$.pop();
}
$.delegate([
	"pointerdown",
	"pointerup",
	"click",
	"dblclick",
	"pointermove"
]);
//#endregion
//#region src/svelte/RerouteDots.svelte
var root$23 = $.from_svg(`<circle r="4" vector-effect="non-scaling-stroke"></circle>`);
var $$css$24 = {
	hash: "svelte-p7r0i5",
	code: "\n  /* 中继点（票 11）：连线同色小圆点，拖拽中高亮为选区色。\n   * 半径走 r 属性不走 CSS（票 19：CSS 几何属性含 var() 首挂不绘） */.fl-reroute.svelte-p7r0i5 {fill:var(--fl-reroute-bg, #ffffff);stroke:var(--fl-reroute, #64748b);stroke-width:2;}.fl-reroute-active.svelte-p7r0i5 {fill:var(--fl-reroute-active-bg, var(--fl-selection, #2563eb));stroke:var(--fl-selection, #2563eb);}"
};
function RerouteDots($$anchor, $$props) {
	$.append_styles($$anchor, $$css$24);
	var fragment = $.comment();
	var node = $.first_child(fragment);
	$.each(node, 17, () => $$props.dots, (dot) => dot.key, ($$anchor, dot) => {
		var circle = root$23();
		let classes;
		$.template_effect(() => {
			classes = $.set_class(circle, 0, "fl-reroute svelte-p7r0i5", null, classes, { "fl-reroute-active": $.get(dot).active });
			$.set_attribute(circle, "data-fl-reroute", $.get(dot).key);
			$.set_attribute(circle, "cx", $.get(dot).x);
			$.set_attribute(circle, "cy", $.get(dot).y);
		});
		$.append($$anchor, circle);
	});
	$.append($$anchor, fragment);
}
//#endregion
//#region src/svelte/CanvasLinks.svelte
var root$22 = $.from_svg(`<path vector-effect="non-scaling-stroke"></path>`);
var root_1$15 = $.from_svg(`<path></path>`);
var root_2$8 = $.from_svg(`<g><!></g>`);
var root_3$6 = $.from_svg(`<circle class="fl-port svelte-u00ce2" r="4" vector-effect="non-scaling-stroke"></circle>`);
var root_4$3 = $.from_svg(`<path class="fl-link-preview svelte-u00ce2" data-fl-link-preview="" vector-effect="non-scaling-stroke"></path>`);
var root_5$3 = $.from_svg(`<svg class="fl-edges svelte-u00ce2"><!><!><!><!><!><!></svg>`);
var $$css$23 = {
	hash: "svelte-u00ce2",
	code: ".fl-edges.svelte-u00ce2 {position:absolute;top:0;left:0;width:100%;height:100%;overflow:visible;pointer-events:none;}\n  /* 半径走 r 属性不走 CSS（票 19）：CSS 几何属性含 var() 在 Chromium 首挂不绘\n   * （jsdom 亦不解析）——几何属性化是引擎无关的确定性路径。\n   * 连线色（票 22）：类型色经 --fl-link-own 内联间接（inline 自定属性→样式表解\n   * 析——不高亮类与类型色争 inline 优先级；类型色边悬停/选中高亮仍让位选区色）。 */.fl-edges.svelte-u00ce2 path:where(.svelte-u00ce2) {fill:none;stroke:var(--fl-link-own, var(--fl-link, #64748b));stroke-width:3;}\n  /* 选中邻接边（票 19）：选区色+加粗——选节点的连接指引（特异性压过类型色行） */.fl-edges.svelte-u00ce2 path.fl-edge-highlighted:where(.svelte-u00ce2) {stroke:var(--fl-selection, #2563eb);stroke-width:4;}\n  /* 边悬停/选中（票 13）：零内建颜色——token 带浅色回退、宿主可覆写；选中后置\n   * 压过悬停与邻接高亮（同特异性后行胜），箭头同链跟色。 */.fl-edges.svelte-u00ce2 path[data-fl-edge-hover]:where(.svelte-u00ce2) {stroke:var(--fl-edge-hover, #94a3b8);}.fl-edges.svelte-u00ce2 path[data-fl-edge-selected]:where(.svelte-u00ce2) {stroke:var(--fl-edge-selected, #2563eb);stroke-width:4;}.fl-edges.svelte-u00ce2 path.fl-arrow[data-fl-edge-hover]:where(.svelte-u00ce2) {fill:var(--fl-edge-hover, #94a3b8);}.fl-edges.svelte-u00ce2 path.fl-arrow[data-fl-edge-selected]:where(.svelte-u00ce2) {fill:var(--fl-edge-selected, #2563eb);}\n  /* to 端箭头（票 35）：实心三角屏恒定 11px（几何面已按镜头 1/scale 补偿）；色走\n   * 边的类型色同链（inline 间接同款）——类型色/中性缺省自动跟随；选中邻接随高亮\n   * 变选区色。stroke:none 必须在（同特异度的）边高亮行之后——箭头是 fill 件，吃\n   * 通配边规则的 3px 世界单位描边会随镜头增减破屏幕恒定（挂载缝静态红线钉死） */.fl-edges.svelte-u00ce2 path.fl-arrow:where(.svelte-u00ce2) {fill:var(--fl-link-own, var(--fl-link, #64748b));stroke:none;}.fl-edges.svelte-u00ce2 path.fl-edge-highlighted.fl-arrow:where(.svelte-u00ce2) {fill:var(--fl-selection, #2563eb);}\n  /* 端口点类型色（票 22）：inline style:fill 直接覆写（点无类竞争态——比边简洁，\n   * 不需间接层）；未类型化走本规则中性色 */.fl-port.svelte-u00ce2 {fill:var(--fl-port, #64748b);stroke:var(--fl-canvas-bg, #f6f7f9);stroke-width:1;}.fl-link-preview.svelte-u00ce2 {stroke:var(--fl-link-valid, #16a34a);}.fl-link-preview[data-fl-link-valid='false'].svelte-u00ce2 {stroke:var(--fl-link-invalid, #dc2626);}"
};
function CanvasLinks($$anchor, $$props) {
	$.push($$props, true);
	$.append_styles($$anchor, $$css$23);
	/** CanvasLinks 连线渲染内部件（票 15 自 CanvasView 抽出守 400 行文件红线——
	* RerouteDots 抽取同款先例，行为零改既有挂载缝测试为对照面）：既有边分段曲线
	* +to 端箭头（票 35 实心三角，屏幕恒定经 scale 补偿）+中继点 dots+端口点+拖动
	* 实时预览，模型单源 link-render（端口源含根记录集——占位/代理口合成，票 10；
	* reroute 机态供拖点高亮，票 11）。票 22 增类型色消费点：端口点/连线按词表
	* typeId 取 --fl-port-{typeId}/--fl-link-{typeId}（宿主 CSS 供值的开放集；未声明
	* 走中性缺省）。票 13 增聚焦/调暗标记：focus prop 自查 id 落边轨道 path+箭头
	* path 的 data-fl-focus/data-fl-dim（箭头随边；零内建视觉）。票 15 增剔除面：
	* cull prop 过滤边/端口点/中继点与跨线桥输入集，svg 携挂载边数读数。票 20 增
	* 缩放档：低配档只留骨架路径（无箭头/中继点/桥、端口点只给回全量节点），svg 根
	* `data-fl-lod`=基准档（不受逐节点覆盖影响）。票 18 增 2D 边层撤轨面：canvas 档
	* 简单边的轨道 path 不挂（箭头仍挂），命中/选中/复杂边归 SVG。不出 barrel。 */
	let scale = $.prop($$props, "scale", 3, 1), edgeJump = $.prop($$props, "edgeJump", 3, false);
	/** 边选中集（票 13）：逐边自查落 data-fl-edge-selected（库零内建颜色，token 供色）。 */
	/** 悬停边 id（票 13）：pointer-move 内核命中经渲染层内部缝贯入，落 data-fl-edge-hover。 */
	/** 镜头缩放（票 35）：箭头屏幕恒定补偿（11/scale 世界长）；缺省 1。 */
	/** 边形状全局缺省（票 52）：词表 per-type 覆盖优先；缺省 'bezier'。 */
	/** 跨线桥开关（票 53）：边-边交叉处半圆弧跳过；缺省 false 零行为变化。 */
	/** 聚焦/调暗集（票 13）：逐元素自查落属性；缺省=关闭（无标记）。 */
	/** 视口剔除（票 15）：rect=剔除矩形+边粗筛参数；缺省=关（全量逐字不变）。
	* 过滤边/端口点/中继点与跨线桥输入集（gesture/pinned 边由接线层钉住）。 */
	/** 缩放档（票 20，19 §5）：低配档边=骨架（路径保留；无箭头/中继点/桥，
	* 端口点只给回全量节点）；`data-fl-lod` 挂 svg 根=基准档（不受逐节点覆盖）。 */
	/** 自定义边内容单槽（票 15，spec §4.6/D2）：宿主返回 SVG 内容，挂在每条边
	* 路径与箭头之后（`data-fl-edge-content`=边 id 包裹）；库仍负责路径/箭头/命中
	* 与选中/悬停 data 钩子。不传=零 DOM 零行为变化；低配档仍挂（槽归宿主自决
	* 内容成本）。 */
	/** canvas 承担的边 id（票 18，2D 基础边层）：命中时撤掉轨道 path（箭头/端口点/
	* 复杂边仍由 SVG 负责）；缺省空集=全量 SVG 轨道（1.34.0 行为不变）。 */
	/** 边侧基准档（票 20，19 §5）：只有 low 退化；关档/中间档与全量逐字相同。 */
	const lodTier = $.derived(() => $$props.lod?.enabled === true ? $$props.lod.baseTier : "full");
	/** 边 id→原记录索引（票 15 内容槽）：links 视图只带渲染投影，槽要拿 data 原边。 */
	const edgeById = $.derived(() => new Map($$props.graph.edges.map((edge) => [edge.id, edge])));
	const links = $.derived(() => linkRenderModel({
		registry: $$props.registry,
		subgraphs: $$props.subgraphs
	}, $$props.graph, $$props.linkGesture, {
		reroute: $$props.rerouteGesture,
		selected: $$props.selected,
		scale: scale(),
		edgeShape: $$props.edgeShape,
		edgeJump: edgeJump(),
		cull: $$props.cull,
		lod: $.get(lodTier),
		lodFullNodeIds: $.get(lodTier) === "low" ? $$props.lod?.fullIds : void 0
	}));
	/** 类型色 var 链（票 22）：token 名形状守卫——typeId 非安全形状（词表宿主数据
	* 不设信）走 undefined=中性缺省，不产坏 var 名。 */
	function typeColorVar(family, typeId) {
		if (typeId === void 0 || !/^[A-Za-z0-9_-]+$/.test(typeId)) return void 0;
		return `var(--fl-${family}-${typeId}, var(${family === "port" ? "--fl-port" : "--fl-link"}, #64748b))`;
	}
	var svg = root_5$3();
	var node = $.child(svg);
	$.each(node, 17, () => $.get(links).edges, (view) => view.id, ($$anchor, view) => {
		var fragment = $.comment();
		var node_1 = $.first_child(fragment);
		var consequent = ($$anchor) => {
			var path = root$22();
			let classes;
			let styles;
			$.template_effect(($0, $1, $2, $3) => {
				$.set_attribute(path, "d", $.get(view).d);
				$.set_attribute(path, "data-fl-edge", $.get(view).id);
				$.set_attribute(path, "data-fl-focus", $0);
				$.set_attribute(path, "data-fl-dim", $1);
				$.set_attribute(path, "data-fl-edge-selected", $2);
				$.set_attribute(path, "data-fl-edge-hover", $$props.hoveredEdge === $.get(view).id ? "" : void 0);
				classes = $.set_class(path, 0, "svelte-u00ce2", null, classes, { "fl-edge-highlighted": $.get(view).highlighted });
				styles = $.set_style(path, "", styles, { "--fl-link-own": $3 });
			}, [
				() => focusMark($$props.focus?.edges, $.get(view).id),
				() => focusMark($$props.focus?.dim?.edges, $.get(view).id),
				() => $$props.edgeSelection?.has($.get(view).id) ? "" : void 0,
				() => typeColorVar("link", $.get(view).typeId)
			]);
			$.append($$anchor, path);
		};
		var d = $.derived(() => $$props.canvasEdgeIds?.has($.get(view).id) !== true);
		$.if(node_1, ($$render) => {
			if ($.get(d)) $$render(consequent);
		});
		$.append($$anchor, fragment);
	});
	var node_2 = $.sibling(node);
	var consequent_1 = ($$anchor) => {
		var fragment_1 = $.comment();
		var node_3 = $.first_child(fragment_1);
		$.each(node_3, 17, () => $.get(links).edges, (view) => view.id, ($$anchor, view) => {
			var path_1 = root_1$15();
			let classes_1;
			let styles_1;
			$.template_effect(($0, $1, $2, $3) => {
				classes_1 = $.set_class(path_1, 0, "fl-arrow svelte-u00ce2", null, classes_1, { "fl-edge-highlighted": $.get(view).highlighted });
				$.set_attribute(path_1, "data-fl-arrow", $.get(view).id);
				$.set_attribute(path_1, "data-fl-focus", $0);
				$.set_attribute(path_1, "data-fl-dim", $1);
				$.set_attribute(path_1, "data-fl-edge-selected", $2);
				$.set_attribute(path_1, "data-fl-edge-hover", $$props.hoveredEdge === $.get(view).id ? "" : void 0);
				$.set_attribute(path_1, "d", $.get(view).arrow);
				styles_1 = $.set_style(path_1, "", styles_1, { "--fl-link-own": $3 });
			}, [
				() => focusMark($$props.focus?.edges, $.get(view).id),
				() => focusMark($$props.focus?.dim?.edges, $.get(view).id),
				() => $$props.edgeSelection?.has($.get(view).id) ? "" : void 0,
				() => typeColorVar("link", $.get(view).typeId)
			]);
			$.append($$anchor, path_1);
		});
		$.append($$anchor, fragment_1);
	};
	$.if(node_2, ($$render) => {
		if ($.get(lodTier) !== "low") $$render(consequent_1);
	});
	var node_4 = $.sibling(node_2);
	var consequent_3 = ($$anchor) => {
		var fragment_2 = $.comment();
		var node_5 = $.first_child(fragment_2);
		$.each(node_5, 17, () => $.get(links).edges, (view) => view.id, ($$anchor, view) => {
			const EdgeContent = $.derived(() => $$props.edgeComponent);
			const contentEdge = $.derived(() => $.get(edgeById).get($.get(view).id));
			var fragment_3 = $.comment();
			var node_6 = $.first_child(fragment_3);
			var consequent_2 = ($$anchor) => {
				var g = root_2$8();
				var node_7 = $.child(g);
				{
					let $0 = $.derived(() => $$props.edgeSelection?.has($.get(view).id) === true);
					let $1 = $.derived(() => $$props.hoveredEdge === $.get(view).id);
					$.component(node_7, () => $.get(EdgeContent), ($$anchor, EdgeContent_1) => {
						EdgeContent_1($$anchor, {
							get edge() {
								return $.get(contentEdge);
							},
							get selected() {
								return $.get($0);
							},
							get hovered() {
								return $.get($1);
							},
							get scale() {
								return scale();
							}
						});
					});
				}
				$.reset(g);
				$.template_effect(() => $.set_attribute(g, "data-fl-edge-content", $.get(view).id));
				$.append($$anchor, g);
			};
			$.if(node_6, ($$render) => {
				if ($.get(contentEdge)) $$render(consequent_2);
			});
			$.append($$anchor, fragment_3);
		});
		$.append($$anchor, fragment_2);
	};
	$.if(node_4, ($$render) => {
		if ($$props.edgeComponent) $$render(consequent_3);
	});
	var node_8 = $.sibling(node_4);
	$.each(node_8, 17, () => $.get(links).ports, (dot) => dot.key, ($$anchor, dot) => {
		var circle = root_3$6();
		let styles_2;
		$.template_effect(($0) => {
			$.set_attribute(circle, "data-fl-port-side", $.get(dot).side);
			$.set_attribute(circle, "data-fl-node", $.get(dot).nodeId);
			$.set_attribute(circle, "data-fl-type", $.get(dot).nodeTypeId);
			$.set_attribute(circle, "cx", $.get(dot).x);
			$.set_attribute(circle, "cy", $.get(dot).y);
			styles_2 = $.set_style(circle, "", styles_2, { fill: $0 });
		}, [() => typeColorVar("port", $.get(dot).typeId)]);
		$.append($$anchor, circle);
	});
	var node_9 = $.sibling(node_8);
	var consequent_4 = ($$anchor) => {
		RerouteDots($$anchor, { get dots() {
			return $.get(links).reroutes;
		} });
	};
	$.if(node_9, ($$render) => {
		if ($.get(lodTier) !== "low") $$render(consequent_4);
	});
	var node_10 = $.sibling(node_9);
	var consequent_5 = ($$anchor) => {
		var path_2 = root_4$3();
		$.template_effect(() => {
			$.set_attribute(path_2, "data-fl-link-valid", $.get(links).preview.valid);
			$.set_attribute(path_2, "d", $.get(links).preview.d);
		});
		$.append($$anchor, path_2);
	};
	$.if(node_10, ($$render) => {
		if ($.get(links).preview) $$render(consequent_5);
	});
	$.reset(svg);
	$.template_effect(() => {
		$.set_attribute(svg, "data-fl-mounted-edge-count", $.get(links).edges.length);
		$.set_attribute(svg, "data-fl-lod", $$props.lod?.enabled === true ? $.get(lodTier) : void 0);
	});
	$.append($$anchor, svg);
	$.pop();
}
//#endregion
//#region src/svelte/animation-props.ts
/** 零参数（不在 run 里 / 无驱动层）：两腿皆 0ms——同步收尾，DOM 零变化。 */
var NODE_TRANSITION_NONE = {
	in: {
		duration: 0,
		delay: 0,
		easing: (t) => t,
		offsetX: 0,
		offsetY: 0
	},
	out: { duration: 0 }
};
function inConfig(params) {
	const { duration, delay, easing, offsetX, offsetY } = params.in;
	if (duration <= 0) return { duration: 0 };
	const css = (t) => offsetX === 0 && offsetY === 0 ? `opacity: ${t}` : `opacity: ${t}; transform: translate(${offsetX * (1 - t)}px, ${offsetY * (1 - t)}px)`;
	return {
		duration,
		delay: Math.max(0, delay),
		easing,
		css
	};
}
function outConfig(params) {
	const duration = Math.max(0, params.out.duration);
	if (duration <= 0) return { duration: 0 };
	return {
		duration,
		css: (t) => `opacity: ${t}`
	};
}
/** 库内节点过渡（指令函数恒为同一引用——稳定；延迟配置函数按腿选时长）。
* `transition:`（双向）在函数处拿到的 direction 恒为 `'both'`（两条腿共用一份
* 配置）；in/out 时长可不同，故返回 Svelte 支持的**延迟配置函数**——源码在每条
* 腿开演时以真实 direction 调用（crossfade 同款机制，transitions.js 的
* `is_function(options)` 分支），进场吃 node.duration、退场吃 node.exitDuration。 */
function flNodeTransition(_element, params) {
	if (params.in.duration <= 0 && params.out.duration <= 0) return { duration: 0 };
	const deferred = (options) => options.direction === "out" ? outConfig(params) : inConfig(params);
	return deferred;
}
/** 内容区宽高比（content 档内容区；任一维 ≤0 回落 1:1——坏几何不产生 NaN）。 */
function contentAspect(content) {
	if (content.width <= 0 || content.height <= 0) return 1;
	return content.width / content.height;
}
/** 卡片装框（纯算术）：上限框与视口夹取后按内容比例装卡，视口居中。 */
function liftCardGeometry(content, viewSize, options) {
	const aspect = contentAspect(content);
	const availW = Math.max(0, Math.min(options.maxSize.width, viewSize.width - options.margin * 2));
	const availH = Math.max(0, Math.min(options.maxSize.height, viewSize.height - options.margin * 2));
	const contentH = Math.max(0, Math.min(availH - 32, availW / aspect));
	const cardW = roundPx(contentH * aspect);
	const cardH = roundPx(contentH + 32);
	return {
		card: {
			x: roundPx((viewSize.width - cardW) / 2),
			y: roundPx((viewSize.height - cardH) / 2),
			width: cardW,
			height: cardH
		},
		content: {
			width: cardW,
			height: roundPx(contentH)
		}
	};
}
/** 亚像素收敛（1e-6）：比例乘除的浮点尾差不得漏进 `style.width` 字符串（560 不是
* 560.0000000000001——几何钉子与 DOM 读数同一数）。 */
function roundPx(value) {
	return Math.round(value * 1e6) / 1e6;
}
/** 节点整块屏幕矩形（FLIP 起点；含低配块——nodeSize 与渲染同源，不看 DOM）。 */
function liftNodeScreenRect(source, viewport, node) {
	const size = nodeSize(source, node);
	const topLeft = graphToScreen(viewport, {
		x: node.x,
		y: node.y
	});
	return {
		x: topLeft.x,
		y: topLeft.y,
		width: size.width * viewport.scale,
		height: size.height * viewport.scale
	};
}
/** 起点夹取（21 §4）：节点**完全**出视口时把中心夹进视口（宽高不变——不从屏幕外
* 飞入）；部分可见原样。 */
function clampLiftStart(from, viewSize) {
	const right = from.x + from.width;
	const bottom = from.y + from.height;
	if (!(right <= 0 || from.x >= viewSize.width || bottom <= 0 || from.y >= viewSize.height)) return from;
	const cx = Math.min(viewSize.width, Math.max(0, from.x + from.width / 2));
	const cy = Math.min(viewSize.height, Math.max(0, from.y + from.height / 2));
	return {
		x: cx - from.width / 2,
		y: cy - from.height / 2,
		width: from.width,
		height: from.height
	};
}
/** grow 最小起始缩放（21 §4：clamp [0.05,1]）。 */
var GROW_MIN_SCALE = .05;
/** 三种 shape 的起点（21 §4；'flip' 缺省）。出视口起点先经 clampLiftStart。 */
function liftStartDescriptor(input) {
	const { shape, from, to, viewSize, fromScale } = input;
	const start = clampLiftStart(from, viewSize);
	if (shape === "center") return {
		sx: fromScale,
		sy: fromScale,
		dx: 0,
		dy: 0,
		opacity: 0,
		origin: "center"
	};
	const scale = Math.min(1, Math.max(GROW_MIN_SCALE, ratioOf(start.width, to.width)));
	if (shape === "grow") return {
		sx: scale,
		sy: scale,
		dx: start.x + start.width / 2 - (to.x + to.width / 2),
		dy: start.y + start.height / 2 - (to.y + to.height / 2),
		opacity: .35,
		origin: "center"
	};
	return {
		sx: ratioOf(start.width, to.width),
		sy: ratioOf(start.height, to.height),
		dx: start.x - to.x,
		dy: start.y - to.y,
		opacity: 1,
		origin: "0 0"
	};
}
/** 起点描述 → 中间帧 transform（p∈[0,1]；spring 过冲可 >1，轻微越界是手感本体）。 */
function liftTransformOf(start, p) {
	return `translate(${start.dx * (1 - p)}px, ${start.dy * (1 - p)}px) scale(${start.sx + (1 - start.sx) * p}, ${start.sy + (1 - start.sy) * p})`;
}
/** 除法护栏（目标 0 宽/高 → 1：极小视口不产生 Infinity scale）。 */
function ratioOf(numerator, denominator) {
	return denominator > 0 ? numerator / denominator : 1;
}
/** 中间帧不透明度（起点 opacity → 1）。 */
function liftOpacityOf(start, p) {
	return Math.min(1, Math.max(0, start.opacity + (1 - start.opacity) * p));
}
/** 内容区尺寸（content 档：委托 kernel `nodeContentSize`——同一公式单一源，
* 卡片几何与内容组件 props 不会各算一份）。 */
function liftContentSize(source, node) {
	return nodeContentSize(source, node);
}
//#endregion
//#region src/svelte/motion-gate.ts
/** 系统减动探针（05 §6）：无 matchMedia/抛错 → false。 */
function prefersReducedMotion() {
	try {
		return globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;
	} catch {
		return false;
	}
}
/** 关档判据：'none' 恒关；'system' 只在该次 probe 时点读系统减动。 */
function gatedByMode(config) {
	if (config.mode === "none") return true;
	return config.mode === "system" && prefersReducedMotion();
}
//#endregion
//#region src/svelte/animation-run.ts
/** 单频道 run：settle 幂等；清理函数在 settle 前跑（边终态写回/停帧/清 run 位），
* 并收到收口结果——`aborted` 的末帧去留由清理方决定（抬升退场从这里淡出）。 */
var ChannelRun = class {
	channel;
	finished;
	resolveFinished;
	settled = false;
	result;
	cleanups = [];
	constructor(channel) {
		this.channel = channel;
		this.finished = new Promise((resolve) => {
			this.resolveFinished = resolve;
		});
	}
	get isSettled() {
		return this.settled;
	}
	onSettle(cleanup) {
		if (this.settled && this.result !== void 0) cleanup(this.result);
		else if (!this.settled) this.cleanups.push(cleanup);
	}
	settle(result) {
		if (this.settled) return;
		this.settled = true;
		this.result = result;
		for (const cleanup of this.cleanups.splice(0)) cleanup(result);
		this.resolveFinished(result);
	}
	abort(reason) {
		this.settle({
			completed: false,
			reason
		});
	}
};
/** 帧调度（无 rAF 环境回落 setTimeout——jsdom 非 pretendToBeVisual 也安全）。 */
var FrameClock = class {
	handle;
	usingRaf = false;
	schedule(step) {
		const raf = globalThis.requestAnimationFrame;
		if (typeof raf === "function") {
			this.usingRaf = true;
			this.handle = raf(() => step());
			return;
		}
		this.usingRaf = false;
		this.handle = setTimeout(step, 16);
	}
	cancel() {
		if (this.handle === void 0) return;
		if (this.usingRaf) globalThis.cancelAnimationFrame?.(this.handle);
		else clearTimeout(this.handle);
		this.handle = void 0;
	}
};
//#endregion
//#region src/svelte/animation-camera.ts
function sameViewport(a, b) {
	return a.scale === b.scale && a.offsetX === b.offsetX && a.offsetY === b.offsetY;
}
function createCameraTrack(controller, spec) {
	let last;
	let started = false;
	let interrupted = false;
	let done = false;
	return {
		get end() {
			return spec.delay + spec.duration;
		},
		get interrupted() {
			return interrupted;
		},
		get done() {
			return done;
		},
		update(elapsed) {
			if (done || interrupted || elapsed < spec.delay) return;
			const current = controller.getViewport();
			const baseline = started ? last : spec.from;
			if (baseline === void 0 || !sameViewport(current, baseline)) {
				interrupted = true;
				return;
			}
			started = true;
			const ratio = spec.duration <= 0 ? 1 : Math.min(1, (elapsed - spec.delay) / spec.duration);
			const next = ratio >= 1 ? { ...spec.to } : tweenViewport(spec.from, spec.to, spec.easing(ratio));
			controller.setViewport(next);
			last = next;
			done = ratio >= 1;
		}
	};
}
//#endregion
//#region src/svelte/animation-edge.ts
/** 数值串（两位小数——rAF 每帧写 d，控制串长）。 */
function fmt(value) {
	return String(Math.round(value * 100) / 100);
}
function samePoint(a, b) {
	return a.x === b.x && a.y === b.y;
}
function pushPoint(out, point) {
	const last = out[out.length - 1];
	if (last !== void 0 && samePoint(last, point)) return;
	out.push(point);
}
function polylineLength(points) {
	let total = 0;
	for (let i = 1; i < points.length; i++) total += Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
	return total;
}
function polylinePath(points) {
	let d = `M ${fmt(points[0].x)} ${fmt(points[0].y)}`;
	for (let i = 1; i < points.length; i++) d += ` L ${fmt(points[i].x)} ${fmt(points[i].y)}`;
	return d;
}
/** 弧长前缀串（整条边按段合成）：中继点分段各自取前缀，已完成段全点、当前段部分
* 点，尾点落在目标弧长处——reroute 拖点被跟随，桥/圆角由收尾写回的整条 `d` 承担。 */
function edgePrefixPath(waypoints, shape, progress) {
	const first = waypoints[0];
	if (first === void 0) return "";
	const out = [first];
	if (waypoints.length < 2) return polylinePath(out);
	const segments = waypoints.slice(1).map((b, i) => {
		const a = waypoints[i];
		const points = partialEdgePoints(a, b, shape, 1);
		return {
			a,
			b,
			points,
			length: polylineLength(points)
		};
	});
	const total = segments.reduce((sum, segment) => sum + segment.length, 0);
	const target = Math.min(1, Math.max(0, progress)) * total;
	let walked = 0;
	for (const segment of segments) {
		if (target >= walked + segment.length) {
			for (const point of segment.points.slice(1)) pushPoint(out, point);
			walked += segment.length;
			continue;
		}
		if (target <= walked) break;
		const ratio = segment.length === 0 ? 0 : (target - walked) / segment.length;
		for (const point of partialEdgePoints(segment.a, segment.b, shape, ratio).slice(1)) pushPoint(out, point);
		break;
	}
	return polylinePath(out);
}
/** 箭头淡入不透明度：视觉进度 p ≥ 1 − fade 起线性升到 1（fade=0 → 到终点才亮）。 */
function arrowOpacity(progress, fade) {
	if (fade <= 0) return progress >= 1 ? 1 : 0;
	const start = 1 - fade;
	if (progress <= start) return 0;
	return Math.min(1, (progress - start) / fade);
}
/** 元素索引（首帧建一次；晚到元素按需补查——正常批在同一 flush 落地）。 */
var EdgeElements = class {
	root;
	paths;
	arrows;
	constructor(root) {
		this.root = root;
	}
	build() {
		const paths = /* @__PURE__ */ new Map();
		const arrows = /* @__PURE__ */ new Map();
		for (const el of this.root()?.querySelectorAll("[data-fl-edge]") ?? []) {
			const id = el.getAttribute("data-fl-edge");
			if (id !== null) paths.set(id, el);
		}
		for (const el of this.root()?.querySelectorAll("[data-fl-arrow]") ?? []) {
			const id = el.getAttribute("data-fl-arrow");
			if (id !== null) arrows.set(id, el);
		}
		this.paths = paths;
		this.arrows = arrows;
	}
	late(select, attribute, id) {
		const root = this.root();
		if (root === void 0) return void 0;
		for (const el of root.querySelectorAll(select)) if (el.getAttribute(attribute) === id) return el;
	}
	path(id) {
		if (this.paths === void 0) this.build();
		const found = this.paths.get(id);
		if (found !== void 0) return found;
		const late = this.late("[data-fl-edge]", "data-fl-edge", id);
		if (late !== void 0) this.paths.set(id, late);
		return late;
	}
	arrow(id) {
		if (this.arrows === void 0) this.build();
		const found = this.arrows.get(id);
		if (found !== void 0) return found;
		const late = this.late("[data-fl-arrow]", "data-fl-arrow", id);
		if (late !== void 0) this.arrows.set(id, late);
		return late;
	}
};
var EdgeGrowthImpl = class {
	spec;
	elements;
	states = /* @__PURE__ */ new Map();
	ease;
	duration;
	constructor(spec) {
		this.spec = spec;
		this.elements = new EdgeElements(spec.host.root);
		this.ease = ANIM_EASING[spec.config.edge.easing];
		this.duration = Math.max(1, spec.config.edge.duration);
	}
	update(elapsed) {
		const progress = Math.min(1, Math.max(0, (elapsed - this.spec.start) / this.duration));
		if (progress <= 0) return;
		const eased = Math.min(1, Math.max(0, this.ease(progress)));
		for (const id of this.spec.ids) {
			const state = this.stateOf(id);
			if (state === void 0) continue;
			if (this.spec.mode === "endpoint") this.drawEndpoint(id, eased, state);
			else this.drawDash(id, eased);
			this.drawArrow(id, eased);
		}
	}
	finish() {
		for (const [id, state] of this.states) this.restore(id, state);
		this.states.clear();
	}
	stateOf(id) {
		const existing = this.states.get(id);
		if (existing !== void 0) return existing;
		const path = this.elements.path(id);
		if (path === void 0) return void 0;
		const arrow = this.elements.arrow(id);
		const state = {
			fullD: path.getAttribute("d") ?? "",
			written: void 0,
			arrowOpacity: arrow?.style.opacity ?? ""
		};
		this.states.set(id, state);
		return state;
	}
	drawEndpoint(id, progress, state) {
		const path = this.elements.path(id);
		if (path === void 0) return;
		const current = path.getAttribute("d") ?? "";
		if (current !== (state.written === void 0 ? state.fullD : state.written)) state.fullD = current;
		const graph = this.spec.host.controller.getState();
		const edge = graph.edges.find((candidate) => candidate.id === id);
		if (edge === void 0) return;
		const world = {
			registry: this.spec.host.controller.registry,
			nodes: graph.nodes,
			subgraphs: graph.subgraphs,
			groups: graph.groups,
			edgeShape: this.spec.host.edgeShape()
		};
		const d = edgePrefixPath(edgeWaypoints(world, edge), edgeShapeOf(world, edge), progress);
		path.setAttribute("d", d);
		state.written = d;
	}
	drawDash(id, progress) {
		const path = this.elements.path(id);
		if (path === void 0) return;
		path.setAttribute("pathLength", "1");
		path.setAttribute("stroke-dasharray", "1 1");
		path.setAttribute("stroke-dashoffset", fmt(1 - progress));
	}
	drawArrow(id, progress) {
		const arrow = this.elements.arrow(id);
		if (arrow === void 0) return;
		arrow.style.opacity = fmt(arrowOpacity(progress, this.spec.config.edge.arrowFade));
	}
	restore(id, state) {
		const path = this.elements.path(id);
		if (path !== void 0) {
			if (this.spec.mode === "endpoint") path.setAttribute("d", state.fullD);
			path.removeAttribute("pathLength");
			path.removeAttribute("stroke-dasharray");
			path.removeAttribute("stroke-dashoffset");
		}
		const arrow = this.elements.arrow(id);
		if (arrow === void 0) return;
		if (state.arrowOpacity === "") arrow.style.removeProperty("opacity");
		else arrow.style.opacity = state.arrowOpacity;
	}
};
function createEdgeGrowth(spec) {
	return new EdgeGrowthImpl(spec);
}
//#endregion
//#region src/svelte/animation-plan.ts
/** 毫秒时钟（performance.now 缺位回落 Date.now——测试/极端环境）。 */
function now() {
	const perf = globalThis.performance;
	return typeof perf?.now === "function" ? perf.now() : Date.now();
}
/** 画布可视区（run 起点读 root 的 client 尺寸；未挂载/零尺寸=0）。 */
function viewSize(root) {
	return root === void 0 ? {
		width: 0,
		height: 0
	} : {
		width: root.clientWidth,
		height: root.clientHeight
	};
}
/** 节点错峰次序（05 §4）：(y, x, id) 升序——确定性，不依赖图数组序；不在当前
* 容器视图里的目标 id 不参与窗口编排（DOM 里也不会有它）。 */
function orderEntryNodes(ids, graph) {
	const nodes = ids.map((id) => graph.nodes.find((node) => node.id === id)).filter((node) => node !== void 0);
	nodes.sort((a, b) => a.y - b.y || a.x - b.x || (a.id < b.id ? -1 : 1));
	return nodes.map((node) => node.id);
}
/** offset 档位移表（起点 = 入边邻居方向 × node.offset）；非 offset 档空表。 */
function offsetMap(host, graph, ordered, config) {
	const offsets = /* @__PURE__ */ new Map();
	if (config.node.style !== "offset") return offsets;
	const source = {
		registry: host.controller.registry,
		subgraphs: graph.subgraphs
	};
	for (const id of ordered) {
		const node = graph.nodes.find((candidate) => candidate.id === id);
		if (node === void 0) continue;
		const vector = entryOffsetVector(node, graph, source);
		offsets.set(id, {
			x: vector.x * config.node.offset,
			y: vector.y * config.node.offset
		});
	}
	return offsets;
}
function entryState(host, targets, config, startTime) {
	const graph = host.controller.getState();
	const ordered = orderEntryNodes(targets.nodes, graph);
	const nodes = new Set(ordered);
	const removed = new Set(targets.removedNodes);
	const edges = new Set(targets.edges);
	const removedEdges = new Set(targets.removedEdges);
	return {
		config,
		timeline: compileEntryTimeline(config, ordered.length),
		startTime,
		index: new Map(ordered.map((id, index) => [id, index])),
		offsets: offsetMap(host, graph, ordered, config),
		nodes,
		removed,
		pinned: /* @__PURE__ */ new Set([...nodes, ...removed]),
		edges,
		removedEdges,
		pinnedEdges: /* @__PURE__ */ new Set([...edges, ...removedEdges])
	};
}
/** 入场镜头轨（enabled/when/ifNeeded 全在 kernel 判；零容器/已可见 → 不立）。 */
function cameraSpec(host, targets, config, timeline) {
	if (targets.rect === void 0) return void 0;
	const from = host.controller.getViewport();
	const to = entryCameraViewport({
		rect: targets.rect,
		size: viewSize(host.root()),
		current: from,
		config,
		limits: host.controller.viewportLimits
	});
	if (to === void 0) return void 0;
	return {
		from,
		to,
		delay: timeline.camStart,
		duration: config.camera.duration,
		easing: ANIM_EASING[config.camera.easing]
	};
}
/** 揭示档（05 §5）：显式 dash 或跨线桥开启 → dash（桥弧会被前缀破形）。 */
function edgeModeOf(config, edgeJump) {
	return config.edge.reveal === "dash" || edgeJump ? "dash" : "endpoint";
}
/** 入场计划：只保留**存在视觉轨道**的窗口（纯退场批 → undefined → instant，Q4）。
* 镜头缺位时不等 camEnd（05 §5「不为单条轨道等」）；`.total` 仍是完整节奏值。 */
function planEntry(host, targets, config, options) {
	const startTime = now();
	const state = entryState(host, targets, config, startTime);
	const edgeEnd = targets.edges.length > 0 ? state.timeline.edgeEnd : void 0;
	const nodeEnd = state.nodes.size > 0 ? state.timeline.nodeEnd : void 0;
	const camera = options.camera === false || !config.camera.enabled ? void 0 : cameraSpec(host, targets, config, state.timeline);
	const cameraEnd = camera === void 0 ? 0 : camera.delay + camera.duration;
	if (Math.max(edgeEnd ?? 0, nodeEnd ?? 0, cameraEnd) <= 0) return void 0;
	return {
		startTime,
		config,
		entry: state,
		edgeIds: targets.edges,
		edgeEnd,
		nodeEnd,
		camera,
		edgeMode: edgeModeOf(config, host.edgeJump())
	};
}
/** 飞行目标的包围盒（ids=节点并集；缺失全无 → undefined）。 */
function targetBounds(to, graph, controller) {
	if (to.kind === "point") return {
		minX: to.x,
		minY: to.y,
		maxX: to.x,
		maxY: to.y
	};
	if (to.kind === "rect") return {
		minX: to.x,
		minY: to.y,
		maxX: to.x + to.width,
		maxY: to.y + to.height
	};
	const ids = new Set(to.ids);
	const nodes = graph.nodes.filter((node) => ids.has(node.id));
	if (nodes.length === 0) return void 0;
	const rect = nodesBounding({
		registry: controller.registry,
		subgraphs: graph.subgraphs
	}, nodes);
	return {
		minX: rect.x,
		minY: rect.y,
		maxX: rect.x + rect.width,
		maxY: rect.y + rect.height
	};
}
/** 飞行目标视口（scale 缺省保持当前；零容器/空目标 → undefined → instant）。 */
function flyTarget(host, plan, config) {
	const graph = host.controller.getState();
	const rect = targetBounds(plan.to, graph, host.controller);
	if (rect === void 0) return void 0;
	return viewportFocus({
		rect,
		size: viewSize(host.root()),
		current: host.controller.getViewport(),
		config,
		limits: host.controller.viewportLimits,
		scale: plan.scale,
		anchor: plan.anchor
	});
}
/** 飞行 run 计划（只有 camera 轨；duration 已在调用方解析）。 */
function planFly(host, config, spec) {
	return {
		startTime: now(),
		config,
		edgeIds: [],
		camera: {
			from: host.controller.getViewport(),
			to: spec.to,
			delay: 0,
			duration: spec.duration,
			easing: ANIM_EASING[spec.easing ?? config.camera.easing]
		},
		edgeMode: "endpoint"
	};
}
/** run 终点（只算**存在**的轨道；镜头被接管后不再等它）。 */
function graphEnd(plan, camera) {
	let end = 0;
	if (plan.edgeEnd !== void 0) end = Math.max(end, plan.edgeEnd);
	if (plan.nodeEnd !== void 0) end = Math.max(end, plan.nodeEnd);
	if (camera !== void 0 && !camera.interrupted) end = Math.max(end, camera.end);
	return end;
}
/** 无进场参数、只有退场时长（不在 run 的新增节点/纯退场窗口）。 */
function outOnly(duration) {
	return {
		in: NODE_TRANSITION_NONE.in,
		out: { duration: Math.max(0, duration) }
	};
}
/** 入场节点过渡参数（params thunk 在过渡开始那刻调用）：窗口起点 − now；退场只对
* run.removedNodes 非零（exitDuration）。 */
function entryNodeParams(state, nodeId, at) {
	const outDuration = state.removed.has(nodeId) ? state.config.node.exitDuration : 0;
	const index = state.index.get(nodeId);
	if (index === void 0) return outOnly(outDuration);
	const delay = state.startTime + state.timeline.nodeStart + state.timeline.nodeSpacing * index - at;
	const offset = state.offsets.get(nodeId);
	return {
		in: {
			duration: state.config.node.duration,
			delay,
			easing: ANIM_EASING[state.config.node.easing],
			offsetX: offset?.x ?? 0,
			offsetY: offset?.y ?? 0
		},
		out: { duration: outDuration }
	};
}
//#endregion
//#region src/svelte/animation-driver.ts
var EMPTY_IDS = /* @__PURE__ */ new Set();
var AnimationDriverImpl = class {
	host;
	runs = /* @__PURE__ */ new Map();
	clock = new FrameClock();
	/** 抬升轨独立时钟（与 graph 轨并行互不取消——频道间并行的调度面）。 */
	liftClock = new FrameClock();
	runListeners = /* @__PURE__ */ new Set();
	activeEntry;
	removalWindow;
	constructor(host) {
		this.host = host;
	}
	entry(targets, options) {
		this.settleCurrent("graph", "superseded");
		this.clearRemovalWindow();
		const config = resolveAnimationConfig(this.host.config());
		if (gatedByMode(config)) return this.instant("graph", {
			completed: true,
			instant: true
		});
		const plan = planEntry(this.host, targets, config, options);
		if (plan === void 0) {
			if (targets.removedNodes.length > 0 && config.node.exitDuration > 0) this.holdRemoval(targets.removedNodes, config.node.exitDuration);
			return this.instant("graph", {
				completed: true,
				instant: true
			});
		}
		return this.beginGraph(plan);
	}
	fly(plan) {
		this.settleCurrent("graph", "superseded");
		const config = resolveAnimationConfig(this.host.config());
		const target = flyTarget(this.host, plan, config);
		if (target === void 0) return this.instant("graph", {
			completed: true,
			instant: true
		});
		const duration = plan.duration ?? config.camera.focusDuration;
		if (gatedByMode(config) || duration <= 0) {
			this.host.controller.setViewport({ ...target });
			return this.instant("graph", {
				completed: true,
				instant: true
			});
		}
		return this.beginGraph(planFly(this.host, config, {
			to: target,
			duration,
			easing: plan.easing
		}));
	}
	/** 抬升开场构图（票 22）：lift 关档 → instant；否则按当前镜头/视图尺寸/内容
	* 比例算 from/to 并起 lift 频道 run（配置在起点读——改配置只影响下一次）。 */
	openLift(node) {
		const option = this.host.liftOptions?.();
		if (option === void 0 || option === false) return this.instant("lift", {
			completed: true,
			instant: true
		});
		const controller = this.host.controller;
		const graph = controller.getState();
		const source = {
			registry: controller.registry,
			subgraphs: graph.subgraphs
		};
		const viewSize = controller.viewSize.get() ?? {
			width: 0,
			height: 0
		};
		const options = resolveLiftOptions(option);
		const to = liftCardGeometry(liftContentSize(source, node), viewSize, options).card;
		const from = clampLiftStart(liftNodeScreenRect(source, controller.getViewport(), node), viewSize);
		const config = resolveAnimationConfig(this.host.config()).lift;
		return this.lift({
			nodeId: node.id,
			from,
			to,
			viewSize,
			config
		});
	}
	/** 抬升开场 run（票 22，21 §4）：卡片刻度由 request 给出；rAF 逐帧写卡片 inline
	* transform/opacity（与背板淡入）。completed/superseded/disposed 撤净 inline 覆写；
	* `aborted` 保留末帧——视图层退场窗口从当前视觉淡出（21 §4）。 */
	lift(request) {
		this.settleCurrent("lift", "superseded");
		if (gatedByMode(resolveAnimationConfig(this.host.config())) || request.config.duration <= 0) return this.instant("lift", {
			completed: true,
			instant: true
		});
		const run = new ChannelRun("lift");
		this.runs.set("lift", run);
		this.notifyRuns();
		const card = this.liftElement("[data-fl-lift]");
		const backdrop = this.liftElement("[data-fl-lift-backdrop]");
		const start = liftStartDescriptor({
			shape: request.config.shape,
			from: request.from,
			to: request.to,
			viewSize: request.viewSize,
			fromScale: request.config.fromScale
		});
		const startTime = now();
		applyLiftFrame(card(), backdrop(), start, 0);
		run.onSettle((result) => {
			this.liftClock.cancel();
			if (result.reason !== "aborted") clearLiftFrame(card(), backdrop());
			if (this.runs.get("lift") === run) this.runs.delete("lift");
			this.notifyRuns();
		});
		const step = () => {
			if (run.isSettled) return;
			const elapsed = now() - startTime;
			const progress = Math.min(1, elapsed / request.config.duration);
			applyLiftFrame(card(), backdrop(), start, ANIM_EASING[request.config.easing](progress));
			if (progress >= 1) {
				run.settle({ completed: true });
				return;
			}
			this.liftClock.schedule(step);
		};
		this.liftClock.schedule(step);
		return run;
	}
	abort(reason, channel) {
		if (channel !== void 0) {
			this.settleCurrent(channel, reason);
			return;
		}
		for (const run of [...this.runs.values()]) run.settle({
			completed: false,
			reason
		});
		this.runs.clear();
		this.clearRemovalWindow();
	}
	nodeTransitionParams(nodeId) {
		const state = this.activeEntry;
		if (state !== void 0) return entryNodeParams(state, nodeId, now());
		const pending = this.removalWindow;
		return outOnly(pending !== void 0 && pending.ids.has(nodeId) ? pending.duration : 0);
	}
	pinnedNodeIds() {
		return this.activeEntry?.pinned ?? EMPTY_IDS;
	}
	pinnedEdgeIds() {
		return this.activeEntry?.pinnedEdges ?? EMPTY_IDS;
	}
	runOf(channel) {
		return this.runs.get(channel);
	}
	subscribeRuns(listener) {
		this.runListeners.add(listener);
		return () => {
			this.runListeners.delete(listener);
		};
	}
	beginGraph(plan) {
		const run = new ChannelRun("graph");
		this.runs.set("graph", run);
		this.activeEntry = plan.entry;
		const tracks = this.createTracks(plan);
		run.onSettle(() => this.closeRun(run, plan, tracks));
		this.scheduleFrames(run, plan, tracks);
		this.notifyRuns();
		return run;
	}
	createTracks(plan) {
		const entry = plan.entry;
		return {
			edge: entry !== void 0 && plan.edgeIds.length > 0 ? createEdgeGrowth({
				ids: plan.edgeIds,
				config: plan.config,
				start: entry.timeline.edgeStart,
				mode: plan.edgeMode,
				host: {
					root: this.host.root,
					controller: this.host.controller,
					edgeShape: this.host.edgeShape
				}
			}) : void 0,
			camera: plan.camera === void 0 ? void 0 : createCameraTrack(this.host.controller, plan.camera)
		};
	}
	scheduleFrames(run, plan, tracks) {
		const step = () => {
			if (run.isSettled) return;
			const elapsed = now() - plan.startTime;
			tracks.edge?.update(elapsed);
			tracks.camera?.update(elapsed);
			if (elapsed >= graphEnd(plan, tracks.camera)) {
				run.settle(tracks.camera?.interrupted === true ? {
					completed: true,
					cameraInterrupted: true
				} : { completed: true });
				return;
			}
			this.clock.schedule(step);
		};
		this.clock.schedule(step);
	}
	closeRun(run, plan, tracks) {
		this.clock.cancel();
		tracks.edge?.finish();
		if (this.activeEntry === plan.entry) this.activeEntry = void 0;
		if (this.runs.get("graph") === run) this.runs.delete("graph");
		this.notifyRuns();
	}
	/** run 起/落通知（票 15 剔除消费）：钉住集随 run 结束即时失效，剔除派生面重算。 */
	notifyRuns() {
		for (const listener of [...this.runListeners]) listener();
	}
	settleCurrent(channel, reason) {
		const run = this.runs.get(channel);
		if (run !== void 0) run.settle({
			completed: false,
			reason
		});
	}
	instant(channel, result) {
		const run = new ChannelRun(channel);
		run.settle(result);
		return run;
	}
	/** 卡片/背板元素惰性取（首帧前 Svelte 已冲刷；取不到=null，退场窗口删除后不写）。 */
	liftElement(selector) {
		let cached = null;
		return () => {
			cached ??= this.host.root()?.querySelector(selector) ?? null;
			return cached;
		};
	}
	clearRemovalWindow() {
		if (this.removalWindow === void 0) return;
		clearTimeout(this.removalWindow.timer);
		this.removalWindow = void 0;
	}
	holdRemoval(ids, duration) {
		this.clearRemovalWindow();
		const timer = setTimeout(() => {
			if (this.removalWindow?.timer === timer) this.removalWindow = void 0;
		}, duration + 50);
		this.removalWindow = {
			ids: new Set(ids),
			duration,
			timer
		};
	}
};
/** 抬升帧写入（DOM）：卡片 transform/opacity + 背板 opacity；null=元素未挂载。 */
function applyLiftFrame(card, backdrop, start, progress) {
	if (card !== null) {
		card.style.transformOrigin = start.origin;
		card.style.transform = liftTransformOf(start, progress);
		card.style.opacity = String(liftOpacityOf(start, progress));
	}
	if (backdrop !== null) backdrop.style.opacity = String(Math.min(1, Math.max(0, progress)));
}
/** 终态/中断撤净 inline 覆写（宿主 focus/dim CSS 不被压过——边覆写同款纪律）。 */
function clearLiftFrame(card, backdrop) {
	if (card !== null) {
		card.style.transform = "";
		card.style.transformOrigin = "";
		card.style.opacity = "";
	}
	if (backdrop !== null) backdrop.style.opacity = "";
}
/** 工厂（CanvasView 挂载面）：host 的 props getter 在每次 run 起点读取。 */
function createAnimationDriver(host) {
	return new AnimationDriverImpl(host);
}
/** 节点过渡参数读取（CanvasNodes 用）：从 controller 驱动缝惰性取——无驱动层/
* 非本驱动实现 → 零参数（DOM 与无动画时逐字相同）。 */
function nodeTransitionParamsOf(controller, nodeId) {
	return controller.animationDriver?.nodeTransitionParams?.(nodeId) ?? outOnly(0);
}
//#endregion
//#region src/svelte/NodeContent.svelte
var root$21 = $.from_html(`<div data-fl-node-content=""><!></div>`);
var $$css$22 = {
	hash: "svelte-116evo2",
	code: ".fl-node-content-body.svelte-116evo2 {position:relative;display:flex;flex:1;min-height:0;overflow:hidden;border-radius:0 0 5px 5px;}\n  /* 低配档宿主内容槽（票 17）：无标题条，内容盒铺满节点全盒——四角同根部圆角\n   * （存量中/全量档仍只圆下缘）。 */.fl-node-content-body.fl-node-content-fill.svelte-116evo2 {border-radius:5px;}.fl-node-content-body.svelte-116evo2 > * {flex:1 1 auto;min-width:0;min-height:0;}"
};
function NodeContent($$anchor, $$props) {
	$.push($$props, true);
	$.append_styles($$anchor, $$css$22);
	/** 内容区（票 04，自 CanvasNodes 抽出守 400 行红线）：content 档节点标题条以下
	* 整块交宿主内容组件（nodeComponents[typeId]）填满——未注册=空内容区，不回退
	* 三段式（内核几何/锚点已按 content 算，回退自相矛盾）。包裹默认不吞 pointer
	* （画布拖动/框选照常）；需要交互的内容用 satelliteIsolation 自断，图片自设
	* draggable=false。1px 边框含在节点盒内——组件根经直接子代选择器拉伸填满。
	* 票 20：`lod`（'full'|'mid'）原样透传——低配档整块不挂。票 17：词表声明
	* lowTier:'content' 的内容型在低配档仍挂宿主内容组件并传 `lod:'low'`（廉价
	* 缩略图归宿主）——低配档无标题条，组件收节点全盒尺寸（非标题条以下内容区）。 */
	let readOnly = $.prop($$props, "readOnly", 3, false), lod = $.prop($$props, "lod", 3, "full");
	var div = root$21();
	let classes;
	var node_1 = $.child(div);
	var consequent = ($$anchor) => {
		const Content = $.derived(() => $$props.component);
		var fragment = $.comment();
		var node_2 = $.first_child(fragment);
		$.component(node_2, () => $.get(Content), ($$anchor, Content_1) => {
			Content_1($$anchor, {
				get id() {
					return $$props.node.id;
				},
				get typeId() {
					return $$props.node.typeId;
				},
				get data() {
					return $$props.node.data;
				},
				get selected() {
					return $$props.selected;
				},
				get width() {
					return $$props.width;
				},
				get height() {
					return $$props.height;
				},
				get readOnly() {
					return readOnly();
				},
				get lod() {
					return lod();
				}
			});
		});
		$.append($$anchor, fragment);
	};
	$.if(node_1, ($$render) => {
		if ($$props.component !== void 0) $$render(consequent);
	});
	$.reset(div);
	$.template_effect(() => classes = $.set_class(div, 1, "fl-node-content-body svelte-116evo2", null, classes, { "fl-node-content-fill": lod() === "low" }));
	$.append($$anchor, div);
	$.pop();
}
//#endregion
//#region src/svelte/satellite.ts
/** 卫星件事件隔离的公共面（票 15 统裁——票 12 记档「第三份阈值已到，票 15 加
* 卫星件时统裁提取」）：swallow 自吞函数+隔离属性展开面。票 02 立策「卫星件自
* 包含」经此退守为「卫星件自带隔离属性」（一行 `{...satelliteIsolation}` 展开）
* ——隔离双机制（属性式吞冒泡+data-fl-satellite 根标记）契约面不变，契约原文
* 仍住 NodeSearchBox 的 module 注释。Minimap 等自有 pointer 处理器的卫星件在
* 展开后显式覆写（Svelte 属性后写优先）。 */
function swallow(e) {
	e.stopPropagation();
}
/** 隔离属性展开面：票 02 契约的完整事件面七件（pointer 三件+wheel+dblclick+key
* 两件）全部自吞——阻断冒泡到画布根（画布交互机对卫星件内容保持惰性）。 */
var satelliteIsolation = {
	onpointerdown: swallow,
	onpointermove: swallow,
	onpointerup: swallow,
	onwheel: swallow,
	ondblclick: swallow,
	onkeydown: swallow,
	onkeyup: swallow
};
/** 事件起自隔离标记树（画布侧通用让位判定——wheel/contextmenu 等画布根处理器
* 共用；票 21 起标记分名）：卫星件（data-fl-satellite）或节点内控件
* （data-fl-widget——嵌 fl-world 变换层跟节点走，机制复用标记不混用）。
* 票 31 起自 CanvasView 抽入本模块（右键菜单接线共用同判）。 */
function isIsolatedEventTarget(target) {
	if (!(target instanceof Element)) return false;
	return target.closest("[data-fl-satellite],[data-fl-widget]") !== null;
}
//#endregion
//#region src/svelte/NodeHeader.svelte
var root$20 = $.from_html(`<button><svg viewBox="0 0 10 10" width="10" height="10" aria-hidden="true" class="svelte-175hdyo"><path d="M2 3.5 L5 6.5 L8 3.5" fill="none" stroke="currentColor" stroke-width="1.5"></path></svg></button>`);
var root_1$14 = $.from_html(`<div class="fl-node-header svelte-175hdyo" data-fl-node-header=""><!> <span class="fl-node-title svelte-175hdyo"> </span> <span class="fl-node-badge svelte-175hdyo" data-fl-node-badge="" aria-hidden="true"></span></div>`);
var $$css$21 = {
	hash: "svelte-175hdyo",
	code: "\n  /* 标题条与折叠钮样式（票 26/22 原规则随件迁入；节点根作用域经 :global 祖先\n   * 选择器衔接——DOM 类名不变）。盒契约：kernel 高=标题条 24+端口行 20×行数+\n   * Σ行高+块尾 8，CSS 不得增减。 */.fl-node-header.svelte-175hdyo {display:flex;align-items:center;gap:4px;padding:0 10px;flex:none;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--fl-node-header-fg, #334155);font-weight:600;\n    /* 状态徽章位的 absolute 锚（票 33 结构位） */position:relative;\n    /* 类别色标题带（票 22 原型三版对比裁定=tint 档；owner 过目返工：比例 token 化\n     * 浅 40%/深 30%——深色下降浊去「土」）：词表 def.color 经 --fl-node-cat 注入，\n     * 与节点底色 color-mix 混成自适应染色带（浅深两套通吃、任意宿主色下标题字\n     * 可读）；未声明=transparent 无染色（中性，ComfyUI 全中性先例）。边框不吃\n     * 类别色（照 ComfyUI）。原型对比页 playground/theme.html。\n     * 信任面：color 不拼 token 名（无 typeId 的形状守卫必要）——坏值=color-mix\n     * 无效→background 回退初始透明，不炸不漏色（宿主数据不设信姿态）。 */background:color-mix(\n      in srgb,\n      var(--fl-node-cat, transparent) var(--fl-node-cat-mix, 40%),\n      transparent\n    );}\n  /* 折叠开关（票 26）：标题条内 16px 命中区、图标随标题字色（currentColor——\n   * 零裸色值红线）；折叠态箭头右指（展开下指）——纯装饰旋转变换，几何不变 */.fl-node-collapse.svelte-175hdyo {display:flex;align-items:center;justify-content:center;flex:none;width:16px;height:16px;padding:0;border:none;background:transparent;color:inherit;cursor:pointer;}.fl-node-collapse.svelte-175hdyo svg:where(.svelte-175hdyo) {transform:rotate(0deg);}.fl-node.fl-node-collapsed .fl-node-collapse.svelte-175hdyo svg:where(.svelte-175hdyo) {transform:rotate(-90deg);}\n  /* 标题字面（票 26 独立成 span——标题条复合体 chevron+标题后文本锚点单一）：\n   * flex 子项溢出省略需要 min-width:0 收缩 */.fl-node-title.svelte-175hdyo {min-width:0;overflow:hidden;text-overflow:ellipsis;}\n  /* 节点状态结构位（票 28 裁定、票 33 入库）：结构 CSS 入库、视觉面零预置（色/动效\n   * 全宿主 CSS——宿主不写即不可见）；几何不变——徽章=纯结构钩（空 span 零内容\n   * 约定，宿主 CSS ::after 或直填——absolute 锚需标题条 position:relative）。 */.fl-node-badge.svelte-175hdyo {position:absolute;right:8px;top:50%;translate:0 -50%;width:10px;height:10px;border-radius:50%;pointer-events:none;}"
};
function NodeHeader($$anchor, $$props) {
	$.append_styles($$anchor, $$css$21);
	/** 节点标题条内部件（票 14 自 CanvasNodes 抽出守 400 行红线）：标题条=折叠
	* chevron（三段形且非只读才供件——折叠写图，只读姿态下不渲染）+显示名+状态
	* 徽章位。事件隔离沿用 canvas 侧统裁（panYield=平移态让位，否则七件自吞——
	* satelliteIsolation 机制复用）。DOM 形与票 26/33 基线逐字一致（类/标记/高度
	* 不变，chevon 仅由 showCollapse 控制在场）。 */
	let panYield = $.prop($$props, "panYield", 3, false);
	/** 三段形且非只读（折叠写图——只读下不供件）。 */
	/** 折叠钮两态 aria-label（labels 覆写贯入）。 */
	/** 平移态让位（不吞——转发画布起平移）。 */
	/** 隔离展开面：平移态让位（不吞），常态全吞。 */
	const isolation = $.derived(() => panYield() ? {} : satelliteIsolation);
	var div = root_1$14();
	let styles;
	var node = $.child(div);
	var consequent = ($$anchor) => {
		var button = root$20();
		$.attribute_effect(button, () => ({
			type: "button",
			class: "fl-node-collapse",
			"data-fl-collapse": $$props.nodeId,
			"aria-label": $$props.collapsed ? $$props.expandLabel : $$props.collapseLabel,
			"aria-expanded": !$$props.collapsed,
			...$.get(isolation),
			onclick: $$props.onToggle
		}), void 0, void 0, void 0, "svelte-175hdyo");
		$.append($$anchor, button);
	};
	$.if(node, ($$render) => {
		if ($$props.showCollapse) $$render(consequent);
	});
	var span = $.sibling(node, 2);
	var text = $.only_child(span, true);
	$.next(2);
	$.reset(div);
	$.template_effect(() => {
		styles = $.set_style(div, "", styles, { height: `${NODE_HEADER_HEIGHT ?? ""}px` });
		$.set_text(text, $$props.title);
	});
	$.append($$anchor, div);
}
//#endregion
//#region src/svelte/NodePortRows.svelte
var root$19 = $.from_html(`<span class="fl-port-label svelte-ryzpnh"> </span>`);
var root_1$13 = $.from_html(`<span class="fl-port-label fl-port-label-out svelte-ryzpnh"> </span>`);
var root_2$7 = $.from_html(`<div class="fl-node-port-row svelte-ryzpnh"><!> <!></div>`);
var root_3$5 = $.from_html(`<div class="fl-node-ports svelte-ryzpnh"></div>`);
var $$css$20 = {
	hash: "svelte-ryzpnh",
	code: ".fl-node-ports.svelte-ryzpnh {display:flex;flex-direction:column;flex:none;}.fl-node-port-row.svelte-ryzpnh {display:flex;align-items:center;justify-content:space-between;gap:8px;padding:0 8px;flex:none;min-width:0;}.fl-port-label.svelte-ryzpnh {max-width:50%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--fl-fg-muted, #64748b);font-size:12px;}.fl-port-label-out.svelte-ryzpnh {text-align:right;}"
};
function NodePortRows($$anchor, $$props) {
	$.append_styles($$anchor, $$css$20);
	var div = root_3$5();
	$.each(div, 21, () => $$props.rows, $.index, ($$anchor, row) => {
		var div_1 = root_2$7();
		let styles;
		var node = $.child(div_1);
		var consequent = ($$anchor) => {
			var span = root$19();
			var text = $.only_child(span, true);
			$.template_effect(() => {
				$.set_attribute(span, "data-fl-port-label", `in:${$.get(row).input.portId ?? ""}`);
				$.set_text(text, $.get(row).input.label);
			});
			$.append($$anchor, span);
		};
		$.if(node, ($$render) => {
			if ($.get(row).input !== void 0) $$render(consequent);
		});
		var node_1 = $.sibling(node, 2);
		var consequent_1 = ($$anchor) => {
			var span_1 = root_1$13();
			var text_1 = $.only_child(span_1, true);
			$.template_effect(() => {
				$.set_attribute(span_1, "data-fl-port-label", `out:${$.get(row).output.portId ?? ""}`);
				$.set_text(text_1, $.get(row).output.label);
			});
			$.append($$anchor, span_1);
		};
		$.if(node_1, ($$render) => {
			if ($.get(row).output !== void 0) $$render(consequent_1);
		});
		$.reset(div_1);
		$.template_effect(() => styles = $.set_style(div_1, "", styles, { height: `${PORT_ROW_HEIGHT ?? ""}px` }));
		$.append($$anchor, div_1);
	});
	$.reset(div);
	$.append($$anchor, div);
}
//#endregion
//#region src/svelte/WidgetControl.svelte
var root$18 = $.from_html(`<input class="fl-widget-input svelte-p6enxa" type="text"/>`);
var root_1$12 = $.from_html(`<input class="fl-widget-input svelte-p6enxa" type="number"/>`);
var root_2$6 = $.from_html(`<input class="fl-widget-check svelte-p6enxa" type="checkbox"/>`);
var root_3$4 = $.from_html(`<option> </option>`);
var root_4$2 = $.from_html(`<select class="fl-widget-input svelte-p6enxa"></select>`);
var root_5$2 = $.from_html(`<textarea class="fl-widget-input fl-widget-textarea svelte-p6enxa"></textarea>`);
var root_6$1 = $.from_html(`<code class="fl-widget-json svelte-p6enxa" data-fl-widget-json=""> </code>`);
var $$css$19 = {
	hash: "svelte-p6enxa",
	code: "\n  /* 控件自持样式（两消费方共用面）：填满包裹格；user-select 覆写——宿主节点/面板\n   * 画布域 user-select:none 会杀输入框内文本选择（票 21 供件面）。token 全部\n   * 「宿主可定制+缺省」形态（复用 --fl-panel-* 系，票 07 面板视觉延续）。 */.fl-widget-input.svelte-p6enxa {box-sizing:border-box;width:100%;height:100%;min-width:0;padding:var(--fl-panel-space-xs, 2px) var(--fl-panel-space-sm, 5px);border:1px solid var(--fl-panel-border, #e2e8f0);border-radius:var(--fl-panel-radius, 4px);font:inherit;color:inherit;background:var(--fl-panel-bg, #ffffff);user-select:text;}.fl-widget-input.svelte-p6enxa:focus {outline:2px solid color-mix(in srgb, var(--fl-selection, #2563eb) 45%, transparent);outline-offset:-1px;}.fl-widget-check.svelte-p6enxa {accent-color:var(--fl-selection, #2563eb);margin:0;}\n  /* textarea：节点体内由行高定高（kernel 3 行=72px）；面板侧无定高容器——\n   * min-height 给出 3 行固有高（票 07 面板多行形态延续）。resize 走令牌：\n   * 面板侧允许竖向拖调（票 07 原行为），节点体内禁调（盒契约——DOM 盒=kernel 矩形）。 */.fl-widget-textarea.svelte-p6enxa {resize:var(--fl-widget-resize, none);min-height:58px;}.fl-widget-json.svelte-p6enxa {overflow-wrap:anywhere;font-family:ui-monospace, monospace;font-size:var(--fl-panel-font-size-muted, 11px);color:var(--fl-fg-muted, #94a3b8);user-select:text;}"
};
function WidgetControl($$anchor, $$props) {
	$.push($$props, true);
	$.append_styles($$anchor, $$css$19);
	/** WidgetControl=widget 控件分发链内部件（票 21 自 PropertiesPanel 抽出——属性面板
	* 与节点体两消费方同源单实现，票 07 契约零改）：注册位指名覆盖（kind→组件）>
	* 内建通用五型（text/number/boolean/enum/textarea）>未注册 kind 只读 JSON 回退
	* （不炸不写）。提交=onCommit 单口——控件「值已定」的 change 一次提交（文本/数字
	* 失焦或 Enter、布尔/枚举即点即提交、长文本失焦提交——Enter 是插行不是提交），
	* 调用方接 controller.setNodeData（恰一张快照可撤销）；控件本地键入态不进 undo。
	* 事件隔离归调用方包裹层（面板=satelliteIsolation、节点体=widget 行隔离+标记
	* 分名 data-fl-widget——机制复用票内裁定）。票 14 增只读姿态：内建五型 disabled
	* （值可见、盒高不变）+onCommit 兜底 no-op；自定义组件收加性 readOnly prop。 */
	let components = $.prop($$props, "components", 19, () => ({})), readOnly = $.prop($$props, "readOnly", 3, false);
	/** 当前值（节点 data 键现值）。 */
	/** 词表 widget 描述（型/约束/值域）。 */
	/** 提交单口（值已定的 change 一次调用）。 */
	/** 自定义 widget 注册位（kind→组件）——覆盖内建通用件（PropertiesPanel 同形）。 */
	/** 只读姿态（票 14）：内建五型 disabled（值可见、盒高不变）；onCommit 兜底
	* no-op；自定义组件从 WidgetComponentProps 收 readOnly prop 自决只读脸。 */
	const label = $.derived(() => $$props.def.label ?? $$props.def.name);
	const Custom = $.derived(() => components()[$$props.def.kind]);
	/** 提交兜底（只读下恒 no-op——disabled 原生拦之外的第二道；自定义组件同路）。 */
	function commit(v) {
		if (readOnly()) return;
		$$props.onCommit(v);
	}
	function commitText(e) {
		commit(e.currentTarget.value);
	}
	/** number 提交：空/非法不写不炸、控件回显现值（DOM 值已被改而 data 未动）。 */
	function commitNumber(e) {
		const parsed = parseWidgetNumber($$props.def, e.currentTarget.value);
		if (parsed === void 0) {
			e.currentTarget.value = widgetTextValue($$props.value);
			return;
		}
		commit(parsed);
	}
	function commitChecked(e) {
		commit(e.currentTarget.checked);
	}
	/** enum 提交面=描述 options 值域（宿主数据不设信）：现值离群时 select 空显不炸，
	* 变更值不在 options（含空选的空串）不写零快照。 */
	function commitSelected(e) {
		const next = e.currentTarget.value;
		if (!$$props.def.options?.includes(next)) return;
		commit(next);
	}
	var fragment = $.comment();
	var node = $.first_child(fragment);
	var consequent = ($$anchor) => {
		var fragment_1 = $.comment();
		var node_1 = $.first_child(fragment_1);
		$.component(node_1, () => $.get(Custom), ($$anchor, Custom_1) => {
			Custom_1($$anchor, {
				get value() {
					return $$props.value;
				},
				get def() {
					return $$props.def;
				},
				onCommit: commit,
				get readOnly() {
					return readOnly();
				}
			});
		});
		$.append($$anchor, fragment_1);
	};
	var consequent_1 = ($$anchor) => {
		var input = root$18();
		$.remove_input_defaults(input);
		$.template_effect(($0) => {
			$.set_attribute(input, "aria-label", $.get(label));
			$.set_value(input, $0);
			input.disabled = readOnly();
		}, [() => widgetTextValue($$props.value)]);
		$.delegated("change", input, commitText);
		$.append($$anchor, input);
	};
	var consequent_2 = ($$anchor) => {
		var input_1 = root_1$12();
		$.remove_input_defaults(input_1);
		$.template_effect(($0) => {
			$.set_attribute(input_1, "aria-label", $.get(label));
			$.set_value(input_1, $0);
			$.set_attribute(input_1, "min", $$props.def.min);
			$.set_attribute(input_1, "max", $$props.def.max);
			$.set_attribute(input_1, "step", $$props.def.step);
			input_1.disabled = readOnly();
		}, [() => widgetTextValue($$props.value)]);
		$.delegated("change", input_1, commitNumber);
		$.append($$anchor, input_1);
	};
	var consequent_3 = ($$anchor) => {
		var input_2 = root_2$6();
		$.remove_input_defaults(input_2);
		$.template_effect(() => {
			$.set_attribute(input_2, "aria-label", $.get(label));
			$.set_checked(input_2, $$props.value === true);
			input_2.disabled = readOnly();
		});
		$.delegated("change", input_2, commitChecked);
		$.append($$anchor, input_2);
	};
	var consequent_4 = ($$anchor) => {
		var select = root_4$2();
		$.each(select, 20, () => $$props.def.options ?? [], (opt) => opt, ($$anchor, opt) => {
			var option = root_3$4();
			var text = $.only_child(option, true);
			var option_value = {};
			$.template_effect(() => {
				$.set_text(text, opt);
				if (option_value !== (option_value = opt)) option.value = (option.__value = option_value) ?? "";
			});
			$.append($$anchor, option);
		});
		$.reset(select);
		var select_value;
		$.init_select(select);
		$.template_effect(($0) => {
			$.set_attribute(select, "aria-label", $.get(label));
			select.disabled = readOnly();
			if (select_value !== (select_value = $0)) select.value = (select.__value = select_value) ?? "", $.select_option(select, select_value);
		}, [() => widgetTextValue($$props.value)]);
		$.delegated("change", select, commitSelected);
		$.append($$anchor, select);
	};
	var consequent_5 = ($$anchor) => {
		var textarea = root_5$2();
		$.remove_textarea_child(textarea);
		$.template_effect(($0) => {
			$.set_attribute(textarea, "aria-label", $.get(label));
			$.set_value(textarea, $0);
			textarea.disabled = readOnly();
		}, [() => widgetTextValue($$props.value)]);
		$.delegated("change", textarea, commitText);
		$.append($$anchor, textarea);
	};
	var alternate = ($$anchor) => {
		var code = root_6$1();
		var text_1 = $.only_child(code, true);
		$.template_effect(($0) => $.set_text(text_1, $0), [() => JSON.stringify($$props.value ?? null)]);
		$.append($$anchor, code);
	};
	$.if(node, ($$render) => {
		if ($.get(Custom)) $$render(consequent);
		else if ($$props.def.kind === "text") $$render(consequent_1, 1);
		else if ($$props.def.kind === "number") $$render(consequent_2, 2);
		else if ($$props.def.kind === "boolean") $$render(consequent_3, 3);
		else if ($$props.def.kind === "enum") $$render(consequent_4, 4);
		else if ($$props.def.kind === "textarea") $$render(consequent_5, 5);
		else $$render(alternate, -1);
	});
	$.append($$anchor, fragment);
	$.pop();
}
$.delegate(["change"]);
//#endregion
//#region src/svelte/NodeWidgetRows.svelte
var root$17 = $.from_html(`<div><span class="fl-node-widget-label svelte-hwrvzg"> </span> <span class="fl-node-widget-field svelte-hwrvzg"><!></span></div>`);
var root_1$11 = $.from_html(`<div class="fl-node-widgets svelte-hwrvzg"></div>`);
var $$css$18 = {
	hash: "svelte-hwrvzg",
	code: ".fl-node-widgets.svelte-hwrvzg {display:flex;flex-direction:column;flex:1;min-height:0;}.fl-node-widget.svelte-hwrvzg {display:flex;align-items:center;gap:6px;padding:0 10px;flex:none;}.fl-node-widget-label.svelte-hwrvzg {flex:none;max-width:45%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--fl-fg-muted, #64748b);font-size:12px;}.fl-node-widget-field.svelte-hwrvzg {flex:1;min-width:0;height:100%;display:flex;align-items:center;justify-content:flex-end;}"
};
function NodeWidgetRows($$anchor, $$props) {
	$.push($$props, true);
	$.append_styles($$anchor, $$css$18);
	/** widget 行块内部件（票 21；票 20 自 CanvasNodes 抽出守 400 行红线）：隔离
	* 包裹层（satelliteIsolation 机制复用 + data-fl-widget 标记分名；平移态让位
	* 不吞——画布起平移）+ 内建/自定义控件。只在全量档渲染（19 §3）。 */
	let components = $.prop($$props, "components", 19, () => ({})), readOnly = $.prop($$props, "readOnly", 3, false), panYield = $.prop($$props, "panYield", 3, false);
	/** 节点 data 袋（控件值读取面；提交走 onChange 命令式回写）。 */
	/** 自定义 widget 注册位（kind→组件）。 */
	/** 只读姿态（票 14）：控件 disabled、值可见。 */
	/** 平移态让位（票 21 R1）：true=不吞 pointer（画布起平移）。 */
	/** 隔离展开面：平移态让位（不吞），常态全吞。 */
	const isolation = $.derived(() => panYield() ? {} : satelliteIsolation);
	var div = root_1$11();
	let styles;
	$.each(div, 21, () => $$props.widgets, (w) => w.name, ($$anchor, w) => {
		var div_1 = root$17();
		$.attribute_effect(div_1, ($0) => ({
			class: "fl-node-widget",
			"data-fl-widget": $.get(w).name,
			...$.get(isolation),
			[$.STYLE]: { height: $0 }
		}), [() => `${widgetRowHeight($.get(w)) ?? ""}px`], void 0, void 0, "svelte-hwrvzg");
		var span = $.child(div_1);
		var text = $.only_child(span, true);
		var span_1 = $.sibling(span, 2);
		WidgetControl($.child(span_1), {
			get value() {
				return $$props.data[$.get(w).name];
			},
			get def() {
				return $.get(w);
			},
			get components() {
				return components();
			},
			onCommit: (value) => $$props.onChange($.get(w).name, value),
			get readOnly() {
				return readOnly();
			}
		});
		$.reset(span_1);
		$.reset(div_1);
		$.template_effect(() => $.set_text(text, $.get(w).label ?? $.get(w).name));
		$.append($$anchor, div_1);
	});
	$.reset(div);
	$.template_effect(() => styles = $.set_style(div, "", styles, { "padding-bottom": `${WIDGET_BLOCK_TAIL ?? ""}px` }));
	$.append($$anchor, div);
	$.pop();
}
//#endregion
//#region src/svelte/CanvasNodes.svelte
var root$16 = $.from_html(`<div class="fl-node-progress svelte-a4vsv2" data-fl-node-progress="" aria-hidden="true"><div class="fl-node-progress-fill svelte-a4vsv2" data-fl-node-progress-fill=""></div></div>`);
var root_1$10 = $.from_html(`<!> <!> <!> <!> <!>`, 1);
var root_2$5 = $.from_html(`<div role="group"><!></div>`);
var $$css$17 = {
	hash: "svelte-a4vsv2",
	code: ".fl-node.svelte-a4vsv2 {position:absolute;display:flex;flex-direction:column;align-items:stretch;justify-content:flex-start;padding:0;border:1px solid var(--fl-node-border, #cbd5e1);border-radius:var(--fl-node-radius, 6px);background:var(--fl-node-bg, #ffffff);color:var(--fl-node-fg, #334155);font:var(--fl-node-font-size, 13px)/1.4 system-ui, sans-serif;box-shadow:var(--fl-node-shadow, 0 1px 2px rgb(15 23 42 / 8%));user-select:none;box-sizing:border-box;}.fl-node.fl-selected.svelte-a4vsv2 {border-color:var(--fl-selection, #2563eb);box-shadow:0 0 0 2px color-mix(in srgb, var(--fl-selection, #2563eb) 25%, transparent);}\n  /* 低配档（票 20，19 §3）：库侧**唯一**视觉动作=去阴影（3000 个模糊阴影是绘制\n   * 成本）；其余视觉全归宿主 CSS（[data-fl-lod='low']+--fl-node-cat）。选中态\n   * 在 selectionFull:false 时仍可落低配根——本规则在选中规则之后压掉阴影，只留\n   * 描边（选中视觉）。 */.fl-node.fl-node-lod-low.svelte-a4vsv2 {box-shadow:none;}\n  /* 子图占位（票 10）：虚线边+浅底与普通节点可辨；边界代理同风格弱化。\n   * 保留型不供件（合成 def 无 widgets）——恒标题条形。 */.fl-node[data-fl-type='fl:subgraph'].svelte-a4vsv2,\n  .fl-node[data-fl-type='fl:subgraph-input'].svelte-a4vsv2,\n  .fl-node[data-fl-type='fl:subgraph-output'].svelte-a4vsv2 {border-style:dashed;background:var(--fl-subgraph-bg, rgb(37 99 235 / 4%));color:var(--fl-subgraph-fg, #475569);}\n  /* 三段形标记（票 21）：fl-node-rich=有 widgets 的语义位（测试/查询消费；排版\n   * 统一形化后无独立规则）——盒契约：kernel 高=标题条 24+端口行 20×行数+Σ行高+\n   * 块尾 8，CSS 不得增减（标题条/折叠钮/徽章样式随 NodeHeader 迁入，行块样式\n   * 随 NodePortRows/NodeWidgetRows 迁入）。 */\n  /* 进度条结构位（票 28 裁定、票 33 入库；徽章位样式随 NodeHeader 迁入）：\n   * fill 消费约定变量键 progress（width 吃 --fl-state-progress——键在场才渲染位，\n   * CanvasNodes 模板）；几何不变——既有盒内 overlay 零高度，kernel nodeSize\n   * 不知情（盒契约）。 */.fl-node-progress.svelte-a4vsv2 {position:absolute;left:0;right:0;bottom:0;height:4px;overflow:hidden;border-radius:0 0 5px 5px;pointer-events:none;}.fl-node-progress-fill.svelte-a4vsv2 {height:100%;width:var(--fl-state-progress, 0);}"
};
function CanvasNodes($$anchor, $$props) {
	$.push($$props, true);
	$.append_styles($$anchor, $$css$17);
	/** CanvasNodes=节点渲染内部件（票 21 自 CanvasView 抽出守 400 行红线——CanvasLinks
	* 先例；不出 barrel）。票 22 chrome 统一形：全部节点=标题条+端口标签行+widget 行
	* 三段可选叠加（退化居中单行形收编——观感统一归本票；零端口零控件=仅标题条）。
	* 盒契约（票 18 延续）：DOM 盒=kernel 派生矩形——标题条高/端口行高/widget 行高/
	* 块尾 padding 四常量自 kernel 内联进 style，CSS 不另立第二数值源。类别色=词表
	* def.color 透传注入 --fl-node-cat（kernel 只搬运），标题带 CSS 侧 color-mix 混
	* 节点底色（浅深两套自适应——原型三版对比裁定，见票 22）；未声明=var 缺省透明
	* （中性）。widget 行=事件隔离包裹层（satelliteIsolation 机制复用+标记分名
	* data-fl-widget——控件嵌 fl-world 变换层非卫星浮面板，票 21 裁定）：点控件不改
	* 选区不起拖、控件内键入不触发画布命令键（断冒泡即隔离——监听在画布根）、
	* textarea 滚轮不缩放画布；平移态（空格按住/平移手势中）隔离让位——pointer
	* 事件转发画布起平移（R1 直接输入：平移手势压过控件命中）。
	* 票 26 折叠两态：三段形（有 widgets）节点标题条供 chevron 开关——命令路
	* controller.toggleNodeCollapsed（恰一张快照）；折叠态=标题条形（端口行/widget
	* 块不渲染——DOM 盒=kernel 折叠矩形 32，禁 display:none 藏行），端口点由
	* CanvasLinks 沿折叠高均分锚定（kernel portPositions 单源）。退化形（无
	* widgets）默认不供开关（票内裁定：价值低）；chevron 事件自吞（同 widget 行
	* 机制——不与拖动/标题双击改名冲突，平移态让位同款）。
	* 票 33 增节点状态呈现：nodeStates props 直达（零 kernel 缝零 node.data 写零
	* undo/semanticHash 污染）——双轨透传落节点根（nodeStateTransport action，键
	* 形状守卫）+结构位两件（徽章恒渲染纯结构钩/进度条 vars.progress 键在场才渲
	* 染）——几何不变：两位皆既有盒内 overlay 零高度，nodeSize 不知情。票 50 增
	* aria 面：节点根 role="group"+aria-label=displayNodeTitle 单源+DOM id
	* （aria-activedescendant 引用面）；折叠钮两态文案经 labels 覆写贯入。票 13 增
	* 聚焦/调暗属性钩：focus prop 逐元素自查落节点根 data-fl-focus/data-fl-dim（纯
	* 呈现零内建视觉）。票 04 增富内容档：词表 chrome:'content' 型恒渲染标题条（节点
	* 身份优先——用户裁定），标题条以下内容区交 nodeComponents[typeId] 组件填满；无
	* 端口行/widget 行/折叠钮；未注册组件=空内容区（不回退三段式——内核几何/锚点已
	* 按 content 算）。默认档 DOM 零变化（无 data-fl-chrome 钩）。票 14 增只读姿态：
	* readOnly prop 下折叠 chevron 不渲染（标题条抽 NodeHeader 内件）；供件原样收
	* readOnly（widget 五型 disabled、内容组件加性 prop），DOM/盒契约其余零变化。票 20
	* 增缩放档（19 §3）：实际档位=基准档∪逐节点回全量集；低配根零子树（只去阴影，
	* 视觉全宿主 CSS）、中间档=标题条+内容、全量档逐字如旧；行块抽 NodePortRows/
	* NodeWidgetRows 守 400 行红线。票 17 增低配档宿主内容槽：词表 lowTier:'content'
	* 的内容型低配档仍挂 NodeContent 并传 lod:'low'（无标题条，缩略图铺满全盒）；缺省
	* 'block'/default 型低配档仍零子树（1.34.0 逐字）——纯渲染旁挂。 */
	let panYield = $.prop($$props, "panYield", 3, false), widgetComponents = $.prop($$props, "widgetComponents", 19, () => ({})), nodeComponents = $.prop($$props, "nodeComponents", 19, () => ({})), idPrefix = $.prop($$props, "idPrefix", 3, "fl-node"), collapseLabel = $.prop($$props, "collapseLabel", 3, "折叠节点"), expandLabel = $.prop($$props, "expandLabel", 3, "放开节点"), readOnly = $.prop($$props, "readOnly", 3, false);
	/** 实际挂载的节点（票 15 剔除面——`{#each}` 迭代它；缺省/全量=graph.nodes）。
	* graph 仍供 registry 源与 subgraphs（派生尺寸/端口/子图合成）。 */
	/** 平移态让位（票 21 R1 直接输入）：true=widget 行不吞 pointer 事件（画布起平移）。 */
	/** 自定义 widget 注册位（kind→组件）——覆盖内建通用件（PropertiesPanel 同形）。 */
	/** 富内容节点组件注册位（typeId→组件，票 04）：content 档内容区填满组件；
	* 未注册=空内容区（不回退三段式）。 */
	/** 节点状态袋（票 33）：nodeId→NodeState 双轨透传落节点根；活图更新=替换袋对象。 */
	/** 节点 DOM id 前缀（票 50）：`${idPrefix}-${node.id}`——aria-activedescendant 引用面。 */
	/** 折叠钮两态 aria-label（票 50 labels 覆写贯入；缺省=票 26 既有中文文案）。 */
	/** 聚焦/调暗集（票 13）：逐元素自查落属性；缺省=关闭（无标记）。 */
	/** 只读姿态（票 14）：折叠 chevron 不渲染；供件原样收 readOnly prop。 */
	/** 缩放档（票 20，19 §3）：缺省=关（全量档、无 data-fl-lod）；开档后逐节点
	* 基准档 + 覆盖集决定实际档。 */
	/** 节点过渡参数（票 12）：驱动在过渡开始那刻给出窗口/退场时长；无驱动层=零参数
	* （DOM 同步、与无动画时逐字相同）。 */
	function transitionParams(nodeId) {
		return nodeTransitionParamsOf($$props.controller, nodeId);
	}
	/** 派生尺寸查询源（registry+记录集——与端口合成同源）。 */
	const source = $.derived(() => ({
		registry: $$props.controller.registry,
		subgraphs: $$props.graph.subgraphs
	}));
	/** 实际挂载名单（票 10）：剔除面名单再摘折叠组成员——折叠组只留卡片（成员节点
	* 不挂载），图/选区/序列化不动；展开即按剔除/缩放档原样恢复。 */
	const mounted = $.derived(() => withoutCollapsedMembers($$props.nodes, $$props.graph.groups));
	/** 节点实际档位（票 20，19 §4）：回全量集内的节点恒 full，其余跟随基准档；
	* LOD 关档恒 full（零覆盖计算）。 */
	function nodeTier(node) {
		if ($$props.lod?.enabled !== true) return "full";
		return $$props.lod.fullIds.has(node.id) ? "full" : $$props.lod.baseTier;
	}
	/** 节点显示名单源（票 15 kernel displayNodeTitle）。 */
	function nodeLabel(node) {
		return displayNodeTitle($$props.controller.registry, $$props.graph.subgraphs, node);
	}
	/** 回写缝（票 21）：控件提交=setNodeData 恰一张快照（PropertiesPanel 同款零新
	* 裁定——命令式口径红线，不进内核输入契约）。 */
	function commitWidget(nodeId, name, value) {
		$$props.controller.setNodeData(nodeId, { [name]: value });
	}
	var fragment = $.comment();
	var node_1 = $.first_child(fragment);
	$.each(node_1, 17, () => $.get(mounted), (node) => node.id, ($$anchor, node) => {
		const size = $.derived(() => nodeSize($.get(source), $.get(node)));
		const chrome = $.derived(() => nodeChrome($.get(source), $.get(node)));
		const contentSize = $.derived(() => nodeContentSize($.get(source), $.get(node)));
		const Content = $.derived(() => $.get(chrome) === "content" ? nodeComponents()[$.get(node).typeId] : void 0);
		const widgets = $.derived(() => nodeWidgets($.get(source), $.get(node)));
		const portRows = $.derived(() => portRowPairs($.get(source), $.get(node)));
		const category = $.derived(() => nodeCategoryColor($.get(source), $.get(node)));
		const state = $.derived(() => $$props.nodeStates?.[$.get(node).id]);
		const tier = $.derived(() => nodeTier($.get(node)));
		const lowSlot = $.derived(() => nodeLowTier($.get(source), $.get(node)) === "content" && $.get(Content) !== void 0);
		const showRows = $.derived(() => $.get(tier) === "full" && $.get(chrome) === "default" && $.get(node).collapsed !== true);
		var div = root_2$5();
		let classes;
		let styles;
		var node_2 = $.child(div);
		var consequent_1 = ($$anchor) => {
			var fragment_1 = $.comment();
			var node_3 = $.first_child(fragment_1);
			var consequent = ($$anchor) => {
				{
					let $0 = $.derived(() => $$props.selected.has($.get(node).id));
					NodeContent($$anchor, {
						get node() {
							return $.get(node);
						},
						get component() {
							return $.get(Content);
						},
						get selected() {
							return $.get($0);
						},
						get width() {
							return $.get(size).width;
						},
						get height() {
							return $.get(size).height;
						},
						get readOnly() {
							return readOnly();
						},
						lod: "low"
					});
				}
			};
			$.if(node_3, ($$render) => {
				if ($.get(lowSlot)) $$render(consequent);
			});
			$.append($$anchor, fragment_1);
		};
		var alternate = ($$anchor) => {
			var fragment_3 = root_1$10();
			var node_4 = $.first_child(fragment_3);
			{
				let $0 = $.derived(() => nodeLabel($.get(node)));
				let $1 = $.derived(() => $.get(node).collapsed === true);
				let $2 = $.derived(() => $.get(tier) === "full" && $.get(chrome) === "default" && $.get(widgets).length > 0 && !readOnly());
				NodeHeader(node_4, {
					get nodeId() {
						return $.get(node).id;
					},
					get title() {
						return $.get($0);
					},
					get collapsed() {
						return $.get($1);
					},
					get showCollapse() {
						return $.get($2);
					},
					get collapseLabel() {
						return collapseLabel();
					},
					get expandLabel() {
						return expandLabel();
					},
					get panYield() {
						return panYield();
					},
					onToggle: () => $$props.controller.toggleNodeCollapsed($.get(node).id)
				});
			}
			var node_5 = $.sibling(node_4, 2);
			var consequent_2 = ($$anchor) => {
				NodePortRows($$anchor, { get rows() {
					return $.get(portRows);
				} });
			};
			$.if(node_5, ($$render) => {
				if ($.get(showRows) && $.get(portRows).length > 0) $$render(consequent_2);
			});
			var node_6 = $.sibling(node_5, 2);
			var consequent_3 = ($$anchor) => {
				NodeWidgetRows($$anchor, {
					get widgets() {
						return $.get(widgets);
					},
					get data() {
						return $.get(node).data;
					},
					get components() {
						return widgetComponents();
					},
					get readOnly() {
						return readOnly();
					},
					get panYield() {
						return panYield();
					},
					onChange: (name, value) => commitWidget($.get(node).id, name, value)
				});
			};
			$.if(node_6, ($$render) => {
				if ($.get(showRows) && $.get(widgets).length > 0) $$render(consequent_3);
			});
			var node_7 = $.sibling(node_6, 2);
			var consequent_4 = ($$anchor) => {
				{
					let $0 = $.derived(() => $$props.selected.has($.get(node).id));
					let $1 = $.derived(() => $.get(tier) === "mid" ? "mid" : "full");
					NodeContent($$anchor, {
						get node() {
							return $.get(node);
						},
						get component() {
							return $.get(Content);
						},
						get selected() {
							return $.get($0);
						},
						get width() {
							return $.get(contentSize).width;
						},
						get height() {
							return $.get(contentSize).height;
						},
						get readOnly() {
							return readOnly();
						},
						get lod() {
							return $.get($1);
						}
					});
				}
			};
			$.if(node_7, ($$render) => {
				if ($.get(chrome) === "content") $$render(consequent_4);
			});
			var node_8 = $.sibling(node_7, 2);
			var consequent_5 = ($$anchor) => {
				var div_1 = root$16();
				$.append($$anchor, div_1);
			};
			var d = $.derived(() => hasProgressVar($.get(state)));
			$.if(node_8, ($$render) => {
				if ($.get(d)) $$render(consequent_5);
			});
			$.append($$anchor, fragment_3);
		};
		$.if(node_2, ($$render) => {
			if ($.get(tier) === "low") $$render(consequent_1);
			else $$render(alternate, -1);
		});
		$.reset(div);
		$.action(div, ($$node, $$action_arg) => nodeStateTransport?.($$node, $$action_arg), () => $.get(state));
		$.template_effect(($0, $1, $2, $3) => {
			classes = $.set_class(div, 1, "fl-node svelte-a4vsv2", null, classes, {
				"fl-node-rich": $.get(chrome) === "default" && $.get(widgets).length > 0,
				"fl-node-collapsed": $.get(chrome) === "default" && $.get(node).collapsed === true,
				"fl-node-content": $.get(chrome) === "content",
				"fl-selected": $0,
				"fl-node-lod-low": $.get(tier) === "low"
			});
			$.set_attribute(div, "data-fl-node", $.get(node).id);
			$.set_attribute(div, "data-fl-type", $.get(node).typeId);
			$.set_attribute(div, "data-fl-chrome", $.get(chrome) === "content" ? "content" : void 0);
			$.set_attribute(div, "data-fl-lod", $$props.lod?.enabled === true ? $.get(tier) : void 0);
			$.set_attribute(div, "data-fl-focus", $1);
			$.set_attribute(div, "data-fl-dim", $2);
			$.set_attribute(div, "id", `${idPrefix()}-${$.get(node).id}`);
			$.set_attribute(div, "aria-label", $3);
			styles = $.set_style(div, "", styles, {
				left: `${$.get(node).x ?? ""}px`,
				top: `${$.get(node).y ?? ""}px`,
				width: `${$.get(size).width ?? ""}px`,
				height: `${$.get(size).height ?? ""}px`,
				"--fl-node-cat": $.get(category)
			});
		}, [
			() => $$props.selected.has($.get(node).id),
			() => focusMark($$props.focus?.nodes, $.get(node).id),
			() => focusMark($$props.focus?.dim?.nodes, $.get(node).id),
			() => nodeLabel($.get(node))
		]);
		$.transition(3, div, () => flNodeTransition, () => transitionParams($.get(node).id));
		$.append($$anchor, div);
	});
	$.append($$anchor, fragment);
	$.pop();
}
//#endregion
//#region src/svelte/CanvasOverlay.svelte
var root$15 = $.from_html(`<div class="fl-overlay svelte-xnj36b" data-fl-overlay=""><!></div>`);
var $$css$16 = {
	hash: "svelte-xnj36b",
	code: "\n  /* 世界坐标叠加面（票 19）：绝对定位满铺世界层，脱离文档流（不参与布局）；\n   * 坐标原点=世界原点（.fl-world 变换容器），宿主内容直接写图坐标。无 z-index：\n   * 绘制序由 DOM 插入点决定（节点之后、卫星件之前）。 */.fl-overlay.svelte-xnj36b {position:absolute;inset:0;}"
};
function CanvasOverlay($$anchor, $$props) {
	$.append_styles($$anchor, $$css$16);
	/** 世界坐标 overlay 槽（票 01 建缝；票 19 填宿主 Snippet，spec §4.14）：宿主标注/
	* 网格/HUD 在 `.fl-world` 变换层内排版——平移缩放经世界层单一 transform 随动，
	* 不伪造节点、不进图/undo/序列化。缺省 wrapper `pointer-events:none`（不抢画布
	* 手势）；`interactive=true` 切 `auto`，命中与内部手势全归宿主（装饰子件自行设
	* none，需要画布不接同一事件时自行 stopPropagation）。层序由父层插入点钉死：
	* 节点之后、卫星 UI 之前，不提供 z-index 配置。`overlay` 未传=零 DOM（无
	* wrapper 影响布局）。无 Svelte 上下文的宿主不能用 Snippet 槽，改用自定义
	* 节点/卫星件。 */
	let interactive = $.prop($$props, "interactive", 3, false);
	var fragment = $.comment();
	var node = $.first_child(fragment);
	var consequent = ($$anchor) => {
		var div = root$15();
		let styles;
		var node_1 = $.child(div);
		$.snippet(node_1, () => $$props.overlay);
		$.reset(div);
		$.template_effect(() => styles = $.set_style(div, "", styles, { "pointer-events": interactive() ? "auto" : "none" }));
		$.append($$anchor, div);
	};
	$.if(node, ($$render) => {
		if ($$props.overlay) $$render(consequent);
	});
	$.append($$anchor, fragment);
}
//#endregion
//#region src/svelte/input-normalize.ts
/** deltaMode=line 的近似行高（像素域换算，Firefox 触控板/滚轮常见）。 */
var LINE_HEIGHT_PX = 16;
/** 画布元素的本地矩形（未挂载/零布局环境回退零原点——jsdom 全零 rect 同型）。 */
function elementRect(el) {
	return el?.getBoundingClientRect() ?? {
		left: 0,
		top: 0
	};
}
function normalizeModifiers(e) {
	const mods = [];
	if (e.altKey) mods.push("alt");
	if (e.ctrlKey) mods.push("ctrl");
	if (e.metaKey) mods.push("meta");
	if (e.shiftKey) mods.push("shift");
	return mods;
}
function normalizePointer(e, rect) {
	const base = {
		x: e.clientX - rect.left,
		y: e.clientY - rect.top,
		modifiers: normalizeModifiers(e)
	};
	if (e.type === "pointerdown") return {
		type: "pointer-down",
		...base,
		button: e.button
	};
	if (e.type === "pointermove") return {
		type: "pointer-move",
		...base
	};
	if (e.type === "pointerup") return {
		type: "pointer-up",
		...base
	};
	throw new Error(`非指针事件类型：${e.type}`);
}
function normalizeWheel(e, rect) {
	const mode = e.deltaMode === 1 ? LINE_HEIGHT_PX : e.deltaMode === 2 ? Math.max(1, rect.height ?? 0) : 1;
	return {
		type: "wheel",
		x: e.clientX - rect.left,
		y: e.clientY - rect.top,
		deltaY: e.deltaY * mode,
		modifiers: normalizeModifiers(e)
	};
}
function normalizeKey(e, when) {
	return {
		type: when,
		key: e.key,
		modifiers: normalizeModifiers(e)
	};
}
/** contextmenu（票 31 契约 v2）：DOM 右键事件→归一化结构体（画布本地坐标）；
* preventDefault 压系统菜单归调用方（CanvasView 接线——吞路同压）。 */
function normalizeContextMenu(e, rect) {
	return {
		type: "contextmenu",
		x: e.clientX - rect.left,
		y: e.clientY - rect.top,
		modifiers: normalizeModifiers(e)
	};
}
/** 画布 wheel 守卫接线（票 01 起在 CanvasView、票 36 搬入本模块守行数红线）：
* passive:false 才能 preventDefault（阻止页面滚动）——属性式监听不可配，手动挂。
* 卫星件（搜索面板/minimap）与节点内控件（textarea 滚轮）内的滚轮归属件自己，
* 不缩放画布——标记是画布侧的通用隔离契约（控件行另有自吞，此处双保险——票 21
* 标记分名 data-fl-widget 非卫星语义），不依赖其自身是否自吞。 */
function attachWheelGuard(el, controller) {
	if (el === void 0) return void 0;
	const onWheel = (e) => {
		if (isIsolatedEventTarget(e.target)) return;
		e.preventDefault();
		controller.dispatchInput(normalizeWheel(e, el.getBoundingClientRect()));
	};
	el.addEventListener("wheel", onWheel, { passive: false });
	return () => el.removeEventListener("wheel", onWheel);
}
//#endregion
//#region src/svelte/context-menu.ts
/** 两形归一：回调携开面命中现算、静态数组原样。 */
function resolveContextMenuItems(source, context) {
	return typeof source === "function" ? source(context) : source;
}
/** DOM contextmenu 接线（CanvasView 挂）：隔离让位（卫星件/节点内控件=件自己的
* 原生菜单，不压不派发）→preventDefault 压系统菜单（吞路同压——拖动在途右键
* 也不弹浏览器菜单）→归一化（画布本地）→dispatchInput 进派发环（契约 v2 事件，
* 让位/命中/改选/开面全在环的旁挂位裁决）。 */
function createContextMenuDom(deps) {
	return { onContextMenu(e) {
		if (deps.items() === void 0) return;
		if (isIsolatedEventTarget(e.target)) return;
		e.preventDefault();
		deps.controller.dispatchInput(normalizeContextMenu(e, elementRect(deps.root())));
	} };
}
//#endregion
//#region src/svelte/ContextMenuList.svelte
var root$14 = $.from_html(`<div class="fl-ctx-sep svelte-1e8qffv" role="separator"></div>`);
var root_1$9 = $.from_html(`<div class="fl-ctx-submenu svelte-1e8qffv"><!></div>`);
var root_2$4 = $.from_html(`<div><button type="button" aria-haspopup="menu"><span class="fl-ctx-label svelte-1e8qffv"> </span> <span class="fl-ctx-arrow svelte-1e8qffv" aria-hidden="true">▸</span></button> <!></div>`);
var root_3$3 = $.from_html(`<span class="fl-ctx-kbd svelte-1e8qffv"> </span>`);
var root_4$1 = $.from_html(`<button type="button"><span class="fl-ctx-label svelte-1e8qffv"> </span> <!></button>`);
var root_5$1 = $.from_html(`<div class="fl-ctx-list svelte-1e8qffv" role="menu"></div>`);
var $$css$15 = {
	hash: "svelte-1e8qffv",
	code: ".fl-ctx-list.svelte-1e8qffv {display:flex;flex-direction:column;padding:var(--fl-panel-space-xs, 4px);min-width:0;}.fl-ctx-cell.svelte-1e8qffv {position:relative; /* 子菜单几何参照（fixed 锚取其矩形） */}.fl-ctx-item.svelte-1e8qffv {display:flex;align-items:center;gap:var(--fl-panel-space, 8px);width:100%;padding:var(--fl-panel-space-xs, 4px) var(--fl-panel-space-sm, 5px);border:none;border-radius:var(--fl-panel-radius, 6px);background:none;font:inherit;color:inherit;text-align:left;cursor:pointer;white-space:nowrap;}.fl-ctx-item.svelte-1e8qffv:hover,\n  .fl-ctx-sub-trigger.svelte-1e8qffv {background:color-mix(in srgb, var(--fl-selection, #2563eb) 10%, transparent);}\n  /* 禁用=降亮+默认光标；监听不挂（onclick undefined）——ComfyUI 同构 */.fl-ctx-item.fl-ctx-disabled.svelte-1e8qffv {color:var(--fl-fg-muted, #94a3b8);cursor:default;}.fl-ctx-item.fl-ctx-disabled.svelte-1e8qffv:hover {background:none;}.fl-ctx-label.svelte-1e8qffv {overflow:hidden;text-overflow:ellipsis;}.fl-ctx-kbd.svelte-1e8qffv {margin-left:auto;flex:none;font:var(--fl-panel-font-size-muted, 11px)/1.4 ui-monospace, monospace;color:var(--fl-fg-muted, #94a3b8);}.fl-ctx-arrow.svelte-1e8qffv {margin-left:auto;flex:none;color:var(--fl-fg-muted, #94a3b8);}.fl-ctx-sep.svelte-1e8qffv {margin:var(--fl-panel-space-xs, 4px) 0;border-top:1px solid var(--fl-panel-border, #e2e8f0);}\n  /* 子菜单=fixed 浮面板（锚父项右缘、右缘放不下向左翻——JS 定位）：菜单根是\n   * overflow 滚动容器，absolute 子树会被裁剪（overflow-x 陪随 auto），fixed 是\n   * 逃逸裁剪的单通道；自带面板 chrome（走出根的边框/底色之外）。 */.fl-ctx-submenu.svelte-1e8qffv {position:fixed;max-width:var(--fl-ctx-width, 220px);border:1px solid var(--fl-panel-border, #e2e8f0);border-radius:var(--fl-panel-radius, 6px);background:var(--fl-panel-bg, #ffffff);box-shadow:var(--fl-panel-shadow, 0 4px 12px rgb(15 23 42 / 12%));}"
};
function ContextMenuList_1($$anchor, $$props) {
	$.push($$props, true);
	$.append_styles($$anchor, $$css$15);
	/** 菜单列表内部件（票 31——递归自引用渲染子菜单，Svelte 5 官方递归形：组件
	* import 自身；不出 barrel，ContextMenu 私有）。渲染面=最小集：分隔线（null
	* 项）/禁用（降亮+不挂监听——ComfyUI 同构）/子菜单（悬停开+点击切换，锚父
	* 右缘——fixed 定位逃逸菜单根滚动容器的裁剪，右缘放不下向左翻）/shortcut
	* 提示 chip。点叶项=run+关菜单（onClose 上汇）。 */
	/** 本层展开的子菜单序（单开——移入他项即收；悬停开+点击切换两路）。 */
	let openSubmenu = $.state(void 0);
	/** 子菜单 fixed 锚（px——真浏览器几何；jsdom 零布局下仅取占位值不影响 DOM 面测试）。 */
	let submenuAt = $.state(void 0);
	let submenuEl = $.state(void 0);
	/** 子菜单判定（items 在场即子菜单形——类型收窄谓词）。 */
	const isSubmenu = (item) => item.items !== void 0;
	function openSubmenuFrom(btn, i) {
		const rect = (btn.parentElement ?? btn).getBoundingClientRect();
		const flip = rect.right + 220 + 8 > window.innerWidth;
		$.set(submenuAt, {
			left: Math.max(8, flip ? rect.left - 220 : rect.right),
			top: rect.top
		}, true);
		$.set(openSubmenu, i, true);
	}
	/** 子菜单下缘收边（码后几何自纠——锚定渲染后量实高，溢出视口即上提；写回后
	* 重跑一次即收敛，jsdom 零高度 no-op）。 */
	$.user_effect(() => {
		if ($.get(submenuEl) === void 0 || $.get(submenuAt) === void 0) return;
		const over = $.get(submenuAt).top + $.get(submenuEl).offsetHeight - (window.innerHeight - 8);
		if (over > 0) $.set(submenuAt, {
			...$.get(submenuAt),
			top: Math.max(8, $.get(submenuAt).top - over)
		}, true);
	});
	function closeSubmenu() {
		$.set(openSubmenu, void 0);
		$.set(submenuAt, void 0);
	}
	function pickLeaf(item) {
		if (item.disabled || item.run === void 0) return;
		item.run();
		$$props.onClose();
	}
	var div = root_5$1();
	$.each(div, 21, () => $$props.items, $.index, ($$anchor, item, i) => {
		var fragment = $.comment();
		var node = $.first_child(fragment);
		var consequent = ($$anchor) => {
			var div_1 = root$14();
			$.append($$anchor, div_1);
		};
		var consequent_2 = ($$anchor) => {
			var div_2 = root_2$4();
			let classes;
			var button = $.child(div_2);
			let classes_1;
			var span = $.child(button);
			var text = $.only_child(span, true);
			$.next(2);
			$.reset(button);
			var node_1 = $.sibling(button, 2);
			var consequent_1 = ($$anchor) => {
				var div_3 = root_1$9();
				let styles;
				ContextMenuList_1($.child(div_3), {
					get items() {
						return $.get(item).items;
					},
					get onClose() {
						return $$props.onClose;
					}
				});
				$.reset(div_3);
				$.bind_this(div_3, ($$value) => $.set(submenuEl, $$value), () => $.get(submenuEl));
				$.template_effect(() => styles = $.set_style(div_3, "", styles, {
					left: `${$.get(submenuAt).left ?? ""}px`,
					top: `${$.get(submenuAt).top ?? ""}px`
				}));
				$.append($$anchor, div_3);
			};
			$.if(node_1, ($$render) => {
				if ($.get(openSubmenu) === i && $.get(submenuAt) !== void 0) $$render(consequent_1);
			});
			$.reset(div_2);
			$.template_effect(() => {
				classes = $.set_class(div_2, 1, "fl-ctx-cell svelte-1e8qffv", null, classes, { "fl-ctx-cell-open": $.get(openSubmenu) === i });
				classes_1 = $.set_class(button, 1, "fl-ctx-item svelte-1e8qffv", null, classes_1, { "fl-ctx-sub-trigger": $.get(openSubmenu) === i });
				$.set_attribute(button, "aria-expanded", $.get(openSubmenu) === i);
				$.set_attribute(button, "data-fl-ctx-item", $.get(item).label);
				$.set_text(text, $.get(item).label);
			});
			$.event("pointerenter", button, (e) => openSubmenuFrom(e.currentTarget, i));
			$.delegated("click", button, (e) => $.get(openSubmenu) === i ? closeSubmenu() : openSubmenuFrom(e.currentTarget, i));
			$.append($$anchor, div_2);
		};
		var d = $.derived(() => isSubmenu($.get(item)));
		var alternate = ($$anchor) => {
			var button_1 = root_4$1();
			let classes_2;
			var span_1 = $.child(button_1);
			var text_1 = $.only_child(span_1, true);
			var node_3 = $.sibling(span_1, 2);
			var consequent_3 = ($$anchor) => {
				var span_2 = root_3$3();
				var text_2 = $.only_child(span_2, true);
				$.template_effect(() => $.set_text(text_2, $.get(item).shortcut));
				$.append($$anchor, span_2);
			};
			$.if(node_3, ($$render) => {
				if ($.get(item).shortcut !== void 0) $$render(consequent_3);
			});
			$.reset(button_1);
			$.template_effect(() => {
				classes_2 = $.set_class(button_1, 1, "fl-ctx-item svelte-1e8qffv", null, classes_2, { "fl-ctx-disabled": $.get(item).disabled === true });
				$.set_attribute(button_1, "aria-disabled", $.get(item).disabled === true || void 0);
				$.set_attribute(button_1, "data-fl-ctx-item", $.get(item).label);
				$.set_text(text_1, $.get(item).label);
			});
			$.event("pointerenter", button_1, closeSubmenu);
			$.delegated("click", button_1, function(...$$args) {
				($.get(item).disabled === true ? void 0 : () => pickLeaf($.get(item)))?.apply(this, $$args);
			});
			$.append($$anchor, button_1);
		};
		$.if(node, ($$render) => {
			if ($.get(item) === null) $$render(consequent);
			else if ($.get(d)) $$render(consequent_2, 1);
			else $$render(alternate, -1);
		});
		$.append($$anchor, fragment);
	});
	$.reset(div);
	$.append($$anchor, div);
	$.pop();
}
$.delegate(["click"]);
//#endregion
//#region src/svelte/ContextMenu.svelte
var root$13 = $.from_html(`<div><!></div>`);
var $$css$14 = {
	hash: "svelte-1q2qn1z",
	code: ".fl-ctx.svelte-1q2qn1z {position:absolute;z-index:var(--fl-panel-z, 10);width:max-content;max-width:var(--fl-ctx-width, 220px);max-height:var(--fl-ctx-max-height, 320px);overflow-y:auto;border:1px solid var(--fl-panel-border, #e2e8f0);border-radius:var(--fl-panel-radius, 6px);background:var(--fl-panel-bg, #ffffff);box-shadow:var(--fl-panel-shadow, 0 4px 12px rgb(15 23 42 / 12%));font:var(--fl-panel-font-size, 13px)/1.4 system-ui, sans-serif;color:var(--fl-fg, #334155);pointer-events:auto;}"
};
function ContextMenu($$anchor, $$props) {
	$.push($$props, true);
	$.append_styles($$anchor, $$css$14);
	/** ContextMenu 右键菜单卫星件（票 31，SelectionToolbox 量级）：共享同一
	* controller（SelectionToolbox 先例——订阅 getContextMenuState 观察派发环旁挂
	* 开面态）；items 全宿主注入（getItems 回调为主+静态数组退化糖——库零预置项，
	* 语义全归宿主）；开面时刻画布本地屏幕锚定+视口收边+不跟随镜头（NodeSearchBox
	* 双锚先例）；关闭=外点/Esc（document 级兜底——补 ComfyUI 无 Esc 的缺口）/
	* 右键点菜单自身/点叶项终局（全汇 controller.closeContextMenu）。
	* 无壳供件：挂载点归宿主 overlay（与画布几何对齐即得正确定位域）。 */
	/** 宿主 items 注入源（两形协议见 context-menu.ts；每次开菜单现算）。 */
	let open = $.state($.proxy($$props.controller.getContextMenuState()));
	$.user_effect(() => {
		return $$props.controller.subscribe(() => {
			$.set(open, $$props.controller.getContextMenuState(), true);
		});
	});
	const resolved = $.derived(() => $.get(open) === void 0 ? [] : resolveContextMenuItems($$props.items, $.get(open).hit));
	$.user_effect(() => {
		if ($.get(open) === void 0) return;
		const onDocPointerDown = () => $$props.controller.closeContextMenu();
		const onDocKeyDown = (e) => {
			if (e.key === "Escape") $$props.controller.closeContextMenu();
		};
		document.addEventListener("pointerdown", onDocPointerDown);
		document.addEventListener("keydown", onDocKeyDown);
		return () => {
			document.removeEventListener("pointerdown", onDocPointerDown);
			document.removeEventListener("keydown", onDocKeyDown);
		};
	});
	/** 右键点菜单自身：压原生菜单+收场（不冒泡——画布根不重复派发）。 */
	function onSelfContextMenu(e) {
		e.preventDefault();
		e.stopPropagation();
		$$props.controller.closeContextMenu();
	}
	/** 面板几何常量：与 CSS var 缺省值成对出现（收边按估宽上限钳制——内容窄于
	* 估宽时早收无害，宽于估宽被 max-width 截断，两向保右/下缘不溢出）。 */
	const MENU_MAX_HEIGHT_PX = 320;
	/** 定位表达式：钳制在画布内（NodeSearchBox clampExpr 同款）。 */
	function clampExpr(pos, sizeExpr) {
		return `max(0px, min(${pos}px, calc(100% - ${sizeExpr})))`;
	}
	const widthExpr = `var(--fl-ctx-width, 220px)`;
	const heightExpr = `var(--fl-ctx-max-height, ${MENU_MAX_HEIGHT_PX}px)`;
	const leftExpr = $.derived(() => $.get(open) === void 0 ? "" : clampExpr($.get(open).screen.x, widthExpr));
	const topExpr = $.derived(() => $.get(open) === void 0 ? "" : clampExpr($.get(open).screen.y, heightExpr));
	var fragment = $.comment();
	var node = $.first_child(fragment);
	var consequent = ($$anchor) => {
		var div = root$13();
		$.attribute_effect(div, () => ({
			class: "fl-ctx",
			"data-fl-context-menu": true,
			"data-fl-satellite": "",
			role: "menu",
			...satelliteIsolation,
			oncontextmenu: onSelfContextMenu,
			[$.STYLE]: {
				left: $.get(leftExpr),
				top: $.get(topExpr)
			}
		}), void 0, void 0, void 0, "svelte-1q2qn1z");
		ContextMenuList_1($.child(div), {
			get items() {
				return $.get(resolved);
			},
			onClose: () => $$props.controller.closeContextMenu()
		});
		$.reset(div);
		$.append($$anchor, div);
	};
	$.if(node, ($$render) => {
		if ($.get(open) !== void 0) $$render(consequent);
	});
	$.append($$anchor, fragment);
	$.pop();
}
//#endregion
//#region src/svelte/focusable.ts
/** 可聚焦词表单源（复核 J）：画布出口的焦点行走与 LiftOverlay 卡内 Tab 循环共用
* 同一字面与顺序；aria-hidden/inert 过滤各留本地（两处过滤面不同——出口按文档
* 候选分区过滤，抬升卡只滤自身子树）。 */
/** 可聚焦元素词表（`querySelectorAll` 单选择器）。 */
var FOCUSABLE_SELECTOR = [
	"a[href]",
	"area[href]",
	"button:not([disabled])",
	"input:not([disabled])",
	"select:not([disabled])",
	"textarea:not([disabled])",
	"iframe",
	"object",
	"embed",
	"[contenteditable=\"true\"]",
	"[tabindex]:not([tabindex=\"-1\"])"
].join(",");
//#endregion
//#region src/svelte/LiftOverlay.svelte
var root$12 = $.from_html(`<div></div> <div><div class="fl-lift-head svelte-1jj63k8" data-fl-lift-head=""><span class="fl-lift-title svelte-1jj63k8"> </span> <span class="fl-lift-type svelte-1jj63k8" aria-hidden="true"> </span></div> <div class="fl-lift-content svelte-1jj63k8" data-fl-lift-content=""><!></div></div>`, 1);
var $$css$13 = {
	hash: "svelte-1jj63k8",
	code: "\n  /* 背板：屏幕空间铺满画布（世界层之上、卡片之下）；缺省透明——压暗/模糊/景深\n   * 全归宿主 CSS（配方见 docs/usage.md 抬升查看节） */.fl-lift-backdrop.svelte-1jj63k8 {position:absolute;inset:0;z-index:var(--fl-lift-backdrop-z, 19);background:transparent;}\n  /* 细节卡：中性皮（可覆写 token）+ 视口居中矩形（left/top/width/height 内联） */.fl-lift-card.svelte-1jj63k8 {position:absolute;display:flex;flex-direction:column;box-sizing:border-box;overflow:hidden;z-index:var(--fl-lift-z, 20);border:1px solid var(--fl-lift-border, var(--fl-panel-border, #e2e8f0));border-radius:var(--fl-lift-radius, var(--fl-panel-radius, 6px));background:var(--fl-lift-bg, var(--fl-panel-bg, #ffffff));color:var(--fl-node-fg, #334155);box-shadow:var(--fl-lift-shadow, 0 18px 50px rgb(15 23 42 / 30%));font:var(--fl-panel-font-size, 13px) / 1.4 system-ui, sans-serif;}\n  /* 标题条 32px：类别染色带（NodeHeader 同款 color-mix —— 浅深两套自适应） */.fl-lift-head.svelte-1jj63k8 {display:flex;flex:none;align-items:center;gap:8px;height:32px;padding:0 12px;overflow:hidden;font-weight:600;background:color-mix(\n      in srgb,\n      var(--fl-node-cat, transparent) var(--fl-node-cat-mix, 40%),\n      transparent\n    );}.fl-lift-title.svelte-1jj63k8 {min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}.fl-lift-type.svelte-1jj63k8 {flex:none;margin-left:auto;font-size:var(--fl-panel-font-size-muted, 11px);font-weight:400;color:var(--fl-fg-muted, #64748b);}\n  /* 内容区：无 padding，宿主内容组件填满（第二次挂载，键控换节点卸旧挂新） */.fl-lift-content.svelte-1jj63k8 {display:flex;flex:1;min-height:0;overflow:hidden;}.fl-lift-content.svelte-1jj63k8 > * {flex:1 1 auto;min-width:0;min-height:0;}\n  /* 退场（缺省 160ms；关档/减动由 lift-view 把时长置 0 直接卸载）：手势不再命中；\n   * 目标 opacity 与 transition 由组件从当前视觉内联驱动（CSS 不设 opacity:0——\n   * 否则开场帧的 inline opacity 会压过它） */.fl-lift-backdrop.fl-lift-exiting.svelte-1jj63k8,\n  .fl-lift-card.fl-lift-exiting.svelte-1jj63k8 {pointer-events:none;}"
};
function LiftOverlay($$anchor, $$props) {
	$.push($$props, true);
	$.append_styles($$anchor, $$css$13);
	/** 抬升查看的卫星面（票 22，21 §2/§5/§8）：背板 + 细节卡——住 `.fl-canvas` 内、
	* `.fl-world` 之外（屏幕空间定位，不随视口缩放/平移）。卡片=32px 标题条（类别
	* 染色带 + 标题 + 类型 label）+ 内容区（宿主内容组件第二次挂载，`lod:'full'`）。
	* 无端口行/widget 行/chevron/徽章/进度条。
	*
	* 隔离（21 §5）：卡片根与背板走 `satelliteIsolation`（七事件自吞）；Esc/Tab 在
	* 卡片根捕获处理、其余键冒泡到根即截断——画布命令（Delete/undo…）不穿透；
	* 背板 pointerdown/click/wheel 关卡片并吞该次手势（不缩放/不平移）。
	* 焦点（21 §8）：打开（含换节点）焦点进卡片首个可聚焦元素，无则卡片根；Tab/
	* Shift+Tab 在卡内循环；Esc 关卡片（焦点归还真源在 lift-view，关闭即还）。
	* 退场（21 §4）：从当前视觉（含开场中途）淡出——捕获 inline opacity、保留 transform、
	* 内联 transition 后下一帧归零；CSS 类只管手势不命中。卡片 DOM id 走独立随机前缀
	* （`prefix`，不与节点 id 前缀共享命名空间）。
	* 宿主内容组件的可聚焦元素是其自己的责任；shadow DOM 不在焦点收集面。 */
	const model = $.derived(() => $$props.liftView.card);
	let cardEl = $.state(void 0);
	let backdropEl = $.state(void 0);
	/** 上次聚焦代次（数据更新/几何重算不重聚焦；换节点/重开才进焦点）。 */
	let focusedEpoch = -1;
	function focusables() {
		if ($.get(cardEl) === void 0) return [];
		return [...$.get(cardEl).querySelectorAll(FOCUSABLE_SELECTOR)].filter((el) => el.getAttribute("aria-hidden") !== "true");
	}
	$.user_effect(() => {
		if ($.get(model) === void 0) return;
		const epoch = $$props.liftView.openEpoch;
		if (epoch === focusedEpoch) return;
		focusedEpoch = epoch;
		(focusables()[0] ?? $.get(cardEl))?.focus();
	});
	/** 退场窗口：从当前 inline 视觉淡出（重开/卸载取消待写帧并清 transition）。 */
	$.user_effect(() => {
		if (!$$props.liftView.exiting) return;
		const ms = $$props.liftView.exitDuration;
		if (ms <= 0) return;
		return beginExitFade([$.get(cardEl), $.get(backdropEl)], ms);
	});
	/** Tab/Shift+Tab 卡内循环（无焦点元素时停在卡片根）。 */
	function cycleFocus(backwards) {
		const items = focusables();
		if (items.length === 0) {
			$.get(cardEl)?.focus();
			return;
		}
		const index = items.indexOf(document.activeElement);
		items[backwards ? index <= 0 ? items.length - 1 : index - 1 : index === -1 || index >= items.length - 1 ? 0 : index + 1]?.focus();
	}
	function onCardKeyDown(e) {
		if (e.key === "Escape") {
			e.preventDefault();
			$$props.liftView.close();
			return;
		}
		if (e.key === "Tab") {
			e.preventDefault();
			cycleFocus(e.shiftKey);
			return;
		}
		e.stopPropagation();
	}
	function closeFromBackdrop(e) {
		e.preventDefault();
		e.stopPropagation();
		$$props.liftView.close();
	}
	/** 下一个绘制帧（double rAF；无 rAF 环境回落 setTimeout(0)）——目标值与起点必须
	* 隔一帧，transition 才从当前视觉起跑。返回取消面。 */
	function nextFrame(run) {
		const raf = globalThis.requestAnimationFrame;
		if (typeof raf !== "function") {
			const timer = setTimeout(run, 0);
			return () => clearTimeout(timer);
		}
		let second;
		const first = raf(() => {
			second = raf(run);
		});
		return () => {
			globalThis.cancelAnimationFrame?.(first);
			if (second !== void 0) globalThis.cancelAnimationFrame?.(second);
		};
	}
	/** 退场淡出：起点=各元素当前 inline opacity（无则 1）；transform 不动（开场中途
	* =从当前矩阵淡出）。返回取消面（只清 transition——opacity/transform 归驱动）。 */
	function beginExitFade(elements, ms) {
		const targets = elements.filter((el) => el !== void 0);
		for (const el of targets) {
			el.style.transition = `opacity ${ms}ms ease-out`;
			el.style.opacity = el.style.opacity || "1";
		}
		const cancelFrame = nextFrame(() => {
			for (const el of targets) el.style.opacity = "0";
		});
		return () => {
			cancelFrame();
			for (const el of targets) el.style.transition = "";
		};
	}
	var fragment = $.comment();
	var node = $.first_child(fragment);
	var consequent_1 = ($$anchor) => {
		var fragment_1 = root$12();
		var div = $.first_child(fragment_1);
		$.attribute_effect(div, () => ({
			class: "fl-lift-backdrop",
			"data-fl-lift-backdrop": true,
			"data-fl-satellite": true,
			"aria-hidden": "true",
			...satelliteIsolation,
			onpointerdown: closeFromBackdrop,
			onclick: closeFromBackdrop,
			onwheel: closeFromBackdrop,
			[$.CLASS]: { "fl-lift-exiting": $$props.liftView.exiting }
		}), void 0, void 0, void 0, "svelte-1jj63k8");
		$.bind_this(div, ($$value) => $.set(backdropEl, $$value), () => $.get(backdropEl));
		var div_1 = $.sibling(div, 2);
		$.attribute_effect(div_1, () => ({
			class: "fl-lift-card",
			id: `${$$props.prefix}-card`,
			role: "dialog",
			"aria-modal": "true",
			"aria-labelledby": `${$$props.prefix}-title`,
			tabindex: "-1",
			"data-fl-lift": true,
			"data-fl-lift-node": $.get(model).node.id,
			"data-fl-lift-type": $.get(model).node.typeId,
			"data-fl-satellite": true,
			...satelliteIsolation,
			onkeydown: onCardKeyDown,
			[$.CLASS]: { "fl-lift-exiting": $$props.liftView.exiting },
			[$.STYLE]: {
				left: `${$.get(model).left ?? ""}px`,
				top: `${$.get(model).top ?? ""}px`,
				width: `${$.get(model).cardWidth ?? ""}px`,
				height: `${$.get(model).cardHeight ?? ""}px`,
				"--fl-node-cat": $.get(model).category
			}
		}), void 0, void 0, void 0, "svelte-1jj63k8");
		var div_2 = $.child(div_1);
		var span = $.child(div_2);
		var text = $.only_child(span, true);
		var span_1 = $.sibling(span, 2);
		var text_1 = $.only_child(span_1, true);
		$.reset(div_2);
		var div_3 = $.sibling(div_2, 2);
		var node_1 = $.child(div_3);
		var consequent = ($$anchor) => {
			var fragment_2 = $.comment();
			var node_2 = $.first_child(fragment_2);
			$.key(node_2, () => $.get(model).node.id, ($$anchor) => {
				const Content = $.derived(() => $.get(model).component);
				var fragment_3 = $.comment();
				var node_3 = $.first_child(fragment_3);
				$.component(node_3, () => $.get(Content), ($$anchor, Content_1) => {
					Content_1($$anchor, {
						get id() {
							return $.get(model).node.id;
						},
						get typeId() {
							return $.get(model).node.typeId;
						},
						get data() {
							return $.get(model).node.data;
						},
						get selected() {
							return $.get(model).selected;
						},
						get width() {
							return $.get(model).width;
						},
						get height() {
							return $.get(model).height;
						},
						lod: "full",
						get readOnly() {
							return $.get(model).readOnly;
						}
					});
				});
				$.append($$anchor, fragment_3);
			});
			$.append($$anchor, fragment_2);
		};
		$.if(node_1, ($$render) => {
			if ($.get(model).component !== void 0) $$render(consequent);
		});
		$.reset(div_3);
		$.reset(div_1);
		$.bind_this(div_1, ($$value) => $.set(cardEl, $$value), () => $.get(cardEl));
		$.template_effect(() => {
			$.set_attribute(span, "id", `${$$props.prefix}-title`);
			$.set_text(text, $.get(model).title);
			$.set_text(text_1, $.get(model).typeLabel);
		});
		$.append($$anchor, fragment_1);
	};
	$.if(node, ($$render) => {
		if ($.get(model) !== void 0) $$render(consequent_1);
	});
	$.append($$anchor, fragment);
	$.pop();
}
//#endregion
//#region src/svelte/search.ts
/** 词表过滤：typeId/label 大小写不敏感子串匹配（票面两命中面）；
* 空白查询=全量词表（面板初开即浏览）。 */
function filterVocabulary(defs, query) {
	const needle = query.trim().toLowerCase();
	if (needle === "") return [...defs];
	return defs.filter((def) => def.typeId.toLowerCase().includes(needle) || def.label.toLowerCase().includes(needle));
}
/** 键盘上下导航的环绕推进：末项再下回到首项、首项再上绕到末项；空列表恒 0。 */
function wrapIndex(current, step, length) {
	if (length <= 0) return 0;
	return (current + step + length) % length;
}
//#endregion
//#region src/svelte/NodeSearchBox.svelte
var root$11 = $.from_html(`<div class="fl-search-empty svelte-147pmmm"></div>`);
var root_1$8 = $.from_html(`<button type="button"><span class="fl-search-label svelte-147pmmm"> </span> <span class="fl-search-type svelte-147pmmm"> </span></button>`);
var root_2$3 = $.from_html(`<div class="fl-search-list svelte-147pmmm"></div>`);
var root_3$2 = $.from_html(`<div><input class="fl-search-input svelte-147pmmm"/> <!></div>`);
var $$css$12 = {
	hash: "svelte-147pmmm",
	code: "\n  /* 面板 token 全部「宿主可定制+缺省」形态（同 --fl-selection 先例）：\n  * 颜色/圆角/宽高/间距（三档 space/space-sm/space-xs）/字号/z-index 皆可宿主覆写。 */.fl-search.svelte-147pmmm {position:absolute;z-index:var(--fl-panel-z, 10);width:var(--fl-panel-width, 240px);max-height:var(--fl-panel-max-height, 320px);display:flex;flex-direction:column;border:1px solid var(--fl-panel-border, #e2e8f0);border-radius:var(--fl-panel-radius, 6px);background:var(--fl-panel-bg, #ffffff);box-shadow:var(--fl-panel-shadow, 0 4px 12px rgb(15 23 42 / 12%));font:var(--fl-panel-font-size, 13px)/1.4 system-ui, sans-serif;color:var(--fl-fg, #334155);}.fl-search-input.svelte-147pmmm {margin:var(--fl-panel-space, 8px);padding:var(--fl-panel-space-sm, 5px) var(--fl-panel-space, 8px);border:1px solid var(--fl-panel-border, #e2e8f0);border-radius:var(--fl-panel-radius, 6px);font:inherit;color:inherit;}.fl-search-input.svelte-147pmmm:focus {outline:2px solid color-mix(in srgb, var(--fl-selection, #2563eb) 45%, transparent);outline-offset:-1px;}.fl-search-list.svelte-147pmmm {overflow-y:auto;padding:0 var(--fl-panel-space-xs, 4px) var(--fl-panel-space-xs, 4px);}.fl-search-item.svelte-147pmmm {display:flex;justify-content:space-between;gap:var(--fl-panel-space, 8px);width:100%;padding:var(--fl-panel-space-sm, 5px) var(--fl-panel-space, 8px);border:none;border-radius:var(--fl-panel-radius, 6px);background:none;font:inherit;text-align:left;cursor:pointer;}.fl-search-item.fl-highlighted.svelte-147pmmm,\n  .fl-search-item.svelte-147pmmm:hover {background:color-mix(in srgb, var(--fl-selection, #2563eb) 10%, transparent);}.fl-search-item.fl-highlighted.svelte-147pmmm .fl-search-type:where(.svelte-147pmmm) {color:var(--fl-selection, #2563eb);}.fl-search-label.svelte-147pmmm {overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}.fl-search-type.svelte-147pmmm {flex:none;color:var(--fl-fg-muted, #94a3b8);font-size:var(--fl-panel-font-size-muted, 11px);align-self:center;}.fl-search-empty.svelte-147pmmm {padding:var(--fl-panel-space, 8px)\n      calc(var(--fl-panel-space, 8px) + var(--fl-panel-space-xs, 4px))\n      calc(var(--fl-panel-space, 8px) + var(--fl-panel-space-xs, 4px));color:var(--fl-fg-muted, #94a3b8);}"
};
function NodeSearchBox($$anchor, $$props) {
	$.push($$props, true);
	$.append_styles($$anchor, $$css$12);
	/** NodeSearchBox 节点搜索面板（票 02）——首个卫星组件，立「共享同一 controller
	* 的卫星件」模式：挂载缝测试覆盖交互全链、事件隔离（见上 module 注释）、
	* 关闭交互（Escape/外点——面板内部事件已被自吞，能冒到 document 的必是外点）。
	* 确认即落位：双击路 placeNode 落节点到 graphPoint（票 02）；拖线路（linkOrigin
	* 携起拖端口）placeNodeConnected 复合落位+自动连兼容端口（票 03）——随后 onClose。 */
	/** 落点（图坐标）——双击位置/拖线空白落点经屏幕→图逆变换；面板存续期间视口再变也不跟随。 */
	/** 面板定位（画布本地屏幕坐标，随开面板时刻锚定）。 */
	/** 拖线落位路的起拖端口（票 03；双击路 undefined）。 */
	const TEXT_SEARCH_LABEL = "搜索节点";
	/** 面板几何常量：与 CSS var 缺省值成对出现（钳制表达式与宽度/高度共用一份缺省）。 */
	const PANEL_OFFSET_PX = 8;
	const PANEL_WIDTH_PX = 240;
	const PANEL_MAX_HEIGHT_PX = 320;
	let query = $.state("");
	let highlighted = $.state(0);
	let inputEl = $.state(void 0);
	const items = $.derived(() => filterVocabulary($$props.controller.registry.all(), $.get(query)));
	$.user_effect(() => {
		$.get(inputEl)?.focus();
	});
	$.user_effect(() => {
		const onDocPointerDown = () => $$props.onClose();
		const onDocKeyDown = (e) => {
			if (e.key === "Escape") $$props.onClose();
		};
		document.addEventListener("pointerdown", onDocPointerDown);
		document.addEventListener("keydown", onDocKeyDown);
		return () => {
			document.removeEventListener("pointerdown", onDocPointerDown);
			document.removeEventListener("keydown", onDocKeyDown);
		};
	});
	function onInput(e) {
		$.set(query, e.currentTarget.value, true);
		$.set(highlighted, 0);
	}
	function onKeydown(e) {
		if (e.isComposing) return;
		if (e.key === "ArrowDown" || e.key === "ArrowUp") {
			e.preventDefault();
			$.set(highlighted, wrapIndex($.get(highlighted), e.key === "ArrowDown" ? 1 : -1, $.get(items).length), true);
		} else if (e.key === "Enter") pick($.get(highlighted));
		else if (e.key === "Escape") $$props.onClose();
	}
	/** 确认：落位并关闭——双击路落节点到双击图坐标；拖线路复合落位+自动连起拖端口
	* 的兼容端口（同名/首个——controller.placeNodeConnected，点+线恰一张快照）；
	* 空列表/越界高亮 no-op。 */
	function pick(index) {
		const def = $.get(items)[index];
		if (def === void 0) return;
		if ($$props.linkOrigin === void 0) $$props.controller.placeNode(def.typeId, $$props.graphPoint.x, $$props.graphPoint.y);
		else $$props.controller.placeNodeConnected(def.typeId, $$props.graphPoint.x, $$props.graphPoint.y, $$props.linkOrigin);
		$$props.onClose();
	}
	/** 定位表达式：钳制在画布内（右/下缘不溢出，min/max 于含位块的百分比）。 */
	function clampExpr(pos, sizeExpr) {
		return `max(0px, min(${pos}px, calc(100% - ${sizeExpr} - ${PANEL_OFFSET_PX}px)))`;
	}
	const widthExpr = `var(--fl-panel-width, ${PANEL_WIDTH_PX}px)`;
	const heightExpr = `var(--fl-panel-max-height, ${PANEL_MAX_HEIGHT_PX}px)`;
	const leftExpr = $.derived(() => clampExpr($$props.screenPoint.x + PANEL_OFFSET_PX, widthExpr));
	const topExpr = $.derived(() => clampExpr($$props.screenPoint.y + PANEL_OFFSET_PX, heightExpr));
	var div = root_3$2();
	$.attribute_effect(div, () => ({
		class: "fl-search",
		"data-fl-search": true,
		"data-fl-satellite": "",
		...satelliteIsolation,
		[$.STYLE]: {
			left: $.get(leftExpr),
			top: $.get(topExpr)
		}
	}), void 0, void 0, void 0, "svelte-147pmmm");
	var input = $.child(div);
	$.remove_input_defaults(input);
	$.set_attribute(input, "aria-label", TEXT_SEARCH_LABEL);
	$.set_attribute(input, "placeholder", TEXT_SEARCH_LABEL);
	$.bind_this(input, ($$value) => $.set(inputEl, $$value), () => $.get(inputEl));
	var node = $.sibling(input, 2);
	var consequent = ($$anchor) => {
		var div_1 = root$11();
		div_1.textContent = "无匹配节点";
		$.append($$anchor, div_1);
	};
	var alternate = ($$anchor) => {
		var div_2 = root_2$3();
		$.each(div_2, 23, () => $.get(items), (def) => def.typeId, ($$anchor, def, i) => {
			var button = root_1$8();
			let classes;
			var span = $.child(button);
			var text = $.only_child(span, true);
			var span_1 = $.sibling(span, 2);
			var text_1 = $.only_child(span_1, true);
			$.reset(button);
			$.template_effect(() => {
				classes = $.set_class(button, 1, "fl-search-item svelte-147pmmm", null, classes, { "fl-highlighted": $.get(i) === $.get(highlighted) });
				$.set_attribute(button, "data-fl-search-item", $.get(def).typeId);
				$.set_attribute(button, "aria-current", $.get(i) === $.get(highlighted) ? "true" : void 0);
				$.set_text(text, $.get(def).label);
				$.set_text(text_1, $.get(def).typeId);
			});
			$.delegated("click", button, () => pick($.get(i)));
			$.append($$anchor, button);
		});
		$.reset(div_2);
		$.append($$anchor, div_2);
	};
	$.if(node, ($$render) => {
		if ($.get(items).length === 0) $$render(consequent);
		else $$render(alternate, -1);
	});
	$.reset(div);
	$.template_effect(() => $.set_value(input, $.get(query)));
	$.delegated("input", input, onInput);
	$.delegated("keydown", input, onKeydown);
	$.append($$anchor, div);
	$.pop();
}
$.delegate([
	"input",
	"keydown",
	"click"
]);
//#endregion
//#region src/svelte/TitleEditor.svelte
var root$10 = $.from_html(`<input/>`);
var $$css$11 = {
	hash: "svelte-fkkpyg",
	code: "\n  /* 无壳：绝对定位由锚位 props 直给（宿主可 CSS 覆写）；token 全部「宿主可定制+\n   * 缺省」形态（--fl-panel-* 系，同 NodeSearchBox/PropertiesPanel）。 */.fl-title-input.svelte-fkkpyg {position:absolute;z-index:var(--fl-panel-z, 10);box-sizing:border-box;padding:var(--fl-panel-space-xs, 4px) var(--fl-panel-space-sm, 5px);border:1px solid var(--fl-selection, #2563eb);border-radius:var(--fl-panel-radius, 6px);font:var(--fl-panel-font-size, 13px)/1.4 system-ui, sans-serif;color:var(--fl-fg, #334155);background:var(--fl-panel-bg, #ffffff);box-shadow:0 0 0 2px color-mix(in srgb, var(--fl-selection, #2563eb) 25%, transparent);outline:none;}"
};
function TitleEditor($$anchor, $$props) {
	$.push($$props, true);
	$.append_styles($$anchor, $$css$11);
	/** TitleEditor 原位标题编辑（票 15）——卫星组件（票 02 模式：共享同一
	* controller、事件隔离经 satelliteIsolation 统裁面）：宿主可自挂，CanvasView
	* 亦内部接线（双击普通节点开编辑——NodeSearchBox「导出+内部用」同款）。
	* 本组件只报值不裁定：提交裁定（同串零写/空串清自定义/恰一张快照）单源住
	* title-edit.svelte.ts 的 commit——onCommit 上抛原始输入值。提交=命令式
	* 单事件（widget change 同款口径）：Enter/失焦提交、Escape 取消；编辑目标
	* 节点消亡（undo/别处 Delete）经订阅自动收场（onCancel 路零写）。 */
	/** 编辑目标节点 id（存在性随订阅复核）。 */
	/** 初值（开面时刻显示名——title-edit 单源）。 */
	/** 屏幕锚（画布本地坐标——开面时刻锚定）。 */
	/** 输入宽（px）。 */
	/** 提交路（Enter/失焦）：上抛原始输入值，裁定在调用方。 */
	/** 取消路（Escape/目标节点消亡）：零写收场。 */
	const TEXT_TITLE_LABEL = "节点标题";
	let inputEl = $.state(void 0);
	let settled = false;
	let graph = $.state($.proxy($$props.controller.getState()));
	$.user_effect(() => {
		return $$props.controller.subscribe(() => {
			$.set(graph, $$props.controller.getState(), true);
		});
	});
	$.user_effect(() => {
		$.get(inputEl)?.focus();
		$.get(inputEl)?.select();
	});
	/** 目标节点消亡即收场（订阅驱动——undo/别处 Delete 后不留孤儿编辑器）。 */
	const gone = $.derived(() => !$.get(graph).nodes.some((n) => n.id === $$props.nodeId));
	$.user_effect(() => {
		if ($.get(gone) && !settled) cancelEdit();
	});
	function submit() {
		if (settled) return;
		settled = true;
		$$props.onCommit($.get(inputEl)?.value ?? "");
	}
	function cancelEdit() {
		settled = true;
		$$props.onCancel();
	}
	function onKeydown(e) {
		if (e.isComposing) return;
		if (e.key === "Enter") {
			e.preventDefault();
			submit();
		} else if (e.key === "Escape") {
			e.preventDefault();
			cancelEdit();
		}
	}
	var input = root$10();
	var event_handler = (e) => {
		e.stopPropagation();
		onKeydown(e);
	};
	var event_handler_1 = () => submit();
	$.attribute_effect(input, () => ({
		class: "fl-title-input",
		"data-fl-title-editor": true,
		"data-fl-satellite": "",
		"aria-label": TEXT_TITLE_LABEL,
		value: $$props.initial,
		...satelliteIsolation,
		onkeydown: event_handler,
		onblur: event_handler_1,
		[$.STYLE]: {
			left: `${$$props.screen.x ?? ""}px`,
			top: `${$$props.screen.y ?? ""}px`,
			width: `${$$props.width ?? ""}px`
		}
	}), void 0, void 0, void 0, "svelte-fkkpyg", true);
	$.bind_this(input, ($$value) => $.set(inputEl, $$value), () => $.get(inputEl));
	$.append($$anchor, input);
	$.pop();
}
//#endregion
//#region src/svelte/Tooltip.svelte
var root$9 = $.from_html(`<div class="fl-tooltip svelte-1adk6sk" data-fl-tooltip="" role="tooltip"><span class="fl-tooltip-title"> </span> <span class="fl-tooltip-type svelte-1adk6sk"> </span></div>`);
var $$css$10 = {
	hash: "svelte-1adk6sk",
	code: "\n  /* 跟随件：纯展示——不吞事件不聚焦；无壳（定位=指针偏移直给）；token「宿主可\n   * 定制+缺省」形态。 */.fl-tooltip.svelte-1adk6sk {position:absolute;z-index:var(--fl-panel-z, 10);display:flex;flex-direction:column;gap:2px;pointer-events:none;padding:var(--fl-panel-space-xs, 4px) var(--fl-panel-space-sm, 5px);border:1px solid var(--fl-panel-border, #e2e8f0);border-radius:var(--fl-panel-radius, 6px);background:var(--fl-panel-bg, #ffffff);box-shadow:var(--fl-panel-shadow, 0 4px 12px rgb(15 23 42 / 12%));font:var(--fl-panel-font-size, 13px)/1.4 system-ui, sans-serif;color:var(--fl-fg, #334155);white-space:nowrap;}.fl-tooltip-type.svelte-1adk6sk {font-family:ui-monospace, monospace;font-size:var(--fl-panel-font-size-muted, 11px);color:var(--fl-fg-muted, #94a3b8);}"
};
function Tooltip($$anchor, $$props) {
	$.append_styles($$anchor, $$css$10);
	/** Tooltip 节点悬停提示（票 15）——**跟随件**（票内裁定：纯展示无事件面，
	* pointer-events:none——卫星隔离机制无事可做，故不出 barrel、CanvasView 私有
	* 内部件，BreadcrumbBar/RerouteDots 先例）。内容两行（票内定）：首行=显示名
	* （displayNodeTitle 单源：自定义标题>词表 label>typeId）、次行=typeId（等宽
	* 淡色）。锚=进入节点时刻的指针位+固定偏移（不逐帧跟随——v1 裁定）。 */
	/** 指针位（画布本地坐标——CanvasView 换算后注入）。 */
	/** 与 CSS 偏移缺省成对的常量（测试手算同源）。 */
	const TOOLTIP_OFFSET_X = 12;
	const TOOLTIP_OFFSET_Y = 16;
	var div = root$9();
	let styles;
	var span = $.child(div);
	var text = $.only_child(span, true);
	var span_1 = $.sibling(span, 2);
	var text_1 = $.only_child(span_1, true);
	$.reset(div);
	$.template_effect(() => {
		$.set_attribute(div, "data-fl-tooltip-title", $$props.title);
		$.set_attribute(div, "data-fl-tooltip-type", $$props.typeId);
		styles = $.set_style(div, "", styles, {
			left: `${$$props.x + TOOLTIP_OFFSET_X}px`,
			top: `${$$props.y + TOOLTIP_OFFSET_Y}px`
		});
		$.set_text(text, $$props.title);
		$.set_text(text_1, $$props.typeId);
	});
	$.append($$anchor, div);
}
//#endregion
//#region src/svelte/CanvasOverlays.svelte
var root$8 = $.from_html(`<!> <!> <!> <!> <!>`, 1);
function CanvasOverlays($$anchor, $$props) {
	$.push($$props, true);
	var fragment = root$8();
	var node = $.first_child(fragment);
	/** 画布卫星覆盖层组合件（集成期自 CanvasView 抽出守 400 行红线——CanvasGroups/
	* CanvasSelectionBox 先例）：抬升卡、空白搜索、标题编辑、右键菜单、悬停 tooltip
	* 五件原样按既有条件挂载，DOM 与层序逐字不变。 */
	LiftOverlay(node, {
		get liftView() {
			return $$props.liftView;
		},
		get prefix() {
			return $$props.liftPrefix;
		}
	});
	var node_1 = $.sibling(node, 2);
	var consequent = ($$anchor) => {
		NodeSearchBox($$anchor, {
			get controller() {
				return $$props.controller;
			},
			get graphPoint() {
				return $$props.place.search.graph;
			},
			get screenPoint() {
				return $$props.place.search.screen;
			},
			get linkOrigin() {
				return $$props.place.search.linkOrigin;
			},
			get onClose() {
				return $$props.place.closeSearch;
			}
		});
	};
	$.if(node_1, ($$render) => {
		if ($$props.place.search !== void 0) $$render(consequent);
	});
	var node_2 = $.sibling(node_1, 2);
	var consequent_1 = ($$anchor) => {
		TitleEditor($$anchor, {
			get controller() {
				return $$props.controller;
			},
			get nodeId() {
				return $$props.titleEdit.open.nodeId;
			},
			get initial() {
				return $$props.titleEdit.open.initial;
			},
			get screen() {
				return $$props.titleEdit.open.screen;
			},
			get width() {
				return $$props.titleEdit.open.width;
			},
			get onCommit() {
				return $$props.titleEdit.commit;
			},
			get onCancel() {
				return $$props.titleEdit.cancel;
			}
		});
	};
	$.if(node_2, ($$render) => {
		if ($$props.titleEdit.open !== void 0) $$render(consequent_1);
	});
	var node_3 = $.sibling(node_2, 2);
	var consequent_2 = ($$anchor) => {
		ContextMenu($$anchor, {
			get controller() {
				return $$props.controller;
			},
			get items() {
				return $$props.contextMenuItems;
			}
		});
	};
	$.if(node_3, ($$render) => {
		if ($$props.contextMenuItems !== void 0) $$render(consequent_2);
	});
	var node_4 = $.sibling(node_3, 2);
	var consequent_3 = ($$anchor) => {
		Tooltip($$anchor, {
			get title() {
				return $$props.tooltip.title;
			},
			get typeId() {
				return $$props.tooltip.typeId;
			},
			get x() {
				return $$props.tooltip.x;
			},
			get y() {
				return $$props.tooltip.y;
			}
		});
	};
	$.if(node_4, ($$render) => {
		if ($$props.tooltip !== void 0) $$render(consequent_3);
	});
	$.append($$anchor, fragment);
	$.pop();
}
//#endregion
//#region src/svelte/CanvasSelectionBox.svelte
var root$7 = $.from_html(`<div class="fl-selection-box svelte-1s383o2" data-fl-selection-box=""></div>`);
var $$css$9 = {
	hash: "svelte-1s383o2",
	code: "\n  /* 选中框（票 04）：世界坐标层矩形；帧族 border-box 在 CanvasView 帧族规则组 */.fl-selection-box.svelte-1s383o2 {position:absolute;box-sizing:border-box;border:1px solid var(--fl-selection, #2563eb);background:color-mix(in srgb, var(--fl-selection, #2563eb) 8%, transparent);pointer-events:none;}"
};
function CanvasSelectionBox($$anchor, $$props) {
	$.push($$props, true);
	$.append_styles($$anchor, $$css$9);
	/** 框选矩形渲染层（集成期自 CanvasView 抽出守 400 行红线——CanvasGroups 先例）：
	* 两点手势→规范矩形（kernel boxRect 单一几何源）；纯呈现、pointer-events: none，
	* 不合成画布事件。 */
	const rect = $.derived(() => boxRect($$props.gesture));
	var div = root$7();
	let styles;
	$.template_effect(() => styles = $.set_style(div, "", styles, {
		left: `${$.get(rect).x ?? ""}px`,
		top: `${$.get(rect).y ?? ""}px`,
		width: `${$.get(rect).width ?? ""}px`,
		height: `${$.get(rect).height ?? ""}px`
	}));
	$.append($$anchor, div);
	$.pop();
}
//#endregion
//#region src/svelte/BatchConnectHandle.svelte
var root$6 = $.from_svg(`<svg class="fl-batch-connect-lines svelte-18m5723" aria-hidden="true"><path class="fl-batch-connect-preview svelte-18m5723" data-fl-batch-connect-preview="" vector-effect="non-scaling-stroke"></path></svg>`);
var root_1$7 = $.from_html(`<div class="fl-batch-connect svelte-18m5723" data-fl-batch-connect=""><!> <button type="button" class="fl-batch-connect-handle svelte-18m5723" data-fl-batch-connect-handle=""><span class="fl-batch-connect-grip svelte-18m5723" aria-hidden="true"></span></button></div>`);
var $$css$8 = {
	hash: "svelte-18m5723",
	code: "\n  /* 世界坐标层铺满（.fl-world 变换容器内）：空白穿透，仅柄按钮取命中。 */.fl-batch-connect.svelte-18m5723 {position:absolute;inset:0;pointer-events:none;}.fl-batch-connect-lines.svelte-18m5723 {position:absolute;top:0;left:0;width:100%;height:100%;overflow:visible;pointer-events:none;}\n  /* 拖动预览（连向指针；valid=几何面就绪绿，非法红——终判在松手帧）。 */.fl-batch-connect-preview.svelte-18m5723 {fill:none;stroke:var(--fl-link-valid, #16a34a);stroke-width:2;stroke-dasharray:6 4;}.fl-batch-connect-preview[data-fl-batch-connect-valid='false'].svelte-18m5723 {stroke:var(--fl-link-invalid, #dc2626);}\n  /* 连接柄：选区包围盒右边中点的圆形按钮；视觉经 1/scale 反补保持屏幕恒定\n   * （inline transform），token 走 --fl-connect-handle(-bg)（宿主可覆写）。 */.fl-batch-connect-handle.svelte-18m5723 {position:absolute;display:flex;align-items:center;justify-content:center;width:14px;height:14px;padding:0;border:1px solid var(--fl-connect-handle, #16a34a);border-radius:50%;background:var(--fl-connect-handle-bg, #ffffff);box-shadow:0 1px 2px rgb(15 23 42 / 18%);color:var(--fl-connect-handle, #16a34a);cursor:crosshair;pointer-events:auto;touch-action:none;user-select:none;}\n  /* 抓握纹（纯装饰，读屏跳过）：竖短条。 */.fl-batch-connect-grip.svelte-18m5723 {width:2px;height:6px;border-radius:1px;background:currentcolor;opacity:0.65;}"
};
function BatchConnectHandle($$anchor, $$props) {
	$.push($$props, true);
	$.append_styles($$anchor, $$css$8);
	/** 多选批量连线连接柄渲染件（票 16，spec §4.13）：世界坐标层内一枚按钮柄+
	* 拖动预览线；几何/手势/落点全住 batch-connect-view.svelte.ts（本件只做模板
	* 与指针接线，CanvasView 外置先例同款）。根铺满、pointer-events:none（空白
	* 穿透给画布手势），仅按钮 auto 取命中；柄按压自吞冒泡（视图 start 内
	* stopPropagation）——不破坏节点拖动/框选/边选中。按钮是原生 button，
	* aria-label/title 同源；预览线复用 link-path 的贝塞尔串，valid 只作颜色档
	* （最终兼容性仍由内核连接校验逐条裁量）。不吃 tokens.css：新 token
	* --fl-connect-handle/-bg 带浅色回退（宿主可覆写）。 */
	const TEXT_HANDLE = "批量连线（拖到目标节点或端口）";
	var fragment = $.comment();
	var node = $.first_child(fragment);
	var consequent_1 = ($$anchor) => {
		var div = root_1$7();
		var node_1 = $.child(div);
		var consequent = ($$anchor) => {
			var svg = root$6();
			var path = $.only_child(svg);
			$.template_effect(() => {
				$.set_attribute(path, "data-fl-batch-connect-valid", $$props.view.preview.valid);
				$.set_attribute(path, "d", $$props.view.preview.d);
			});
			$.append($$anchor, svg);
		};
		$.if(node_1, ($$render) => {
			if ($$props.view.preview) $$render(consequent);
		});
		var button = $.sibling(node_1, 2);
		$.set_attribute(button, "aria-label", TEXT_HANDLE);
		$.set_attribute(button, "title", TEXT_HANDLE);
		let styles;
		$.reset(div);
		$.template_effect(() => styles = $.set_style(button, "", styles, {
			left: `${$$props.view.point.x ?? ""}px`,
			top: `${$$props.view.point.y ?? ""}px`,
			transform: `translate(-50%, -50%) scale(${$$props.view.inverseScale ?? ""})`
		}));
		$.delegated("pointerdown", button, (event) => $$props.view.start(event, event.currentTarget));
		$.delegated("pointermove", button, function(...$$args) {
			$$props.view.move?.apply(this, $$args);
		});
		$.delegated("pointerup", button, (event) => $$props.view.end(event, event.currentTarget));
		$.event("pointercancel", button, (event) => $$props.view.cancel(event, event.currentTarget));
		$.append($$anchor, div);
	};
	$.if(node, ($$render) => {
		if ($$props.view.visible && $$props.view.point) $$render(consequent_1);
	});
	$.append($$anchor, fragment);
	$.pop();
}
$.delegate([
	"pointerdown",
	"pointermove",
	"pointerup"
]);
//#endregion
//#region src/svelte/batch-connect-view.svelte.ts
var CLICK_SLOP_PX = 3;
function createConnectState(controller) {
	const state = $.proxy({
		graph: controller.getState(),
		viewport: controller.getViewport(),
		selection: controller.getSelectionState(),
		link: controller.getLinkState(),
		reroute: controller.getRerouteState(),
		readOnly: controller.isReadOnly(),
		dragging: void 0
	});
	const off = controller.subscribe(() => {
		state.graph = controller.getState();
		state.viewport = controller.getViewport();
		state.selection = controller.getSelectionState();
		state.link = controller.getLinkState();
		state.reroute = controller.getRerouteState();
		state.readOnly = controller.isReadOnly();
		if (state.readOnly) state.dragging = void 0;
	});
	onDestroy(() => off());
	return state;
}
/** 派生几何：≥2 普通节点选中+三机 idle+非只读才出柄；柄=包围盒右边中点。 */
function createGeometry(controller, state) {
	const source = $.derived(() => ({
		registry: controller.registry,
		subgraphs: state.graph.subgraphs
	}));
	const ordinary = $.derived(() => state.graph.nodes.filter((node) => state.selection.selected.has(node.id) && !isReservedNode(node)));
	const visible = $.derived(() => $.get(ordinary).length >= 2 && state.selection.gesture.kind === "idle" && state.link.gesture.kind === "idle" && state.reroute.gesture.kind === "idle" && !state.readOnly);
	const point = $.derived(() => {
		if ($.get(ordinary).length < 2) return void 0;
		const bounds = nodesBounding($.get(source), $.get(ordinary));
		return {
			x: bounds.x + bounds.width,
			y: bounds.y + bounds.height / 2
		};
	});
	const preview = $.derived(() => {
		const drag = state.dragging;
		return drag === void 0 ? void 0 : {
			d: linkPathD(drag.from, drag.to),
			valid: drag.valid
		};
	});
	return {
		get visible() {
			return $.get(visible);
		},
		get point() {
			return $.get(point);
		},
		get inverseScale() {
			return 1 / state.viewport.scale;
		},
		get preview() {
			return $.get(preview);
		}
	};
}
/** 画布本地屏幕点（client 坐标减画布根矩形——归一化管线同款换算）。 */
function localOf(root, clientX, clientY) {
	const rect = elementRect(root);
	return {
		x: clientX - rect.left,
		y: clientY - rect.top
	};
}
/** 落点目标：端口优先（PortHit 直传），其次节点体；空白=undefined（搜索路）。 */
function targetAt(controller, local) {
	const view = controller.getState();
	const nodes = hittableNodes(view);
	const world = {
		registry: controller.registry,
		subgraphs: view.subgraphs,
		nodes
	};
	const port = hitTestPort(controller.getViewport(), world, local);
	if (port !== void 0) return {
		nodeId: port.nodeId,
		portId: port.portId,
		side: port.side
	};
	const node = hitTestNode(controller.getViewport(), world, nodes, local);
	return node === void 0 ? void 0 : { nodeId: node.id };
}
/** 预览合法色（几何面：端口须 input、节点体须有输入口——校验单终判在松手帧）。 */
function targetUsable(graph, controller, target) {
	if (target === void 0) return false;
	if (target.portId !== void 0) return target.side === "input";
	const node = graph.nodes.find((n) => n.id === target.nodeId);
	if (node === void 0) return false;
	return (effectiveNodeDef(controller.registry, graph.subgraphs, node)?.inputs.length ?? 0) > 0;
}
/** 点选过阈判（柄上按下即松手=空手势，不建边不开搜索）。 */
function movedPast(start, event) {
	return Math.hypot(event.clientX - start.x, event.clientY - start.y) > CLICK_SLOP_PX;
}
/** 空白落点起拖口：图序首个带输出口的选中源（搜索落位单连路用）。 */
function firstSourceOrigin(controller, selected) {
	const view = controller.getState();
	for (const node of view.nodes) {
		if (!selected.has(node.id)) continue;
		const port = effectiveNodeDef(controller.registry, view.subgraphs, node)?.outputs[0];
		if (port !== void 0) return {
			nodeId: node.id,
			portId: port.portId,
			side: "output"
		};
	}
}
/** 指针捕获容错=共享 helper（jsdom/失效指针跳过——pointer-capture 单源）。 */
function capture(el, pointerId) {
	capturePointer(el ?? void 0, pointerId);
}
function release(el, pointerId) {
	releasePointer(el ?? void 0, pointerId);
}
/** 起拖帧：柄锚点+当前落点+点击判别基准（自吞冒泡由调用方先做）。 */
function beginDrag(controller, root, from, event) {
	const local = localOf(root(), event.clientX, event.clientY);
	const target = targetAt(controller, local);
	return {
		from,
		to: screenToGraph(controller.getViewport(), local),
		startClient: {
			x: event.clientX,
			y: event.clientY
		},
		moved: false,
		target,
		valid: targetUsable(controller.getState(), controller, target)
	};
}
/** 拖动帧：指针图坐标+目标解析+合法色（不碰图不落快照）。 */
function updateDrag(controller, root, drag, event) {
	const local = localOf(root(), event.clientX, event.clientY);
	const target = targetAt(controller, local);
	return {
		...drag,
		to: screenToGraph(controller.getViewport(), local),
		moved: drag.moved || movedPast(drag.startClient, event),
		target,
		valid: targetUsable(controller.getState(), controller, target)
	};
}
/** 松手收口：点击柄=空手势；目标=controller 命令 + onBatchConnect；空白=搜索单连路。 */
function finishDrag(ctx) {
	const { controller, deps, drag, event } = ctx;
	if (!drag.moved && !movedPast(drag.startClient, event)) return;
	if (controller.isReadOnly()) return;
	const local = localOf(deps.root(), event.clientX, event.clientY);
	const target = targetAt(controller, local);
	if (target !== void 0) {
		deps.onResult()?.(controller.connectSelectionTo(target));
		return;
	}
	const origin = firstSourceOrigin(controller, ctx.selected);
	if (origin !== void 0) deps.openLinkSearch(origin, screenToGraph(controller.getViewport(), local));
}
/** 模板读面装配（几何读面+四路处理器一包——工厂只留接线）。 */
function handleViewOf(geometry, handlers) {
	return {
		get visible() {
			return geometry.visible;
		},
		get point() {
			return geometry.point;
		},
		get preview() {
			return geometry.preview;
		},
		get inverseScale() {
			return geometry.inverseScale;
		},
		...handlers
	};
}
/** 连接柄视图工厂（CanvasView 每实例一建；模板经 BatchConnectHandle 读取面）。 */
function createBatchConnectView(deps) {
	const { controller } = deps;
	const state = createConnectState(controller);
	const geometry = createGeometry(controller, state);
	function start(event, el) {
		if (event.button !== 0 || state.dragging !== void 0 || !geometry.visible) return;
		const from = geometry.point;
		if (from === void 0) return;
		event.stopPropagation();
		event.preventDefault();
		state.dragging = beginDrag(controller, deps.root, from, event);
		capture(el, event.pointerId);
	}
	function move(event) {
		const drag = state.dragging;
		if (drag === void 0) return;
		event.stopPropagation();
		state.dragging = updateDrag(controller, deps.root, drag, event);
	}
	function end(event, el) {
		const drag = state.dragging;
		if (drag === void 0) return;
		event.stopPropagation();
		state.dragging = void 0;
		release(el, event.pointerId);
		finishDrag({
			controller,
			deps,
			drag,
			event,
			selected: state.selection.selected
		});
	}
	function cancel(event, el) {
		if (state.dragging === void 0) return;
		event.stopPropagation();
		state.dragging = void 0;
		release(el, event.pointerId);
	}
	return handleViewOf(geometry, {
		start,
		move,
		end,
		cancel
	});
}
//#endregion
//#region src/svelte/EdgeCutButton.svelte
var root$5 = $.from_html(`<button type="button" class="fl-edge-cut svelte-164o77k" tabindex="-1" aria-label="剪断连线"><svg viewBox="0 0 24 24" width="12" height="12" aria-hidden="true" class="svelte-164o77k"><circle cx="6" cy="6" r="3"></circle><circle cx="6" cy="18" r="3"></circle><path d="M20 4 8.12 15.88M14.47 14.48 20 20M8.12 8.12 12 12"></path></svg></button>`);
var $$css$7 = {
	hash: "svelte-164o77k",
	code: "\n  /* 定位=边中点：translate 自心居中；只占自身 22px 命中面（不吃画布手势）。 */.fl-edge-cut.svelte-164o77k {position:absolute;transform:translate(-50%, -50%);width:22px;height:22px;display:grid;place-items:center;padding:0;border-radius:50%;border:1px solid var(--fl-edge-cut-border, #dc2626);background:var(--fl-edge-cut-bg, #ffffff);color:var(--fl-edge-cut-fg, #dc2626);cursor:pointer;pointer-events:auto;box-shadow:0 1px 2px rgb(15 23 42 / 0.2);}.fl-edge-cut.svelte-164o77k svg:where(.svelte-164o77k) {fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;}.fl-edge-cut.svelte-164o77k:focus-visible {outline:2px solid var(--fl-edge-cut-border, #dc2626);outline-offset:1px;}"
};
function EdgeCutButton($$anchor, $$props) {
	$.push($$props, true);
	$.append_styles($$anchor, $$css$7);
	/** 边悬停剪断钮（票 14，spec §4.5）：由 edge-tools.svelte.ts 在悬停满约 400ms 后
	* 揭示，定位=边中点画布本地屏幕坐标（绝对定位、不随世界层变换）。只吃自身命中面
	* （pointerdown 阻止冒泡/默认——不抢画布手势、不夺画布焦点），点击经宿主回调删边
	* （恰一张快照）。库零内建颜色：--fl-edge-cut-bg/-border/-fg 带浅色回退。 */
	function press(e) {
		e.preventDefault();
		e.stopPropagation();
	}
	var fragment = $.comment();
	var node = $.first_child(fragment);
	var consequent = ($$anchor) => {
		var button = root$5();
		let styles;
		$.template_effect(() => {
			$.set_attribute(button, "data-fl-edge-cut", $$props.target.edgeId);
			styles = $.set_style(button, "", styles, {
				left: `${$$props.target.x}px`,
				top: `${$$props.target.y}px`
			});
		});
		$.delegated("pointerdown", button, press);
		$.delegated("click", button, (e) => {
			e.stopPropagation();
			$$props.onCut();
		});
		$.append($$anchor, button);
	};
	$.if(node, ($$render) => {
		if ($$props.target) $$render(consequent);
	});
	$.append($$anchor, fragment);
	$.pop();
}
$.delegate(["pointerdown", "click"]);
//#endregion
//#region src/svelte/canvas-gesture.ts
/** 三机手势在途（选区 box/drag、连线、reroute 任一 non-idle——不含镜头平移）。
* 出口命令与 plain Esc 分层用：有手势时出口不抢、Esc 归既有取消路。 */
function canvasGestureActive(controller) {
	return controller.getSelectionState().gesture.kind !== "idle" || controller.getLinkState().gesture.kind !== "idle" || controller.getRerouteState().gesture.kind !== "idle";
}
/** 指针手势占用（三机 + 镜头平移）：空白拖动路由的让位前置——平移在途时新的
* 左键按下落既有派生路，不另起候选。 */
function pointerGestureActive(controller) {
	return controller.getViewportMachineState().panning || canvasGestureActive(controller);
}
//#endregion
//#region src/svelte/keybindings.ts
/** 命令键接线（票 14）：DOM 键事件→组合键域归一（Ctrl/Cmd 合并主修饰）→当前
* 绑定表查找→执行命令。**作用域=画布容器聚焦**：本处理器只挂在画布根——收到的
* 键事件天然起自画布域内（画布失焦/宿主别处的键到不了这里=不触发、不劫持宿主
* 全局键）；命中即消费（preventDefault+执行，返回 true——调用方不再派发进内核
* 交互机）；key repeat 只消费不执行（票 09/10 防抖口径统一收编）；未命中返回
* false 照常走归一化派发管线——交互机语义原样（Delete/Escape 解绑后回落机内
* 原语义，不是禁用）。本模块为 CanvasView 内部接线不出 barrel——宿主换键/查表/
* 存档走 controller.commands 公共面。 */
/** DOM 键事件→组合键域：归一化（normalizeModifiers）后经 kernel `keyComboFrom`
* 单点入域（小写化+Ctrl/Cmd 合并主修饰的单一实现——跨平台同键位）。 */
function comboFromKeyboardEvent(e) {
	return keyComboFrom(e.key, normalizeModifiers(e));
}
/** 键盘事件是否命中画布命令绑定：命中即消费（preventDefault+执行，返回 true）；
* 未命中返回 false 照常走归一化派发管线。绑定表事件时取值恒新鲜（placement
* getter 先例——宿主改键即时生效，无需订阅重渲）。
* 键盘隔离守卫（票 50，票 47 裁 7）：起自控件域（data-fl-satellite/widget）的键
* 恒不命中——本函数的独立防线（包裹层自吞之外的双保险；wheel/contextmenu 同款
* isIsolatedEventTarget 收编）。 */
function handleCommandKey(e, controller) {
	if (isIsolatedEventTarget(e.target)) return false;
	const combo = comboFromKeyboardEvent(e);
	const binding = controller.commands.match(combo);
	if (binding === void 0) return false;
	e.preventDefault();
	if (!e.repeat) controller.commands.executeCommand(binding.commandId);
	return true;
}
//#endregion
//#region src/svelte/keyboard.ts
/** plain Esc 组合键（分层判定键——与默认键位表同形）。 */
var PLAIN_ESCAPE = {
	key: "escape",
	ctrl: false,
	alt: false,
	shift: false
};
/** DOM 事件是否 plain Esc（无 Ctrl/Alt/Meta/Shift——带修饰的 Esc 不归分层）。
* DOM→组合键域走 keybindings 单点（Meta 归一进 Ctrl——不手抄修饰键映射）。 */
function isPlainEscape(e) {
	const combo = comboFromKeyboardEvent(e);
	return combo.key === PLAIN_ESCAPE.key && combo.ctrl === PLAIN_ESCAPE.ctrl && combo.alt === PLAIN_ESCAPE.alt && combo.shift === PLAIN_ESCAPE.shift;
}
/** 宿主是否接管 plain Esc：组合键已改绑到非内建取消命令。未绑仍走出口分层
* （spec §5.1「或该组合键未绑定」）。 */
function hostOwnsPlainEscape(controller) {
	const binding = controller.commands.match(PLAIN_ESCAPE);
	return binding !== void 0 && binding.commandId !== BUILTIN_COMMANDS.cancelGesture;
}
/** plain Esc 三层（票 03）：有手势→既有取消手势路；无手势有选区→既有清选区路
* （两者都不拦截，照常落命令表/派发环）；都无→消费并执行向前出口，不碰选区。
* repeat 只消费不执行（出口键防抖）；返回 true=本层已消费。 */
function handlePlainEscapeLayer(e, controller) {
	if (canvasGestureActive(controller)) return false;
	const selection = controller.getSelectionState();
	if (selection.selected.size > 0 || (selection.edges?.size ?? 0) > 0) return false;
	e.preventDefault();
	if (!e.repeat) controller.commands.executeCommand(BUILTIN_COMMANDS.exitCanvas);
	return true;
}
/** plain Esc 分层总入口（抽件守复杂度）：非 plain/宿主已接管返回 false 交命令表；
* 菜单开面期返回 false——Esc 归 dispatch-loop 旁路关菜单（不复位到出口；命令表里
* 的 Esc 别名仍经派发环走到旁路，不在此抢）。否则交三层判定。 */
function handleEscapeLayers(e, controller) {
	if (!isPlainEscape(e)) return false;
	if (controller.getContextMenuState() !== void 0) return false;
	if (hostOwnsPlainEscape(controller)) return false;
	return handlePlainEscapeLayer(e, controller);
}
function createKeyboardBridge(deps) {
	return {
		onKeyDown(e) {
			if (isIsolatedEventTarget(e.target)) return;
			if (handleEscapeLayers(e, deps.controller)) return;
			if (e.key === " ") e.preventDefault();
			if (deps.machine().spaceDown && e.key.startsWith("Arrow")) {
				e.preventDefault();
				deps.controller.dispatchInput(normalizeKey(e, "key-down"));
				return;
			}
			if (handleCommandKey(e, deps.controller)) return;
			deps.controller.dispatchInput(normalizeKey(e, "key-down"));
		},
		onKeyUp(e) {
			if (isIsolatedEventTarget(e.target)) return;
			deps.controller.dispatchInput(normalizeKey(e, "key-up"));
		},
		onBlur() {
			deps.controller.dispatchInput({
				type: "key-up",
				key: " ",
				modifiers: []
			});
		}
	};
}
//#endregion
//#region src/svelte/labels.ts
/** 库产 aria-label 词表覆写（票 50，票 47 裁 8 i18n）：CanvasView 可选 `labels`
* props 覆写库自产的无障碍文案——缺省中文（=现状零行为变化）；英文宿主/发布叙事
* 可覆写（SF ariaLabelConfig 极简版）。覆写面=库**新造**文案三处（画布根/折叠钮
* 两态）；节点 aria-label=displayNodeTitle 单源（票 15——文案本就归宿主词表/自定义
* 标题，无库产面、不经此覆写）。 */
/** 缺省词表（中文现状——零覆写时逐值等价票 26 既有文案）。 */
var DEFAULT_CANVAS_LABELS = {
	canvas: "画布",
	collapseNode: "折叠节点",
	expandNode: "放开节点"
};
/** 解析合并（浅合并+缺省填充——未传键走中文现状）。 */
function resolveCanvasLabels(labels) {
	return {
		...DEFAULT_CANVAS_LABELS,
		...labels
	};
}
/** aria-activedescendant 值（票 50）：图序末位选中锚点（selectionAnchor 单源）的
* DOM id——`${prefix}-${nodeId}`（CanvasNodes 节点根同式渲染 id）；空选区 undefined
*（属性不落）。多选只指一个=已知边界（票 47 裁 2 记档——锚点即「指那一个」）。 */
function activeDescendantId(nodes, selected, prefix) {
	const anchor = selectionAnchor(nodes, selected);
	return anchor === void 0 ? void 0 : `${prefix}-${anchor.id}`;
}
//#endregion
//#region src/svelte/sidecar-props.ts
/** 置入三张旁边声明并返回复位函数（卸载/重挂时回 undefined——opt-out 语义）。 */
function attachSidecarDecls(controller, decls) {
	controller.setNodeLocks(decls.nodeLocks);
	controller.setConnectionRules(decls.connectionRules);
	controller.setEdgeShape(decls.edgeShape);
	return () => {
		controller.setNodeLocks(void 0);
		controller.setConnectionRules(void 0);
		controller.setEdgeShape(void 0);
	};
}
//#endregion
//#region src/svelte/read-only-view.svelte.ts
function createReadOnlyView(controller, place, titleEdit) {
	let active = $.state($.proxy(controller.isReadOnly()));
	let declared = false;
	onDestroy(() => {
		if (declared) controller.setReadOnly(false);
	});
	return {
		get active() {
			return $.get(active);
		},
		bindProp(readOnly) {
			if (readOnly === void 0) {
				if (!declared) return;
				declared = false;
				controller.setReadOnly(false);
				return;
			}
			declared = true;
			controller.setReadOnly(!!readOnly);
		},
		onNotify() {
			$.set(active, controller.isReadOnly(), true);
			if (!$.get(active)) return;
			place.closeSearch();
			titleEdit.cancel();
		}
	};
}
//#endregion
//#region src/svelte/input-view.svelte.ts
function createDeclarativeSlot(initial, write) {
	let wrote = false;
	return {
		bind(value) {
			if (value === void 0) {
				if (!wrote) return;
				wrote = false;
				write(initial);
				return;
			}
			wrote = true;
			write(value);
		},
		restore() {
			if (wrote) write(initial);
		}
	};
}
function createInputView(host) {
	const keyboard = createKeyboardBinding(host);
	const pointer = createPointerBinding(host);
	onDestroy(() => {
		keyboard.restore();
		pointer.restore();
	});
	return {
		get pointer() {
			return pointer.current;
		},
		bindProp(input) {
			keyboard.bind(input);
			pointer.bind(input);
		}
	};
}
/** 键盘档：条件值经骨架声明式绑定（未给 tabTraversal=不碰条件槽）。 */
function createKeyboardBinding(host) {
	const slot = createDeclarativeSlot(host.commands.isConditionEnabled(TAB_TRAVERSAL_CONDITION$1), (enabled) => host.commands.setCondition(TAB_TRAVERSAL_CONDITION$1, enabled));
	return {
		bind: (input) => slot.bind(input?.keyboard?.tabTraversal),
		restore: slot.restore
	};
}
/** 指针档同款骨架；部分对象写解析值（未指定键取缺省，不沿用旧值）。写回调同步
* 更新 `$state` 镜像——模板与路由 getter 读同一份反应式值。 */
function createPointerBinding(host) {
	const initial = host.getInputPointer();
	let current = $.state($.proxy(initial));
	const slot = createDeclarativeSlot(initial, (value) => {
		host.setInputPointer(value);
		$.set(current, host.getInputPointer(), true);
	});
	return {
		get current() {
			return $.get(current);
		},
		bind(input) {
			const pointer = input?.pointer;
			slot.bind(pointer === void 0 ? void 0 : resolveInputPointer(pointer));
		},
		restore: slot.restore
	};
}
//#endregion
//#region src/svelte/snap-view.svelte.ts
function createSnapView(controller) {
	let guides = $.state($.proxy(controller.getSnapGuides()));
	const off = controller.subscribe(() => {
		$.set(guides, controller.getSnapGuides(), true);
	});
	onDestroy(() => {
		off();
		controller.setSnapOptions(void 0);
	});
	return {
		get guides() {
			return $.get(guides);
		},
		bindProp(snap) {
			controller.setSnapOptions(snap);
			$.set(guides, controller.getSnapGuides(), true);
		}
	};
}
//#endregion
//#region src/svelte/dragdrop.ts
/** 拖放落节点契约（票 02）：宿主侧栏/外部源经 dataTransfer 携带 typeId 拖入画布。
* MIME 对齐 ComfyUI 先例（application/x-comfy-node）形制：结构化自定义 MIME 为主，
* text/plain 为外部源回退。回退收紧（code-review 裁定）：结构化 MIME=宿主明确意图，
* 未注册 typeId 也放行（回退显示面）；text/plain=环境文本，任意内容放行会让
* 「拖段普通文字进画布」产垃圾节点——须词表命中（registry.lookup）才落。 */
/** 本库结构化拖放 MIME（宿主侧栏 dragstart 时写入）。 */
var FLOWLOOM_NODE_MIME = "application/x-flowloom-node-type";
var PLAIN_TEXT_MIME = "text/plain";
/** dragover 阶段判定：是否本库认可的节点拖放（dragover 下 getData 受保护，
* 只能按 types 判——命中才 preventDefault 允许放置；text/plain 可能最终不落，
* 放行只是允许 drop 手势，drop 时再收紧）。 */
function isNodeDragDataTransfer(dt) {
	return dt.types.includes("application/x-flowloom-node-type") || dt.types.includes(PLAIN_TEXT_MIME);
}
/** drop 阶段读取被拖的 typeId：自定义 MIME 优先（明确意图，未注册型放行——
* 渲染回退显示 typeId）；text/plain 回退需词表命中（lookup 注入时）。
* 无载荷/空白内容/回退未命中返回 undefined（渲染层忽略本次 drop）。 */
function readDraggedTypeId(dt, lookup) {
	const typeId = (dt.types.includes("application/x-flowloom-node-type") ? dt.getData(FLOWLOOM_NODE_MIME) : dt.types.includes(PLAIN_TEXT_MIME) ? dt.getData(PLAIN_TEXT_MIME) : "").trim();
	if (typeId === "") return void 0;
	if (!dt.types.includes("application/x-flowloom-node-type") && lookup !== void 0 && lookup.lookup(typeId) === void 0) return;
	return typeId;
}
/** 宿主侧栏 dragstart 侧的写入助手：双格式齐写（结构化 + 纯文本回退），
* 与 readDraggedTypeId 成对——拖放契约单点成文。 */
function setNodeDragData(dt, typeId) {
	dt.setData(FLOWLOOM_NODE_MIME, typeId);
	dt.setData(PLAIN_TEXT_MIME, typeId);
}
//#endregion
//#region src/svelte/placement.svelte.ts
function createNodePlacement(deps) {
	let search = $.state(void 0);
	function onDblClick(e) {
		const spot = dblClickSpot(deps, e.clientX, e.clientY);
		if (spot !== void 0) $.set(search, {
			...spot,
			linkOrigin: void 0
		}, true);
	}
	function openLinkSearch(origin, at) {
		$.set(search, {
			graph: at,
			screen: graphToScreen(deps.viewport(), at),
			linkOrigin: origin
		}, true);
	}
	function onDrop(e) {
		if (deps.controller.isReadOnly()) return;
		const typeId = draggedTypeId(deps, e);
		if (typeId === void 0) return;
		e.preventDefault();
		const p = screenToGraph(deps.viewport(), localPoint(deps, e.clientX, e.clientY));
		deps.controller.placeNode(typeId, p.x, p.y);
		closeSearch();
	}
	function closeSearch() {
		$.set(search, void 0);
	}
	return {
		get search() {
			return $.get(search);
		},
		onDblClick,
		onDragOver: (e) => dragOverGuard(deps, e),
		onDrop,
		closeSearch,
		openLinkSearch,
		activateSelection: () => activateAnchor(deps)
	};
}
/** Enter 激活选中（票 50）：平移态让位（双击面等效含 yield）；锚=图序末位选中
*（selectionAnchor——与 aria-activedescendant 同锚单源）；屏幕锚=节点左上投影。 */
function activateAnchor(deps) {
	const machine = deps.machine();
	if (machine.panning || machine.spaceDown) return;
	const anchor = selectionAnchor(deps.graph().nodes, deps.selection());
	if (anchor === void 0) return;
	activateNodeAt(deps, anchor, graphToScreen(deps.viewport(), {
		x: anchor.x,
		y: anchor.y
	}));
}
/** 双击落点判定（票 15 双击面统一收口）：平移模式（空格按住/平移中）不弹；
* 命中子图占位→进入该子图（票 10，ComfyUI 同构）；命中普通节点→改道钩子优先、
* 缺省回落分派标题编辑（story 26——票 32）；命中保留代理→忽略；命中组头（票 10：
* 组框顶带，折叠卡片整盒）→折叠钮同义 toggle；未命中节点但命中边路径→不弹面板
* （story 10 语义=双击**空白**——票 11 记档的「边路径双击照弹搜索面板」噪声就此
* 收口）；真空白→双锚开面。 */
function dblClickSpot(deps, clientX, clientY) {
	const machine = deps.machine();
	if (machine.panning || machine.spaceDown) return void 0;
	const local = localPoint(deps, clientX, clientY);
	const view = deps.graph();
	const hit = hitTestNode(deps.viewport(), {
		registry: deps.controller.registry,
		subgraphs: view.subgraphs
	}, hittableNodes(view), local);
	if (hit !== void 0) {
		activateNodeAt(deps, hit, local);
		return;
	}
	const header = hitTestGroupHeader(deps.viewport(), view.groups, local);
	if (header !== void 0) {
		if (!deps.controller.isReadOnly()) deps.controller.toggleGroupCollapsed(header.id);
		return;
	}
	if (hitTestEdgePath(deps.viewport(), linkWorldOf(deps, view), local) !== void 0) return;
	if (deps.controller.isReadOnly()) return void 0;
	return {
		screen: local,
		graph: screenToGraph(deps.viewport(), local)
	};
}
/** 命中节点的激活路（票 50 双击/Enter 双入口共用——「Enter=双击面完整等效」的
* 单一实现）：子图占位=进入该子图（票 10）；普通节点=改道钩子优先、缺省回落
* 原位改名（票 32/票 15）；保留代理=忽略。content 档（票 04）不进入原位改名——
* 内容区归宿主，双击/Enter 先问 onNodeDoubleClick（不吃则 no-op）。 */
function activateNodeAt(deps, node, local) {
	if (node.typeId === SUBGRAPH_TYPE_ID) {
		enterHitSubgraph(deps, node.id);
		return;
	}
	if (isReservedNode(node)) return;
	if (isContentNode(deps, node)) {
		if (deps.controller.onNodeDoubleClick?.(node, local) === true) return;
		deps.liftContent?.(node);
		return;
	}
	routeTitleEdit(deps, node, local);
}
/** content 档判定（票 04）：与渲染层同一词表源（kernel nodeChrome），分派不另立口径。 */
function isContentNode(deps, node) {
	const view = deps.graph();
	const source = {
		registry: deps.controller.registry,
		subgraphs: view.subgraphs
	};
	return nodeChrome(source, node) === "content";
}
/** 双击普通节点的改道收口（票 32）：onNodeDoubleClick 钩子在位且非显式拒接
* （仅返回 false）=宿主吃双击；缺省/false=回落原位改名（票 15 行为不迁）。
* 参数与 editTitle 同形（命中节点+画布本地屏幕坐标）。 */
function routeTitleEdit(deps, node, local) {
	const hook = deps.controller.onNodeDoubleClick;
	if (hook !== void 0 && hook(node, local) !== false) return;
	if (deps.controller.isReadOnly()) return;
	deps.editTitle?.(node, local);
}
/** 喂机世界（边路径命中的容器视图投影——dispatch-loop machineWorld 同形，类型
* 标注 LinkWorld 使「同形」由注释约定升为类型契约：漂移即编译红）。 */
function linkWorldOf(deps, view) {
	return {
		graph: view,
		viewport: deps.viewport(),
		registry: deps.controller.registry,
		subgraphs: view.subgraphs
	};
}
/** 双击占位的进入路：容器尺寸可得则交 controller 适配兜底（无 LRU 记忆时）。 */
function enterHitSubgraph(deps, id) {
	const el = deps.root();
	const fitSize = el === void 0 ? void 0 : {
		width: el.clientWidth,
		height: el.clientHeight
	};
	deps.controller.enterSubgraph(id, fitSize);
}
/** 拖放放行判定：dragover 只按 types 判（此阶段 getData 受保护），命中才
* preventDefault（否则浏览器按默认处理拖放，drop 不会来）。只读（票 14）:
* 不放行——落位入口整体不响应。 */
function dragOverGuard(deps, e) {
	if (deps.controller.isReadOnly()) return;
	const dt = e.dataTransfer;
	if (dt !== null && isNodeDragDataTransfer(dt)) {
		e.preventDefault();
		dt.dropEffect = "copy";
	}
}
/** drop 载荷读取：结构化 MIME 优先/词表闸收紧 text/plain 回退（dragdrop.ts 契约）。 */
function draggedTypeId(deps, e) {
	return e.dataTransfer === null ? void 0 : readDraggedTypeId(e.dataTransfer, deps.controller.registry);
}
/** DOM 事件坐标→画布本地屏幕坐标（归一化管线同款换算）。 */
function localPoint(deps, clientX, clientY) {
	const rect = elementRect(deps.root());
	return {
		x: clientX - rect.left,
		y: clientY - rect.top
	};
}
//#endregion
//#region src/svelte/hover-tooltip.svelte.ts
function createHoverTooltip(deps) {
	let hover = $.state(void 0);
	function onPointerOver(e) {
		const el = e.target instanceof Element ? e.target.closest("[data-fl-node]") : null;
		if (el === null) {
			$.set(hover, void 0);
			return;
		}
		const rect = elementRect(deps.root());
		$.set(hover, {
			nodeId: el.getAttribute("data-fl-node") ?? "",
			x: e.clientX - rect.left,
			y: e.clientY - rect.top
		}, true);
	}
	function clearHover() {
		$.set(hover, void 0);
	}
	const tip = $.derived(() => $.get(hover) === void 0 ? void 0 : projectTip(deps, $.get(hover)));
	return {
		get tip() {
			return $.get(tip);
		},
		onPointerOver,
		clearHover
	};
}
/** 可见投影（纯函数面）：编辑/图手势在途让位 + 悬停节点仍活 + 两行内容单源
* displayNodeTitle。 */
function projectTip(deps, h) {
	if (deps.editing()) return void 0;
	if (deps.selection().gesture.kind !== "idle" || deps.link().gesture.kind !== "idle" || deps.reroute().gesture.kind !== "idle") return;
	const graph = deps.graph();
	const node = graph.nodes.find((n) => n.id === h.nodeId);
	if (node === void 0) return void 0;
	return {
		title: displayNodeTitle(deps.controller.registry, graph.subgraphs, node),
		typeId: node.typeId,
		x: h.x,
		y: h.y
	};
}
//#endregion
//#region src/svelte/title-edit.svelte.ts
function createTitleEdit(controller, view) {
	let editing = $.state(void 0);
	function begin(nodeId, screen, width) {
		const graph = view();
		const node = nodeById(graph, nodeId);
		if (node === void 0) return;
		$.set(editing, {
			nodeId,
			initial: displayNodeTitle(controller.registry, graph.subgraphs, node),
			hadCustom: nodeCustomTitle(node) !== void 0,
			screen,
			width
		}, true);
	}
	function commit(value) {
		const current = $.get(editing);
		if (current === void 0) return;
		$.set(editing, void 0);
		const trimmed = value.trim();
		if (trimmed === current.initial) return;
		if (trimmed === "" && !current.hadCustom) return;
		controller.setNodeData(current.nodeId, { [TITLE_DATA_KEY]: trimmed });
	}
	function cancel() {
		$.set(editing, void 0);
	}
	return {
		get open() {
			return $.get(editing);
		},
		begin,
		commit,
		cancel
	};
}
//#endregion
//#region src/svelte/cull-pins.ts
/** 剔除钉住集（票 15，自 cull.svelte.ts 抽出）：普通 .ts 模块——这些 Set 每次重算
* 新建、纯一次性容器，不承担响应式职责（放 .svelte.ts 会被 svelte/prefer-svelte-
* reactivity 误报）。钉住口径见 cull.svelte.ts 模块头：只为正确性钉（读屏锚点/
* 编辑中/手势/动画 run/宿主 pinnedIds）。节点矩形表归 kernel `nodeRectsOf`。 */
/** 钉住集一趟：宿主点名 → 读屏/编辑/手势 → 动画 run（驱动读取面）。 */
function collectPins(deps, graph, option) {
	const pins = {
		nodes: /* @__PURE__ */ new Set(),
		edges: /* @__PURE__ */ new Set()
	};
	for (const id of hostPinnedIds(option)) {
		pins.nodes.add(id);
		pins.edges.add(id);
	}
	addInteractionPins(pins, deps, graph);
	addDriverPins(pins, deps.controller.animationDriver);
	return pins;
}
/** 交互正确性钉：aria 锚点/标题编辑目标/连线起点入节点集，reroute 边入边集。 */
function addInteractionPins(pins, deps, graph) {
	const anchor = selectionAnchor(graph.nodes, deps.selection());
	if (anchor !== void 0) pins.nodes.add(anchor.id);
	addId(pins.nodes, deps.titleEditNodeId());
	addId(pins.nodes, deps.linkOriginNodeId());
	addId(pins.edges, deps.rerouteEdgeId());
}
/** 动画 run 钉：驱动当前 graph run 的新增+退场节点/边（run 结束即空集）。 */
function addDriverPins(pins, driver) {
	const read = driver;
	for (const id of read?.pinnedNodeIds?.() ?? []) pins.nodes.add(id);
	for (const id of read?.pinnedEdgeIds?.() ?? []) pins.edges.add(id);
}
function hostPinnedIds(option) {
	return option === true ? [] : option.pinnedIds ?? [];
}
function addId(target, id) {
	if (id !== void 0) target.add(id);
}
var CULL_MAX_OVERSCAN_PX = 2e3;
var CULL_OFF = {};
function createCullView(deps) {
	const model = $.derived(() => computeCull(deps));
	return {
		get nodes() {
			return $.get(model).nodes;
		},
		get groups() {
			return $.get(model).groups;
		},
		get edgeCull() {
			return $.get(model).edgeCull;
		}
	};
}
/** 一趟剔除（09 §3 口径表）：rect 不可判定（关档/尺寸未发布/非正）→ CULL_OFF。 */
function computeCull(deps) {
	const option = deps.cull();
	if (option === void 0 || option === false) return CULL_OFF;
	deps.runEpoch();
	const size = deps.viewSize();
	const viewport = deps.viewport();
	const graph = deps.graph();
	const rect = size === void 0 ? void 0 : visibleGraphRect(viewport, size, overscanOf(option));
	if (rect === void 0) return CULL_OFF;
	const source = {
		registry: deps.controller.registry,
		subgraphs: graph.subgraphs
	};
	const pins = collectPins(deps, graph, option);
	return {
		nodes: visibleNodes(source, graph.nodes, rect, pins.nodes),
		groups: visibleGroups(graph.groups, rect),
		edgeCull: {
			rect,
			scale: viewport.scale,
			nodeRects: nodeRectsOf(source, graph.nodes),
			pinnedEdgeIds: pins.edges
		}
	};
}
/** 保留圈解析：`true`=缺省；对象档读 `overscanPx`（缺省 200，clamp [0,2000]，
* 非有限值回落缺省）。 */
function overscanOf(option) {
	if (option === true) return 200;
	const raw = option.overscanPx;
	if (raw === void 0 || !Number.isFinite(raw)) return 200;
	return Math.min(CULL_MAX_OVERSCAN_PX, Math.max(0, raw));
}
//#endregion
//#region src/svelte/lod-view.svelte.ts
var LOD_OFF = {
	enabled: false,
	baseTier: "full",
	fullIds: /* @__PURE__ */ new Set()
};
function createLodView(deps) {
	let lifted = $.state($.proxy(liftedIdOf(deps.controller)));
	const model = $.derived(() => resolveLodView(deps, $.get(lifted)));
	return {
		get enabled() {
			return $.get(model).enabled;
		},
		get baseTier() {
			return $.get(model).baseTier;
		},
		get fullIds() {
			return $.get(model).fullIds;
		},
		onNotify() {
			$.set(lifted, liftedIdOf(deps.controller), true);
		}
	};
}
/** 一趟解析：关档免费（不碰选区/阈值）；开档归一阈值→基准档→覆盖集。 */
function resolveLodView(deps, lifted) {
	const option = deps.lod();
	if (option === void 0 || option === false) return LOD_OFF;
	const opts = option === true ? {} : option;
	return {
		enabled: true,
		baseTier: resolveLodTier(deps.scale(), resolveLodThresholds(opts)),
		fullIds: fullOverrideIds(deps, opts, lifted)
	};
}
/** 逐节点回全量集（去重后一次算成集合；抬升节点豁免选中路——21 §6）。 */
function fullOverrideIds(deps, opts, lifted) {
	const ids = new SvelteSet(opts.fullIds ?? []);
	const editId = deps.titleEditNodeId();
	if (editId !== void 0) ids.add(editId);
	if (opts.selectionFull === false) return ids;
	for (const id of deps.selected()) if (id !== lifted) ids.add(id);
	return ids;
}
/** 抬升侧车读取（22 接线前方法不存在=undefined——不抛）。 */
function liftedIdOf(controller) {
	return controller.getLiftedId?.();
}
//#endregion
//#region src/svelte/lift-view.svelte.ts
var EMPTY_BASELINE = [];
function createLiftView(deps) {
	const state = $.proxy({
		lifted: deps.controller.getLiftedId(),
		revision: 0,
		exitModel: void 0,
		exitMs: 0,
		epoch: 0,
		baseline: EMPTY_BASELINE
	});
	const runtime = {};
	const enabled = $.derived(() => liftEnabled(deps));
	const openModel = $.derived(() => openModelOf(deps, state));
	const card = $.derived(() => $.get(enabled) ? $.get(openModel) ?? state.exitModel : void 0);
	$.user_effect(() => subscribeLift(deps, state, runtime));
	return liftApi(deps, state, () => $.get(enabled), () => $.get(card));
}
/** 对外读面与方法（getter 读派生/状态，事件时点新鲜）。 */
function liftApi(deps, state, enabledOf, cardOf) {
	return {
		get enabled() {
			return enabledOf();
		},
		get active() {
			return cardOf() !== void 0;
		},
		get card() {
			return cardOf();
		},
		get exiting() {
			return state.exitModel !== void 0;
		},
		get exitDuration() {
			return state.exitMs;
		},
		get openEpoch() {
			return state.epoch;
		},
		activate: (node) => activateLift(deps, node, enabledOf()),
		close: () => deps.controller.closeLift()
	};
}
/** 打开态模型（读 state.revision 建立依赖；图/尺寸/内容表/只读均在实时源上读）。 */
function openModelOf(deps, state) {
	state.revision;
	const id = state.lifted;
	if (id === void 0) return void 0;
	const graph = deps.controller.getState();
	const node = graph.nodes.find((candidate) => candidate.id === id);
	if (node === void 0) return void 0;
	const source = {
		registry: deps.controller.registry,
		subgraphs: graph.subgraphs
	};
	const viewSize = deps.controller.viewSize.get() ?? {
		width: 0,
		height: 0
	};
	return cardModelOf(deps, node, liftCardGeometry(nodeContentSize(source, node), viewSize, resolveLiftOptions(deps.lift())));
}
/** 渲染模型装配（标题/类别/类型 label/选区/只读/内容组件）。 */
function cardModelOf(deps, node, geometry) {
	const registry = deps.controller.registry;
	const subgraphs = deps.controller.getState().subgraphs;
	return {
		node,
		title: displayNodeTitle(registry, subgraphs, node),
		typeLabel: registry.lookup(node.typeId)?.label ?? node.typeId,
		category: nodeCategoryColor({
			registry,
			subgraphs
		}, node),
		left: geometry.card.x,
		top: geometry.card.y,
		cardWidth: geometry.card.width,
		cardHeight: geometry.card.height,
		width: geometry.content.width,
		height: geometry.content.height,
		selected: deps.controller.getSelectionState().selected.has(node.id),
		readOnly: deps.controller.isReadOnly(),
		component: deps.nodeComponents()[node.typeId]
	};
}
/** controller + viewSize 自订阅：revision 冲刷派生；侧车开/关/切换与选中变化在此收口。 */
function subscribeLift(deps, state, runtime) {
	const bump = () => untrack(() => {
		state.revision += 1;
	});
	const offController = deps.controller.subscribe(() => {
		bump();
		untrack(() => onNotify(deps, state, runtime));
	});
	const offSize = deps.controller.viewSize.subscribe(bump);
	return () => {
		offController();
		offSize();
		cancelExit(state, runtime);
	};
}
/** 侧车镜像：开/关/切换各恰一次走这里；同值只看选中是否变化（变了关卡片）。 */
function onNotify(deps, state, runtime) {
	const next = deps.controller.getLiftedId();
	if (next === state.lifted) {
		if (next !== void 0 && selectionChanged(deps, state)) deps.controller.closeLift();
		return;
	}
	if (next === void 0) beginClose(deps, state, runtime);
	else beginOpen(deps, state, runtime, next);
}
/** 选中变化判定（开卡快照 vs 当前选区）。 */
function selectionChanged(deps, state) {
	const selected = deps.controller.getSelectionState().selected;
	return state.baseline.length !== selected.size || !state.baseline.every((id) => selected.has(id));
}
function beginOpen(deps, state, runtime, id) {
	cancelExit(state, runtime);
	state.lifted = id;
	state.baseline = [...deps.controller.getSelectionState().selected];
	state.epoch += 1;
}
/** 收起：立即清侧车；有卡且仍可渲染 → 退场窗口（节点消亡/lift 关/关档时为瞬时）。 */
function beginClose(deps, state, runtime) {
	const hadOpen = state.lifted !== void 0;
	const previous = openModelOf(deps, state);
	state.lifted = void 0;
	state.baseline = EMPTY_BASELINE;
	if (!hadOpen) return;
	restoreFocus(deps.root());
	if (previous === void 0 || !liftEnabled(deps)) return;
	const ms = exitDurationOf(deps.animation());
	if (ms <= 0) return;
	state.exitMs = ms;
	state.exitModel = previous;
	runtime.timer = setTimeout(() => {
		runtime.timer = void 0;
		state.exitModel = void 0;
	}, ms);
}
function cancelExit(state, runtime) {
	if (runtime.timer !== void 0) clearTimeout(runtime.timer);
	runtime.timer = void 0;
	state.exitModel = void 0;
}
/** 内建触发：只读 + 开档 + content 档（保留型/其它档 false——分派面同词表源）。 */
function activateLift(deps, node, enabled) {
	if (!enabled || !deps.controller.isReadOnly()) return false;
	const graph = deps.controller.getState();
	if (!isLiftableNode({
		registry: deps.controller.registry,
		subgraphs: graph.subgraphs
	}, node)) return false;
	deps.controller.lift(node.id);
	return true;
}
function liftEnabled(deps) {
	const option = deps.lift();
	return option !== void 0 && option !== false;
}
/** 退场时长（21 §4）：关档/减动 → 0（不退场）；否则 animation.lift.exitDuration。 */
function exitDurationOf(animation) {
	const config = resolveAnimationConfig(animation);
	return gatedByMode(config) ? 0 : config.lift.exitDuration;
}
/** 焦点归还画布根（仅当焦点在卡片内：程序化关闭不抢宿主焦点）。 */
function restoreFocus(root) {
	if (root === void 0) return;
	const card = root.querySelector("[data-fl-lift]");
	const active = document.activeElement;
	if (card !== null && active !== null && card.contains(active)) root.focus();
}
/** DOM button 语义：0=左键（本路由唯一入口）、1=中键（平移机既有起手键）。 */
var LEFT_BUTTON = 0;
var MIDDLE_BUTTON = 1;
/** 非 boxModifier 的修饰键：按下即按既有选区语义直通（Ctrl/Alt/Meta 全列）。 */
var NON_PAN_MODIFIERS = [
	"ctrl",
	"alt",
	"meta"
];
function createEmptyDragRouter(controller, root, pointer) {
	const state = {
		controller,
		root,
		pointer,
		candidate: void 0
	};
	return {
		routeDown: (event, pointerId) => routeDown(state, event, pointerId),
		routeMove: (event, pointerId) => routeMove(state, event, pointerId),
		routeUp: (event, pointerId, button) => routeUp(state, event, pointerId, button),
		routeCancel: () => routeCancel(state)
	};
}
function routeDown(state, event, pointerId) {
	const controller = state.controller;
	if (event.button !== LEFT_BUTTON) return "pass";
	if (controller.getViewportMachineState().spaceDown || pointerGestureActive(controller)) return "pass";
	const config = state.pointer();
	if (config.emptyDrag === "box") return "pass";
	if (controller.getContextHitAt(event.x, event.y).kind !== "empty") return "pass";
	if (event.modifiers.includes(config.boxModifier)) return boxReplace(state, event, config.boxModifier);
	if (!isPanModifierSet(event.modifiers)) return "pass";
	state.candidate = {
		pointerId,
		startX: event.x,
		startY: event.y,
		started: false
	};
	capturePointer(state.root(), pointerId);
	return "candidate";
}
/** boxModifier+空白=替换框选：剥掉该修饰键后派发（选区机见空基底起框；Shift 等
* 其余修饰保留——Ctrl+Shift 仍是追加）。 */
function boxReplace(state, event, boxModifier) {
	state.controller.dispatchInput({
		...event,
		modifiers: event.modifiers.filter((mod) => mod !== boxModifier)
	});
	return "dispatched";
}
function routeMove(state, event, pointerId) {
	const candidate = state.candidate;
	if (candidate === void 0 || candidate.pointerId !== pointerId) return false;
	if (!candidate.started) {
		if (distanceFrom(candidate, event) <= 3) return true;
		candidate.started = true;
		startPan(state.controller, candidate);
	}
	state.controller.dispatchInput(event);
	return true;
}
function routeUp(state, event, pointerId, button) {
	const candidate = state.candidate;
	if (candidate === void 0 || candidate.pointerId !== pointerId) return false;
	if (button !== LEFT_BUTTON) return false;
	state.candidate = void 0;
	releasePointer(state.root(), pointerId);
	if (candidate.started) {
		state.controller.dispatchInput(event);
		return true;
	}
	if (distanceFrom(candidate, event) > 3) {
		startPan(state.controller, candidate);
		state.controller.dispatchInput(event);
		return true;
	}
	clickOnEmpty(state.controller, candidate);
	return true;
}
function routeCancel(state) {
	const candidate = state.candidate;
	if (candidate === void 0) return false;
	state.candidate = void 0;
	releasePointer(state.root(), candidate.pointerId);
	if (candidate.started) state.controller.dispatchInput({
		type: "pointer-up",
		x: 0,
		y: 0,
		modifiers: []
	});
	return true;
}
/** 无 Shift 且无 Ctrl/Alt/Meta 才是平移候选（有其他修饰=既有选区语义直通）。 */
function isPanModifierSet(modifiers) {
	return !modifiers.includes("shift") && !NON_PAN_MODIFIERS.some((mod) => modifiers.includes(mod));
}
/** 合成平移起手（视口机中键路）：按下点+button=1，三机在 panOccupied 下让位。 */
function startPan(controller, start) {
	controller.dispatchInput({
		type: "pointer-down",
		x: start.startX,
		y: start.startY,
		button: MIDDLE_BUTTON,
		modifiers: []
	});
}
/** 点空白清选区：以**按下点**（命中空白处）合成 down/up 一对喂选区机——机内既有
* 「点空白清场」语义、零快照。用按下点而非松开点：≤3px 抖动跨到节点边缘也仍按
* 空白点击清场。 */
function clickOnEmpty(controller, start) {
	const at = {
		x: start.startX,
		y: start.startY
	};
	controller.dispatchInput({
		type: "pointer-down",
		...at,
		button: LEFT_BUTTON,
		modifiers: []
	});
	controller.dispatchInput({
		type: "pointer-up",
		...at,
		modifiers: []
	});
}
function distanceFrom(start, at) {
	return Math.hypot(at.x - start.startX, at.y - start.startY);
}
//#endregion
//#region src/svelte/canvas-pointer.ts
function createCanvasPointer(controller, root, pointer) {
	const emptyDrag = createEmptyDragRouter(controller, root, pointer);
	/** 平移（镜头手势）/选区手势/连线手势/reroute 手势起拖即捕获：拖出画布仍持续收事件。 */
	function onPointerDown(e) {
		if (e.button === 1) e.preventDefault();
		const event = normalizePointer(e, elementRect(root()));
		const route = emptyDrag.routeDown(event, e.pointerId);
		if (route === "candidate") return;
		if (route === "pass") controller.dispatchInput(event);
		if (pointerGestureActive(controller)) capturePointer(root(), e.pointerId);
	}
	/** 指针取消（系统手势接管等）= 交互终止：候选静默丢弃；已起平移视同 pointer-up
	* （机内不读坐标）。 */
	function onPointerCancel() {
		if (emptyDrag.routeCancel()) return;
		controller.dispatchInput({
			type: "pointer-up",
			x: 0,
			y: 0,
			modifiers: []
		});
	}
	function onPointerMove(e) {
		const event = normalizePointer(e, elementRect(root()));
		if (!emptyDrag.routeMove(event, e.pointerId)) controller.dispatchInput(event);
	}
	function onPointerUp(e) {
		const event = normalizePointer(e, elementRect(root()));
		if (!emptyDrag.routeUp(event, e.pointerId, e.button)) controller.dispatchInput(event);
	}
	return {
		onPointerDown,
		onPointerMove,
		onPointerUp,
		onPointerCancel
	};
}
//#endregion
//#region src/svelte/canvas-state.svelte.ts
function initialMirror(controller) {
	return {
		graph: controller.getState(),
		viewport: controller.getViewport(),
		machine: controller.getViewportMachineState(),
		selection: controller.getSelectionState(),
		link: controller.getLinkState(),
		reroute: controller.getRerouteState(),
		breadcrumb: controller.getBreadcrumb(),
		viewSize: controller.viewSize.get()
	};
}
/** 订阅回调单点：整袋逐项重读（同引用字段由 Svelte 反应式自去抖）。 */
function syncMirror(mirror, controller, onNotify) {
	mirror.graph = controller.getState();
	mirror.viewport = controller.getViewport();
	mirror.machine = controller.getViewportMachineState();
	mirror.selection = controller.getSelectionState();
	mirror.link = controller.getLinkState();
	mirror.reroute = controller.getRerouteState();
	mirror.breadcrumb = controller.getBreadcrumb();
	onNotify?.();
}
function createCanvasViewState(controller) {
	const mirror = $.proxy(initialMirror(controller));
	return {
		get graph() {
			return mirror.graph;
		},
		get viewport() {
			return mirror.viewport;
		},
		get machine() {
			return mirror.machine;
		},
		get selection() {
			return mirror.selection;
		},
		get link() {
			return mirror.link;
		},
		get reroute() {
			return mirror.reroute;
		},
		get breadcrumb() {
			return mirror.breadcrumb;
		},
		get viewSize() {
			return mirror.viewSize;
		},
		subscribe(onNotify) {
			return controller.subscribe(() => syncMirror(mirror, controller, onNotify));
		},
		syncViewSize() {
			mirror.viewSize = controller.viewSize.get();
			return controller.viewSize.subscribe(() => mirror.viewSize = controller.viewSize.get());
		}
	};
}
//#endregion
//#region src/svelte/root-pointer.ts
/** 挂根指针监听：move 收画布本地屏幕点（事件原样透传供 pointerType 等读取）；
* 返回清理函数（根缺省=空清理）。 */
function bindRootPointer(root, move, leave) {
	if (root === void 0) return () => {};
	const el = root;
	const onMove = (event) => {
		const rect = elementRect(el);
		move({
			x: event.clientX - rect.left,
			y: event.clientY - rect.top
		}, event);
	};
	const onLeave = () => leave();
	el.addEventListener("pointermove", onMove);
	el.addEventListener("pointerleave", onLeave);
	return () => {
		el.removeEventListener("pointermove", onMove);
		el.removeEventListener("pointerleave", onLeave);
	};
}
//#endregion
//#region src/svelte/edge-hover.svelte.ts
function createEdgeHover(controller, root, edgeShape, hidden) {
	let hovered = $.state(void 0);
	let pointerType = $.state(void 0);
	const clear = () => {
		$.set(hovered, void 0);
	};
	/** 指针移动：隐藏态直接清空（票 14——不跑边命中/几何订阅）。 */
	const move = (point, type) => {
		if (hidden?.() === true) return clear();
		$.set(pointerType, type, true);
		$.set(hovered, hitEdge(controller, edgeShape(), point), true);
	};
	/** 隐藏态清悬停（票 14）：翻转即收，不依赖下一次 pointermove。 */
	$.user_effect(() => {
		if (hidden?.() === true) clear();
	});
	$.user_effect(() => bindHover(root, move, clear));
	return {
		get edgeId() {
			return $.get(hovered);
		},
		get pointerType() {
			return $.get(pointerType);
		}
	};
}
/** 根监听挂载/重挂（$effect 收口；绑定体=共享 bindRootPointer）。 */
function bindHover(root, move, clear) {
	return bindRootPointer(root(), (point, event) => move(point, event.pointerType), clear);
}
/** 悬停命中（手势在途/节点占位=无；否则可选中边路径）。节点让位只认 hittableNodes
* （票 10 复核 P0）：折叠组的隐藏成员不遮住其旧矩形下方的可见边；隐藏边本身由
* hitTestEdgePath 的可命中边集（hittableEdges）剔除。 */
function hitEdge(controller, edgeShape, point) {
	if (pointerGestureActive(controller)) return void 0;
	const graph = controller.getState();
	const viewport = controller.getViewport();
	const source = {
		registry: controller.registry,
		subgraphs: graph.subgraphs
	};
	if (hitTestNode(viewport, source, hittableNodes(graph), point) !== void 0) return void 0;
	return hitTestSelectableEdge({
		graph,
		viewport,
		...source,
		edgeShape
	}, point);
}
var EdgeToolsRuntime = class {
	deps;
	#shownEdgeId = $.state();
	get shownEdgeId() {
		return $.get(this.#shownEdgeId);
	}
	set shownEdgeId(value) {
		$.set(this.#shownEdgeId, value, true);
	}
	suppressedEdgeId;
	lastPoint;
	#target = $.derived(() => {
		const id = this.shownEdgeId;
		return id === void 0 ? void 0 : edgeCutTarget(this.deps, id);
	});
	get target() {
		return $.get(this.#target);
	}
	set target(value) {
		$.set(this.#target, value);
	}
	constructor(deps) {
		this.deps = deps;
	}
	/** 揭示计时（$effect 体）：悬停边变化即重排；触屏/关档/隐藏立即收起。 */
	reveal() {
		if (this.deps.pointerType() === "touch") return this.reset();
		if (!this.deps.enabled() || this.deps.hidden()) return this.reset();
		const id = this.deps.hoveredEdge();
		if (id === void 0) {
			this.suppressedEdgeId = void 0;
			if (!this.nearButton()) this.dismiss();
			return;
		}
		if (id === this.suppressedEdgeId || id === this.shownEdgeId) return;
		if (this.deps.edgeLocked(id)) return this.reset();
		this.suppressedEdgeId = void 0;
		const timer = setTimeout(() => {
			this.shownEdgeId = id;
		}, 400);
		return () => clearTimeout(timer);
	}
	/** 进入隐藏清边选中（$effect 体）：交互态零图变零快照。 */
	clearHiddenSelection() {
		if (this.deps.hidden()) this.deps.controller.clearEdgeSelection();
	}
	/** 点击剪断（组件回调直传——箭头字段保 this 绑定）；冻结边拒绝零快照。 */
	cut = () => {
		const id = this.shownEdgeId;
		if (id === void 0) return false;
		this.suppressedEdgeId = id;
		this.dismiss();
		if (this.deps.edgeLocked(id)) return false;
		return this.deps.controller.removeEdge(id);
	};
	/** 根监听（$effect 体；根晚绑定/重挂由返回的清理收口）。指针两事件走共享
	* bindRootPointer，Esc 捕获层随本组合同挂同卸。 */
	bind() {
		const el = this.deps.root();
		if (el === void 0) return () => {};
		const onKey = (e) => this.onKey(e);
		el.addEventListener("keydown", onKey, true);
		const unbindPointer = bindRootPointer(el, (point) => this.onMove(point), () => this.onLeave());
		return () => {
			unbindPointer();
			el.removeEventListener("keydown", onKey, true);
		};
	}
	/** 指针移动：离开边且远离按钮=真离开（hovered 同值不再触发 effect 时靠此路）。 */
	onMove(point) {
		this.lastPoint = point;
		if (this.shownEdgeId === void 0 || this.deps.hoveredEdge() !== void 0) return;
		if (!this.nearButton()) this.dismiss();
	}
	onLeave() {
		this.lastPoint = void 0;
		this.dismiss();
	}
	/** Esc 收起（捕获层先于画布键盘桥：只收工具不退出/清选区；同一悬停不再复现）。 */
	onKey(e) {
		if (e.key !== "Escape" || e.ctrlKey || e.altKey || e.shiftKey || e.metaKey) return;
		if (this.shownEdgeId === void 0) return;
		e.preventDefault();
		e.stopImmediatePropagation();
		this.suppressedEdgeId = this.deps.hoveredEdge();
		this.dismiss();
	}
	/** 指针在剪断钮宽容区内=移向按钮而非离开边（keep 住揭示）。 */
	nearButton() {
		const button = this.target;
		const point = this.lastPoint;
		if (button === void 0 || point === void 0) return false;
		return Math.hypot(point.x - button.x, point.y - button.y) <= 18;
	}
	dismiss() {
		this.shownEdgeId = void 0;
	}
	/** 关档/触屏/隐藏的统一收场：清抑制再收起（下次启用重新计时）。 */
	reset() {
		this.suppressedEdgeId = void 0;
		this.dismiss();
	}
};
/** 建剪断工具并挂三个 $effect（组件初始化期调用一次；状态机住 runtime）。 */
function createEdgeTools(deps) {
	const runtime = new EdgeToolsRuntime(deps);
	$.user_effect(() => runtime.reveal());
	$.user_effect(() => runtime.clearHiddenSelection());
	$.user_effect(() => runtime.bind());
	return runtime;
}
/** 边中点画布本地屏幕坐标：形状折线弧长中点经视口变换（中继点/形状同源）。 */
function edgeCutTarget(deps, edgeId) {
	const graph = deps.graph();
	const edge = graph.edges.find((candidate) => candidate.id === edgeId);
	if (edge === void 0 || deps.edgeLocked(edgeId)) return void 0;
	const world = {
		registry: deps.controller.registry,
		subgraphs: graph.subgraphs,
		nodes: graph.nodes,
		groups: graph.groups
	};
	const points = pathPoints(edgeWaypoints(world, edge), edgeShapeOf(world, edge));
	const screen = graphToScreen(deps.viewport(), polylineMidpoint(points));
	return {
		edgeId,
		x: screen.x,
		y: screen.y
	};
}
/** 全程形状折线（逐段 shapePolyline 拼接、去重端点）——中点定位用。 */
function pathPoints(waypoints, shape) {
	const points = [];
	for (let i = 0; i + 1 < waypoints.length; i += 1) {
		const segment = shapePolyline(waypoints[i], waypoints[i + 1], shape);
		points.push(...i === 0 ? segment : segment.slice(1));
	}
	return points.length > 0 ? points : [{
		x: 0,
		y: 0
	}];
}
/** 折线弧长中点（零长退化取首点）——按钮贴路径中点而非包围盒中心。 */
function polylineMidpoint(points) {
	let total = 0;
	for (let i = 1; i < points.length; i += 1) total += distance(points[i - 1], points[i]);
	if (total === 0) return points[0];
	let walked = 0;
	for (let i = 1; i < points.length; i += 1) {
		const from = points[i - 1];
		const to = points[i];
		const length = distance(from, to);
		if (walked + length >= total / 2) return along(from, to, (total / 2 - walked) / length);
		walked += length;
	}
	return points[points.length - 1];
}
/** 线段上 t 比例点（零长段回落起点——除法守卫）。 */
function along(from, to, t) {
	const ratio = Number.isFinite(t) ? t : 0;
	return {
		x: from.x + (to.x - from.x) * ratio,
		y: from.y + (to.y - from.y) * ratio
	};
}
function distance(a, b) {
	return Math.hypot(b.x - a.x, b.y - a.y);
}
//#endregion
//#region src/svelte/edge-view.svelte.ts
function createEdgeView(deps) {
	const hover = createEdgeHover(deps.controller, deps.root, deps.edgeShape, deps.hidden);
	return {
		hover,
		tools: createEdgeTools({
			controller: deps.controller,
			enabled: deps.enabled,
			hidden: deps.hidden,
			hoveredEdge: () => hover.edgeId,
			pointerType: () => hover.pointerType,
			edgeLocked: (edgeId) => deps.controller.isEdgeLocked(edgeId),
			graph: deps.graph,
			viewport: deps.viewport,
			edgeShape: deps.edgeShape,
			root: deps.root
		})
	};
}
//#endregion
//#region src/svelte/edge-layer-view.svelte.ts
function createEdgeLayerView(controller, view, hoveredEdge, props) {
	const deps = {
		controller,
		view,
		hoveredEdge,
		props
	};
	const cache = new EdgeCanvasPathCache();
	const supported = canUseEdgeCanvas();
	let failed = $.state(false);
	const plan = $.derived(() => buildPlan(deps, cache, supported && !$.get(failed)));
	return {
		get plan() {
			return $.get(plan);
		},
		get mode() {
			return $.get(plan).mode;
		},
		get canvasEdgeIds() {
			return $.get(plan).canvasEdgeIds;
		},
		unavailable() {
			$.set(failed, true);
		}
	};
}
/** 一趟装配（票 18）：镜像+props 归一成纯层场景；动画 pin 边集按驱动可选读取。 */
function buildPlan(deps, cache, available) {
	const view = deps.view();
	const look = deps.props();
	view.graph;
	const graph = deps.controller.getState();
	return planEdgeCanvas({
		source: {
			registry: deps.controller.registry,
			subgraphs: graph.subgraphs
		},
		graph,
		viewport: view.viewport,
		viewSize: view.viewSize,
		layer: look.edgeLayer,
		selectedNodes: view.selection.selected,
		selectedEdges: view.selection.edges ?? EMPTY_EDGES,
		hoveredEdgeId: deps.hoveredEdge(),
		animatedEdgeIds: animatedEdgeIds(deps.controller),
		hiddenEdgeIds: hiddenEdgeIds(view),
		hasEdgeComponent: look.edgeComponent !== void 0,
		edgeJump: look.edgeJump === true,
		focusActive: focusActive(look.focus) !== void 0,
		edgeShape: look.edgeShape,
		dpr: edgeCanvasDevicePixelRatio(),
		canvasAvailable: available
	}, cache);
}
/** 动画 run 新增/退场边（驱动读取缝同 cull-pins：可选方法，未挂驱动=空）。 */
function animatedEdgeIds(controller) {
	const ids = controller.animationDriver?.pinnedEdgeIds?.();
	return ids === void 0 || ids.size === 0 ? void 0 : ids;
}
/** 改连在途被隐藏边（link-render 按 movedEdgeId 隐藏——canvas 不得补画）。 */
function hiddenEdgeIds(view) {
	const gesture = view.link.gesture;
	if (gesture.kind !== "drag" || gesture.movedEdgeId === void 0) return void 0;
	return /* @__PURE__ */ new Set([gesture.movedEdgeId]);
}
//#endregion
//#region src/svelte/group-hover.svelte.ts
function createGroupHoverView(deps) {
	let point = $.state(void 0);
	const hoveredGroupId = $.derived(() => {
		const p = $.get(point);
		return p === void 0 ? void 0 : hitTestGroup(deps.viewport(), deps.graph().groups, p)?.id;
	});
	function bind() {
		return bindRootPointer(deps.root(), (next) => {
			$.set(point, next, true);
		}, () => {
			$.set(point, void 0);
		});
	}
	$.user_effect(() => bind());
	return { get hoveredGroupId() {
		return $.get(hoveredGroupId);
	} };
}
//#endregion
//#region src/svelte/canvas-focus.ts
/** 画布出口焦点行走（票 03，spec §4.3/§5.1）：出口命令的渲染层执行体——把 DOM
* 焦点移出画布根。候选词表与 LiftOverlay 的可聚焦集同源（focusable.ts 单点），
* 在画布所属文档按 DOM 序取，跳过画布根及其子树（画布内折叠钮/widget 不是出口
* 站）并过滤 aria-hidden/inert 区。逐个 focus() 后以 `document.activeElement ===
* el` 验证生效——display:none/disabled 等自然落选，无独立可见性探测。本向无候选
* 试对侧，两侧皆无则 root.blur()（焦点回 body）。
*
* 边界（写进 usage 限制节）：正 tabindex 不重排（DOM 序优先）、不穿 shadow DOM
* （querySelectorAll 不进入 shadow 树）；焦点移动用默认滚动行为（目标滚入视口）。
* 本模块只碰焦点，不读图、不改选区/视口。 */
/** DOM 比较位（Node.DOCUMENT_POSITION_FOLLOWING=4；不引全局 Node 保无 DOM 环境
* 可 import——本模块只在浏览器/jsdom 装配面被调用）。 */
var DOCUMENT_POSITION_FOLLOWING = 4;
/** 焦点移出画布：成功移到候选返回 true；两侧皆无候选则 root.blur() 返回 false。
* root 未挂载（undefined）同样返回 false（无焦点可移）。 */
function focusOutsideCanvas(root, direction) {
	if (root === void 0) return false;
	const doc = root.ownerDocument;
	const { before, after } = partitionCandidates(doc, root);
	const reversedBefore = [...before].reverse();
	const primary = direction === "forward" ? after : reversedBefore;
	const secondary = direction === "forward" ? reversedBefore : after;
	if (focusFirst(primary, doc)) return true;
	if (focusFirst(secondary, doc)) return true;
	root.blur();
	return false;
}
/** 文档序候选分区：跳过画布根子树与 aria-hidden/inert 区；按文档位置分画布前后。 */
function partitionCandidates(doc, root) {
	const before = [];
	const after = [];
	for (const el of doc.querySelectorAll(FOCUSABLE_SELECTOR)) {
		if (root.contains(el) || isHiddenRegion(el)) continue;
		if (root.compareDocumentPosition(el) & DOCUMENT_POSITION_FOLLOWING) after.push(el);
		else before.push(el);
	}
	return {
		before,
		after
	};
}
/** aria-hidden="true" / inert 对整棵子树生效（closest 命中祖先或自身即过滤）。 */
function isHiddenRegion(el) {
	return el.closest("[aria-hidden=\"true\"], [inert]") !== null;
}
/** 逐个尝试聚焦：focus() 不生效（display:none/disabled 等）则继续下一候选。 */
function focusFirst(candidates, doc) {
	for (const el of candidates) {
		el.focus();
		if (doc.activeElement === el) return true;
	}
	return false;
}
//#endregion
//#region src/svelte/canvas-wiring.ts
/** 拖线空白落点钩子接线（票 03）：连线机空白终局→同款搜索面板（携起拖端口）。
* 返回清理面：仅当钩子仍指向本次装载的入口时清位（宿主改写不被冲掉）。 */
function attachLinkEmptyDrop(controller, place) {
	controller.onLinkEmptyDrop = place.openLinkSearch;
	return () => {
		if (controller.onLinkEmptyDrop === place.openLinkSearch) controller.onLinkEmptyDrop = void 0;
	};
}
/** 命令执行体的渲染层覆写（票 14）：量测/系统桥类闭包画布根与系统剪贴板——无头
* 占位在此替换；键位与工具条按钮同走 controller.commands（票 50 增 activate-selection）。 */
function attachCommandRunners(controller, fitView, place) {
	controller.commands.setRunner("fl:fit-view", fitView);
	controller.commands.setRunner("fl:activate-selection", place.activateSelection);
	controller.commands.setRunner("fl:copy", () => copyToSystemClipboard(controller));
	controller.commands.setRunner("fl:paste", () => void pasteFromSystemClipboard(controller));
}
/** 出口命令的渲染层覆写（票 03）：DOM 焦点移出画布（向前/向后）。有在途手势
* （选区框/拖、连线、reroute）时 no-op——手势取消仍归 Esc 既有取消路，出口不抢；
* 右键菜单开面期同样 no-op（复核 B：Shift+Esc 不得把焦点从菜单下抽走）；只读姿态
* 不拦（出口是导航，spec §4.3）。root getter 事件时取值（挂载/换代安全）。 */
function attachExitRunners(controller, root) {
	const blocked = () => canvasGestureActive(controller) || controller.getContextMenuState() !== void 0;
	controller.commands.setRunner(BUILTIN_COMMANDS.exitCanvas, () => {
		if (blocked()) return;
		focusOutsideCanvas(root(), "forward");
	});
	controller.commands.setRunner(BUILTIN_COMMANDS.exitCanvasBackward, () => {
		if (blocked()) return;
		focusOutsideCanvas(root(), "backward");
	});
}
/** 面包屑点击：跳到该前缀路径（量自身容器尺寸做适配兜底——无 LRU 记忆时）。 */
function createCrumbTarget(controller, root) {
	return (index) => {
		const path = controller.getNavPath().slice(0, index);
		const el = root();
		const fitSize = el === void 0 ? void 0 : {
			width: el.clientWidth,
			height: el.clientHeight
		};
		controller.navigateTo(path, fitSize);
	};
}
/** 一键全图适配（量自身容器尺寸；空图/零尺寸 no-op）。 */
function fitViewOf(controller, root, margin) {
	if (root === void 0) return false;
	return controller.fitView(root.clientWidth, root.clientHeight, margin);
}
//#endregion
//#region src/svelte/animation-view.svelte.ts
function createAnimationView(controller, root, config, look) {
	const epoch = $.proxy({ value: 0 });
	$.user_effect(() => {
		const driver = createAnimationDriver({
			controller,
			root,
			config,
			edgeShape: () => look().edgeShape,
			edgeJump: () => look().edgeJump === true,
			liftOptions: () => look().lift
		});
		controller.animationDriver = driver;
		const offRuns = driver.subscribeRuns(() => {
			epoch.value += 1;
		});
		return () => {
			offRuns();
			driver.abort("disposed");
			if (controller.animationDriver === driver) controller.animationDriver = void 0;
		};
	});
	return { get value() {
		return epoch.value;
	} };
}
//#endregion
//#region src/svelte/CanvasView.svelte
var root_1$6 = $.from_html(`<div tabindex="0" role="application"><!> <div class="fl-world svelte-9mipdc" data-fl-world=""><!> <!> <!> <!> <!> <!> <!> <!> <!></div> <!> <!></div>`);
var $$css$6 = {
	hash: "svelte-9mipdc",
	code: ".fl-canvas.svelte-9mipdc {position:relative;width:100%;height:100%;overflow:hidden;background:var(--fl-canvas-bg, #f6f7f9);\n    /* UA 原生控件随主题（票 22）：范围限画布子树（tokens.css --fl-color-scheme 供值\n     * ——不 import 该表=light 降级）；不在 :root 设 color-scheme 扰动宿主文档 */color-scheme:var(--fl-color-scheme, light);touch-action:none;user-select:none;}\n  /* 焦点环（票 03）：键盘聚焦可见、鼠标点选不出现（:focus-visible 语义）；\n   * 2px 内缩 outline（不占布局；forced-colors 由 UA 接管——不用 box-shadow） */.fl-canvas.svelte-9mipdc:focus-visible {outline:2px solid var(--fl-focus-ring, #2563eb);outline-offset:-2px;}.fl-canvas.fl-pan-mode.svelte-9mipdc {cursor:grab;}.fl-canvas.fl-panning.svelte-9mipdc {cursor:grabbing;}.fl-world.svelte-9mipdc {position:absolute;top:0;left:0;\n    /* 尺寸=画布（变换容器本无需尺寸，但 .fl-edges svg 的 100% 视口由此取值——\n     * 零尺寸 svg 视口不建圆形子件绘制区的引擎坑，票 19 实验实锤；图坐标越界\n     * 内容经 svg overflow:visible 照常绘制） */width:100%;height:100%;transform-origin:0 0;}\n  /* 帧族 border-box（票 18）：kernel 矩形是命中/端口锚定/包围盒的单一几何源，\n   * 装饰（padding/border）必须含在 kernel width/height 内——DOM 盒=kernel 矩形\n   * （.fl-node 同款规则住 CanvasNodes——节点渲染票 21 起内部件化）。组框/框选框\n   * 规则随渲染层迁 CanvasGroups/CanvasSelectionBox（票 01/集成期抽件）；此处\n   * :global 保留帧族声明供盒模型静态审计（票 18 扫描面不扩），与组件内同值声明\n   * 并存——非第二数值源。 */.fl-world.svelte-9mipdc .fl-group,\n  .fl-world.svelte-9mipdc .fl-selection-box {box-sizing:border-box;}"
};
function CanvasView($$anchor, $$props) {
	$.push($$props, true);
	$.append_styles($$anchor, $$css$6);
	/** CanvasView 根渲染组件：DOM 事件→归一化内核事件→controller.dispatchInput 管线
	* （票 01 起）；视口经 world 层 CSS 变换随动；选区高亮/框选矩形随选区机态渲染（票 04）。
	* 增量面：02/03 两路落位+连线；09/10 组框/子图；11 reroute；14 命令键（绑定表可查改
	* 存、量测/系统桥执行体在此覆写）；21 widget；31 右键菜单；33 nodeStates；36 锁单；
	* 13 focus/dim；50 a11y；51 校验单；52 边形状；53 跨线桥；56 导出环境发布；14 只读
	* 姿态（readOnly prop→controller 旁挂槽，画布根 data-fl-read-only；皆 props 贯入）；
	* 15 视口剔除（cull prop→cull.svelte.ts 派生面；挂载计数属性）；20 缩放档（lod prop→
	* lod-view.svelte.ts 派生面；基准档+逐节点回全量集贯入节点/边渲染）。
	* 19 世界坐标 overlay 槽（overlay/overlayInteractive 原样贯入 CanvasOverlay 内件：
	* 宿主 Snippet 渲染在 .fl-world、节点之后；缺省零 DOM，纯呈现旁挂零图面影响）。 */
	let widgetComponents = $.prop($$props, "widgetComponents", 19, () => ({})), nodeComponents = $.prop($$props, "nodeComponents", 19, () => ({}));
	let root = $.state(void 0);
	/** 节点 DOM id 前缀（票 50 aria-activedescendant 引用面）：实例随机前缀保多画布文档级唯一。 */
	const idPrefix = `fl-${Math.random().toString(36).slice(2, 8)}`;
	/** 抬升卡片 DOM id 前缀（票 22 复核）：独立随机前缀，不与节点 id 命名空间共享。 */
	const liftPrefix = `fl-lift-${Math.random().toString(36).slice(2, 8)}`;
	const view = createCanvasViewState($$props.controller);
	const graph = $.derived(() => view.graph);
	const viewport = $.derived(() => view.viewport);
	const machine = $.derived(() => view.machine);
	const selection = $.derived(() => view.selection);
	const link = $.derived(() => view.link);
	const reroute = $.derived(() => view.reroute);
	const breadcrumb = $.derived(() => view.breadcrumb);
	const viewSize = $.derived(() => view.viewSize);
	const titleEdit = createTitleEdit($$props.controller, () => $.get(graph));
	$.user_effect(() => view.syncViewSize());
	const animationLook = () => ({
		edgeShape: $$props.edgeShape,
		edgeJump: $$props.edgeJump,
		lift: $$props.lift
	});
	const runEpoch = createAnimationView($$props.controller, () => $.get(root), () => $$props.animation, animationLook);
	const culler = createCullView({
		controller: $$props.controller,
		cull: () => $$props.cull,
		graph: () => $.get(graph),
		viewport: () => $.get(viewport),
		viewSize: () => $.get(viewSize),
		selection: () => $.get(selection).selected,
		titleEditNodeId: () => titleEdit.open?.nodeId,
		linkOriginNodeId: () => $.get(link).gesture.kind === "drag" ? $.get(link).gesture.origin.nodeId : void 0,
		rerouteEdgeId: () => $.get(reroute).gesture.kind === "drag" ? $.get(reroute).gesture.edgeId : void 0,
		runEpoch: () => runEpoch.value
	});
	const lodView = createLodView({
		controller: $$props.controller,
		lod: () => $$props.lod,
		scale: () => $.get(viewport).scale,
		selected: () => $.get(selection).selected,
		titleEditNodeId: () => titleEdit.open?.nodeId
	});
	const liftView = createLiftView({
		controller: $$props.controller,
		lift: () => $$props.lift,
		nodeComponents: () => nodeComponents(),
		animation: () => $$props.animation,
		root: () => $.get(root)
	});
	const hoverTip = createHoverTooltip({
		controller: $$props.controller,
		graph: () => $.get(graph),
		selection: () => $.get(selection),
		link: () => $.get(link),
		reroute: () => $.get(reroute),
		root: () => $.get(root),
		editing: () => titleEdit.open !== void 0
	});
	const tooltip = $.derived(() => hoverTip.tip);
	const groupHover = createGroupHoverView({
		graph: () => $.get(graph),
		viewport: () => $.get(viewport),
		root: () => $.get(root)
	});
	const place = createNodePlacement({
		controller: $$props.controller,
		viewport: () => $.get(viewport),
		graph: () => $.get(graph),
		machine: () => $.get(machine),
		root: () => $.get(root),
		selection: () => $.get(selection).selected,
		liftContent: (node) => liftView.activate(node),
		editTitle: (node) => {
			const topLeft = graphToScreen($.get(viewport), {
				x: node.x,
				y: node.y
			});
			const width = nodeSize({
				registry: $$props.controller.registry,
				subgraphs: $.get(graph).subgraphs
			}, node).width;
			titleEdit.begin(node.id, topLeft, width * $.get(viewport).scale);
		}
	});
	const batchConnect = createBatchConnectView({
		controller: $$props.controller,
		root: () => $.get(root),
		openLinkSearch: place.openLinkSearch,
		onResult: () => $$props.onBatchConnect
	});
	const readOnlyView = createReadOnlyView($$props.controller, place, titleEdit);
	const edgeView = createEdgeView({
		controller: $$props.controller,
		root: () => $.get(root),
		edgeShape: () => $$props.edgeShape,
		enabled: () => $$props.edgeTools === true && !readOnlyView.active,
		hidden: () => $$props.edgeHidden === true,
		graph: () => $.get(graph),
		viewport: () => $.get(viewport)
	});
	const edgeCanvas = createEdgeLayerView($$props.controller, () => view, () => edgeView.hover.edgeId, () => ({
		edgeLayer: $$props.edgeLayer,
		edgeComponent: $$props.edgeComponent,
		edgeJump: $$props.edgeJump,
		focus: $$props.focus,
		edgeShape: $$props.edgeShape,
		runEpoch: runEpoch.value
	}));
	const inputView = createInputView($$props.controller);
	const snapView = createSnapView($$props.controller);
	const pointer = createCanvasPointer($$props.controller, () => $.get(root), () => inputView.pointer);
	const keys = createKeyboardBridge({
		controller: $$props.controller,
		machine: () => $.get(machine)
	});
	const ariaLabels = $.derived(() => resolveCanvasLabels($$props.labels));
	$.user_effect(() => view.subscribe(() => {
		readOnlyView.onNotify();
		lodView.onNotify();
	}));
	$.user_effect(() => readOnlyView.bindProp($$props.readOnly));
	$.user_effect(() => inputView.bindProp($$props.input));
	$.user_effect(() => snapView.bindProp($$props.snap));
	$.user_effect(() => attachLinkEmptyDrop($$props.controller, place));
	$.user_effect(() => attachSidecarDecls($$props.controller, {
		nodeLocks: $$props.nodeLocks,
		connectionRules: $$props.connectionRules,
		edgeShape: $$props.edgeShape
	}));
	$.user_effect(() => attachExportEnvPublish($$props.controller, $$props.nodeStates));
	$.user_effect(() => attachCommandRunners($$props.controller, fitView, place));
	$.user_effect(() => attachExitRunners($$props.controller, () => $.get(root)));
	$.user_effect(() => attachWheelGuard($.get(root), $$props.controller));
	$.user_effect(() => attachViewSizePublish($$props.controller, $.get(root)));
	const menu = createContextMenuDom({
		controller: $$props.controller,
		items: () => $$props.contextMenuItems,
		root: () => $.get(root)
	});
	/** 面包屑点击：跳到该前缀路径（量自身容器尺寸做适配兜底——无 LRU 记忆时）。 */
	const crumbTarget = createCrumbTarget($$props.controller, () => $.get(root));
	/** 一键全图适配（量自身容器尺寸；空图/零尺寸 no-op）。 */
	function fitView(margin) {
		return fitViewOf($$props.controller, $.get(root), margin);
	}
	var $$exports = { fitView };
	var div = root_1$6();
	var node_1 = $.child(div);
	var consequent = ($$anchor) => {
		BreadcrumbBar($$anchor, {
			get crumbs() {
				return $.get(breadcrumb);
			},
			get onNavigate() {
				return crumbTarget;
			}
		});
	};
	$.if(node_1, ($$render) => {
		if ($.get(breadcrumb).length > 1) $$render(consequent);
	});
	var div_1 = $.sibling(node_1, 2);
	let styles;
	var node_2 = $.child(div_1);
	CanvasBackground(node_2, {
		get background() {
			return $$props.background;
		},
		get viewport() {
			return $.get(viewport);
		}
	});
	var node_3 = $.sibling(node_2, 2);
	{
		let $0 = $.derived(() => culler.groups ?? $.get(graph).groups);
		CanvasGroups(node_3, {
			get groups() {
				return $.get($0);
			},
			get selected() {
				return $.get(selection).selected;
			},
			get controller() {
				return $$props.controller;
			},
			get hoveredGroupId() {
				return groupHover.hoveredGroupId;
			},
			get readOnly() {
				return readOnlyView.active;
			},
			get viewport() {
				return $.get(viewport);
			},
			get viewSize() {
				return $.get(viewSize);
			}
		});
	}
	var node_4 = $.sibling(node_3, 2);
	var consequent_1 = ($$anchor) => {
		CanvasEdgeLayer($$anchor, {
			get plan() {
				return edgeCanvas.plan;
			},
			get viewport() {
				return $.get(viewport);
			},
			get onFail() {
				return edgeCanvas.unavailable;
			}
		});
	};
	$.if(node_4, ($$render) => {
		if (!$$props.edgeHidden && edgeCanvas.mode === "canvas") $$render(consequent_1);
	});
	var node_5 = $.sibling(node_4, 2);
	var consequent_2 = ($$anchor) => {
		CanvasLinks($$anchor, {
			get registry() {
				return $$props.controller.registry;
			},
			get subgraphs() {
				return $.get(graph).subgraphs;
			},
			get graph() {
				return $.get(graph);
			},
			get linkGesture() {
				return $.get(link).gesture;
			},
			get rerouteGesture() {
				return $.get(reroute).gesture;
			},
			get selected() {
				return $.get(selection).selected;
			},
			get edgeSelection() {
				return $.get(selection).edges;
			},
			get hoveredEdge() {
				return edgeView.hover.edgeId;
			},
			get scale() {
				return $.get(viewport).scale;
			},
			get edgeShape() {
				return $$props.edgeShape;
			},
			get edgeJump() {
				return $$props.edgeJump;
			},
			get edgeComponent() {
				return $$props.edgeComponent;
			},
			get focus() {
				return $$props.focus;
			},
			get cull() {
				return culler.edgeCull;
			},
			get lod() {
				return lodView;
			},
			get canvasEdgeIds() {
				return edgeCanvas.canvasEdgeIds;
			}
		});
	};
	$.if(node_5, ($$render) => {
		if (!$$props.edgeHidden) $$render(consequent_2);
	});
	var node_6 = $.sibling(node_5, 2);
	{
		let $0 = $.derived(() => culler.nodes ?? $.get(graph).nodes);
		let $1 = $.derived(() => $.get(machine).panning || $.get(machine).spaceDown);
		CanvasNodes(node_6, {
			get controller() {
				return $$props.controller;
			},
			get graph() {
				return $.get(graph);
			},
			get nodes() {
				return $.get($0);
			},
			get selected() {
				return $.get(selection).selected;
			},
			get panYield() {
				return $.get($1);
			},
			get widgetComponents() {
				return widgetComponents();
			},
			get nodeComponents() {
				return nodeComponents();
			},
			get nodeStates() {
				return $$props.nodeStates;
			},
			get idPrefix() {
				return idPrefix;
			},
			get collapseLabel() {
				return $.get(ariaLabels).collapseNode;
			},
			get expandLabel() {
				return $.get(ariaLabels).expandNode;
			},
			get focus() {
				return $$props.focus;
			},
			get readOnly() {
				return readOnlyView.active;
			},
			get lod() {
				return lodView;
			}
		});
	}
	var node_7 = $.sibling(node_6, 2);
	SnapGuides(node_7, {
		get guides() {
			return snapView.guides;
		},
		get viewport() {
			return $.get(viewport);
		},
		get viewSize() {
			return $.get(viewSize);
		}
	});
	var node_8 = $.sibling(node_7, 2);
	BatchConnectHandle(node_8, { get view() {
		return batchConnect;
	} });
	var node_9 = $.sibling(node_8, 2);
	var consequent_3 = ($$anchor) => {
		CanvasSelectionBox($$anchor, { get gesture() {
			return $.get(selection).gesture;
		} });
	};
	$.if(node_9, ($$render) => {
		if ($.get(selection).gesture.kind === "box") $$render(consequent_3);
	});
	CanvasOverlay($.sibling(node_9, 2), {
		get overlay() {
			return $$props.overlay;
		},
		get interactive() {
			return $$props.overlayInteractive;
		}
	});
	$.reset(div_1);
	var node_11 = $.sibling(div_1, 2);
	EdgeCutButton(node_11, {
		get target() {
			return edgeView.tools.target;
		},
		get onCut() {
			return edgeView.tools.cut;
		}
	});
	CanvasOverlays($.sibling(node_11, 2), {
		get controller() {
			return $$props.controller;
		},
		get liftView() {
			return liftView;
		},
		get liftPrefix() {
			return liftPrefix;
		},
		get place() {
			return place;
		},
		get titleEdit() {
			return titleEdit;
		},
		get contextMenuItems() {
			return $$props.contextMenuItems;
		},
		get tooltip() {
			return $.get(tooltip);
		}
	});
	$.reset(div);
	$.bind_this(div, ($$value) => $.set(root, $$value), () => $.get(root));
	$.template_effect(($0, $1, $2, $3) => {
		$.set_class(div, 1, $0, "svelte-9mipdc");
		$.set_attribute(div, "aria-label", $.get(ariaLabels).canvas);
		$.set_attribute(div, "aria-activedescendant", $1);
		$.set_attribute(div, "data-fl-node-count", $.get(graph).nodes.length);
		$.set_attribute(div, "data-fl-edge-count", $.get(graph).edges.length);
		$.set_attribute(div, "data-fl-mounted-node-count", culler.nodes?.length ?? $.get(graph).nodes.length);
		$.set_attribute(div, "data-fl-focus-active", $2);
		$.set_attribute(div, "data-fl-read-only", readOnlyView.active ? "true" : void 0);
		$.set_attribute(div, "data-fl-edge-hidden", $$props.edgeHidden === true ? "true" : void 0);
		$.set_attribute(div, "data-fl-empty-drag", inputView.pointer.emptyDrag === "pan" ? "pan" : void 0);
		$.set_attribute(div, "data-fl-lift-active", liftView.active ? "true" : void 0);
		styles = $.set_style(div_1, "", styles, { transform: $3 });
	}, [
		() => $.clsx(canvasClassOf($.get(machine))),
		() => activeDescendantId($.get(graph).nodes, $.get(selection).selected, idPrefix),
		() => focusActive($$props.focus),
		() => worldTransformOf($.get(viewport))
	]);
	$.delegated("pointerdown", div, function(...$$args) {
		pointer.onPointerDown?.apply(this, $$args);
	});
	$.delegated("pointermove", div, function(...$$args) {
		pointer.onPointerMove?.apply(this, $$args);
	});
	$.delegated("pointerup", div, function(...$$args) {
		pointer.onPointerUp?.apply(this, $$args);
	});
	$.event("pointercancel", div, function(...$$args) {
		pointer.onPointerCancel?.apply(this, $$args);
	});
	$.event("blur", div, function(...$$args) {
		keys.onBlur?.apply(this, $$args);
	});
	$.delegated("keydown", div, function(...$$args) {
		keys.onKeyDown?.apply(this, $$args);
	});
	$.delegated("keyup", div, function(...$$args) {
		keys.onKeyUp?.apply(this, $$args);
	});
	$.delegated("dblclick", div, function(...$$args) {
		place.onDblClick?.apply(this, $$args);
	});
	$.delegated("contextmenu", div, function(...$$args) {
		menu.onContextMenu?.apply(this, $$args);
	});
	$.event("dragover", div, function(...$$args) {
		place.onDragOver?.apply(this, $$args);
	});
	$.event("drop", div, function(...$$args) {
		place.onDrop?.apply(this, $$args);
	});
	$.delegated("pointerover", div, function(...$$args) {
		hoverTip.onPointerOver?.apply(this, $$args);
	});
	$.event("pointerleave", div, function(...$$args) {
		hoverTip.clearHover?.apply(this, $$args);
	});
	$.append($$anchor, div);
	return $.pop($$exports);
}
$.delegate([
	"pointerdown",
	"pointermove",
	"pointerup",
	"keydown",
	"keyup",
	"dblclick",
	"contextmenu",
	"pointerover"
]);
/** 参与手柄的普通节点：保留型与组内成员剔除（v1 边界见模块头注）。 */
function gapHandleNodes(nodes, groups) {
	const grouped = /* @__PURE__ */ new Set();
	for (const group of groups) for (const id of group.memberIds) grouped.add(id);
	return nodes.filter((node) => !isReservedNode(node) && !grouped.has(node.id));
}
/** 手柄视图：横/纵两轴各扫一遍轴序相邻对，过滤负间隙与交叉轴交叠不足者。 */
function gapHandles(source, nodes, viewport) {
	if (nodes.length < 2) return [];
	return [...axisHandles(source, nodes, "horizontal", viewport), ...axisHandles(source, nodes, "vertical", viewport)];
}
/** 单轴手柄：轴序相邻两项成段（同一排序源=分布命令），锚=间隙中点+交叠带中线。 */
function axisHandles(source, nodes, axis, viewport) {
	const ordered = orderedAxisNodes(nodes, axis);
	const vertical = axis === "vertical";
	const views = [];
	for (let i = 0; i < ordered.length - 1; i++) {
		const before = ordered[i];
		const after = ordered[i + 1];
		const gap = gapBetween(source, before, after, axis);
		if (gap < 0 || crossOverlap(source, before, after, axis) < .5) continue;
		const first = nodeRect(source, before);
		const second = nodeRect(source, after);
		const main = vertical ? (first.y + first.height + second.y) / 2 : (first.x + first.width + second.x) / 2;
		const crossStart = vertical ? Math.max(first.x, second.x) : Math.max(first.y, second.y);
		const crossEnd = vertical ? Math.min(first.x + first.width, second.x + second.width) : Math.min(first.y + first.height, second.y + second.height);
		const point = vertical ? {
			x: (crossStart + crossEnd) / 2,
			y: main
		} : {
			x: main,
			y: (crossStart + crossEnd) / 2
		};
		const screen = graphToScreen(viewport, point);
		views.push({
			key: `${axis}:${before.id}:${after.id}`,
			axis,
			segment: i,
			x: screen.x,
			y: screen.y,
			gap
		});
	}
	return views;
}
/** 交叉轴交叠比（交叠长/较小交叉尺寸；无交叠 0，完全重合 1）。 */
function crossOverlap(source, before, after, axis) {
	const first = nodeRect(source, before);
	const second = nodeRect(source, after);
	if (axis === "vertical") return ratio(Math.min(first.x + first.width, second.x + second.width) - Math.max(first.x, second.x), Math.min(first.width, second.width));
	return ratio(Math.min(first.y + first.height, second.y + second.height) - Math.max(first.y, second.y), Math.min(first.height, second.height));
}
function ratio(overlap, smaller) {
	return smaller > 0 ? Math.max(0, overlap) / smaller : 0;
}
//#endregion
//#region src/svelte/GapHandles.svelte
var root$4 = $.from_html(`<button type="button"><span class="fl-gap-handle-grip svelte-1m8w55m" aria-hidden="true"></span></button>`);
var root_1$5 = $.from_html(`<div></div>`);
var $$css$5 = {
	hash: "svelte-1m8w55m",
	code: "\n  /* 根无壳铺满（宿主 overlay 对齐画布几何）；pointer-events:none=画布手势穿透，\n   * 仅手柄按钮 auto 取命中。 */.fl-gap-handles.svelte-1m8w55m {position:absolute;inset:0;z-index:var(--fl-panel-z, 10);pointer-events:none;}\n  /* 手柄=间隙中点的圆形按钮；token 走 --fl-gap-handle-*（宿主可覆写）。 */.fl-gap-handle.svelte-1m8w55m {position:absolute;display:flex;align-items:center;justify-content:center;width:14px;height:14px;padding:0;border:1px solid var(--fl-gap-handle, #64748b);border-radius:50%;background:var(--fl-gap-handle-bg, #ffffff);box-shadow:0 1px 2px rgb(15 23 42 / 18%);color:var(--fl-gap-handle, #64748b);transform:translate(-50%, -50%);cursor:col-resize;pointer-events:auto;touch-action:none;user-select:none;}.fl-gap-handle-vertical.svelte-1m8w55m {cursor:row-resize;}\n  /* 抓握纹：水平段竖短条、垂直段横短条（纯装饰，读屏跳过）。 */.fl-gap-handle-grip.svelte-1m8w55m {width:2px;height:6px;border-radius:1px;background:currentcolor;opacity:0.65;}.fl-gap-handle-vertical.svelte-1m8w55m .fl-gap-handle-grip:where(.svelte-1m8w55m) {width:6px;height:2px;}"
};
function GapHandles($$anchor, $$props) {
	$.push($$props, true);
	$.append_styles($$anchor, $$css$5);
	/** GapHandles 间距手柄卫星（票 07）——与 SelectionToolbox 并列的宿主挂载件：
	* 选中 ≥2 个普通节点时，在轴序相邻间隙出可拖拽手柄（同排/同列判据与几何见
	* gap-handles-geometry）。拖动一段间隙=该段目标 gap、后续节点按序整体推移；
	* **预览帧只写视图不落快照**（controller.previewNodePositions），松手/取消恰
	* 收一张（commitNodePositions）——一次手势一张快照。双击手柄均分该轴：直接
	* 调 controller.distributeSelection（与分布命令同一份数学，票 07 同源红线）。
	* 手柄不改变选区、不进吸附、不抢画布手势：根走 satelliteIsolation 自吞冒泡，
	* 指针处理器自吞；根 pointer-events:none、仅手柄按钮 auto（空白处事件穿透）。
	* 坐标域=画布容器左上原点（SelectionToolbox 同契约）；显隐=有手柄+四机手势
	* idle+非只读（只读只拦本卫星的用户手势；程序化写面照旧放行）。
	* 可访问性：手柄是带 aria-label/title 的原生 button（无焦点陷阱；v1 不要求
	* 键盘拖拽，按 Enter/Space 无副作用）。v1 只处理普通节点：保留型/组内成员不
	* 参与（见几何模块头注）。 */
	let graph = $.state($.proxy($$props.controller.getState()));
	let viewport = $.state($.proxy($$props.controller.getViewport()));
	let selection = $.state($.proxy($$props.controller.getSelectionState()));
	let link = $.state($.proxy($$props.controller.getLinkState()));
	let reroute = $.state($.proxy($$props.controller.getRerouteState()));
	let readOnly = $.state($.proxy($$props.controller.isReadOnly()));
	$.user_effect(() => {
		return $$props.controller.subscribe(() => {
			$.set(graph, $$props.controller.getState(), true);
			$.set(viewport, $$props.controller.getViewport(), true);
			$.set(selection, $$props.controller.getSelectionState(), true);
			$.set(link, $$props.controller.getLinkState(), true);
			$.set(reroute, $$props.controller.getRerouteState(), true);
			$.set(readOnly, $$props.controller.isReadOnly(), true);
		});
	});
	/** 在途拖动快照（手势起捕获轴序/起点/缩放——逐帧从原始位算，不回读漂移）。 */
	let drag;
	const selectedNodes = $.derived(() => $.get(graph).nodes.filter((n) => $.get(selection).selected.has(n.id)));
	const ordinary = $.derived(() => gapHandleNodes($.get(selectedNodes), $.get(graph).groups));
	const source = $.derived(() => ({
		registry: $$props.controller.registry,
		subgraphs: $.get(graph).subgraphs
	}));
	const handles = $.derived(() => gapHandles($.get(source), $.get(ordinary), $.get(viewport)));
	/** 显隐：有可显示的间隙段 + 图手势全 idle（拖动中控件让位）+ 非只读。 */
	const visible = $.derived(() => $.get(handles).length > 0 && $.get(selection).gesture.kind === "idle" && $.get(link).gesture.kind === "idle" && $.get(reroute).gesture.kind === "idle" && !$.get(readOnly));
	/** 手柄按压起拖：捕获指针（jsdom/失效指针容错——共享 pointer-capture helper）。 */
	function onPointerDown(view, event) {
		if (event.button !== 0) return;
		event.stopPropagation();
		drag = {
			axis: view.axis,
			segment: view.segment,
			startX: event.clientX,
			startY: event.clientY,
			startGap: view.gap,
			scale: $$props.controller.getViewport().scale,
			ordered: orderedAxisNodes($.get(ordinary), view.axis)
		};
		capturePointer(event.currentTarget ?? void 0, event.pointerId);
	}
	/** 拖动帧：目标 gap 截到 ≥0，后缀整段推移走内核同一份间距几何；不落快照。 */
	function onPointerMove(event) {
		if (drag === void 0) return;
		event.stopPropagation();
		const delta = drag.axis === "horizontal" ? (event.clientX - drag.startX) / drag.scale : (event.clientY - drag.startY) / drag.scale;
		const gap = Math.max(0, drag.startGap + delta);
		const targets = dragGapSegment($.get(source), drag.ordered, drag.axis, {
			segment: drag.segment,
			gap
		});
		$$props.controller.previewNodePositions(targets);
	}
	/** 松手/取消：清在途快照，恰一次收口（无预览位移时 commit=false 零快照）。 */
	function endDrag(event) {
		if (drag === void 0) return;
		event.stopPropagation();
		drag = void 0;
		$$props.controller.commitNodePositions();
		releasePointer(event.currentTarget ?? void 0, event.pointerId);
	}
	/** 双击均分：与分布命令同源（选区不变；不足三节点时 kernel no-op）。 */
	function equalize(view) {
		$$props.controller.distributeSelection(view.axis);
	}
	/** 手柄文案（轴义+两种手势提示——aria 与 title 同源）。 */
	function labelOf(view) {
		return `${view.axis === "horizontal" ? "水平" : "垂直"}间距手柄（拖动调整，双击均分）`;
	}
	var fragment = $.comment();
	var node = $.first_child(fragment);
	var consequent = ($$anchor) => {
		var div = root_1$5();
		$.attribute_effect(div, () => ({
			class: "fl-gap-handles",
			"data-fl-gap-handles": true,
			"data-fl-satellite": true,
			...satelliteIsolation
		}), void 0, void 0, void 0, "svelte-1m8w55m");
		$.each(div, 21, () => $.get(handles), (view) => view.key, ($$anchor, view) => {
			var button = root$4();
			let classes;
			let styles;
			$.template_effect(($0, $1) => {
				classes = $.set_class(button, 1, "fl-gap-handle svelte-1m8w55m", null, classes, { "fl-gap-handle-vertical": $.get(view).axis === "vertical" });
				$.set_attribute(button, "data-fl-gap-handle", $.get(view).key);
				$.set_attribute(button, "data-fl-gap-axis", $.get(view).axis);
				$.set_attribute(button, "data-fl-gap-segment", $.get(view).segment);
				$.set_attribute(button, "aria-label", $0);
				$.set_attribute(button, "title", $1);
				styles = $.set_style(button, "", styles, {
					left: `${$.get(view).x ?? ""}px`,
					top: `${$.get(view).y ?? ""}px`
				});
			}, [() => labelOf($.get(view)), () => labelOf($.get(view))]);
			$.delegated("pointerdown", button, (event) => onPointerDown($.get(view), event));
			$.delegated("pointermove", button, onPointerMove);
			$.delegated("pointerup", button, endDrag);
			$.event("pointercancel", button, endDrag);
			$.delegated("dblclick", button, (event) => {
				event.stopPropagation();
				equalize($.get(view));
			});
			$.append($$anchor, button);
		});
		$.reset(div);
		$.append($$anchor, div);
	};
	$.if(node, ($$render) => {
		if ($.get(visible)) $$render(consequent);
	});
	$.append($$anchor, fragment);
	$.pop();
}
$.delegate([
	"pointerdown",
	"pointermove",
	"pointerup",
	"dblclick"
]);
//#endregion
//#region src/svelte/history-labels.ts
var FORMATTERS = {
	"add-nodes": (descriptor) => `新增 ${descriptor.count} 个节点`,
	"remove-nodes": (descriptor) => `删除 ${descriptor.count} 个节点`,
	move: (descriptor) => `移动 ${descriptor.count} 项`,
	resize: (descriptor) => `调整 ${descriptor.count} 项尺寸`,
	connect: (descriptor) => `连接 ${descriptor.count} 条边`,
	disconnect: (descriptor) => `断开 ${descriptor.count} 条边`,
	rename: (descriptor) => `重命名 ${descriptor.count} 项`,
	group: (descriptor) => `调整 ${descriptor.count} 个分组`,
	collapse: (descriptor) => `${descriptor.expanded ? "展开" : "折叠"} ${descriptor.count} 个节点`,
	data: (descriptor) => descriptor.count === 0 ? "初始版本" : `修改 ${descriptor.count} 项数据`,
	mixed: () => "多项修改"
};
/** 缺省词表（中文现状；零覆写逐值等价组件内建文案）。 */
var DEFAULT_HISTORY_TIMELINE_LABELS = {
	list: "历史记录",
	undo: "撤销",
	redo: "重做",
	change: formatHistoryChange
};
/** 解析合并（浅合并+缺省填充——未传键走中文缺省）。 */
function resolveHistoryTimelineLabels(labels) {
	return {
		...DEFAULT_HISTORY_TIMELINE_LABELS,
		...labels
	};
}
/** 缺省中文行文案：表键与实参同 kind（判别联合安全投影——收窄交由表项签名）。 */
function formatHistoryChange(descriptor) {
	const format = FORMATTERS[descriptor.kind];
	return format(descriptor);
}
//#endregion
//#region src/svelte/HistoryTimeline.svelte
var root$3 = $.from_html(`<div class="fl-history-controls svelte-up4nhs"><button type="button" class="fl-history-btn svelte-up4nhs" data-fl-history-undo=""> </button> <button type="button" class="fl-history-btn svelte-up4nhs" data-fl-history-redo=""> </button></div>`);
var root_1$4 = $.from_html(`<li class="fl-history-item svelte-up4nhs" role="listitem"><button type="button" class="fl-history-row svelte-up4nhs"> </button></li>`);
var root_2$2 = $.from_html(`<div><!> <ul class="fl-history-list svelte-up4nhs" role="list"></ul></div>`);
var $$css$4 = {
	hash: "svelte-up4nhs",
	code: "\n  /* 无容器定位：挂载位归宿主（Minimap 先例）；token 全部「宿主可定制+缺省」形态。 */.fl-history.svelte-up4nhs {display:flex;flex-direction:column;min-width:160px;max-height:260px;overflow:hidden auto;border:1px solid var(--fl-history-border, #e2e8f0);border-radius:var(--fl-panel-radius, 6px);background:var(--fl-history-bg, #ffffff);font:var(--fl-panel-font-size, 13px)/1.4 system-ui, sans-serif;color:var(--fl-history-fg, #334155);color-scheme:var(--fl-color-scheme, light);}.fl-history-controls.svelte-up4nhs {display:flex;gap:var(--fl-panel-space-xs, 4px);padding:var(--fl-panel-space-xs, 4px);border-bottom:1px solid var(--fl-history-border, #e2e8f0);}.fl-history-btn.svelte-up4nhs,\n  .fl-history-row.svelte-up4nhs {border:none;background:none;color:inherit;font:inherit;cursor:pointer;}.fl-history-btn.svelte-up4nhs {flex:1;padding:var(--fl-panel-space-xs, 4px) var(--fl-panel-space-sm, 5px);border:1px solid var(--fl-history-border, #e2e8f0);border-radius:var(--fl-panel-radius, 6px);}.fl-history-btn.svelte-up4nhs:disabled {cursor:default;opacity:0.45;}.fl-history-btn.svelte-up4nhs:not(:disabled):hover {background:color-mix(in srgb, var(--fl-history-current, #2563eb) 10%, transparent);}.fl-history-list.svelte-up4nhs {display:flex;flex-direction:column;margin:0;padding:0;list-style:none;}.fl-history-item.svelte-up4nhs {display:block;}.fl-history-row.svelte-up4nhs {display:block;width:100%;padding:var(--fl-panel-space-xs, 4px) var(--fl-panel-space-sm, 5px);border-left:3px solid transparent;text-align:left;white-space:nowrap;}.fl-history-row.svelte-up4nhs:hover {background:color-mix(in srgb, var(--fl-history-current, #2563eb) 8%, transparent);}.fl-history-row[data-fl-history-current].svelte-up4nhs {border-left-color:var(--fl-history-current, #2563eb);color:var(--fl-history-current, #2563eb);font-weight:600;}"
};
function HistoryTimeline($$anchor, $$props) {
	$.push($$props, true);
	$.append_styles($$anchor, $$css$4);
	/** HistoryTimeline 历史时间线（票 05，spec §4.7）——卫星组件（票 02 模式）：倒序
	* 列出 getHistory 只读条目、当前行高亮、点击 jumpToHistory 跳档；可选撤销/重做
	* 按钮（undoRedo，缺省关）。纯呈现面：只吃 controller 公共 API——条目不含图快照、
	* 不合成画布事件（satelliteIsolation 吞冒泡）；文案走 labels 覆写（缺省中文）。
	* 行序倒排只影响呈现：data-fl-history-row 仍带快照栈原索引，点击直传
	* jumpToHistory（与连续 undo/redo 同一指针）。 */
	let undoRedo = $.prop($$props, "undoRedo", 3, false);
	/** 文案覆写（缺省中文——见 history-labels 词表）。 */
	/** 可选撤销/重做按钮（缺省 false——只挂时间线时零额外控件）。 */
	const text = $.derived(() => resolveHistoryTimelineLabels($$props.labels));
	let history = $.state($.proxy($$props.controller.getHistory()));
	let canUndo = $.state($.proxy($$props.controller.canUndo()));
	let canRedo = $.state($.proxy($$props.controller.canRedo()));
	$.user_effect(() => {
		return $$props.controller.subscribe(() => {
			$.set(history, $$props.controller.getHistory(), true);
			$.set(canUndo, $$props.controller.canUndo(), true);
			$.set(canRedo, $$props.controller.canRedo(), true);
		});
	});
	/** 倒序行（最新在上）；索引仍指快照栈原序——点击直接传回 jumpToHistory。 */
	const rows = $.derived(() => [...$.get(history)].reverse());
	var div = root_2$2();
	$.attribute_effect(div, () => ({
		class: "fl-history",
		"data-fl-history": true,
		"data-fl-satellite": "",
		...satelliteIsolation
	}), void 0, void 0, void 0, "svelte-up4nhs");
	var node = $.child(div);
	var consequent = ($$anchor) => {
		var div_1 = root$3();
		var button = $.child(div_1);
		var text_1 = $.only_child(button, true);
		var button_1 = $.sibling(button, 2);
		var text_2 = $.only_child(button_1, true);
		$.reset(div_1);
		$.template_effect(() => {
			$.set_attribute(button, "aria-label", $.get(text).undo);
			$.set_attribute(button, "title", $.get(text).undo);
			button.disabled = !$.get(canUndo);
			$.set_text(text_1, $.get(text).undo);
			$.set_attribute(button_1, "aria-label", $.get(text).redo);
			$.set_attribute(button_1, "title", $.get(text).redo);
			button_1.disabled = !$.get(canRedo);
			$.set_text(text_2, $.get(text).redo);
		});
		$.delegated("click", button, () => $$props.controller.undo());
		$.delegated("click", button_1, () => $$props.controller.redo());
		$.append($$anchor, div_1);
	};
	$.if(node, ($$render) => {
		if (undoRedo()) $$render(consequent);
	});
	var ul = $.sibling(node, 2);
	$.each(ul, 21, () => $.get(rows), (row) => row.index, ($$anchor, row) => {
		var li = root_1$4();
		var button_2 = $.child(li);
		var text_3 = $.only_child(button_2, true);
		$.reset(li);
		$.template_effect(($0) => {
			$.set_attribute(button_2, "data-fl-history-row", $.get(row).index);
			$.set_attribute(button_2, "data-fl-history-current", $.get(row).current ? "" : void 0);
			$.set_attribute(button_2, "aria-current", $.get(row).current ? "true" : void 0);
			$.set_text(text_3, $0);
		}, [() => $.get(text).change($.get(row).label)]);
		$.delegated("click", button_2, () => $$props.controller.jumpToHistory($.get(row).index));
		$.append($$anchor, li);
	});
	$.reset(ul);
	$.reset(div);
	$.template_effect(() => $.set_attribute(ul, "aria-label", $.get(text).list));
	$.append($$anchor, div);
	$.pop();
}
$.delegate(["click"]);
//#endregion
//#region src/svelte/minimap-model.ts
/** 缩略盒内边距（px，投影可用区=盒 − 两侧 margin）——模块内常量。 */
var MINIMAP_MARGIN_PX = 8;
/** 画布侧缺省回退（票 45）：槽未发布（未挂 CanvasView）时的退化读数——视口矩形缩
* 为点、投影域退化为内容包围盒；不炸（0 参与的除法均有 Math.max(1,·) 钳制）。 */
var MINIMAP_FALLBACK_CANVAS = {
	width: 0,
	height: 0
};
/** mini→graph 逆映射（导航：指针缩略坐标→图坐标→定心）。 */
function miniToGraph(projection, mini) {
	return {
		x: (mini.x - projection.offsetX) / projection.scale,
		y: (mini.y - projection.offsetY) / projection.scale
	};
}
/** 视口矩形在给定投影下的落位（Minimap 手势期消费：地图面冻结、矩形随实时相机
* 走冻结投影——拖动跟随可见）。 */
function miniViewportRect(viewport, canvas, p) {
	return miniRectView(viewportBounds(viewport, canvas), p);
}
/** 相机可视域（图坐标世界矩形：offset 起宽高=canvas/scale）。 */
function viewportBounds(viewport, canvas) {
	return {
		minX: viewport.offsetX,
		minY: viewport.offsetY,
		maxX: viewport.offsetX + canvas.width / viewport.scale,
		maxY: viewport.offsetY + canvas.height / viewport.scale
	};
}
/** 投影域=节点包围盒（kernel graphBounds 复用——票 12 票面）∪ 组框（票 06）∪
* 相机可视域（空图=相机域；等比 contain 进可用区）。组框可越节点界——不进域会被
* 裁出缩略盒（位图上画了也看不见），故与节点同为内容面。 */
function miniProjection(source, graph, viewport, sizes) {
	const { canvas, box } = sizes;
	const content = unionBounds(graphBounds(source, graph.nodes), groupsBounds(graph.groups));
	const camera = viewportBounds(viewport, canvas);
	const bounds = content === void 0 ? camera : unionBounds(content, camera) ?? camera;
	const availW = Math.max(1, box.width - 16);
	const availH = Math.max(1, box.height - 16);
	const bw = Math.max(1, bounds.maxX - bounds.minX);
	const bh = Math.max(1, bounds.maxY - bounds.minY);
	const scale = Math.min(availW / bw, availH / bh);
	return {
		scale,
		offsetX: MINIMAP_MARGIN_PX + (availW - bw * scale) / 2 - bounds.minX * scale,
		offsetY: MINIMAP_MARGIN_PX + (availH - bh * scale) / 2 - bounds.minY * scale
	};
}
/** 组框包围盒（票 06）：组框几何是宿主可选组织面，可为空。 */
function groupsBounds(groups) {
	if (groups.length === 0) return void 0;
	let minX = Infinity;
	let minY = Infinity;
	let maxX = -Infinity;
	let maxY = -Infinity;
	for (const group of groups) {
		minX = Math.min(minX, group.x);
		minY = Math.min(minY, group.y);
		maxX = Math.max(maxX, group.x + group.width);
		maxY = Math.max(maxY, group.y + group.height);
	}
	return {
		minX,
		minY,
		maxX,
		maxY
	};
}
function unionBounds(a, b) {
	if (a === void 0) return b;
	if (b === void 0) return a;
	return {
		minX: Math.min(a.minX, b.minX),
		minY: Math.min(a.minY, b.minY),
		maxX: Math.max(a.maxX, b.maxX),
		maxY: Math.max(a.maxY, b.maxY)
	};
}
/** 单趟备齐 minimap 渲染面：组框矩形+节点矩形+中心连线+视口矩形+投影（尺寸收拢
* {canvas,box} 单参守兼合参数红线——票 21 source 穿线同 fitView）。 */
function minimapModel(source, graph, viewport, sizes) {
	const canvas = sizes.canvas;
	const p = miniProjection(source, graph, viewport, sizes);
	return {
		projection: p,
		groups: graph.groups.map((group) => miniGroupView(group, p)),
		nodes: graph.nodes.map((node) => miniNodeView(source, node, p)),
		edges: miniEdgeViews(source, graph.edges, graph.nodes, p),
		viewport: miniViewportRect(viewport, canvas, p)
	};
}
function miniGroupView(group, p) {
	return {
		id: group.id,
		x: p.offsetX + group.x * p.scale,
		y: p.offsetY + group.y * p.scale,
		width: Math.max(group.width * p.scale, 0),
		height: Math.max(group.height * p.scale, 0)
	};
}
function miniNodeView(source, node, p) {
	const size = nodeSize(source, node);
	return {
		id: node.id,
		x: p.offsetX + node.x * p.scale,
		y: p.offsetY + node.y * p.scale,
		width: Math.max(size.width * p.scale, 2),
		height: Math.max(size.height * p.scale, 2)
	};
}
/** 连线=两端节点中心的直线段（端点缺失跳过——图不变量外防御，不炸不画）。 */
function miniEdgeViews(source, edges, nodes, p) {
	const centers = new Map(nodes.map((node) => {
		const size = nodeSize(source, node);
		return [node.id, {
			x: node.x + size.width / 2,
			y: node.y + size.height / 2
		}];
	}));
	const views = [];
	for (const edge of edges) {
		const a = centers.get(edge.from.nodeId);
		const b = centers.get(edge.to.nodeId);
		if (a === void 0 || b === void 0) continue;
		views.push({
			id: edge.id,
			x1: p.offsetX + a.x * p.scale,
			y1: p.offsetY + a.y * p.scale,
			x2: p.offsetX + b.x * p.scale,
			y2: p.offsetY + b.y * p.scale
		});
	}
	return views;
}
function miniRectView(bounds, p) {
	return {
		x: p.offsetX + bounds.minX * p.scale,
		y: p.offsetY + bounds.minY * p.scale,
		width: (bounds.maxX - bounds.minX) * p.scale,
		height: (bounds.maxY - bounds.minY) * p.scale
	};
}
/** 悬浮类型统计聚合（票 06）：按 typeId 计数，label 取注册表 NodeTypeDef.label
* （未注册回退 typeId——词表外数据不炸）；排序=计数降序、同计数 typeId 升序。
* 纯函数只吃节点+注册表——组件在 !hover 时不调用（不悬浮不计算）。 */
function minimapStats(nodes, registry) {
	const counts = /* @__PURE__ */ new Map();
	for (const node of nodes) counts.set(node.typeId, (counts.get(node.typeId) ?? 0) + 1);
	const rows = [];
	for (const [typeId, count] of counts) rows.push({
		typeId,
		label: registry.lookup(typeId)?.label ?? typeId,
		count
	});
	rows.sort(compareStatRows);
	return {
		total: nodes.length,
		rows
	};
}
function compareStatRows(a, b) {
	if (a.count !== b.count) return b.count - a.count;
	if (a.typeId === b.typeId) return 0;
	return a.typeId < b.typeId ? -1 : 1;
}
//#endregion
//#region src/svelte/Minimap.svelte
var root_1$3 = $.from_html(`<canvas class="fl-minimap-canvas svelte-1sqh8xo" data-fl-minimap-canvas="" aria-hidden="true"></canvas>`);
var root_2$1 = $.from_svg(`<rect class="fl-minimap-group svelte-1sqh8xo"></rect>`);
var root_3$1 = $.from_svg(`<line class="fl-minimap-edge svelte-1sqh8xo"></line>`);
var root_4 = $.from_svg(`<rect class="fl-minimap-node svelte-1sqh8xo"></rect>`);
var root_5 = $.from_svg(`<!><!><!>`, 1);
var root_6 = $.from_html(`<div class="fl-minimap-stats-row"> </div>`);
var root_7 = $.from_html(`<div class="fl-minimap-stats svelte-1sqh8xo" data-fl-minimap-stats="" aria-hidden="true"><div class="fl-minimap-stats-total svelte-1sqh8xo" data-fl-minimap-stats-total=""> </div> <!></div>`);
var root_8 = $.from_html(`<div><!> <svg aria-hidden="true"><!><rect class="fl-minimap-viewport svelte-1sqh8xo" data-fl-minimap-viewport=""></rect></svg> <!></div>`);
var $$css$3 = {
	hash: "svelte-1sqh8xo",
	code: "\n  /* 无容器壳：无定位（宿主 overlay 自定）；盒尺寸=props（几何单源）——仅\n   * position: relative 为子层（canvas/overlay/统计）提供包含块，不改宿主定位。\n   * token 全部「宿主可定制+缺省」形态（--fl-selection 先例）。 */.fl-minimap.svelte-1sqh8xo {position:relative;overflow:hidden;border:1px solid var(--fl-minimap-border, #e2e8f0);border-radius:var(--fl-minimap-radius, 6px);background:var(--fl-minimap-bg, rgb(255 255 255 / 88%));cursor:pointer;touch-action:none;user-select:none;\n    /* UA 原生控件随主题（票 22）：宿主挂载位在画布子树外——自设（.fl-canvas 同款） */color-scheme:var(--fl-color-scheme, light);}.fl-minimap-canvas.svelte-1sqh8xo {display:block;pointer-events:none;}.fl-minimap-svg.svelte-1sqh8xo {display:block;}\n  /* 票 06：Canvas 档 SVG 只余视口矩形——绝对覆盖位图，纯 overlay 不动底图。 */.fl-minimap-overlay.svelte-1sqh8xo {position:absolute;inset:0;pointer-events:none;}.fl-minimap-group.svelte-1sqh8xo {fill:none;stroke:var(--fl-minimap-border, #e2e8f0);stroke-width:1;}.fl-minimap-node.svelte-1sqh8xo {fill:var(--fl-minimap-node, #cbd5e1);}.fl-minimap-edge.svelte-1sqh8xo {stroke:var(--fl-minimap-link, #64748b);stroke-width:1;}.fl-minimap-viewport.svelte-1sqh8xo {fill:color-mix(in srgb, var(--fl-selection, #2563eb) 8%, transparent);stroke:var(--fl-selection, #2563eb);stroke-width:1;}\n  /* 悬浮统计（票 06）：非交互 overlay——pointer-events: none 不抢导航手势，亦无\n   * 指针捕获；无内建交互语义。 */.fl-minimap-stats.svelte-1sqh8xo {position:absolute;top:4px;left:4px;max-width:calc(100% - 8px);padding:3px 6px;overflow:hidden;font-size:11px;line-height:1.4;color:var(--fl-minimap-stats-fg, #334155);text-overflow:ellipsis;white-space:nowrap;pointer-events:none;background:var(--fl-minimap-stats-bg, #ffffff);border:1px solid var(--fl-minimap-border, #e2e8f0);border-radius:4px;}.fl-minimap-stats-total.svelte-1sqh8xo {font-weight:600;}"
};
function Minimap($$anchor, $$props) {
	$.push($$props, true);
	$.append_styles($$anchor, $$css$3);
	/** Minimap 缩略导航（票 12）——卫星组件第四件（票 02 模式）：共享同一 controller
	* 的缩略地图，渲染当前容器视图（getState——进子图随动换内容，零特判）：节点矩形
	* +组框+中心连线+当前视口矩形（minimap-model 投影：域=graphBounds ∪ 组框 ∪ 相机
	* 可视域，内容与镜头恒同框）。点击=把指针图点定心（跳转）、拖动=持续定心（跟随）
	* ——命令式视口写 controller.setViewport（票 01 公共面，镜头不入 undo），定心
	* 数学=kernel centerViewportOn；不进内核输入契约（卫星件不合成伪画布事件——无
	* 后门口径）。可开关=宿主控制挂载与否（库不供开关 UI）；无容器壳——定位归宿主
	* overlay；尺寸=width/height props（几何与投影同数值域单源）。
	*
	* 票 06：缺省渲染改为单张 Canvas 位图（renderMode='canvas'）——节点/组/边塌成
	* 一次 paint，DOM 只剩 canvas+overlay+统计三层；视口矩形保留 SVG overlay，平移
	* 缩放只更新矩形属性，图几何变化才重画底图（minimap-canvas 纯逻辑）。Canvas 2D
	* 不可用（jsdom/老环境）自动回退旧逐节点 SVG；显式 renderMode='svg' 恒走旧路。
	* stats=true 时悬浮显示按 typeId 的节点计数（label 取 controller.registry）。 */
	let width = $.prop($$props, "width", 3, 200), height = $.prop($$props, "height", 3, 140), renderMode = $.prop($$props, "renderMode", 3, "canvas"), stats = $.prop($$props, "stats", 3, false);
	/** 画布容器像素尺寸读取器（票 45 起可选——缺省自量：读 CanvasView 挂载发布
	* 的 controller.viewSize 旁挂缓存，**显式传参恒覆盖**[票 12 必填形的向后兼容]；
	* 「传常量=视口矩形恒错」——读取器须真读画布元素）。读取器形态事件时取值恒
	* 新鲜，placement getter 先例同形。 */
	/** 缩略盒尺寸（px）：几何与投影共用的单一数值源（宿主定制经 props，非 CSS）。 */
	/** 渲染模式（票 06）：'canvas'=单张位图（缺省）；'svg'=旧逐节点 SVG。
	* 2D context 不可用时 canvas 档自动回退 SVG（不影响显式选择）。 */
	/** 悬浮类型统计（票 06，缺省关）：悬浮小地图时按 typeId 计数+总数；不悬浮不
	* 计算（$derived 守卫）。类型名取注册表 label，词表外回退 typeId。 */
	const TEXT_MINIMAP_LABEL = "小地图导航";
	let graph = $.state($$props.controller.getState());
	let viewport = $.state($$props.controller.getViewport());
	let viewSize = $.state($.proxy($$props.controller.viewSize.get()));
	let hovered = $.state(false);
	let canvasEl = $.state(void 0);
	/** Canvas 实测失败（探测通过但真实 getContext 返回 null 的兜底）：翻真即回退 SVG。 */
	let canvasFailed = $.state(false);
	/** 渲染档判定（票 06）：显式 svg 恒旧路；canvas 档探测 2D 上下文（canRenderCanvas
	* 先看接口构造器——jsdom 无实现即短路，不刷 "Not implemented" 噪声）。 */
	const useCanvas = $.derived(() => renderMode() !== "svg" && !$.get(canvasFailed) && canRenderCanvas());
	$.user_effect(() => {
		return $$props.controller.subscribe(() => {
			$.set(graph, $$props.controller.getState());
			$.set(viewport, $$props.controller.getViewport());
		});
	});
	$.user_effect(() => $$props.controller.viewSize.subscribe(() => $.set(viewSize, $$props.controller.viewSize.get(), true)));
	/** 画布侧尺寸单读点：显式读取器恒覆盖；缺省=槽镜像；未发布=0×0 退化回退。 */
	const canvasSize = $.derived(() => $$props.viewportSize?.() ?? $.get(viewSize) ?? MINIMAP_FALLBACK_CANVAS);
	/** SVG 档实时投影（票 12 语义零变化）：节点/组/边/视口矩形随图与镜头重投影。 */
	const liveModel = $.derived(() => {
		return minimapModel({
			registry: $$props.controller.registry,
			subgraphs: $.get(graph).subgraphs
		}, $.get(graph), $.get(viewport), {
			canvas: $.get(canvasSize),
			box: {
				width: width(),
				height: height()
			}
		});
	});
	/** Canvas 档底图模型（票 06）：只在图/盒/画布尺寸变化时重算——视口在依赖之外
	* （controller.getViewport() 非响应式读），平移缩放不触发底图重投影/重画。 */
	let baseModel = $.state(snapshotBase());
	function snapshotBase() {
		const g = $$props.controller.getState();
		return minimapModel({
			registry: $$props.controller.registry,
			subgraphs: g.subgraphs
		}, g, $$props.controller.getViewport(), {
			canvas: $.get(canvasSize),
			box: {
				width: width(),
				height: height()
			}
		});
	}
	$.user_effect(() => {
		if (!$.get(useCanvas)) return;
		const g = $.get(graph);
		const box = {
			width: width(),
			height: height()
		};
		const canvas = $.get(canvasSize);
		$.set(baseModel, minimapModel({
			registry: $$props.controller.registry,
			subgraphs: g.subgraphs
		}, g, $$props.controller.getViewport(), {
			canvas,
			box
		}));
	});
	/** 缩略渲染面：Canvas 档=底图冻结投影 + 实时视口矩形（overlay 单走）；SVG 档=
	* 旧实时投影 + 手势冻结（票 12 拖动零漂移语义原样）。 */
	let frozen = $.state(void 0);
	const model = $.derived(() => {
		if ($.get(useCanvas)) return {
			...$.get(baseModel),
			viewport: miniViewportRect($.get(viewport), $.get(canvasSize), $.get(baseModel).projection)
		};
		const base = $.get(frozen) ?? $.get(liveModel);
		if ($.get(frozen) === void 0) return base;
		return {
			...base,
			viewport: miniViewportRect($.get(viewport), $.get(canvasSize), $.get(frozen).projection)
		};
	});
	let root = $.state(void 0);
	let dragging = false;
	/** 已画底图 key（票 06）：同 key 跳过 paint——图不变/仅 overlay 变化零重画。 */
	let drawnKey;
	/** 已画画布实例（票 06）：canvas 元素重建（档位切换）后 key 失效须重画。 */
	let paintedCanvas;
	/** 导航一步：指针缩略坐标→图坐标→定心（setViewport 视口域零快照）。 */
	function navigate(e) {
		const rect = $.get(root)?.getBoundingClientRect();
		const canvas = $.get(canvasSize);
		const point = miniToGraph($.get(model).projection, {
			x: e.clientX - (rect?.left ?? 0),
			y: e.clientY - (rect?.top ?? 0)
		});
		$$props.controller.setViewport(centerViewportOn($$props.controller.getViewport(), point, canvas.width, canvas.height));
	}
	function onPointerDown(e) {
		e.stopPropagation();
		if (e.button !== 0) return;
		if (!$.get(useCanvas)) $.set(frozen, $.get(model), true);
		dragging = true;
		capturePointer$1(e);
		navigate(e);
	}
	function onPointerMove(e) {
		e.stopPropagation();
		if (dragging) navigate(e);
	}
	function endDrag(e) {
		e.stopPropagation();
		if (!dragging) return;
		dragging = false;
		$.set(frozen, void 0);
	}
	/** 拖拽期间捕获指针（jsdom 无实现，容错跳过——共享 pointer-capture helper）。 */
	function capturePointer$1(e) {
		capturePointer($.get(root), e.pointerId);
	}
	/** 位图落笔（票 06）：DPR 尺寸/像素上限→取 context→key 去抖→一批 paint。 */
	$.user_effect(() => {
		if (!$.get(useCanvas)) return;
		const canvas = $.get(canvasEl);
		if (canvas === void 0) return;
		if (canvas !== paintedCanvas) {
			drawnKey = void 0;
			paintedCanvas = canvas;
		}
		const metrics = minimapBitmapMetrics({
			width: width(),
			height: height()
		}, minimapDevicePixelRatio());
		if (canvas.width !== metrics.width) canvas.width = metrics.width;
		if (canvas.height !== metrics.height) canvas.height = metrics.height;
		const ctx = canvas.getContext("2d");
		if (ctx === null) {
			$.set(canvasFailed, true);
			return;
		}
		const key = minimapBaseKey($.get(baseModel), {
			width: width(),
			height: height()
		}, metrics);
		if (key === drawnKey) return;
		paintMinimapBitmap(ctx, $.get(baseModel), metrics, minimapCanvasColors($.get(root)));
		drawnKey = key;
	});
	/** 悬浮统计（票 06）：stats 关或未悬浮时不调用聚合（不悬浮不计算）。 */
	const statsView = $.derived(() => stats() && $.get(hovered) ? minimapStats($.get(graph).nodes, $$props.controller.registry) : void 0);
	var div = root_8();
	var event_handler = () => $.set(hovered, true);
	var event_handler_1 = () => $.set(hovered, false);
	$.attribute_effect(div, () => ({
		class: "fl-minimap",
		"data-fl-minimap": true,
		"data-fl-satellite": "",
		role: "img",
		"aria-label": TEXT_MINIMAP_LABEL,
		...satelliteIsolation,
		onpointerdown: onPointerDown,
		onpointermove: onPointerMove,
		onpointerup: endDrag,
		onpointercancel: endDrag,
		onpointerenter: event_handler,
		onpointerleave: event_handler_1,
		[$.STYLE]: {
			width: `${width() ?? ""}px`,
			height: `${height() ?? ""}px`
		}
	}), void 0, void 0, void 0, "svelte-1sqh8xo");
	var node_1 = $.child(div);
	var consequent = ($$anchor) => {
		var canvas_1 = root_1$3();
		let styles;
		$.bind_this(canvas_1, ($$value) => $.set(canvasEl, $$value), () => $.get(canvasEl));
		$.template_effect(() => styles = $.set_style(canvas_1, "", styles, {
			width: `${width() ?? ""}px`,
			height: `${height() ?? ""}px`
		}));
		$.append($$anchor, canvas_1);
	};
	$.if(node_1, ($$render) => {
		if ($.get(useCanvas)) $$render(consequent);
	});
	var svg = $.sibling(node_1, 2);
	let classes;
	var node_2 = $.child(svg);
	var consequent_1 = ($$anchor) => {
		var fragment = root_5();
		var node_3 = $.first_child(fragment);
		$.each(node_3, 17, () => $.get(model).groups, (group) => group.id, ($$anchor, group) => {
			var rect_1 = root_2$1();
			$.template_effect(() => {
				$.set_attribute(rect_1, "data-fl-minimap-group", $.get(group).id);
				$.set_attribute(rect_1, "x", $.get(group).x);
				$.set_attribute(rect_1, "y", $.get(group).y);
				$.set_attribute(rect_1, "width", $.get(group).width);
				$.set_attribute(rect_1, "height", $.get(group).height);
			});
			$.append($$anchor, rect_1);
		});
		var node_4 = $.sibling(node_3);
		$.each(node_4, 17, () => $.get(model).edges, (edge) => edge.id, ($$anchor, edge) => {
			var line = root_3$1();
			$.template_effect(() => {
				$.set_attribute(line, "data-fl-minimap-edge", $.get(edge).id);
				$.set_attribute(line, "x1", $.get(edge).x1);
				$.set_attribute(line, "y1", $.get(edge).y1);
				$.set_attribute(line, "x2", $.get(edge).x2);
				$.set_attribute(line, "y2", $.get(edge).y2);
			});
			$.append($$anchor, line);
		});
		var node_5 = $.sibling(node_4);
		$.each(node_5, 17, () => $.get(model).nodes, (node) => node.id, ($$anchor, node) => {
			var rect_2 = root_4();
			$.template_effect(() => {
				$.set_attribute(rect_2, "data-fl-minimap-node", $.get(node).id);
				$.set_attribute(rect_2, "x", $.get(node).x);
				$.set_attribute(rect_2, "y", $.get(node).y);
				$.set_attribute(rect_2, "width", $.get(node).width);
				$.set_attribute(rect_2, "height", $.get(node).height);
			});
			$.append($$anchor, rect_2);
		});
		$.append($$anchor, fragment);
	};
	$.if(node_2, ($$render) => {
		if (!$.get(useCanvas)) $$render(consequent_1);
	});
	var rect_3 = $.sibling(node_2);
	$.reset(svg);
	var node_6 = $.sibling(svg, 2);
	var consequent_2 = ($$anchor) => {
		var div_1 = root_7();
		$.set_style(div_1, "", {}, { "pointer-events": "none" });
		var div_2 = $.child(div_1);
		var text = $.only_child(div_2);
		var node_7 = $.sibling(div_2, 2);
		$.each(node_7, 17, () => $.get(statsView).rows, (row) => row.typeId, ($$anchor, row) => {
			var div_3 = root_6();
			var text_1 = $.only_child(div_3);
			$.template_effect(() => {
				$.set_attribute(div_3, "data-fl-minimap-stats-row", $.get(row).typeId);
				$.set_text(text_1, `${$.get(row).label ?? ""} ${$.get(row).count ?? ""}`);
			});
			$.append($$anchor, div_3);
		});
		$.reset(div_1);
		$.template_effect(() => $.set_text(text, `共 ${$.get(statsView).total ?? ""} 个节点`));
		$.append($$anchor, div_1);
	};
	$.if(node_6, ($$render) => {
		if ($.get(statsView)) $$render(consequent_2);
	});
	$.reset(div);
	$.bind_this(div, ($$value) => $.set(root, $$value), () => $.get(root));
	$.template_effect(() => {
		classes = $.set_class(svg, 0, "fl-minimap-svg svelte-1sqh8xo", null, classes, { "fl-minimap-overlay": $.get(useCanvas) });
		$.set_attribute(svg, "width", width());
		$.set_attribute(svg, "height", height());
		$.set_attribute(rect_3, "x", $.get(model).viewport.x);
		$.set_attribute(rect_3, "y", $.get(model).viewport.y);
		$.set_attribute(rect_3, "width", $.get(model).viewport.width);
		$.set_attribute(rect_3, "height", $.get(model).viewport.height);
	});
	$.append($$anchor, div);
	$.pop();
}
//#endregion
//#region src/svelte/PropertiesPanel.svelte
var root$2 = $.from_html(`<div class="fl-props-empty svelte-cerfei" data-fl-props-empty=""> </div>`);
var root_1$2 = $.from_html(`<code class="fl-props-json svelte-cerfei" data-fl-props-json=""> </code>`);
var root_2 = $.from_html(`<div class="fl-props-row svelte-cerfei"><span class="fl-props-label svelte-cerfei"> </span> <span class="fl-props-field svelte-cerfei"><!></span></div>`);
var root_3 = $.from_html(`<div><!></div>`);
var $$css$2 = {
	hash: "svelte-cerfei",
	code: "\n  /* 供件=无容器壳（无定位/边框/背景——宿主嵌自有面板槽）；行布局与 token 化视觉\n   * （控件样式住 WidgetControl——分发链单源），token「宿主可定制+缺省」形态。 */.fl-props.svelte-cerfei {display:flex;flex-direction:column;gap:var(--fl-panel-space-sm, 5px);font:var(--fl-panel-font-size, 13px)/1.4 system-ui, sans-serif;color:var(--fl-fg, #334155);\n    /* UA 原生控件随主题（票 22）：宿主挂载位在画布子树外——面板子树自设\n     * （tokens.css --fl-color-scheme 供值；.fl-canvas 同款） */color-scheme:var(--fl-color-scheme, light);\n    /* 面板侧 textarea 允许竖向拖调（票 07 原行为）——WidgetControl 令牌贯入\n     * （节点体不设此令牌=禁调，盒契约） */--fl-widget-resize: vertical;}.fl-props-empty.svelte-cerfei {color:var(--fl-fg-muted, #94a3b8);}.fl-props-json.svelte-cerfei {overflow-wrap:anywhere;font-family:ui-monospace, monospace;font-size:var(--fl-panel-font-size-muted, 11px);color:var(--fl-fg-muted, #94a3b8);}.fl-props-row.svelte-cerfei {display:flex;align-items:center;justify-content:space-between;gap:var(--fl-panel-space, 8px);}.fl-props-label.svelte-cerfei {flex:none;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}.fl-props-field.svelte-cerfei {min-width:0;flex:1;min-height:26px; /* 定高会让 textarea 塌成单行——下限高让多行件固有生长 */display:flex;align-items:center;}"
};
function PropertiesPanel($$anchor, $$props) {
	$.push($$props, true);
	$.append_styles($$anchor, $$css$2);
	/** PropertiesPanel 属性面板供件（票 07）——卫星组件（票 02 模式：共享同一
	* controller、事件自吞+data-fl-satellite 标记隔离）。供件=不带容器壳：无定位/
	* 边框/背景，宿主嵌自有面板槽（FR-08 已裁面板容器归宿主壳）。当前编辑对象=
	* 选中集恰一节点（票 04 选中集→编辑对象；多选/空选只出提示），控件按词表项
	* widget 描述渲染——票 21 起分发链抽内部件 WidgetControl（节点体同源消费）：
	* widgetComponents 注册位指名覆盖 > 内建通用五型 > 只读 JSON 回退（不炸）。
	* 提交=命令式（票 07 票内定）：change 一次提交经 controller.setNodeData 恰一张
	* 快照，控件本地键入态不进 undo。票 14 起自订阅 controller 跟随只读姿态（宿主
	* 可独立挂载面板）：只读下控件 disabled+提交兜底 no-op。 */
	let widgetComponents = $.prop($$props, "widgetComponents", 19, () => ({}));
	/** 自定义 widget 注册位（kind→组件，词表项 kind 指名）——覆盖内建通用件。 */
	const TEXT_NONE = "未选中节点";
	const TEXT_MULTI = "多选不编辑（选中单个节点后编辑参数）";
	let graph = $.state($.proxy($$props.controller.getState()));
	let selection = $.state($.proxy($$props.controller.getSelectionState()));
	let readOnly = $.state($.proxy($$props.controller.isReadOnly()));
	$.user_effect(() => {
		return $$props.controller.subscribe(() => {
			$.set(graph, $$props.controller.getState(), true);
			$.set(selection, $$props.controller.getSelectionState(), true);
			$.set(readOnly, $$props.controller.isReadOnly(), true);
		});
	});
	/** 当前编辑对象：选中集恰一节点（pruneSelection 保证选区⊆图——undo/删点后不悬空）。 */
	const editing = $.derived(() => {
		if ($.get(selection).selected.size !== 1) return void 0;
		const id = [...$.get(selection).selected][0];
		return $.get(graph).nodes.find((n) => n.id === id);
	});
	const def = $.derived(() => $.get(editing) && $$props.controller.registry.lookup($.get(editing).typeId));
	const widgets = $.derived(() => $.get(def)?.widgets ?? []);
	const noWidgets = $.derived(() => ($.get(def) === void 0 || $.get(widgets).length === 0) && $.get(editing) !== void 0);
	/** 提交单参（通用控件与自定义组件同路）：恰一张快照，可撤销。 */
	function commit(w, value) {
		if ($.get(editing) === void 0) return;
		$$props.controller.setNodeData($.get(editing).id, { [w.name]: value });
	}
	function dataJson(node) {
		return JSON.stringify(node.data);
	}
	var div = root_3();
	$.attribute_effect(div, () => ({
		class: "fl-props",
		"data-fl-props": true,
		"data-fl-satellite": "",
		...satelliteIsolation
	}), void 0, void 0, void 0, "svelte-cerfei");
	var node_1 = $.child(div);
	var consequent = ($$anchor) => {
		var div_1 = root$2();
		var text = $.only_child(div_1, true);
		$.template_effect(() => $.set_text(text, $.get(selection).selected.size > 1 ? TEXT_MULTI : TEXT_NONE));
		$.append($$anchor, div_1);
	};
	var consequent_1 = ($$anchor) => {
		var code = root_1$2();
		var text_1 = $.only_child(code, true);
		$.template_effect(($0) => $.set_text(text_1, $0), [() => dataJson($.get(editing))]);
		$.append($$anchor, code);
	};
	var alternate = ($$anchor) => {
		var fragment = $.comment();
		var node_2 = $.first_child(fragment);
		$.key(node_2, () => $.get(editing).id, ($$anchor) => {
			var fragment_1 = $.comment();
			var node_3 = $.first_child(fragment_1);
			$.each(node_3, 17, () => $.get(widgets), (w) => w.name, ($$anchor, w) => {
				var div_2 = root_2();
				var span = $.child(div_2);
				var text_2 = $.only_child(span, true);
				var span_1 = $.sibling(span, 2);
				WidgetControl($.child(span_1), {
					get value() {
						return $.get(editing).data[$.get(w).name];
					},
					get def() {
						return $.get(w);
					},
					get components() {
						return widgetComponents();
					},
					onCommit: (v) => commit($.get(w), v),
					get readOnly() {
						return $.get(readOnly);
					}
				});
				$.reset(span_1);
				$.reset(div_2);
				$.template_effect(() => {
					$.set_attribute(div_2, "data-fl-widget", $.get(w).name);
					$.set_text(text_2, $.get(w).label ?? $.get(w).name);
				});
				$.append($$anchor, div_2);
			});
			$.append($$anchor, fragment_1);
		});
		$.append($$anchor, fragment);
	};
	$.if(node_1, ($$render) => {
		if ($.get(editing) === void 0) $$render(consequent);
		else if ($.get(noWidgets)) $$render(consequent_1, 1);
		else $$render(alternate, -1);
	});
	$.reset(div);
	$.append($$anchor, div);
	$.pop();
}
//#endregion
//#region src/svelte/SelectionToolbox.svelte
var root$1 = $.from_html(`<button type="button" class="fl-toolbox-btn svelte-19eh5no"> </button>`);
var root_1$1 = $.from_html(`<div></div>`);
var $$css$1 = {
	hash: "svelte-19eh5no",
	code: "\n  /* 无壳：absolute 定位（宿主 overlay 对齐画布几何——overlay 通常\n   * pointer-events:none 全覆盖、本根显式 auto 复得命中）；token「宿主可定制+\n   * 缺省」形态（--fl-panel-* 系，同 NodeSearchBox）。 */.fl-toolbox.svelte-19eh5no {position:absolute;z-index:var(--fl-panel-z, 10);display:flex;gap:var(--fl-panel-space-xs, 4px);padding:var(--fl-panel-space-xs, 4px);border:1px solid var(--fl-panel-border, #e2e8f0);border-radius:var(--fl-panel-radius, 6px);background:var(--fl-panel-bg, #ffffff);box-shadow:var(--fl-panel-shadow, 0 4px 12px rgb(15 23 42 / 12%));font:var(--fl-panel-font-size, 13px)/1.4 system-ui, sans-serif;color:var(--fl-fg, #334155);transform:translate(-50%, -100%);pointer-events:auto;}.fl-toolbox-btn.svelte-19eh5no {padding:var(--fl-panel-space-xs, 4px) var(--fl-panel-space-sm, 5px);border:none;border-radius:var(--fl-panel-radius, 6px);font:inherit;color:inherit;background:none;cursor:pointer;white-space:nowrap;}.fl-toolbox-btn.svelte-19eh5no:hover {background:color-mix(in srgb, var(--fl-selection, #2563eb) 10%, transparent);}"
};
function SelectionToolbox($$anchor, $$props) {
	$.push($$props, true);
	$.append_styles($$anchor, $$css$1);
	/** SelectionToolbox 选区浮动工具条（票 15，story 24）——卫星组件第五件（票 02
	* 模式：共享同一 controller、satelliteIsolation 统裁隔离）。宿主挂载（Minimap
	* 先例——库不供开关 UI）；**坐标域=画布容器左上原点**（宿主 overlay 与画布
	* 几何对齐，组件自身 absolute 定位无壳）。
	* 显隐（票内裁定「拖动中不闪现」）：选区非空且选区/连线/reroute 三机手势全
	* idle——图手势（框选/节点拖动/连线/拖点）在途即隐藏、终局随订阅复显；镜头
	* 手势（平移/缩放）不隐藏，锚随镜头实时重算（订阅含视口变化）。票 31 增右键
	* 菜单期让位（右键改选召出工具条与菜单同位叠置——菜单期隐、菜单关照常随选区显）。
	* 锚=选中节点包围盒上沿中点上方间隙（graph 域 nodesBounding → graphToScreen，
	* 居中经 CSS translate——宽度随缺席隐藏自适应）。
	* 操作集表驱动（**缺席操作隐藏**——缺席=对当前选区必然 no-op 的操作不占位）：
	* 对齐六轴（≥2 节点）+分布两轴（≥3——kernel no-op 阈值同源）+成组/解组
	* （groupContainingAll 判定动态文案，镜像 toggle 分岔）+删除；**删除/成组走
	* controller.commands.executeCommand（与键位同源——票 14 原则）**、对齐/分布
	* 无命令（票 13 显式无键位）直连公共面。 */
	/** 包围盒上沿到工具条的垂直间隙（px，测试手算同源）。 */
	const TOOLBOX_GAP_PX = 12;
	const ALIGN_OPS = [
		[
			"left",
			"左齐",
			"左对齐"
		],
		[
			"center-x",
			"横中",
			"水平居中"
		],
		[
			"right",
			"右齐",
			"右对齐"
		],
		[
			"top",
			"顶齐",
			"顶对齐"
		],
		[
			"center-y",
			"竖中",
			"垂直居中"
		],
		[
			"bottom",
			"底齐",
			"底对齐"
		]
	];
	const DISTRIBUTE_OPS = [[
		"horizontal",
		"横布",
		"水平等间隙分布"
	], [
		"vertical",
		"竖布",
		"垂直等间隙分布"
	]];
	const TEXT_GROUP = "成组";
	const TEXT_UNGROUP = "解组";
	const TEXT_DELETE = "删除";
	const TEXT_GROUP_TITLE = "成组（Ctrl+G）";
	const TEXT_UNGROUP_TITLE = "解组（Ctrl+G）";
	const TEXT_DELETE_TITLE = "删除选中（Delete）";
	let graph = $.state($.proxy($$props.controller.getState()));
	let viewport = $.state($.proxy($$props.controller.getViewport()));
	let selection = $.state($.proxy($$props.controller.getSelectionState()));
	let link = $.state($.proxy($$props.controller.getLinkState()));
	let reroute = $.state($.proxy($$props.controller.getRerouteState()));
	let contextMenu = $.state($.proxy($$props.controller.getContextMenuState()));
	let readOnly = $.state($.proxy($$props.controller.isReadOnly()));
	$.user_effect(() => {
		return $$props.controller.subscribe(() => {
			$.set(graph, $$props.controller.getState(), true);
			$.set(viewport, $$props.controller.getViewport(), true);
			$.set(selection, $$props.controller.getSelectionState(), true);
			$.set(link, $$props.controller.getLinkState(), true);
			$.set(reroute, $$props.controller.getRerouteState(), true);
			$.set(contextMenu, $$props.controller.getContextMenuState(), true);
			$.set(readOnly, $$props.controller.isReadOnly(), true);
		});
	});
	const selectedNodes = $.derived(() => $.get(graph).nodes.filter((n) => $.get(selection).selected.has(n.id)));
	/** 显隐面：非空选区 + 图手势全 idle（见模块头裁定）+ 右键菜单不在场（票 31
	* 让位）+ 非只读（票 14：工具条全部操作都是写，只读下整条隐藏）。 */
	const visible = $.derived(() => $.get(selectedNodes).length > 0 && $.get(selection).gesture.kind === "idle" && $.get(link).gesture.kind === "idle" && $.get(reroute).gesture.kind === "idle" && $.get(contextMenu) === void 0 && !$.get(readOnly));
	/** 锚：选中集包围盒上沿中点上方间隙（屏幕域——随镜头订阅重算；包围盒=派生尺寸）。 */
	const anchor = $.derived(() => {
		const bounds = nodesBounding({
			registry: $$props.controller.registry,
			subgraphs: $.get(graph).subgraphs
		}, $.get(selectedNodes));
		const top = graphToScreen($.get(viewport), {
			x: bounds.x + bounds.width / 2,
			y: bounds.y
		});
		return {
			left: top.x,
			top: top.y - TOOLBOX_GAP_PX
		};
	});
	/** 操作集（表驱动）：show=缺席判据（kernel no-op 阈值同源）。 */
	const ops = $.derived(() => {
		const count = $.get(selectedNodes).length;
		const grouped = groupContainingAll($.get(graph), $.get(selection).selected) !== void 0;
		return [
			...ALIGN_OPS.map(([axis, label, title]) => ({
				op: `align-${axis}`,
				label,
				title,
				show: count >= 2,
				run: () => $$props.controller.alignSelection(axis)
			})),
			...DISTRIBUTE_OPS.map(([axis, label, title]) => ({
				op: `distribute-${axis}`,
				label,
				title,
				show: count >= 3,
				run: () => $$props.controller.distributeSelection(axis)
			})),
			{
				op: "group",
				label: grouped ? TEXT_UNGROUP : TEXT_GROUP,
				title: grouped ? TEXT_UNGROUP_TITLE : TEXT_GROUP_TITLE,
				show: true,
				run: () => $$props.controller.commands.executeCommand(BUILTIN_COMMANDS.groupToggle)
			},
			{
				op: "delete",
				label: TEXT_DELETE,
				title: TEXT_DELETE_TITLE,
				show: true,
				run: () => $$props.controller.commands.executeCommand(BUILTIN_COMMANDS.deleteSelection)
			}
		];
	});
	var fragment = $.comment();
	var node = $.first_child(fragment);
	var consequent_1 = ($$anchor) => {
		var div = root_1$1();
		$.attribute_effect(div, () => ({
			class: "fl-toolbox",
			"data-fl-toolbox": true,
			"data-fl-satellite": "",
			...satelliteIsolation,
			[$.STYLE]: {
				left: `${$.get(anchor).left ?? ""}px`,
				top: `${$.get(anchor).top ?? ""}px`
			}
		}), void 0, void 0, void 0, "svelte-19eh5no");
		$.each(div, 21, () => $.get(ops), (item) => item.op, ($$anchor, item) => {
			var fragment_1 = $.comment();
			var node_1 = $.first_child(fragment_1);
			var consequent = ($$anchor) => {
				var button = root$1();
				var text = $.only_child(button, true);
				$.template_effect(() => {
					$.set_attribute(button, "data-fl-tb-btn", $.get(item).op);
					$.set_attribute(button, "title", $.get(item).title);
					$.set_attribute(button, "aria-label", $.get(item).title);
					$.set_text(text, $.get(item).label);
				});
				$.delegated("click", button, () => $.get(item).run());
				$.append($$anchor, button);
			};
			$.if(node_1, ($$render) => {
				if ($.get(item).show) $$render(consequent);
			});
			$.append($$anchor, fragment_1);
		});
		$.reset(div);
		$.append($$anchor, div);
	};
	$.if(node, ($$render) => {
		if ($.get(visible)) $$render(consequent_1);
	});
	$.append($$anchor, fragment);
	$.pop();
}
$.delegate(["click"]);
//#endregion
//#region src/svelte/zoom-control.ts
/** 缺省预设档（票 04）：35%/50%/100%（由远到近自下而上）。 */
var ZOOM_CONTROL_PRESETS = [
	.35,
	.5,
	1
];
/** 缺省 aria 词表（中文现状——覆写只换文案，不换行为）。 */
var DEFAULT_ZOOM_CONTROL_LABELS = {
	group: "缩放控制",
	fit: "适配全图",
	zoomIn: "放大",
	zoomOut: "缩小",
	lock: "锁定缩放",
	unlock: "解除缩放锁定",
	preset: (percent) => `缩放到 ${percent}%`
};
/** 解析合并（浅合并+缺省填充——未传键走中文现状）。 */
function resolveZoomControlLabels(labels) {
	return {
		...DEFAULT_ZOOM_CONTROL_LABELS,
		...labels
	};
}
/** 倍率→整数百分比（按钮文案与预设 aria 共用单点）。 */
function zoomPercent(scale) {
	return Math.round(scale * 100);
}
/** 预设活动档判定：同值容差吸收浮点回演误差（例如 ×1.2 后再 ÷1.2）。 */
function sameZoom(a, b) {
	return Math.abs(a - b) < 1e-9;
}
//#endregion
//#region src/svelte/ZoomControl.svelte
var root = $.from_html(`<button type="button" class="fl-zoom-btn svelte-t49luf"> </button>`);
var root_1 = $.from_html(`<div><button type="button" class="fl-zoom-btn svelte-t49luf" data-fl-zoom-fit="">适配</button> <!> <button type="button" class="fl-zoom-btn svelte-t49luf" data-fl-zoom-in="">+</button> <button type="button" class="fl-zoom-btn svelte-t49luf" data-fl-zoom-out="">-</button> <button type="button" class="fl-zoom-btn svelte-t49luf" data-fl-zoom-lock=""> </button></div>`);
var $$css = {
	hash: "svelte-t49luf",
	code: "\n  /* 无壳（Minimap 先例）：宿主 overlay 负责定位；根只做按钮栈+token 视觉。\n   * 锁定/活动档背景走 --fl-zoom-active-bg（tokens.css 已备四色），缺省回退浅蓝。 */.fl-zoom.svelte-t49luf {display:inline-flex;flex-direction:column;gap:2px;padding:4px;border:1px solid var(--fl-zoom-border, #e2e8f0);border-radius:6px;background:var(--fl-zoom-bg, #ffffff);color:var(--fl-zoom-fg, #334155);font:12px/1.4 system-ui, sans-serif;pointer-events:auto;}.fl-zoom-btn.svelte-t49luf {min-width:48px;padding:2px 6px;border:1px solid transparent;border-radius:4px;background:none;color:inherit;font:inherit;cursor:pointer;}.fl-zoom-btn.svelte-t49luf:hover:not(:disabled) {background:var(--fl-zoom-active-bg, #eff6ff);}.fl-zoom-btn[data-fl-zoom-active='true'].svelte-t49luf,\n  .fl-zoom-btn[aria-pressed='true'].svelte-t49luf {border-color:var(--fl-zoom-border, #e2e8f0);background:var(--fl-zoom-active-bg, #eff6ff);}.fl-zoom-btn.svelte-t49luf:disabled {cursor:default;opacity:0.45;}"
};
function ZoomControl($$anchor, $$props) {
	$.push($$props, true);
	$.append_styles($$anchor, $$css);
	/** ZoomControl 缩放卫星（票 04）——卫星件族（Minimap/SelectionToolbox 先例）：宿主
	* 挂载并负责摆放/外壳样式；共享同一 controller。功能=适配、预设档（缺省
	* 35%/50%/100%）、加减、缩放锁定。**全部按钮与 F/+/- 同源**：适配/越界夹取走
	* controller.fitView/setZoom/zoomBy（内建 fl:zoom-in/out 命令执行体也委托
	* controller.zoomBy——键位与按钮不会分叉）；锁定走 setZoomLocked，真源在
	* controller（组件卸载不解除）。锁定中缩放按钮禁用但适配保留（fitView 退化为
	* 只居中不缩放）。aria 文案经 labels props 覆写；data-fl-zoom-* 为测试钩子。
	* onViewportChange 只随视口值变化触发（同引用比较——图变化/锁定翻转不发），
	* 供宿主持久化；库不写 localStorage。 */
	let presets = $.prop($$props, "presets", 3, ZOOM_CONTROL_PRESETS);
	/** 预设倍率档（缺省 35%/50%/100%；文案自动取整数百分比，点击经 setZoom 夹取）。 */
	/** aria 文案覆写（未传键走缺省中文——labels.ts 同款姿态）。 */
	/** 视口变化回调（宿主自行持久化；库不写 localStorage）：只在视口值变化时触发
	* （引用比较——图变化/锁定翻转不发），卸载即停。 */
	const text = $.derived(() => resolveZoomControlLabels($$props.labels));
	let viewport = $.state($.proxy($$props.controller.getViewport()));
	let locked = $.state($.proxy($$props.controller.isZoomLocked()));
	$.user_effect(() => {
		let last = $$props.controller.getViewport();
		return $$props.controller.subscribe(() => {
			const next = $$props.controller.getViewport();
			$.set(viewport, next, true);
			$.set(locked, $$props.controller.isZoomLocked(), true);
			if (next === last) return;
			last = next;
			$$props.onViewportChange?.(next);
		});
	});
	/** 适配：CanvasView 发布的视口尺寸直连 controller.fitView（F 命令同底）；非常规
	* 装配未发布时回落命令面（渲染层覆写 runner 或 no-op 占位）。 */
	function fit() {
		const size = $$props.controller.viewSize.get();
		if (size !== void 0 && size.width > 0 && size.height > 0) {
			$$props.controller.fitView(size.width, size.height);
			return;
		}
		$$props.controller.commands.executeCommand(BUILTIN_COMMANDS.fitView);
	}
	/** 预设渲染面：文案=整数百分比；活动档按当前 scale 同值容差高亮。 */
	const presetItems = $.derived(() => presets().map((scale) => ({
		scale,
		percent: zoomPercent(scale),
		active: sameZoom($.get(viewport).scale, scale)
	})));
	var div = root_1();
	$.attribute_effect(div, () => ({
		class: "fl-zoom",
		role: "group",
		"aria-label": $.get(text).group,
		"data-fl-zoom-control": true,
		"data-fl-zoom-locked": $.get(locked) ? "true" : void 0,
		"data-fl-satellite": "",
		...satelliteIsolation
	}), void 0, void 0, void 0, "svelte-t49luf");
	var button = $.child(div);
	var node = $.sibling(button, 2);
	$.each(node, 17, () => $.get(presetItems), (item) => item.scale, ($$anchor, item) => {
		var button_1 = root();
		var text_1 = $.only_child(button_1);
		$.template_effect(($0, $1, $2) => {
			$.set_attribute(button_1, "data-fl-zoom-preset", $0);
			$.set_attribute(button_1, "data-fl-zoom-active", $.get(item).active ? "true" : void 0);
			$.set_attribute(button_1, "title", $1);
			$.set_attribute(button_1, "aria-label", $2);
			button_1.disabled = $.get(locked);
			$.set_text(text_1, `${$.get(item).percent ?? ""}%`);
		}, [
			() => String($.get(item).percent),
			() => $.get(text).preset($.get(item).percent),
			() => $.get(text).preset($.get(item).percent)
		]);
		$.delegated("click", button_1, () => $$props.controller.setZoom($.get(item).scale));
		$.append($$anchor, button_1);
	});
	var button_2 = $.sibling(node, 2);
	var button_3 = $.sibling(button_2, 2);
	var button_4 = $.sibling(button_3, 2);
	var text_2 = $.only_child(button_4, true);
	$.reset(div);
	$.template_effect(() => {
		$.set_attribute(button, "title", $.get(text).fit);
		$.set_attribute(button, "aria-label", $.get(text).fit);
		$.set_attribute(button_2, "title", $.get(text).zoomIn);
		$.set_attribute(button_2, "aria-label", $.get(text).zoomIn);
		button_2.disabled = $.get(locked);
		$.set_attribute(button_3, "title", $.get(text).zoomOut);
		$.set_attribute(button_3, "aria-label", $.get(text).zoomOut);
		button_3.disabled = $.get(locked);
		$.set_attribute(button_4, "title", $.get(locked) ? $.get(text).unlock : $.get(text).lock);
		$.set_attribute(button_4, "aria-label", $.get(locked) ? $.get(text).unlock : $.get(text).lock);
		$.set_attribute(button_4, "aria-pressed", $.get(locked) ? "true" : "false");
		$.set_text(text_2, $.get(locked) ? "解锁" : "锁定");
	});
	$.delegated("click", button, fit);
	$.delegated("click", button_2, () => $$props.controller.zoomBy(KEYBOARD_ZOOM_FACTOR));
	$.delegated("click", button_3, () => $$props.controller.zoomBy(1 / KEYBOARD_ZOOM_FACTOR));
	$.delegated("click", button_4, () => $$props.controller.setZoomLocked(!$.get(locked)));
	$.append($$anchor, div);
	$.pop();
}
$.delegate(["click"]);
//#endregion
export { BUILTIN_COMMANDS, CanvasView, ContextMenu, FLOWLOOM_NODE_MIME, GapHandles, HistoryTimeline, KEYBOARD_ZOOM_FACTOR, Minimap, NodeSearchBox, PropertiesPanel, SelectionToolbox, TAB_TRAVERSAL_CONDITION, TitleEditor, ZoomControl, createCanvasController, createSelectionStore, isNodeDragDataTransfer, readDraggedTypeId, satelliteIsolation, setNodeDragData, swallow };
