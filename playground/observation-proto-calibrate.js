/** PROTOTYPE（wayfinder 06，保留为调参台种子）：dash 单位标定台。
 * 01 号票 §5.4 的待测面：vector-effect（non-scaling-stroke）与祖先 CSS transform
 * 同时存在时，stroke-dasharray/dashoffset 到底按用户空间还是 host space 换算。
 * 量法不是读 CSS 值，而是按真实绘制做命中测试：沿几何路径采样中心点 → getScreenCTM
 * 投到屏幕 → elementFromPoint 是否命中该 path（祖先 scale、vector-effect、dash 都已被
 * 浏览器算进去）。四法：A ve+pathLength / B pathLength / C ve+实际长度 / D 实际长度。 */
const NS = 'http://www.w3.org/2000/svg';
const W = 420;
const H = 200;
const SCALES = [0.5, 0.75, 1, 1.25, 1.4];
const PROGRESS = [0.05, 0.25, 0.5, 0.75, 1];
const SAMPLES = 120;
const STRATS = [
  { k: 'a', color: '#5b9dff', ve: true, norm: true },
  { k: 'b', color: '#4ade80', ve: false, norm: true },
  { k: 'c', color: '#f6b73c', ve: true, norm: false },
  { k: 'd', color: '#fb7185', ve: false, norm: false },
];

const SHELL = `
  <div class="cal-head">
    <b>dash 单位标定</b>
    <span class="sub">01 §5.4 · 祖先 CSS scale 下的 dash 换算</span>
    <button class="cal-close">关闭</button>
  </div>
  <div class="cal-toolbar">
    <span>预览</span>
    <select class="cal-scale-sel"></select>
    <button class="cal-run">重测全表</button>
    <button class="cal-anim">画一次</button>
    <span class="cal-progress"></span>
  </div>
  <div class="cal-grid">
    <div>
      <div class="cal-frame">
        <div class="cal-scale"><svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"></svg></div>
      </div>
      <div class="cal-note">
        A 蓝 = vector-effect + pathLength ｜ B 绿 = pathLength ｜
        C 橙 = vector-effect + 实际长度 ｜ D 红 = 实际长度（对照）
      </div>
      <div class="cal-verdict">尚未测量</div>
      <div class="cal-note">
        每格 = 该进度下「已画出的路径占比」，应约等于进度本身。测量取 120 个中心点，
        含浏览器真实 dash / vector-effect / 祖先 transform。偏差以百分点（pp）计。
      </div>
    </div>
    <div>
      <div class="cal-prog-title">覆盖率（预览缩放）</div>
      <table class="cal-table cal-t1"></table>
      <div class="cal-prog-title">各缩放比最大偏差</div>
      <table class="cal-table cal-t2"></table>
    </div>
  </div>`;

function pathD(row) {
  const y = 40 + row * 40;
  return `M20,${y} C140,${y - 22} 280,${y + 22} 400,${y}`;
}

function buildShell(ctx) {
  ctx.els.innerHTML = SHELL;
  const $ = (sel) => ctx.els.querySelector(sel);
  ctx.svg = $('svg');
  ctx.frame = $('.cal-frame');
  ctx.scaleEl = $('.cal-scale');
  ctx.sel = $('.cal-scale-sel');
  ctx.verdictEl = $('.cal-verdict');
  ctx.t1 = $('.cal-t1');
  ctx.t2 = $('.cal-t2');
  ctx.progressEl = $('.cal-progress');
  SCALES.forEach((s) => {
    const opt = document.createElement('option');
    opt.value = String(s);
    opt.textContent = `${s.toFixed(2)}×`;
    ctx.sel.append(opt);
  });
  ctx.sel.value = '1';
}

function buildPaths(ctx) {
  STRATS.forEach((strat, index) => {
    const path = document.createElementNS(NS, 'path');
    path.setAttribute('d', pathD(index));
    path.setAttribute('fill', 'none');
    path.setAttribute('stroke', strat.color);
    path.setAttribute('stroke-width', '10');
    path.setAttribute('stroke-linecap', 'butt');
    if (strat.ve) path.setAttribute('vector-effect', 'non-scaling-stroke');
    if (strat.norm) {
      path.setAttribute('pathLength', '1');
      path.setAttribute('stroke-dasharray', '1 1');
      path.setAttribute('stroke-dashoffset', '1');
    }
    ctx.svg.append(path);
    ctx.paths.set(strat.k, path);
  });
  ctx.sampler = document.createElementNS(NS, 'path');
  ctx.sampler.setAttribute('d', pathD(0));
  ctx.sampler.setAttribute('fill', 'none');
  ctx.sampler.setAttribute('stroke', 'none');
  ctx.svg.append(ctx.sampler);
  ctx.len = ctx.sampler.getTotalLength();
  ['c', 'd'].forEach((k) => {
    const path = ctx.paths.get(k);
    path.setAttribute('stroke-dasharray', `${ctx.len} ${ctx.len}`);
    path.setAttribute('stroke-dashoffset', String(ctx.len));
  });
}

function applyScale(ctx, s) {
  ctx.previewScale = s;
  ctx.scaleEl.style.transform = `scale(${s})`;
  ctx.frame.style.width = `${W * s}px`;
  ctx.frame.style.height = `${H * s}px`;
  ctx.sel.value = String(s);
  ctx.frame.getBoundingClientRect();
}

function screenPoints(ctx, path, ctm) {
  const pts = [];
  for (let i = 0; i < SAMPLES; i += 1) {
    const p = path.getPointAtLength((ctx.len * i) / (SAMPLES - 1));
    pts.push(new DOMPoint(p.x, p.y).matrixTransform(ctm));
  }
  return pts;
}

function countHits(path, pts) {
  let hits = 0;
  pts.forEach((pt) => {
    if (document.elementFromPoint(pt.x, pt.y) === path) hits += 1;
  });
  return hits;
}

function measureScale(ctx, s) {
  applyScale(ctx, s);
  return PROGRESS.map((p) => {
    const row = { scale: s, p };
    STRATS.forEach(({ k, norm }) => {
      const path = ctx.paths.get(k);
      path.style.strokeDashoffset = String((norm ? 1 : ctx.len) * (1 - p));
      const ctm = path.getScreenCTM();
      row[k] = ctm ? countHits(path, screenPoints(ctx, path, ctm)) / SAMPLES : 0;
    });
    return row;
  });
}

function tableHead(labels) {
  return `<thead><tr>${labels.map((l) => `<th>${l}</th>`).join('')}</tr></thead>`;
}

function renderCoverage(ctx, cells) {
  const rows = cells.filter((c) => c.scale === ctx.previewScale);
  const keys = ['a', 'b', 'c', 'd'];
  ctx.t1.innerHTML =
    tableHead(['进度', 'A', 'B', 'C', 'D']) +
    '<tbody>' +
    rows
      .map(
        (r) =>
          `<tr><td>${Math.round(r.p * 100)}%</td>` +
          keys.map((k) => `<td class="${k}">${Math.round(r[k] * 100)}%</td>`).join('') +
          '</tr>',
      )
      .join('') +
    '</tbody>';
}

function renderDelta(ctx, cells) {
  const keys = ['a', 'b', 'c', 'd'];
  const rows = SCALES.map((s) => {
    const sub = cells.filter((c) => c.scale === s);
    const row = { scale: s };
    keys.forEach((k) => {
      row[k] = Math.max(...sub.map((c) => Math.abs(c[k] - c.p)));
    });
    return row;
  });
  ctx.t2.innerHTML =
    tableHead(['缩放', 'A', 'B', 'C', 'D']) +
    '<tbody>' +
    rows
      .map(
        (r) =>
          `<tr><td>${r.scale.toFixed(2)}×</td>` +
          keys.map((k) => `<td class="${k}">${(r[k] * 100).toFixed(1)}</td>`).join('') +
          '</tr>',
      )
      .join('') +
    '</tbody>';
  return rows;
}

function verdict(rows) {
  const worst = (k) => Math.max(...rows.map((r) => r[k]));
  const w = { a: worst('a'), b: worst('b'), c: worst('c'), d: worst('d') };
  const pp = (v) => `${(v * 100).toFixed(1)}pp`;
  const all = `A ${pp(w.a)} / B ${pp(w.b)} / C ${pp(w.c)} / D ${pp(w.d)}`;
  const ok = (v) => v <= 0.05;
  if ([w.a, w.b, w.c, w.d].every(ok)) {
    return (
      `四法都跟进度（最大偏差 ${all}）：此浏览器下祖先 CSS scale 不改 dash 单位，` +
      'A 法（vector-effect + pathLength）可直接用，无需 ×scale。'
    );
  }
  if (ok(w.a)) return `A 最大偏差 ${pp(w.a)}：A 法可用，无需 ×scale（${all}）。`;
  if (ok(w.c)) {
    return `C 正确、A 偏（${pp(w.a)}）：pathLength 归一化与 vector-effect 不匹配；A 法不可用（${all}）。`;
  }
  if (ok(w.d) && !ok(w.b)) {
    return `D 正确、B 偏（${pp(w.b)}）：pathLength=1 在 dash 上没按几何长度归一，改用实际长度换算。`;
  }
  if (ok(w.b) && ok(w.d)) {
    return (
      `A/C 偏（${pp(w.a)} / ${pp(w.c)}）、B/D 稳（${pp(w.b)} / ${pp(w.d)}）：` +
      'vector-effect 把 dash 拉进 host space。01 方案 B（去 vector-effect + 1/scale 描边）成立。'
    );
  }
  return `四法都有偏差（${all}）——查表格与遮挡。`;
}

function measureAll(ctx) {
  if (ctx.busy || ctx.els.hidden) return;
  ctx.busy = true;
  ctx.progressEl.textContent = '测量中…';
  ctx.len = ctx.sampler.getTotalLength() || ctx.len;
  ['c', 'd'].forEach((k) => {
    ctx.paths.get(k).setAttribute('stroke-dasharray', `${ctx.len} ${ctx.len}`);
  });
  const saved = ctx.previewScale;
  const cells = [];
  SCALES.forEach((s) => {
    cells.push(...measureScale(ctx, s));
    ctx.progressEl.textContent = `测量中… ${s.toFixed(2)}×`;
  });
  applyScale(ctx, saved);
  if (ctx.els.hidden) {
    ctx.busy = false;
    return;
  }
  const rows = renderDelta(ctx, cells);
  renderCoverage(ctx, cells);
  ctx.verdictEl.textContent = verdict(rows);
  ctx.progressEl.textContent = `完成 · ${cells.length} 格`;
  window.__protoCal = {
    measuredAt: new Date().toISOString(),
    userAgent: navigator.userAgent,
    length: Math.round(ctx.len * 10) / 10,
    samples: SAMPLES,
    progress: PROGRESS,
    scales: SCALES,
    cells,
    maxDelta: rows,
    verdict: ctx.verdictEl.textContent,
  };
  if (ctx.onResult) ctx.onResult(window.__protoCal);
  ctx.busy = false;
}

function animateOnce(ctx) {
  if (ctx.raf) cancelAnimationFrame(ctx.raf);
  const start = performance.now();
  const step = (now) => {
    const t = Math.min(1, (now - start) / 900);
    STRATS.forEach(({ k, norm }) => {
      ctx.paths.get(k).style.strokeDashoffset = String((norm ? 1 : ctx.len) * (1 - t));
    });
    if (t < 1) ctx.raf = requestAnimationFrame(step);
  };
  ctx.raf = requestAnimationFrame(step);
}

function open(ctx) {
  ctx.els.hidden = false;
  requestAnimationFrame(() => requestAnimationFrame(() => measureAll(ctx)));
}

function close(ctx) {
  ctx.els.hidden = true;
  if (ctx.raf) cancelAnimationFrame(ctx.raf);
  ctx.raf = 0;
}

function bind(ctx) {
  const $ = (sel) => ctx.els.querySelector(sel);
  $('.cal-close').addEventListener('click', () => close(ctx));
  $('.cal-run').addEventListener('click', () => measureAll(ctx));
  $('.cal-anim').addEventListener('click', () => animateOnce(ctx));
  ctx.sel.addEventListener('change', () => {
    applyScale(ctx, Number(ctx.sel.value));
    if (window.__protoCal) renderCoverage(ctx, window.__protoCal.cells);
  });
}

export function createCalibration(els, opts = {}) {
  const ctx = {
    els,
    onResult: opts.onResult,
    paths: new Map(),
    sampler: null,
    len: 1,
    previewScale: 1,
    busy: false,
    raf: 0,
  };
  buildShell(ctx);
  buildPaths(ctx);
  bind(ctx);
  applyScale(ctx, 1);
  return { open: () => open(ctx), close: () => close(ctx), measureAll: () => measureAll(ctx) };
}
