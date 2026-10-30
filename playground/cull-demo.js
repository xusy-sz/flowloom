/** 视口剔除压力页（票 15，09 §7.8）：5600 节点（40×140 网格）+ ~7300 边——剔除开关、
 * 保留圈滑杆（屏幕 px）、缩放钮与四个读数（节点总数/挂载数/挂载边数/帧耗时）。
 * 载体重组件 cull-demo-app.svelte 把 $state 袋翻译成 CanvasView 的 cull prop（真实
 * 公共面两档：false / {overscanPx}）；控件是宿主 DOM（demo 非库面）。import 形态走
 * 包说明符（消费者演练同款——vite alias 到 src）。 */
import { mount } from 'svelte';
import 'flowloom/tokens.css';
import { createNodeRegistry, zoomAt } from 'flowloom/kernel';
import { createCanvasController } from 'flowloom/svelte';
import CullDemoApp from './cull-demo-app.svelte';
import { createCullState } from './cull-demo-state.svelte.js';
import { applyStoredTheme } from './theme.js';

applyStoredTheme(); // 票 24 枢纽联动：boot 应用已存主题选择

const COLS = 40;
const ROWS = 140;
const STEP_X = 220;
const STEP_Y = 130;

/** 网格压力图（确定性生成）：行内右手边一条 + 每 3 个节点一条纵向边（~7300 条）。 */
function buildGraph() {
  const nodes = [];
  const edges = [];
  for (let i = 0; i < COLS * ROWS; i++) {
    const col = i % COLS;
    const row = Math.floor(i / COLS);
    nodes.push({ id: `n${i}`, typeId: 'stage', x: col * STEP_X, y: row * STEP_Y, data: {} });
    if (col < COLS - 1) edges.push(edge(`e${i}r`, i, i + 1));
    if (row < ROWS - 1 && i % 3 === 0) edges.push(edge(`e${i}d`, i, i + COLS));
  }
  return { nodes, edges, groups: [], subgraphs: [] };
}

function edge(id, from, to) {
  return {
    id,
    from: { nodeId: `n${from}`, portId: 'out' },
    to: { nodeId: `n${to}`, portId: 'in' },
  };
}

function registry() {
  return createNodeRegistry([
    {
      typeId: 'stage',
      label: '阶段',
      inputs: [{ portId: 'in', label: '入' }],
      outputs: [{ portId: 'out', label: '出' }],
    },
  ]);
}

const app = document.getElementById('app');
const state = createCullState({ cull: true, overscan: 200 });
const controller = createCanvasController({
  registry: registry(),
  initialGraph: buildGraph(),
  initialViewport: { scale: 1, offsetX: -40, offsetY: -40 },
});
mount(CullDemoApp, { target: app, props: { controller, state } });

const frameTimes = [];
let lastFrame = performance.now();
function recordFrame(now) {
  frameTimes.push(now - lastFrame);
  lastFrame = now;
  if (frameTimes.length > 40) frameTimes.shift();
  requestAnimationFrame(recordFrame);
}
requestAnimationFrame(recordFrame);

buildControls();
const stats = element('div', 'fl-demo-stats');
app.appendChild(stats);
setInterval(() => renderStats(stats), 250);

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

function buildControls() {
  const bar = element('div', 'fl-demo-bar');
  const toggle = button('', () => {
    state.cull = !state.cull;
    paintToggle(toggle);
  });
  paintToggle(toggle);
  const slider = document.createElement('input');
  slider.type = 'range';
  slider.min = '0';
  slider.max = '2000';
  slider.step = '50';
  slider.value = String(state.overscan);
  const label = element('span', '', `保留圈 ${state.overscan}px`);
  slider.addEventListener('input', () => {
    state.overscan = Number(slider.value);
    label.textContent = `保留圈 ${state.overscan}px`;
  });
  bar.append(
    hubLink(),
    toggle,
    button('−', () => zoomBy(0.8)),
    button('＋', () => zoomBy(1.25)),
    slider,
    label,
  );
  app.appendChild(bar);
}

function paintToggle(toggle) {
  toggle.textContent = `剔除：${state.cull ? '开' : '关'}`;
  toggle.dataset.on = state.cull ? 'true' : 'false';
}

function zoomBy(factor) {
  const size = controller.viewSize.get() ?? { width: app.clientWidth, height: app.clientHeight };
  const anchor = { x: size.width / 2, y: size.height / 2 };
  controller.setViewport(zoomAt(controller.getViewport(), anchor, factor));
}

function hubLink() {
  const link = element('a', 'fl-hub-link', '⌂ 枢纽');
  link.href = './hub.html';
  return link;
}

/** 四读数：节点 挂载/总数、边 挂载/总数、帧耗时（近 40 帧均值）。 */
function renderStats(stats) {
  const canvas = app.querySelector('.fl-canvas');
  const svg = app.querySelector('.fl-edges');
  const graph = controller.getState();
  const mountedNodes = canvas?.getAttribute('data-fl-mounted-node-count') ?? '—';
  const mountedEdges = svg?.getAttribute('data-fl-mounted-edge-count') ?? '—';
  const frame = frameTimes.length
    ? frameTimes.reduce((sum, ms) => sum + ms, 0) / frameTimes.length
    : 0;
  stats.textContent =
    `节点 ${mountedNodes} / ${graph.nodes.length} · ` +
    `边 ${mountedEdges} / ${graph.edges.length} · ` +
    `帧 ${frame.toFixed(1)} ms`;
}
