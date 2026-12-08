/** AI canvas 组合示例（票 20 · spec §4.17）·启动与验收句柄：一张图里组合富内容
 * 节点、nodeStates 进度、applyExternal 入场动画、聚焦/调暗、抬升、只读、吸附、
 * 分组折叠、边 data+edgeComponent 标签、历史时间线、小地图（canvas+stats）、
 * 缩放控制、背景、世界 overlay 与 2D 边层。全部能力都有页内开关做关/开对照；
 * `window.flDemo` 是浏览器验收读数面（observation 页同款）。素材全本地零网络。 */
import { mount, unmount } from 'svelte';
import 'flowloom/tokens.css';
import {
  GapHandles,
  HistoryTimeline,
  Minimap,
  ZoomControl,
  createCanvasController,
} from 'flowloom/svelte';
import AiStage from './ai-canvas-stage.svelte';
import { wireControls } from './ai-canvas-controls.js';
import { createProbes } from './ai-canvas-probes.js';
import { collectReadout } from './ai-canvas-readout.js';
import { formatReadout } from './ai-canvas-readout-text.js';
import { setAiCanvasRuntime } from './ai-canvas-runtime.js';
import { createScene } from './ai-canvas-scene.js';
import { createAiCanvasState } from './ai-canvas-state.svelte.js';
import { applyStoredTheme, mountThemeToggle } from './theme.js';

applyStoredTheme();
mountThemeToggle(document.getElementById('fl-theme'));

const scene = createScene();
const state = createAiCanvasState();
const controller = createCanvasController({ registry: scene.registry, initialGraph: scene.graph });
const memo = { entry: null, snap: null, readOnly: null, edgeData: null };
const container = () => document.getElementById('app');
const readoutEl = () => document.getElementById('fl-readout');

setAiCanvasRuntime({ controller, registry: scene.registry });
const stage = mount(AiStage, {
  target: document.getElementById('fl-stage'),
  props: { controller, state },
});

/* ============ 卫星件挂载（开关只影响挂载，controller 状态恒在） ============ */
let minimapView;
let historyView;
let zoomView;
let gapHandlesView;

function remountMinimap() {
  if (minimapView !== undefined) unmount(minimapView);
  minimapView = undefined;
  if (state.minimapMode === 'off') return;
  minimapView = mount(Minimap, {
    target: document.getElementById('fl-mini'),
    props: { controller, renderMode: state.minimapMode, stats: state.minimapStats },
  });
}

function remountGapHandles() {
  if (gapHandlesView !== undefined) unmount(gapHandlesView);
  gapHandlesView = undefined;
  if (!state.gapHandles) return;
  gapHandlesView = mount(GapHandles, {
    target: document.getElementById('fl-gap'),
    props: { controller },
  });
}

function remountHistory() {
  if (historyView !== undefined) unmount(historyView);
  historyView = undefined;
  if (!state.history) return;
  historyView = mount(HistoryTimeline, {
    target: document.getElementById('fl-history'),
    props: { controller, undoRedo: true },
  });
}

function remountZoom() {
  if (zoomView !== undefined) unmount(zoomView);
  zoomView = undefined;
  if (!state.zoom) return;
  zoomView = mount(ZoomControl, {
    target: document.getElementById('fl-zoom'),
    props: { controller },
  });
}

/* ============ 读数面（订阅节流 + 500ms 兜底：卫星件 DOM/悬浮统计随动） ============ */
function readoutNow() {
  return collectReadout({ controller, state, container, memo });
}

function refresh() {
  const text = formatReadout(readoutNow());
  const el = readoutEl();
  if (el !== null) el.textContent = text;
}

let refreshPending = false;
function scheduleRefresh() {
  if (refreshPending) return;
  refreshPending = true;
  requestAnimationFrame(() => {
    refreshPending = false;
    refresh();
  });
}

const probes = createProbes({ controller, registry: scene.registry, container });
const controls = wireControls({
  controller,
  state,
  probes,
  memo,
  refresh,
  remountMinimap,
  remountHistory,
  remountZoom,
  remountGapHandles,
});

/* ============ 启动顺序：卫星件挂载→首次适配→读数 ============ */
remountMinimap();
remountHistory();
remountZoom();
remountGapHandles();
controller.subscribe(scheduleRefresh);

function bootFit(retries) {
  if (probes.fit()) {
    refresh();
    return;
  }
  if (retries > 0) setTimeout(() => bootFit(retries - 1), 120);
}

setTimeout(() => {
  bootFit(5);
  refresh();
}, 80);

/** 卸载清理（页面生命周期用；卸载后 controller 仍可读）。 */
function dispose() {
  clearInterval(intervalId);
  unmount(stage);
  if (minimapView !== undefined) unmount(minimapView);
  if (historyView !== undefined) unmount(historyView);
  if (zoomView !== undefined) unmount(zoomView);
  if (gapHandlesView !== undefined) unmount(gapHandlesView);
}

const intervalId = setInterval(refresh, 500);

/* ============ 浏览器验收句柄 ============ */
window.flDemo = {
  controller,
  state,
  scene,
  memo,
  controls,
  probes,
  refresh,
  dispose,
  readout: readoutNow,
  readoutText: () => readoutEl()?.textContent ?? '',
  node: (id) => {
    const node = controller.getState().nodes.find((n) => n.id === id);
    return node === undefined ? null : { id: node.id, x: node.x, y: node.y, data: node.data };
  },
  edge: (id) => controller.getState().edges.find((e) => e.id === id) ?? null,
  screenPoint: (id) => probes.screenPoint(id),
  dragNodeBy: (id, dx, dy) => probes.dragNode(id, dx, dy),
  snapProbe: (id = 'prompt', targetId = 'image') => probes.snapProbe(id, targetId),
  readOnlyProbe: (id = 'prompt', dx = 60) => probes.readOnlyProbe(id, dx),
  fit: () => probes.fit(),
  undo: () => controller.undo(),
  redo: () => controller.redo(),
  /** 直接置开关（等同点按钮；挂载类副作用一并跑）。 */
  setToggle: (key, value) => {
    state[key] = value;
    if (key === 'history') remountHistory();
    if (key === 'minimapStats') remountMinimap();
    if (key === 'zoom') remountZoom();
    if (key === 'gapHandles') remountGapHandles();
    controls.paint();
    refresh();
    return readoutNow();
  },
  /** 直接置循环档（background/minimapMode/edgeLayer）。 */
  setOption: (key, value) => {
    state[key] = value;
    if (key === 'minimapMode') remountMinimap();
    controls.paint();
    refresh();
    return readoutNow();
  },
  remountMinimap,
  remountHistory,
  remountZoom,
  remountGapHandles,
  /** 小地图悬浮统计（stats 是 hovered 派生，等一帧再读）。 */
  async hoverMinimap() {
    probes.hoverMinimap();
    await new Promise((resolve) => setTimeout(resolve, 80));
    return readoutNow().minimap.stats;
  },
};
