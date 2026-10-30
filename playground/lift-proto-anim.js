/** PROTOTYPE · 抬升动画（wayfinder 21）——四种起点 → 卡片终态；WAAPI 驱动。
 * 卡片结构 = 壳（中性皮）+ 标题条 + 内容区；内容区挂假「全量画面」。
 * 这里只回答手感问题，不进 dist / 不进单测。 */

import { cardGeometry, screenRect, startDescriptor } from './lift-proto-geometry.js';
import { shotMarkup } from './lift-proto-scene.js';

const SHOT_W = 480;
const SHOT_H = 270;
const EASE = {
  outCubic: 'cubic-bezier(0.215, 0.61, 0.355, 1)',
  inOutCubic: 'cubic-bezier(0.645, 0.045, 0.355, 1)',
  linear: 'linear',
  spring: 'cubic-bezier(0.34, 1.56, 0.64, 1)',
};

function ensureCard(card) {
  if (card.dataset.ready === '1') return;
  card.innerHTML = `
    <div class="card-bg"></div>
    <div class="card-head">
      <i class="card-cat"></i><span class="card-title"></span><span class="card-type"></span>
    </div>
    <div class="card-content"><div class="shot-wrap"></div></div>`;
  card.dataset.ready = '1';
}

function renderCard(els, node, geom) {
  const card = els.card;
  ensureCard(card);
  card.style.left = `${geom.left}px`;
  card.style.top = `${geom.top}px`;
  card.style.width = `${geom.width}px`;
  card.style.height = `${geom.height}px`;
  card.style.setProperty('--cat', node.color);
  card.querySelector('.card-title').textContent = node.title;
  card.querySelector('.card-type').textContent = node.typeLabel;
  const content = card.querySelector('.card-content');
  content.style.height = `${geom.contentH}px`;
  const wrap = card.querySelector('.shot-wrap');
  wrap.innerHTML = shotMarkup();
  const shot = wrap.firstElementChild;
  const scale = Math.max(geom.contentW / SHOT_W, geom.contentH / SHOT_H);
  shot.style.transform = `translate(-50%, -50%) scale(${scale})`;
}

class Lift {
  constructor(els) {
    this.els = els;
    this.current = undefined;
    this.lastNode = undefined;
    this.generation = 0;
    this.raf = 0;
    this.exitAnims = [];
  }

  cancelExit() {
    for (const anim of this.exitAnims) anim.cancel();
    this.exitAnims = [];
  }

  stopProgress() {
    if (this.raf !== 0) cancelAnimationFrame(this.raf);
    this.raf = 0;
  }

  hide() {
    this.stopProgress();
    const els = this.els;
    els.card.hidden = true;
    els.backdrop.hidden = true;
    els.card.style.transform = '';
    els.card.style.opacity = '';
    els.progress.style.width = '0';
    const content = els.card.querySelector('.card-content');
    if (content !== null) content.style.transform = '';
  }

  close(opts, instant = false) {
    if (this.current === undefined) return;
    const gen = ++this.generation;
    const { cardAnims, backdropAnim } = this.current;
    this.current = undefined;
    for (const anim of cardAnims) anim.cancel();
    backdropAnim.cancel();
    this.stopProgress();
    this.cancelExit();
    if (instant || opts.exit <= 0) {
      this.hide();
      return;
    }
    const els = this.els;
    const out = els.card.animate([{ opacity: 1 }, { opacity: 0 }], {
      duration: opts.exit,
      easing: 'ease-out',
      fill: 'both',
    });
    const back = els.backdrop.animate([{ opacity: 1 }, { opacity: 0 }], {
      duration: opts.exit,
      easing: 'ease-out',
      fill: 'both',
    });
    this.exitAnims = [out, back];
    Promise.all([out.finished.catch(() => {}), back.finished.catch(() => {})]).then(() => {
      if (gen !== this.generation) return;
      this.exitAnims = [];
      this.hide();
    });
  }

  runOpen(desc, opts) {
    const els = this.els;
    const easing = EASE[opts.easing] ?? EASE.outCubic;
    const backdropAnim = els.backdrop.animate([{ opacity: 0 }, { opacity: 1 }], {
      duration: opts.duration,
      easing,
      fill: 'both',
    });
    backdropAnim.playbackRate = opts.speed;
    if (desc.mode === 'content') return this.runContent(desc, opts, easing, backdropAnim);
    els.card.style.transformOrigin = desc.origin;
    const main = els.card.animate(
      [
        { transform: desc.transform, opacity: desc.opacity },
        { transform: 'none', opacity: 1 },
      ],
      { duration: opts.duration, easing, fill: 'both' },
    );
    main.playbackRate = opts.speed;
    return { cardAnims: [main], backdropAnim, all: [backdropAnim, main], main };
  }

  runContent(desc, opts, easing, backdropAnim) {
    const els = this.els;
    const content = els.card.querySelector('.card-content');
    const bg = els.card.querySelector('.card-bg');
    const head = els.card.querySelector('.card-head');
    content.style.transformOrigin = desc.origin;
    const main = content.animate(
      [
        { transform: desc.transform, opacity: 1 },
        { transform: 'none', opacity: 1 },
      ],
      { duration: opts.duration, easing, fill: 'both' },
    );
    const bgAnim = bg.animate([{ opacity: 0 }, { opacity: 1 }], {
      duration: opts.duration * 0.4,
      delay: opts.duration * 0.6,
      easing,
      fill: 'both',
    });
    const headAnim = head.animate([{ opacity: 0 }, { opacity: 1 }], {
      duration: opts.duration * 0.4,
      delay: opts.duration * 0.6,
      easing,
      fill: 'both',
    });
    const cardAnims = [main, bgAnim, headAnim];
    for (const anim of cardAnims) anim.playbackRate = opts.speed;
    return { cardAnims, backdropAnim, all: [backdropAnim, ...cardAnims], main };
  }

  startProgress(main, opts, gen) {
    const tick = () => {
      if (gen !== this.generation || this.current === undefined) return;
      const t = main.currentTime ?? 0;
      const pct = Math.min(100, (t / opts.duration) * 100);
      this.els.progress.style.width = `${pct}%`;
      if (pct < 100) this.raf = requestAnimationFrame(tick);
    };
    this.raf = requestAnimationFrame(tick);
  }

  open(node, opts) {
    this.lastNode = node;
    this.cancelExit();
    this.close(opts, true);
    const gen = ++this.generation;
    const els = this.els;
    const stageSize = { width: els.stage.clientWidth, height: els.stage.clientHeight };
    const geom = cardGeometry(node, stageSize, opts);
    const nodeRect = screenRect(node.el, els.stage);
    const env = { stage: stageSize, fromScale: opts.fromScale };
    const desc = startDescriptor(opts.variant, nodeRect, geom, env);
    renderCard(els, node, geom);
    els.card.hidden = false;
    els.backdrop.hidden = false;
    els.stage.dataset.depth = opts.depth;
    const run = this.runOpen(desc, opts);
    this.current = { node, ...run };
    if (opts.onStats !== undefined) opts.onStats({ variant: opts.variant, geom, desc, opts });
    this.startProgress(run.main, opts, gen);
    return Promise.all(run.all.map((anim) => anim.finished.catch(() => {}))).then(() => {
      if (gen !== this.generation) return;
      for (const anim of run.cardAnims) anim.cancel();
      els.progress.style.width = '100%';
    });
  }

  isOpen() {
    return this.current !== undefined;
  }

  getLast() {
    return this.lastNode;
  }
}

export function createLift(els) {
  return new Lift(els);
}
