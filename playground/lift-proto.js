/** PROTOTYPE · 抬升查看手感（wayfinder 21）——页面壳：假场景、控件、事件接线。
 * 单击只选中；双击 / Enter 抬升；Esc / 点背板收起。参数即 05/21 候选配置。 */

import { NODES, buildScene } from './lift-proto-scene.js';
import { createLift } from './lift-proto-anim.js';

const VARIANTS = {
  A: {
    name: '整卡等比',
    desc: '整张卡从节点中心等比长出，再飞到屏幕中心；不变形，最像「把这块捞起来」。',
  },
  B: {
    name: '真 FLIP',
    desc: '节点矩形逐边映射到卡片矩形；空间最准，但宽高比不同会在半程拉扁标题/内容。',
  },
  C: {
    name: '内容 FLIP',
    desc: '内容区从节点矩形精确映射，标题条淡入；空间最准，但两段子动画。',
  },
  D: {
    name: '中心弹入',
    desc: '卡片在屏幕中心 0.94 → 1 淡入；最简单，但和节点位置脱钩。',
  },
};

const els = {
  stage: document.querySelector('#stage'),
  world: document.querySelector('#world'),
  nodes: document.querySelector('#nodes'),
  edges: document.querySelector('#edges'),
  backdrop: document.querySelector('#backdrop'),
  card: document.querySelector('#card'),
  progress: document.querySelector('#progress'),
  readout: document.querySelector('#readout'),
  variants: document.querySelector('#variants'),
  variantName: document.querySelector('#variant-name'),
  variantDesc: document.querySelector('#variant-desc'),
  replay: document.querySelector('#replay'),
  close: document.querySelector('#close'),
  loop: document.querySelector('#loop'),
  zoomLabel: document.querySelector('#zoom-label'),
};

const state = {
  variant: 'B',
  duration: 640,
  easing: 'spring',
  exit: 160,
  maxW: 560,
  maxH: 420,
  depth: 'dim',
  speed: 1,
  zoom: 1,
  loop: false,
  selected: undefined,
  last: undefined,
};

buildScene(els.nodes, els.edges);
const byId = new Map(NODES.map((node) => [node.id, node]));
const lift = createLift(els);
let loopTimer = 0;

function options() {
  return {
    variant: state.variant,
    duration: state.duration,
    easing: state.easing,
    exit: state.exit,
    maxW: state.maxW,
    maxH: state.maxH,
    depth: state.depth,
    speed: state.speed,
    onStats: updateReadout,
  };
}

function startText(variant, desc) {
  const s = desc.stats;
  if (variant === 'B')
    return `x ${s.sx.toFixed(2)} / y ${s.sy.toFixed(2)} · 位移 ${Math.round(s.travel)}px`;
  if (variant === 'C')
    return `x ${s.sx.toFixed(2)} / y ${s.sy.toFixed(2)} · 位移 ${Math.round(s.travel)}px`;
  if (variant === 'D') return `缩放 ${s.scale.toFixed(2)} · 位移 0`;
  return `缩放 ${s.scale.toFixed(2)} · 位移 ${Math.round(s.travel)}px`;
}

function updateReadout({ variant, geom, desc, opts }) {
  const rows = [
    ['变体', `${variant} · ${VARIANTS[variant].name}`],
    ['卡片', `${geom.width} × ${geom.height}`],
    ['内容区', `${geom.contentW} × ${geom.contentH}`],
    ['起点', startText(variant, desc)],
    ['时长', `${opts.duration} ms · ${opts.easing}`],
    ['速度', `${opts.speed}×`],
  ];
  els.readout.innerHTML = rows.map(([key, value]) => `<span>${key}</span><b>${value}</b>`).join('');
}

function select(node) {
  state.selected = node;
  for (const candidate of NODES) {
    candidate.el.classList.toggle('selected', candidate === node);
  }
}

function liftNode(node, force = false) {
  if (!force && lift.isOpen() && state.last === node) return;
  select(node);
  state.last = node;
  void lift.open(node, options());
}

function setVariant(variant) {
  state.variant = variant;
  for (const button of els.variants.querySelectorAll('button[data-variant]')) {
    button.classList.toggle('on', button.dataset.variant === variant);
  }
  els.variantName.textContent = `${variant} · ${VARIANTS[variant].name}`;
  els.variantDesc.textContent = VARIANTS[variant].desc;
  window.history.replaceState(null, '', `?variant=${variant}`);
  if (state.last !== undefined && lift.isOpen()) liftNode(state.last, true);
}

function readVariant() {
  const raw = new URLSearchParams(window.location.search).get('variant') ?? 'B';
  const key = raw.toUpperCase();
  return key in VARIANTS ? key : 'B';
}

function cycleVariant(step) {
  const keys = Object.keys(VARIANTS);
  const index = keys.indexOf(state.variant);
  setVariant(keys[(index + step + keys.length) % keys.length]);
}

function scheduleLoop(delay) {
  clearTimeout(loopTimer);
  if (!state.loop) return;
  loopTimer = window.setTimeout(() => {
    if (!state.loop) return;
    liftNode(state.last ?? NODES[0], true);
    scheduleLoop(state.duration / state.speed + 1600);
  }, delay);
}

function closeLift(instant = false) {
  lift.close(options(), instant);
}

function bindRange(id, key, format) {
  const input = document.querySelector(`#${id}`);
  const out = document.querySelector(`#${id}-val`);
  input.addEventListener('input', () => {
    state[key] = Number(input.value);
    out.textContent = format(state[key]);
  });
  out.textContent = format(state[key]);
}

function bindControls() {
  bindRange('duration', 'duration', (value) => `${value} ms`);
  bindRange('exit', 'exit', (value) => `${value} ms`);
  bindRange('zoom', 'zoom', (value) => `${value.toFixed(2)}×`);
  document.querySelector('#easing').addEventListener('change', (event) => {
    state.easing = event.target.value;
  });
  document.querySelector('#maxsize').addEventListener('change', (event) => {
    const [width, height] = event.target.value.split(',').map(Number);
    state.maxW = width;
    state.maxH = height;
  });
  document.querySelector('#depth').addEventListener('change', (event) => {
    state.depth = event.target.value;
    els.stage.dataset.depth = state.depth;
  });
  document.querySelector('#speed').addEventListener('click', (event) => {
    const button = event.target.closest('button[data-speed]');
    if (button === null) return;
    state.speed = Number(button.dataset.speed);
    for (const sibling of button.parentElement.children) {
      sibling.classList.toggle('on', sibling === button);
    }
  });
}

function onZoom(value) {
  state.zoom = value;
  els.world.style.transform = `scale(${value})`;
  els.zoomLabel.textContent = `画布 ${value.toFixed(2)}×`;
  if (lift.isOpen()) closeLift(true);
}

function bindNodeEvents() {
  els.nodes.addEventListener('click', (event) => {
    const el = event.target.closest('.node');
    if (el === null) return;
    const node = byId.get(el.dataset.id);
    if (node !== undefined) select(node);
  });
  els.nodes.addEventListener('dblclick', (event) => {
    const el = event.target.closest('.node');
    if (el === null) return;
    const node = byId.get(el.dataset.id);
    if (node !== undefined) liftNode(node);
  });
}

function bindChromeEvents() {
  els.backdrop.addEventListener('click', () => closeLift());
  els.variants.addEventListener('click', (event) => {
    const button = event.target.closest('button[data-variant]');
    if (button !== null) setVariant(button.dataset.variant);
  });
  document.querySelector('#vprev').addEventListener('click', () => cycleVariant(-1));
  document.querySelector('#vnext').addEventListener('click', () => cycleVariant(1));
  els.replay.addEventListener('click', () => liftNode(state.last ?? NODES[0], true));
  els.close.addEventListener('click', () => closeLift());
  els.loop.addEventListener('change', () => {
    state.loop = els.loop.checked;
    if (state.loop) scheduleLoop(0);
    else clearTimeout(loopTimer);
  });
}

function bindKeyEvents() {
  window.addEventListener('keydown', (event) => {
    const target = event.target;
    const typing =
      target instanceof HTMLElement &&
      (target.matches('input, select, textarea') || target.isContentEditable);
    if (event.key === 'Escape') {
      closeLift();
      return;
    }
    if (typing) return;
    if (event.key === 'Enter' && state.selected !== undefined) {
      event.preventDefault();
      liftNode(state.selected);
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      cycleVariant(1);
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      cycleVariant(-1);
    }
  });
}

bindControls();
bindNodeEvents();
bindChromeEvents();
bindKeyEvents();
document
  .querySelector('#zoom')
  .addEventListener('input', (event) => onZoom(Number(event.target.value)));
setVariant(readVariant());
onZoom(1);
select(NODES[0]);
els.readout.innerHTML = '<span>提示</span><b>双击任意块开始</b>';
window.setTimeout(() => liftNode(NODES[0], true), 700);
