/** AI canvas 组合示例（票 20）·读数采集：逐项把能力开关/实际 DOM/controller 状态
 * 折成结构化读数（浏览器断言读 window.flDemo.readout()；页面正文由 readout-text
 * 格式化）。读数只走公共面：controller getter、data-fl-* 钩子、宿主 CSS 盒。 */

/** 选择器计数（container 内外统一入口）。 */
function count(root, selector) {
  return root.querySelectorAll(selector).length;
}

/** 单属性读取（缺省空串）。 */
function attr(root, selector, name) {
  return root.querySelector(selector)?.getAttribute(name) ?? '';
}

/** 节点/内容/状态/聚焦/只读/抬升/分组读数（DOM 钩子面）。 */
function collectNodeDom(container) {
  const contentOf = (kind) => count(container, `[data-ai-content="${kind}"]`);
  return {
    nodes: count(container, '.fl-node'),
    content: count(container, '[data-ai-content]'),
    contentText: contentOf('text'),
    contentImage: contentOf('image'),
    contentVideo: contentOf('video'),
    stateMarks: count(container, '.fl-node[data-fl-state-status]'),
    progressBars: count(container, '[data-fl-node-progress]'),
    progress: attr(container, '.fl-node[data-fl-node="image"]', 'style').match(
      /--fl-state-progress:\s*([^;]+)/,
    )?.[1],
    focusMarks: count(container, '[data-fl-focus]'),
    dimMarks: count(container, '[data-fl-dim]'),
    focusActive: container.querySelector('[data-fl-focus-active]') !== null,
    readOnly: container.querySelector('[data-fl-read-only="true"]') !== null,
    liftActive: container.querySelector('[data-fl-lift-active="true"]') !== null,
    liftCard: count(container, '[data-fl-lift]'),
    groupCollapsed: count(container, '[data-fl-group-collapsed="true"]'),
    groupMembers: attr(container, '[data-fl-group]', 'data-fl-group-member-count'),
  };
}

/** 边/历史读数（DOM 钩子面）。 */
function collectEdgeDom(container) {
  return {
    edgeContents: count(container, '[data-fl-edge-content]'),
    edgeLabels: count(container, '[data-ai-edge-label]'),
    edgeBadges: count(container, '[data-ai-edge-badge]'),
    historyRows: count(container, '[data-fl-history-row]'),
    historyCurrent: attr(container, '[data-fl-history-current]', 'data-fl-history-row'),
  };
}

/** 卫星件/背景/overlay/边层读数（DOM 钩子面）。 */
function collectSatelliteDom(container) {
  return {
    minimap: count(container, '[data-fl-minimap]'),
    minimapCanvas: count(container, '[data-fl-minimap-canvas]'),
    minimapSvgNodes: count(container, '[data-fl-minimap-node]'),
    minimapStats:
      container.querySelector('[data-fl-minimap-stats-total]')?.textContent?.trim() ?? '',
    zoomControl: count(container, '[data-fl-zoom-control]'),
    backgrounds: count(container, '[data-fl-background]'),
    backgroundVariant: attr(container, '[data-fl-background]', 'data-fl-background'),
    overlayWrapper: count(container, '[data-fl-overlay]'),
    overlayContent: count(container, '[data-ai-overlay]'),
    overlayPointer: container.querySelector('[data-fl-overlay]')?.style.pointerEvents ?? '',
    edgeCanvas: count(container, '[data-fl-edge-canvas]'),
    edgeCanvasCount: Number(
      attr(container, '[data-fl-edge-canvas]', 'data-fl-canvas-edge-count') || 0,
    ),
    edgeCanvasDrawn: Number(attr(container, '[data-fl-edge-canvas]', 'data-fl-canvas-drawn') || 0),
    svgEdges: count(container, '[data-fl-edge]'),
    snapGuides: count(container, '[data-fl-snap-guide]'),
    mountedNodes: Number(attr(container, '.fl-canvas', 'data-fl-mounted-node-count') || 0),
  };
}

/** 票 20 复核补面读数（DOM 钩子）：间距手柄/边选中/剪断钮/隐藏态/低配内容槽。 */
function collectDemoDom(container) {
  const canvas = container.querySelector('.fl-canvas');
  return {
    gapHandlesRoot: count(container, '[data-fl-gap-handles]'),
    gapHandles: count(container, '[data-fl-gap-handle]'),
    edgeSelected: count(container, '[data-fl-edge-selected]'),
    edgeCut: count(container, '[data-fl-edge-cut]'),
    edgeHidden: canvas?.getAttribute('data-fl-edge-hidden') === 'true',
    lowContent: count(container, '[data-ai-content-tier="LOW"]'),
  };
}

/** DOM 读数汇总。 */
function collectDom(container) {
  return {
    ...collectNodeDom(container),
    ...collectEdgeDom(container),
    ...collectSatelliteDom(container),
    ...collectDemoDom(container),
  };
}

/** 边/分组等图侧读数（controller 公共面）。 */
function collectGraph(controller) {
  const graph = controller.getState();
  return {
    nodeCount: graph.nodes.length,
    edgeCount: graph.edges.length,
    dataEdges: graph.edges.filter((edge) => edge.data !== undefined).length,
    groupIds: graph.groups.map((group) => group.id),
    groupMemberCount: graph.groups.reduce((total, group) => total + group.memberIds.length, 0),
  };
}

/** 内容/状态/动画/聚焦/抬升读数。 */
function mediaReadout(controller, state, dom, memo) {
  return {
    content: {
      on: state.content,
      count: dom.content,
      text: dom.contentText,
      image: dom.contentImage,
      video: dom.contentVideo,
    },
    nodeStates: {
      on: state.nodeStates,
      marks: dom.stateMarks,
      bars: dom.progressBars,
      progress: dom.progress ?? '',
      target: state.progress,
    },
    animation: { on: state.animate, last: memo.entry },
    focus: {
      on: state.focus,
      active: dom.focusActive,
      marks: dom.focusMarks,
      dim: dom.dimMarks,
    },
    lift: {
      support: state.lift,
      id: controller.getLiftedId() ?? null,
      active: dom.liftActive,
      card: dom.liftCard,
    },
  };
}

/** 只读/吸附/分组/边/历史读数。 */
function interactionReadout(input) {
  const { controller, state, dom, graph, memo } = input;
  return {
    readOnly: { on: controller.isReadOnly(), attr: dom.readOnly, last: memo.readOnly },
    snap: { on: state.snap, guides: dom.snapGuides, last: memo.snap },
    group: {
      collapsed: dom.groupCollapsed > 0,
      members: dom.groupMembers === '' ? graph.groupMemberCount : dom.groupMembers,
      ids: graph.groupIds,
    },
    edges: {
      labelsOn: state.edgeLabels,
      contents: dom.edgeContents,
      labels: dom.edgeLabels,
      badges: dom.edgeBadges,
      dataEdges: graph.dataEdges,
      totalEdges: graph.edgeCount,
      lastData: memo.edgeData,
    },
    history: {
      mounted: dom.historyRows > 0,
      rows: dom.historyRows,
      current: dom.historyCurrent,
      canUndo: controller.canUndo(),
      canRedo: controller.canRedo(),
    },
  };
}

/** 小地图/缩放/背景/overlay/边层/挂载读数。 */
function canvasReadout(controller, state, dom) {
  return {
    minimap: {
      mode: state.minimapMode,
      mounted: dom.minimap > 0,
      canvas: dom.minimapCanvas,
      svgNodes: dom.minimapSvgNodes,
      stats: dom.minimapStats,
    },
    zoom: {
      mounted: dom.zoomControl > 0,
      scale: controller.getViewport().scale,
      locked: controller.isZoomLocked(),
    },
    background: { mode: state.background, layers: dom.backgrounds, variant: dom.backgroundVariant },
    overlay: {
      on: state.overlay,
      interactive: state.overlayInteractive,
      wrappers: dom.overlayWrapper,
      content: dom.overlayContent,
      pointerEvents: dom.overlayPointer,
    },
    edgeLayer: {
      mode: state.edgeLayer,
      canvas: dom.edgeCanvas,
      canvasEdges: dom.edgeCanvasCount,
      drawn: dom.edgeCanvasDrawn,
      svgEdges: dom.svgEdges,
      contents: dom.edgeContents,
      focusActive: dom.focusActive,
      selectedNodes: controller.getSelectedNodes().length,
    },
    nodes: { total: controller.getState().nodes.length, mounted: dom.nodes },
  };
}

/** 票 20 复核补面读数（间距手柄/复制/批量连线/边选中/悬停剪断/隐藏/低配内容）。 */
function demoReadout(input) {
  const { controller, state, dom, memo } = input;
  return {
    gapHandles: { on: state.gapHandles, mounted: dom.gapHandlesRoot, handles: dom.gapHandles },
    duplicate: { last: memo.duplicate ?? null },
    batchConnect: { last: memo.batchConnect ?? null },
    edgeSelection: {
      selected: controller.getSelectedEdges().length,
      marks: dom.edgeSelected,
      last: memo.edgeSelection ?? null,
    },
    edgeTools: { on: state.edgeTools, cut: dom.edgeCut, last: memo.edgeCut ?? null },
    edgeHidden: { on: state.edgeHidden, attr: dom.edgeHidden, svgEdges: dom.svgEdges },
    lowTier: { on: state.lowLod, content: dom.lowContent },
  };
}

/** 汇总读数（memo 存最近一次探针/动画结果）。 */
export function collectReadout({ controller, state, container, memo }) {
  const dom = collectDom(container());
  const graph = collectGraph(controller);
  return {
    ...mediaReadout(controller, state, dom, memo),
    ...interactionReadout({ controller, state, dom, graph, memo }),
    ...canvasReadout(controller, state, dom),
    ...demoReadout({ controller, state, dom, memo }),
  };
}
