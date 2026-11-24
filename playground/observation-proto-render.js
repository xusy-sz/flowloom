/** PROTOTYPE（wayfinder 06，保留为调参台种子）：用户正盯着的观察窗假画布——节点卡片、边、镜头变换。
 * 边用 B 法（去 vector-effect + 1/scale 描边）；⑧ 号标定台另测 A 法在 Chrome 下同样成立。 */
import { NODE_H, NODE_W, polyD, WORLD_H, WORLD_W } from './observation-proto-scene.js';
import { clamp01, EASE } from './observation-proto-timeline.js';

const NS = 'http://www.w3.org/2000/svg';

function createNodeEl(node) {
  const el = document.createElement('div');
  el.className = `node k-${node.kind}`;
  el.dataset.id = node.id;
  el.style.left = `${node.x}px`;
  el.style.top = `${node.y}px`;
  el.style.width = `${NODE_W}px`;
  el.style.height = `${NODE_H}px`;
  el.innerHTML =
    `<div class="thumb"><span>${String(node.col).padStart(2, '0')}:` +
    `${String(node.row).padStart(2, '0')}</span><i></i></div>` +
    `<div class="foot"><b>${node.label}</b><span class="chip">${node.kind}</span></div>`;
  return el;
}

function createEdgeEl(edge, svg) {
  const path = document.createElementNS(NS, 'path');
  path.setAttribute('class', 'edge');
  path.setAttribute('d', edge.d);
  path.setAttribute('pathLength', '1');
  path.setAttribute('fill', 'none');
  path.setAttribute('stroke-linecap', 'round');
  const head = document.createElementNS(NS, 'path');
  head.setAttribute('class', 'head');
  head.setAttribute('d', edge.head);
  svg.append(path, head);
  return { path, head, edge };
}

function buildDom(view) {
  view.els.svg.setAttribute('width', String(WORLD_W));
  view.els.svg.setAttribute('height', String(WORLD_H));
  view.scene.nodes.forEach((node) => {
    const el = createNodeEl(node);
    view.els.nodes.append(el);
    view.nodeEls.set(node.id, el);
  });
  view.scene.edges.forEach((edge) => {
    view.edgeEls.set(edge.id, createEdgeEl(edge, view.els.svg));
  });
}

function showNode(el, on) {
  el.style.display = on ? '' : 'none';
  if (!on) return;
  el.style.opacity = '1';
  el.style.transform = '';
}

function offsetFor(view, node, offset) {
  const parent = view.parentOf.get(node.id);
  if (!parent || offset === 0) return { x: 0, y: 0 };
  const dx = parent.x - node.x;
  const dy = parent.y - node.y;
  const len = Math.hypot(dx, dy) || 1;
  return { x: (dx / len) * offset, y: (dy / len) * offset };
}

function renderNode(view, node, s) {
  const el = view.nodeEls.get(node.id);
  if (s.enter === null) return showNode(el, node.col < s.full);
  if (node.col !== s.enter) return showNode(el, node.col < s.enter);
  const start = s.timeline.nodeStart + node.row * s.params.stagger;
  const raw = clamp01((s.t - start) / s.params.nodeDur);
  const e = EASE[s.params.nodeEase](raw);
  const off = offsetFor(view, node, s.params.nodeStyle === 'offset' ? s.params.nodeOffset : 0);
  el.style.display = '';
  el.style.opacity = String(e);
  el.style.transform = `translate(${off.x * (1 - e)}px, ${off.y * (1 - e)}px)`;
}

function showEdge(info, on) {
  info.path.style.display = on ? '' : 'none';
  info.head.style.display = on ? '' : 'none';
  if (!on) return;
  info.path.setAttribute('d', info.edge.d);
  info.path.style.strokeDasharray = 'none';
  info.head.style.opacity = '1';
}

function renderEdge(view, edge, s) {
  const info = view.edgeEls.get(edge.id);
  if (s.enter === null) return showEdge(info, edge.col < s.full);
  if (edge.col !== s.enter) return showEdge(info, edge.col < s.enter);
  const raw = clamp01((s.t - s.timeline.edgeStart) / s.params.edgeDur);
  const p = EASE[s.params.edgeEase](raw);
  info.path.style.display = '';
  info.head.style.display = '';
  if (s.params.reveal === 'endpoint') {
    info.path.setAttribute('d', p >= 1 ? edge.d : polyD(edge.pts, p));
    info.path.style.strokeDasharray = 'none';
  } else {
    info.path.setAttribute('d', edge.d);
    info.path.style.strokeDasharray = '1 1';
    info.path.style.strokeDashoffset = String(1 - p);
  }
  info.head.style.opacity = p > 0.88 ? String(clamp01((p - 0.88) / 0.12)) : '0';
}

function applyCamera(view, cam) {
  view.els.world.style.transform = `translate(${cam.x}px, ${cam.y}px) scale(${cam.scale})`;
  if (Math.abs(cam.scale - view.lastScale) < 0.001) return;
  view.lastScale = cam.scale;
  const width = String(1.6 / cam.scale);
  view.edgeEls.forEach((info) => info.path.style.setProperty('stroke-width', width));
}

function renderScene(view, state) {
  view.scene.nodes.forEach((node) => renderNode(view, node, state));
  view.scene.edges.forEach((edge) => renderEdge(view, edge, state));
  applyCamera(view, state.cam);
}

/** 建 DOM、挂点击、每帧把 state 映射成 opacity/transform/dash。 */
export function createRenderer(els, scene, onNodeClick) {
  const view = {
    els,
    scene,
    nodeEls: new Map(),
    edgeEls: new Map(),
    parentOf: new Map(),
    lastScale: 0,
  };
  scene.edges.forEach((edge) => {
    if (!view.parentOf.has(edge.to)) view.parentOf.set(edge.to, scene.byId.get(edge.from));
  });
  buildDom(view);
  els.nodes.addEventListener('click', (ev) => {
    const el = ev.target.closest('.node');
    if (el) onNodeClick(el.dataset.id);
  });
  return { render: (state) => renderScene(view, state) };
}
