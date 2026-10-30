/** PROTOTYPE（wayfinder 06，保留为调参台种子）：动画手感原型的时间线控制器。
 * 一条 rAF 时钟驱动三层：边生长 / 节点淡入 / 镜头跟随；参数改动即时生效。
 * 关闭档（历史瞬现）走 showHistory：无时间线、无动画、零等待。 */
import {
  buildScene,
  columnEdges,
  columnSize,
  CX,
  CY,
  NODE_H,
  NODE_W,
  PITCH_X,
} from './observation-proto-scene.js';
import { buildTimeline, clamp01, EASE, lerpViewport } from './observation-proto-timeline.js';
import { createRenderer } from './observation-proto-render.js';

export const DEFAULTS = {
  edgeDur: 600,
  reveal: 'endpoint',
  edgeEase: 'outCubic',
  nodeDur: 340,
  nodeStyle: 'opacity',
  nodeOffset: 14,
  nodeEase: 'linear',
  overlap: 0.35,
  stagger: 0,
  camMode: 'zoom',
  camScale: 0.86,
  camAnchor: 0.5,
  camDur: 1000,
  camEase: 'outCubic',
  camDelay: 'parallel',
};

const DELAY_LABEL = { parallel: '与边同步', afterEdges: '边后', afterNodes: '节点后' };

function targetScale(ctx) {
  return ctx.state.params.camMode === 'zoom' ? ctx.state.params.camScale : 1;
}

function camCenter(ctx, col, scale) {
  const worldX = CX + col * PITCH_X + NODE_W / 2;
  return {
    x: ctx.state.size.w / 2 - worldX * scale,
    y: ctx.state.size.h / 2 - CY * scale,
    scale,
  };
}

/** 入场列的落点：anchor 是列中心在屏幕宽度上的占比（0.5=居中，越大越靠右）。 */
function camAnchorCenter(ctx, col, scale) {
  const worldX = CX + col * PITCH_X + NODE_W / 2;
  return {
    x: ctx.state.size.w * ctx.state.params.camAnchor - worldX * scale,
    y: ctx.state.size.h / 2 - CY * scale,
    scale,
  };
}

function camNode(ctx, node, scale) {
  return {
    x: ctx.state.size.w / 2 - (node.x + NODE_W / 2) * scale,
    y: ctx.state.size.h / 2 - (node.y + NODE_H / 2) * scale,
    scale,
  };
}

function updateHud(ctx) {
  const p = ctx.state.params;
  const reveal = p.reveal === 'dash' ? 'dash' : '端点';
  const style = p.nodeStyle === 'offset' ? `+${p.nodeOffset}px` : 'opacity';
  const cam = p.camMode === 'zoom' ? `pan+zoom ${p.camScale}` : 'pan';
  ctx.hudSum.textContent =
    `边 ${p.edgeDur}ms · ${reveal} ｜ 节点 ${p.nodeDur}ms · ${style} · ` +
    `重叠 ${Math.round(p.overlap * 100)}% · 错峰 ${p.stagger}ms ｜ ` +
    `镜头 ${cam} · 落点 ${Math.round(p.camAnchor * 100)}% · ${p.camDur}ms · ` +
    `${p.camEase} · ${DELAY_LABEL[p.camDelay]}`;
}

function writeLive(ctx) {
  const s = ctx.state;
  const t = Math.round(s.t);
  ctx.els.clock.textContent = `${String(t).padStart(4, '0')} ms`;
  if (document.activeElement !== ctx.els.scrub) {
    const total = s.timeline ? s.timeline.total : 1;
    ctx.els.scrub.max = String(Math.max(1, Math.round(total)));
    ctx.els.scrub.value = String(Math.min(t, Math.round(total)));
  }
  if (s.enter === null) {
    ctx.hudLive.textContent = `历史瞬现 · 可见列 1–${s.full} · 0ms`;
    return;
  }
  if (!s.timeline) {
    ctx.hudLive.textContent = '—';
    return;
  }
  const tl = s.timeline;
  const pe = clamp01((s.t - tl.edgeStart) / s.params.edgeDur);
  const pn = clamp01((s.t - tl.nodeStart) / Math.max(1, tl.nodeEnd - tl.nodeStart));
  const pc = clamp01((s.t - tl.camStart) / Math.max(1, s.params.camDur));
  ctx.hudLive.textContent =
    `边 ${Math.round(pe * 100)}% · 节点 ${Math.round(pn * 100)}% · ` +
    `镜头 ${Math.round(pc * 100)}%`;
}

function getSnapshot(ctx) {
  const s = ctx.state;
  return {
    params: { ...s.params },
    timeline: s.timeline ? { ...s.timeline } : null,
    t: s.t,
    total: s.timeline ? s.timeline.total : 0,
    playing: s.playing,
    full: s.full,
    enter: s.enter,
    cam: { ...s.cam },
    cols: ctx.scene.cols,
    counts: {
      nodes: s.enter === null ? 0 : columnSize(ctx.scene, s.enter),
      edges: s.enter === null ? 0 : columnEdges(ctx.scene, s.enter),
    },
  };
}

function notify(ctx) {
  ctx.renderer.render(ctx.state);
  updateHud(ctx);
  writeLive(ctx);
  const snap = getSnapshot(ctx);
  ctx.subs.forEach((fn) => fn(snap));
}

function measure(ctx) {
  const s = ctx.state;
  const rect = ctx.els.stage.getBoundingClientRect();
  const prev = s.size;
  s.size = { w: rect.width, h: rect.height };
  if (prev.w === 1) {
    s.cam = camCenter(ctx, 1, 1);
    return;
  }
  s.cam.x += (s.size.w - prev.w) / 2;
  s.cam.y += (s.size.h - prev.h) / 2;
  if (s.camAnim) s.camAnim = null;
  s.camFrom = camCenter(ctx, s.fromCol, 1);
  s.camTo = camAnchorCenter(ctx, s.enter === null ? s.toCol : s.enter, targetScale(ctx));
}

function updateCamera(ctx, now) {
  const s = ctx.state;
  if (s.camAnim) {
    const t = clamp01((now - s.camAnim.start) / s.camAnim.dur);
    const e = s.camAnim.ease === 'spring' ? EASE.spring(t) : EASE.outCubic(t);
    s.cam = lerpViewport(s.camAnim.from, s.camAnim.to, t >= 1 ? 1 : e);
    if (t >= 1) s.camAnim = null;
    return;
  }
  if (s.override || !s.timeline || !s.camFrom || !s.camTo) return;
  const raw = clamp01((s.t - s.timeline.camStart) / s.params.camDur);
  const e = EASE[s.params.camEase](raw);
  s.cam = lerpViewport(s.camFrom, s.camTo, raw >= 1 ? 1 : e);
}

function frame(ctx, now) {
  const s = ctx.state;
  const dt = Math.min(50, now - ctx.lastFrame);
  ctx.lastFrame = now;
  if (s.playing && s.timeline) {
    s.t = Math.min(s.t + dt, s.timeline.total);
    if (s.t >= s.timeline.total) {
      s.playing = false;
      notify(ctx);
      return requestAnimationFrame((t) => frame(ctx, t));
    }
  }
  updateCamera(ctx, now);
  ctx.renderer.render(s);
  writeLive(ctx);
  return requestAnimationFrame((t) => frame(ctx, t));
}

function replay(ctx, { enter = 3, fromCol = 1 } = {}) {
  const s = ctx.state;
  const col = Math.max(1, Math.min(enter, ctx.scene.cols - 1));
  s.full = col;
  s.enter = col;
  s.t = 0;
  s.playing = true;
  s.override = false;
  s.camAnim = null;
  s.timeline = buildTimeline(s.params, columnSize(ctx.scene, col));
  s.fromCol = Math.max(0, Math.min(fromCol, col));
  s.toCol = col;
  s.camFrom = camCenter(ctx, s.fromCol, 1);
  s.camTo = camAnchorCenter(ctx, col, targetScale(ctx));
  s.cam = { ...s.camFrom };
  notify(ctx);
}

function fitAll(ctx) {
  const s = ctx.state;
  const spanX = (s.full - 1) * PITCH_X + NODE_W;
  // 图的垂直包围约 560（4 行节点的世界高 + 上下留白），只作 fit 的非约束上界。
  const scale = Math.min(1, (s.size.w - 80) / spanX, (s.size.h - 80) / 560);
  return {
    x: s.size.w / 2 - (CX + spanX / 2) * scale,
    y: s.size.h / 2 - CY * scale,
    scale,
  };
}

function showHistory(ctx, n, focusCol = n - 1, fit = false) {
  const s = ctx.state;
  s.full = Math.max(1, Math.min(n, ctx.scene.cols));
  s.enter = null;
  s.t = 0;
  s.playing = false;
  s.timeline = null;
  s.override = true;
  s.camAnim = null;
  s.camFrom = null;
  s.camTo = null;
  s.cam = fit ? fitAll(ctx) : camCenter(ctx, Math.max(0, Math.min(focusCol, s.full - 1)), 1);
  notify(ctx);
}

function nextEvent(ctx) {
  const s = ctx.state;
  if (s.full >= ctx.scene.cols) return false;
  replay(ctx, { enter: s.full, fromCol: Math.max(0, s.full - 1) });
  return true;
}

function setParams(ctx, patch) {
  const s = ctx.state;
  Object.assign(s.params, patch);
  if (s.enter !== null) {
    s.timeline = buildTimeline(s.params, columnSize(ctx.scene, s.enter));
    if (!s.override) s.camTo = camAnchorCenter(ctx, s.enter, targetScale(ctx));
    s.t = Math.min(s.t, s.timeline.total);
  }
  notify(ctx);
}

function pause(ctx) {
  ctx.state.playing = false;
  notify(ctx);
}

function resume(ctx) {
  const s = ctx.state;
  if (!s.timeline) return;
  if (s.t >= s.timeline.total) s.t = 0;
  s.playing = true;
  notify(ctx);
}

function scrub(ctx, value) {
  const s = ctx.state;
  if (!s.timeline) return;
  s.t = Math.max(0, Math.min(Number(value) || 0, s.timeline.total));
  s.playing = false;
  s.override = false;
  s.camAnim = null;
  notify(ctx);
}

function flightTo(ctx, to, dur = ctx.state.params.camDur) {
  ctx.state.camAnim = {
    from: { ...ctx.state.cam },
    to,
    start: performance.now(),
    dur,
    ease: ctx.state.params.camEase,
  };
  ctx.state.override = true;
  notify(ctx);
}

function focus(ctx, id) {
  const node = ctx.scene.byId.get(id);
  if (!node) return;
  flightTo(ctx, camNode(ctx, node, 1.7), 460);
}

function flyBy(ctx, delta) {
  const s = ctx.state;
  const worldX = (s.size.w / 2 - s.cam.x) / s.cam.scale;
  const col = Math.round((worldX - (CX + NODE_W / 2)) / PITCH_X);
  const target = Math.max(0, Math.min(ctx.scene.cols - 1, col + delta));
  flightTo(ctx, camCenter(ctx, target, s.cam.scale));
}

function flyLatest(ctx) {
  const s = ctx.state;
  const latest = s.enter === null ? s.full - 1 : s.enter;
  flightTo(ctx, camCenter(ctx, latest, 1));
}

function stageApi(ctx) {
  return {
    setParams: (patch) => setParams(ctx, patch),
    replay: (opts) => replay(ctx, opts),
    showHistory: (n, focusCol, fit) => showHistory(ctx, n, focusCol, fit),
    nextEvent: () => nextEvent(ctx),
    pause: () => pause(ctx),
    resume: () => resume(ctx),
    scrub: (value) => scrub(ctx, value),
    focus: (id) => focus(ctx, id),
    flyBy: (delta) => flyBy(ctx, delta),
    flyLatest: () => flyLatest(ctx),
    getSnapshot: () => getSnapshot(ctx),
    subscribe: (fn) => {
      ctx.subs.add(fn);
      fn(getSnapshot(ctx));
      return () => ctx.subs.delete(fn);
    },
  };
}

export function createStage(els) {
  const ctx = {
    els,
    scene: buildScene(),
    subs: new Set(),
    lastFrame: performance.now(),
    hudSum: null,
    hudLive: null,
    renderer: null,
    state: {
      params: { ...DEFAULTS },
      full: 3,
      enter: 3,
      t: 0,
      playing: false,
      timeline: null,
      cam: { x: 0, y: 0, scale: 1 },
      camFrom: null,
      camTo: null,
      fromCol: 1,
      toCol: 3,
      camAnim: null,
      override: true,
      size: { w: 1, h: 1 },
    },
  };
  els.hud.innerHTML = '<div class="hud-sum"></div><div class="hud-live"></div>';
  ctx.hudSum = els.hud.querySelector('.hud-sum');
  ctx.hudLive = els.hud.querySelector('.hud-live');
  ctx.renderer = createRenderer(els, ctx.scene, (id) => focus(ctx, id));
  els.scrub.addEventListener('input', (ev) => scrub(ctx, ev.target.value));
  new ResizeObserver(() => measure(ctx)).observe(els.stage);
  measure(ctx);
  showHistory(ctx, 3, 1);
  requestAnimationFrame((now) => frame(ctx, now));
  return stageApi(ctx);
}
