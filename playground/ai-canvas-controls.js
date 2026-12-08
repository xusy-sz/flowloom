/** AI canvas 组合示例（票 20）·演示条接线：布尔开关、三态循环与探针动作共用
 * data-ai-toggle / data-ai-cycle / data-ai-action 钩子（HTML 静态按钮，本件只接线）。
 * 每个动作后刷新按钮文案与读数面；卫星件挂载类开关走 remount 回调（Minimap/
 * HistoryTimeline/ZoomControl 的 props 只在挂载时求值）。 */
/** 开关词表：key→显示名（按钮文案=「名：开/关」）。 */
const TOGGLES = {
  content: '内容节点',
  nodeStates: '节点状态',
  animate: '入场动画',
  focus: '聚焦/调暗',
  lift: '抬升支持',
  readOnly: '只读',
  snap: '吸附',
  edgeLabels: '边标签',
  history: '历史时间线',
  minimapStats: '小地图统计',
  zoom: '缩放控件',
  overlay: 'overlay',
  overlayInteractive: 'overlay 指针',
  gapHandles: '间距手柄',
  edgeTools: '悬停剪断',
  edgeHidden: '隐藏连线',
  lowLod: '低配档内容',
};

/** 循环词表：key→值序列与文案（背景/小地图渲染档/2D 边层）。 */
const CYCLES = {
  background: {
    values: ['off', 'dots', 'grid', 'cross'],
    labels: { off: '关', dots: 'dot', grid: 'grid', cross: 'cross' },
  },
  minimapMode: {
    values: ['canvas', 'svg', 'off'],
    labels: { canvas: 'canvas', svg: 'svg', off: '关' },
  },
  edgeLayer: { values: ['svg', 'canvas'], labels: { svg: 'svg', canvas: 'canvas' } },
};

/** 布尔开关的挂载类副作用（卫星件/低配档靠 props 或在挂载期求值的态）。 */
function hooksOf(context) {
  return {
    history: context.remountHistory,
    minimapStats: context.remountMinimap,
    zoom: context.remountZoom,
    gapHandles: context.remountGapHandles,
  };
}

/** 循环按钮的显示名（文案前缀）。 */
const CYCLE_NAMES = { background: '背景', minimapMode: '小地图', edgeLayer: '2D 边层' };

/** 布尔开关按钮重绘。 */
function paintToggles(state) {
  for (const button of document.querySelectorAll('[data-ai-toggle]')) {
    const key = button.dataset.aiToggle;
    if (!(key in TOGGLES)) continue;
    button.textContent = `${TOGGLES[key]}：${state[key] ? '开' : '关'}`;
    button.setAttribute('aria-pressed', state[key] ? 'true' : 'false');
  }
}

/** 循环按钮重绘。 */
function paintCycles(state) {
  for (const button of document.querySelectorAll('[data-ai-cycle]')) {
    const key = button.dataset.aiCycle;
    const cycle = CYCLES[key];
    if (cycle === undefined) continue;
    const label = cycle.labels[state[key]] ?? state[key];
    button.textContent = `${CYCLE_NAMES[key]}：${label}`;
    button.setAttribute('aria-pressed', state[key] === 'off' ? 'false' : 'true');
  }
}

/** 按钮文案/按压态重绘（初始与每次动作后跑）。 */
function paintButtons(state) {
  paintToggles(state);
  paintCycles(state);
}

/** 外部节点单（x/y 三列错位，重复点击不叠成一摞）。 */
function externalChange(seq) {
  return {
    nodes: {
      upsert: [
        {
          id: `ext-${seq}`,
          typeId: 'prompt',
          x: 80 + ((seq - 1) % 3) * 330,
          y: 740,
          data: {
            'fl:title': `外部事件 ${seq}`,
            kind: 'text',
            body: 'applyExternal 写入的宿主事件——动画开关决定是否走入场 run。',
            model: 'external',
            tokens: 32,
          },
        },
      ],
    },
  };
}

/** 外部新增节点（入场动画开关决定 applyExternal 的门糖重载）。 */
function addExternal(context) {
  const { controller, state, memo } = context;
  const seq = (memo.extSeq ?? 0) + 1;
  memo.extSeq = seq;
  const change = externalChange(seq);
  if (state.animate) {
    memo.entry = { completed: false, instant: false, mode: 'animate' };
    controller.applyExternal(change, { animate: true }).then((result) => {
      memo.entry = { ...result, mode: 'animate' };
      context.refresh();
    });
    return;
  }
  controller.applyExternal(change);
  memo.entry = { completed: true, instant: true, mode: 'silent' };
}

/** 边数据 +1：先补无 data 边，补满后改写最后一条——每击恰一张语义快照。 */
function bumpEdgeData(context) {
  const { controller, memo } = context;
  const edges = controller.getState().edges;
  const target = edges.find((edge) => edge.data === undefined) ?? edges[edges.length - 1];
  if (target === undefined) return;
  const revision = (memo.edgeRevision ?? 0) + 1;
  memo.edgeRevision = revision;
  const patch = { kind: 'flow', label: `复核 ${revision}`, badge: 'AI', revision };
  controller.setEdgeData(target.id, patch);
  memo.edgeData = `${target.id} ${JSON.stringify(patch)}`;
}

/** 悬停剪断探针：悬停边中点，400ms 后读剪断钮 DOM（edgeTools 关时恒 0）。 */
function hoverCut(context, edgeId) {
  const hovering = context.probes.hoverEdge(edgeId);
  const snapshot = () => {
    const count = document.querySelectorAll('[data-fl-edge-cut]').length;
    context.memo.edgeCut = { edgeId, hovering, cut: count };
    context.refresh();
  };
  context.memo.edgeCut = { edgeId, hovering, cut: 0 };
  setTimeout(snapshot, 480);
}

/** 动作表（data-ai-action 值→执行体）；每项动作后统一 refresh。 */
function actionsOf(context) {
  const { controller, state, probes, memo } = context;
  return {
    external: () => addExternal(context),
    progress: () => (state.progress = Math.min(100, state.progress + 10)),
    'edge-data': () => bumpEdgeData(context),
    group: () => controller.toggleGroupCollapsed('g-gen'),
    lift: () => void lift(context),
    'close-lift': () => {
      controller.closeLift();
      // 抬升带着镜头飞行；收起后回到全图（退场淡出 + 镜头轨收尾后再适配）。
      setTimeout(() => probes.fit(), 600);
    },
    snap: () => {
      ensureSnapBaseline(controller);
      memo.snap = probes.snapProbe('prompt', 'image');
    },
    'duplicate-alt-click': () => (memo.duplicate = probes.altClick('router')),
    'duplicate-alt-drag': () => (memo.duplicate = probes.altDrag('router', 90, 60)),
    'duplicate-command': () => (memo.duplicate = probes.duplicateCommand('router')),
    'gap-handles-demo': () => (memo.gapDemo = probes.selectNodes(['log', 'review'])),
    'batch-connect': () => (memo.batchConnect = probes.batchConnect('router')),
    'edge-select': () => (memo.edgeSelection = probes.selectEdge('e-image-router')),
    'edge-delete': () =>
      (memo.edgeSelection = { edgeId: 'e-image-router', ...probes.deleteSelection() }),
    'edge-cut-hover': () => hoverCut(context, 'e-prompt-router'),
    'readonly-probe': () => (memo.readOnly = probes.readOnlyProbe('prompt')),
    fit: () => probes.fit(),
    undo: () => controller.undo(),
    redo: () => controller.redo(),
    reset: () => location.reload(),
  };
}

/** 吸附演示基线：prompt 已贴在目标边时先挪回起点（否则拖动距离为零、无参考线）。 */
function ensureSnapBaseline(controller) {
  const graph = controller.getState();
  const node = graph.nodes.find((n) => n.id === 'prompt');
  const target = graph.nodes.find((n) => n.id === 'image');
  if (node !== undefined && target !== undefined && Math.abs(node.x - target.x) < 40) {
    controller.moveNode('prompt', 80, 260);
  }
}

/** 抬升：动作本身确保 lift 支持开（prop 关时 controller.lift 无视图面）。 */
async function lift(context) {
  const { controller, state, memo } = context;
  state.lift = true;
  paintButtons(state);
  memo.lift = await controller.lift('image');
  context.refresh();
}

/** 挂线：开关/循环/动作三类按钮一次绑定。 */
export function wireControls(context) {
  const hooks = hooksOf(context);
  const actions = actionsOf(context);
  for (const button of document.querySelectorAll('[data-ai-toggle]')) {
    button.addEventListener('click', () => {
      const key = button.dataset.aiToggle;
      if (!(key in TOGGLES)) return;
      context.state[key] = !context.state[key];
      paintButtons(context.state);
      hooks[key]?.();
      context.refresh();
    });
  }
  for (const button of document.querySelectorAll('[data-ai-cycle]')) {
    button.addEventListener('click', () => {
      const key = button.dataset.aiCycle;
      const cycle = CYCLES[key];
      if (cycle === undefined) return;
      const index = cycle.values.indexOf(context.state[key]);
      context.state[key] = cycle.values[(index + 1) % cycle.values.length];
      paintButtons(context.state);
      if (key === 'minimapMode') context.remountMinimap();
      context.refresh();
    });
  }
  for (const button of document.querySelectorAll('[data-ai-action]')) {
    button.addEventListener('click', () => {
      actions[button.dataset.aiAction]?.();
      paintButtons(context.state);
      context.refresh();
    });
  }
  paintButtons(context.state);
  return { paint: () => paintButtons(context.state) };
}
