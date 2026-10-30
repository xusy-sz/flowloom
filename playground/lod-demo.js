/** 缩放档低配压力页（票 20，19 §8D）：5000 节点（50×100 网格）+ ~8400 边，内容型
 * （content 档+演示内容组件）与控件型（5 widget 行）两套预设；剔除开/关、缩放档
 * 开/关、低配/中间阈值滑杆、缩放控制；读数含逐档节点数、内容组件、边配件计数、
 * DOM 元素数、平移帧 p95、换档耗时、全量→低配 DOM 降幅门槛与往返回基线。
 * 载体重组件 lod-demo-app.svelte 把 $state 袋翻译成 CanvasView 的 cull/lod prop
 * （真实公共面）；控件是宿主 DOM（demo 非库面）。 */
import { mount, tick, unmount } from 'svelte';
import 'flowloom/tokens.css';
import { createNodeRegistry } from 'flowloom/kernel';
import { createCanvasController } from 'flowloom/svelte';
import LodDemoApp from './lod-demo-app.svelte';
import { createLodState } from './lod-demo-state.svelte.js';
import { applyStoredTheme } from './theme.js';

applyStoredTheme(); // 票 24 枢纽联动：boot 应用已存主题选择

const COLS = 50;
const ROWS = 100;
const STEP_X = 220;
const STEP_Y = 130;
/** 硬门槛（19 §8D）：低配 DOM 元素数相对全量的最小降幅。 */
const REDUCTION_GATE = { content: 70, widget: 90 };

const app = document.getElementById('app');
const state = createLodState({
  cull: true,
  lod: true,
  low: 0.3,
  mid: 0.6,
  midOn: true,
  preset: 'widget',
  zoom: 0.25,
  baselineDom: 0,
  lowDom: 0,
  lowContent: 0,
  tierSwitchMs: 0,
  roundTrip: '—',
});
let controller;
let canvasApp;

function registry() {
  return createNodeRegistry([
    {
      typeId: 'stage',
      label: '画面',
      chrome: 'content',
      defaultSize: { width: 320, height: 220 },
      color: '#0ea5e9',
      inputs: [{ portId: 'in', label: '入' }],
      outputs: [{ portId: 'out', label: '出' }],
    },
    {
      typeId: 'task',
      label: '任务',
      color: '#2563eb',
      inputs: [{ portId: 'in', label: '入' }],
      outputs: [{ portId: 'out', label: '出' }],
      widgets: [
        { name: 'tune', kind: 'number', label: '调' },
        { name: 'caption', kind: 'text', label: '说明' },
        { name: 'enabled', kind: 'boolean', label: '启用' },
        { name: 'mode', kind: 'enum', label: '模式', options: ['a', 'b'] },
        { name: 'notes', kind: 'textarea', label: '备注' },
      ],
    },
  ]);
}

function nodeData(typeId, i) {
  return typeId === 'stage'
    ? { caption: `帧 ${i}` }
    : { tune: i, caption: 'x', enabled: true, mode: 'a', notes: 'n' };
}

const EDGE = (id, from, to, extra = {}) => ({
  id,
  from: { nodeId: from, portId: 'out' },
  to: { nodeId: to, portId: 'in' },
  ...extra,
});

/** 网格图：行内右手边 + 隔行纵向边 + 每 5 个一条斜向边；每 100 条边带一个中继点。 */
function buildGraph(preset) {
  const typeId = preset === 'content' ? 'stage' : 'task';
  const nodes = [];
  const edges = [];
  for (let i = 0; i < COLS * ROWS; i++) {
    const col = i % COLS;
    const row = Math.floor(i / COLS);
    nodes.push({
      id: `n${i}`,
      typeId,
      x: col * STEP_X,
      y: row * STEP_Y,
      data: nodeData(typeId, i),
    });
    if (col < COLS - 1) edges.push(EDGE(`e${i}r`, `n${i}`, `n${i + 1}`));
    if (row < ROWS - 1 && i % 2 === 0) edges.push(EDGE(`e${i}d`, `n${i}`, `n${i + COLS}`));
    if (col < COLS - 2) edges.push(EDGE(`e${i}x`, `n${i}`, `n${i + 2}`));
  }
  edges.forEach((edge, i) => {
    if (i % 100 === 0) edge.reroutes = [{ x: (i % COLS) * STEP_X + 80, y: -30 }];
  });
  return { nodes, edges, groups: [], subgraphs: [] };
}

function mountApp() {
  controller = createCanvasController({
    registry: registry(),
    initialGraph: buildGraph(state.preset),
    initialViewport: { scale: state.zoom, offsetX: 0, offsetY: 0 },
  });
  lastViewport = undefined;
  canvasApp = mount(LodDemoApp, { target: app, props: { controller, state } });
}

async function rebuild() {
  unmount(canvasApp);
  mountApp();
  state.baselineDom = 0;
  state.lowDom = 0;
  await tick();
  scheduleSample();
}

function element(tag, className, text) {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function button(label, onClick) {
  const node = element('button', '', label);
  node.type = 'button';
  node.addEventListener('click', onClick);
  return node;
}

function slider(min, max, step, value) {
  const input = document.createElement('input');
  input.type = 'range';
  input.min = String(min);
  input.max = String(max);
  input.step = String(step);
  input.value = String(value);
  return input;
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

/** 换档计时（19 §8D 软门槛读数）：改 $state → 冲刷 → 记耗时。 */
async function timedSwitch(mutate) {
  const start = performance.now();
  mutate();
  await tick();
  state.tierSwitchMs = performance.now() - start;
}

function setScale(next) {
  const vp = controller.getViewport();
  const size = controller.viewSize.get() ?? { width: app.clientWidth, height: app.clientHeight };
  const scale = clamp(next, 0.05, 1.5);
  const cx = vp.offsetX + size.width / 2 / vp.scale;
  const cy = vp.offsetY + size.height / 2 / vp.scale;
  controller.setViewport({
    scale,
    offsetX: cx - size.width / 2 / scale,
    offsetY: cy - size.height / 2 / scale,
  });
}

function count(selector) {
  return app.querySelectorAll(selector).length;
}

function countElements() {
  return app.querySelectorAll('.fl-canvas *').length;
}

function bridgeCount() {
  let bridges = 0;
  for (const path of app.querySelectorAll('[data-fl-edge]')) {
    if (/\bA\b/.test(path.getAttribute('d') ?? '')) bridges += 1;
  }
  return bridges;
}

function mountedNodes() {
  return Number(app.querySelector('.fl-canvas')?.getAttribute('data-fl-mounted-node-count') ?? 0);
}

/** 全量→低配 DOM 采样（同一视口、同一剔除开关；锁低配档=threshold×0.8）。 */
async function sampleBaseline() {
  const saved = controller.getViewport();
  const savedLod = state.lod;
  const lowScale = Math.max(0.05, state.low * 0.8);
  controller.setViewport({ ...saved, scale: lowScale });
  state.lod = false;
  await tick();
  state.baselineDom = countElements();
  state.lod = true;
  await tick();
  state.lowDom = countElements();
  state.lowContent = count('[data-demo-content]');
  controller.setViewport(saved);
  state.lod = savedLod;
  await tick();
}

function scheduleSample() {
  setTimeout(() => void sampleBaseline(), 300);
}

/** 0.2-ish ↔ 0.8-ish 往返十次：挂载数/DOM 元素/内容组件读数回基线（19 §8D）。 */
async function runRoundTrip() {
  const vp = controller.getViewport();
  const lo = Math.max(0.05, state.low * 0.8);
  const hi = Math.max(lo * 1.5, (state.midOn ? state.mid : state.low) * 1.2);
  const before = [mountedNodes(), countElements(), count('[data-demo-content]')];
  for (let i = 0; i < 10; i++) {
    controller.setViewport({ ...vp, scale: hi });
    await tick();
    controller.setViewport({ ...vp, scale: lo });
    await tick();
  }
  controller.setViewport(vp);
  await tick();
  const after = [mountedNodes(), countElements(), count('[data-demo-content]')];
  state.roundTrip = before.every((value, i) => value === after[i])
    ? '回基线'
    : `漂移 ${before} → ${after}`;
}

/** 平移帧 p95（视口变化帧的帧间隔；只记录绝对值，不写死门槛）。 */
const panFrames = [];
let lastFrame = performance.now();
let lastViewport;
function recordFrame(now) {
  const dt = now - lastFrame;
  lastFrame = now;
  const vp = controller?.getViewport();
  if (vp !== undefined && lastViewport !== undefined) {
    const moved = vp.offsetX !== lastViewport.offsetX || vp.offsetY !== lastViewport.offsetY;
    if (moved || vp.scale !== lastViewport.scale) {
      panFrames.push(dt);
      if (panFrames.length > 120) panFrames.shift();
    }
  }
  lastViewport = vp;
  requestAnimationFrame(recordFrame);
}

function p95(samples) {
  if (samples.length === 0) return 0;
  const sorted = [...samples].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))];
}

function buildControls() {
  const bar = element('div', 'fl-demo-bar');
  bar.append(
    hubLink(),
    presetControl(),
    toggleControl('剔除', 'cull'),
    toggleControl('缩放档', 'lod'),
    ...thresholdControls(),
    ...zoomControls(),
    button('基准采样', () => void sampleBaseline()),
    button('往返 10 次', () => void runRoundTrip()),
  );
  app.appendChild(bar);
}

function presetControl() {
  const preset = document.createElement('select');
  for (const [value, label] of [
    ['widget', '控件型'],
    ['content', '内容型'],
  ]) {
    const option = document.createElement('option');
    option.value = value;
    option.textContent = label;
    preset.appendChild(option);
  }
  preset.value = state.preset;
  preset.addEventListener('change', () => {
    state.preset = preset.value;
    void rebuild();
  });
  return preset;
}

function toggleControl(name, key) {
  const toggle = button('', () => {
    state[key] = !state[key];
    paintToggle(toggle, name, state[key]);
  });
  paintToggle(toggle, name, state[key]);
  return toggle;
}

function thresholdControls() {
  const low = slider(0.05, 1, 0.05, state.low);
  const lowLabel = element('span', '', `低配 ≤ ${state.low.toFixed(2)}`);
  low.addEventListener('input', () => {
    void timedSwitch(() => (state.low = Number(low.value)));
    lowLabel.textContent = `低配 ≤ ${Number(low.value).toFixed(2)}`;
  });
  const mid = slider(0.05, 1.5, 0.05, state.mid);
  const midLabel = element('span', '', `中间 ≤ ${state.mid.toFixed(2)}`);
  mid.addEventListener('input', () => {
    void timedSwitch(() => (state.mid = Number(mid.value)));
    midLabel.textContent = `中间 ≤ ${Number(mid.value).toFixed(2)}`;
  });
  const midOn = document.createElement('input');
  midOn.type = 'checkbox';
  midOn.checked = state.midOn;
  midOn.addEventListener('change', () => {
    void timedSwitch(() => (state.midOn = midOn.checked));
  });
  const wrap = element('label');
  wrap.append(midOn, document.createTextNode('中档'));
  return [low, lowLabel, mid, midLabel, wrap];
}

function zoomControls() {
  const zoom = slider(0.05, 1.5, 0.05, state.zoom);
  const label = element('span', '', `缩放 ${state.zoom.toFixed(2)}×`);
  zoom.addEventListener('input', () => {
    setScale(Number(zoom.value));
    label.textContent = `缩放 ${Number(zoom.value).toFixed(2)}×`;
  });
  const shrink = button('−', () => {
    setScale(controller.getViewport().scale * 0.8);
    zoom.value = String(controller.getViewport().scale);
  });
  const grow = button('＋', () => {
    setScale(controller.getViewport().scale * 1.25);
    zoom.value = String(controller.getViewport().scale);
  });
  return [zoom, label, shrink, grow];
}

function hubLink() {
  const link = element('a', 'fl-hub-link', '⌂ 枢纽');
  link.href = './hub.html';
  return link;
}

function paintToggle(toggle, name, on) {
  toggle.textContent = `${name}：${on ? '开' : '关'}`;
  toggle.dataset.on = on ? 'true' : 'false';
}

/** 读数面（19 §8D）：逐档节点/边配件/DOM/帧 p95/换档耗时/门槛/往返。 */
const stats = element('div', 'fl-demo-stats');
function renderStats() {
  const graph = controller.getState();
  const low = count('.fl-node[data-fl-lod="low"]');
  const mid = count('.fl-node[data-fl-lod="mid"]');
  const full = count('.fl-node[data-fl-lod="full"]');
  const threshold = REDUCTION_GATE[state.preset];
  const reduction = state.baselineDom ? 1 - state.lowDom / state.baselineDom : 0;
  const gate = reduction * 100 >= threshold ? 'PASS' : '—';
  stats.textContent =
    `节点 ${mountedNodes()} / ${graph.nodes.length} · 档 全 ${full} / 中 ${mid} / 低 ${low} · ` +
    `内容组件 ${count('[data-demo-content]')}\n` +
    `边 ${count('[data-fl-edge]')} / ${graph.edges.length} · 箭头 ${count('[data-fl-arrow]')} · ` +
    `端口 ${count('.fl-port')} · 中继 ${count('[data-fl-reroute]')} · 桥 ${bridgeCount()}\n` +
    `DOM 元素 ${countElements()} · 平移帧 p95 ${p95(panFrames).toFixed(1)} ms · ` +
    `换档 ${state.tierSwitchMs.toFixed(1)} ms\n` +
    `基准 全量 ${state.baselineDom} → 低配 ${state.lowDom} · 降幅 ` +
    `${(reduction * 100).toFixed(1)}%（门槛 ≥${threshold}% ${gate}）· ` +
    `低配内容组件 ${state.lowContent}\n` +
    `往返 10 次：${state.roundTrip}`;
}

mountApp();
buildControls();
app.appendChild(stats);
setInterval(renderStats, 500);
requestAnimationFrame(recordFrame);
scheduleSample();
