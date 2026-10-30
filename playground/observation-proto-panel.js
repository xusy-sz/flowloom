/** PROTOTYPE（wayfinder 06，保留为调参台种子）：右侧调参面、时间线甘特、读数与参数导出。
 * 一切数值来自 stage 快照；导出块是给人贴回 06 号票的判定模板。 */
const DELAY_LABEL = { parallel: '与边同步', afterEdges: '边后', afterNodes: '节点后' };
const EASE_OPTIONS = [
  ['outCubic', 'ease-out cubic'],
  ['linear', 'linear'],
  ['inOut', 'ease-in-out'],
];
const EASE_NODE = [
  ['outCubic', 'ease-out'],
  ['linear', 'linear'],
];

const GROUPS = [
  {
    title: '① 边生长',
    items: [
      { key: 'edgeDur', label: '时长', type: 'range', min: 120, max: 600, step: 20, unit: 'ms' },
      {
        key: 'reveal',
        label: '揭示',
        type: 'select',
        options: [
          ['dash', 'dash 揭示'],
          ['endpoint', '端点插值'],
        ],
      },
      { key: 'edgeEase', label: '缓动', type: 'select', options: EASE_OPTIONS },
    ],
  },
  {
    title: '② 节点淡入',
    items: [
      { key: 'nodeDur', label: '时长', type: 'range', min: 120, max: 520, step: 20, unit: 'ms' },
      {
        key: 'nodeStyle',
        label: '进场',
        type: 'select',
        options: [
          ['opacity', '纯 opacity'],
          ['offset', '父方向位移'],
        ],
      },
      {
        key: 'nodeOffset',
        label: '位移',
        type: 'range',
        min: 0,
        max: 36,
        step: 2,
        unit: 'px',
        when: (p) => p.nodeStyle === 'offset',
      },
      { key: 'nodeEase', label: '缓动', type: 'select', options: EASE_NODE },
      {
        key: 'overlap',
        label: '与边重叠',
        type: 'range',
        min: 0,
        max: 1,
        step: 0.05,
        fmt: (v) => `${Math.round(v * 100)}%`,
      },
    ],
  },
  {
    title: '③ 镜头跟随',
    items: [
      {
        key: 'camMode',
        label: '镜头',
        type: 'select',
        options: [
          ['pan', 'pan'],
          ['zoom', 'pan + zoom'],
        ],
      },
      {
        key: 'camScale',
        label: '目标缩放',
        type: 'range',
        min: 0.7,
        max: 1,
        step: 0.02,
        when: (p) => p.camMode === 'zoom',
      },
      {
        key: 'camAnchor',
        label: '落点',
        type: 'range',
        min: 0.4,
        max: 0.8,
        step: 0.02,
        fmt: (v) => `${Math.round(v * 100)}%`,
      },
      { key: 'camDur', label: '时长', type: 'range', min: 200, max: 1000, step: 20, unit: 'ms' },
      {
        key: 'camEase',
        label: '缓动',
        type: 'select',
        options: [
          ['outCubic', 'ease-out cubic'],
          ['spring', 'spring（约 4% 过冲）'],
        ],
      },
      {
        key: 'camDelay',
        label: '起步',
        type: 'select',
        options: [
          ['parallel', '与边同步'],
          ['afterEdges', '边后'],
          ['afterNodes', '节点后'],
        ],
      },
    ],
  },
  {
    title: '④ 错峰',
    items: [
      { key: 'stagger', label: '同列错峰', type: 'range', min: 0, max: 100, step: 10, unit: 'ms' },
    ],
  },
];

function fmtValue(item, value) {
  if (item.fmt) return item.fmt(value);
  const n = Math.round(value * 100) / 100;
  return `${n}${item.unit ?? ''}`;
}

function makeRow(ctx, item) {
  const row = document.createElement('label');
  row.className = 'ctl';
  const name = document.createElement('span');
  name.textContent = item.label;
  const out = document.createElement('output');
  let input;
  if (item.type === 'range') {
    input = document.createElement('input');
    input.type = 'range';
    input.min = String(item.min);
    input.max = String(item.max);
    input.step = String(item.step);
    input.addEventListener('input', () => {
      const value = Number(input.value);
      out.textContent = fmtValue(item, value);
      ctx.stage.setParams({ [item.key]: value });
    });
  } else {
    input = document.createElement('select');
    item.options.forEach(([value, text]) => {
      const opt = document.createElement('option');
      opt.value = value;
      opt.textContent = text;
      input.append(opt);
    });
    input.addEventListener('change', () => ctx.stage.setParams({ [item.key]: input.value }));
  }
  row.append(name, input, out);
  ctx.rows.push({ item, row, input, out });
  return row;
}

function buildControls(ctx) {
  GROUPS.forEach((group) => {
    const box = document.createElement('div');
    box.className = 'ctl-group';
    const title = document.createElement('h3');
    title.textContent = group.title;
    box.append(title, ...group.items.map((item) => makeRow(ctx, item)));
    ctx.els.controls.append(box);
  });
}

function sync(ctx, params) {
  ctx.rows.forEach(({ item, row, input, out }) => {
    if (item.type === 'range') {
      if (document.activeElement !== input) input.value = String(params[item.key]);
      out.textContent = fmtValue(item, params[item.key]);
    } else if (document.activeElement !== input) {
      input.value = params[item.key];
    }
    row.classList.toggle('off', item.when ? !item.when(params) : false);
  });
}

function renderGantt(ctx, snap) {
  if (!snap.timeline) {
    ctx.els.gantt.innerHTML = '<div class="gantt-empty">历史瞬现：无动画时间线（G9 关闭档）</div>';
    return;
  }
  const tl = snap.timeline;
  const total = Math.max(1, tl.total);
  const bars = [
    ['边', tl.edgeStart, tl.edgeEnd, 'edge'],
    ['节点', tl.nodeStart, tl.nodeEnd, 'node'],
    ['镜头', tl.camStart, tl.camEnd, 'cam'],
  ];
  ctx.els.gantt.innerHTML = bars
    .map(
      ([name, a, b, cls]) =>
        `<div class="g-row"><span>${name}</span><div class="g-track"><i class="${cls}" ` +
        `style="left:${((a / total) * 100).toFixed(1)}%;` +
        `width:${(((b - a) / total) * 100).toFixed(1)}%"></i></div>` +
        `<b>${Math.round(a)}–${Math.round(b)}</b></div>`,
    )
    .join('');
}

function renderReadout(ctx, snap) {
  const p = snap.params;
  const nodeStyle = p.nodeStyle === 'offset' ? `+${p.nodeOffset}px` : 'opacity';
  const cam = p.camMode === 'zoom' ? `pan+zoom ${p.camScale}` : 'pan';
  const total = snap.timeline
    ? `${Math.round(snap.timeline.total)}ms（含预备/停住）`
    : '0ms（瞬现）';
  const countRow =
    snap.enter === null
      ? ['历史', `${snap.full} 列（瞬现）`]
      : ['本列新增', `${snap.counts.nodes} 节点 / ${snap.counts.edges} 边`];
  const rowsOut = [
    ['边生长', `${p.edgeDur}ms · ${p.reveal} · ${p.edgeEase}`],
    [
      '节点淡入',
      `${p.nodeDur}ms · ${nodeStyle} · 错峰 ${p.stagger}ms · ` +
        `重叠 ${Math.round(p.overlap * 100)}%（按边时长）`,
    ],
    [
      '镜头跟随',
      `${cam} · 落点 ${Math.round(p.camAnchor * 100)}% · ${p.camDur}ms · ` +
        `${p.camEase} · ${DELAY_LABEL[p.camDelay]}`,
    ],
    countRow,
    ['总时长', total],
  ];
  ctx.els.readout.innerHTML = rowsOut
    .map(([k, v]) => `<div class="r"><span>${k}</span><b>${v}</b></div>`)
    .join('');
}

function payload(ctx) {
  const snap = ctx.stage.getSnapshot();
  return {
    ticket: 'wayfinder 06 · 观察窗动画手感',
    prototype: 'playground/observation-proto.html',
    generatedAt: new Date().toISOString(),
    scenario: ctx.getScenario(),
    params: snap.params,
    timeline: snap.timeline,
    counts: snap.counts,
    calibration: window.__protoCal ?? null,
    verdict: {
      edgeDuration: '',
      edgeReveal: '',
      nodeEnter: '',
      nodeOverlap: '',
      camera: '',
      cameraEasing: '',
      cameraOrdering: '',
      stagger: '',
      historyVsEvent: '',
      clickFocus: '',
      arrowFlight: '',
      notes: '',
    },
  };
}

function refreshExport(ctx) {
  ctx.els.export.textContent = JSON.stringify(payload(ctx), null, 2);
}

async function copyExport(ctx) {
  refreshExport(ctx);
  try {
    await navigator.clipboard.writeText(ctx.els.export.textContent);
    ctx.els.copy.textContent = '已复制';
  } catch {
    const range = document.createRange();
    range.selectNodeContents(ctx.els.export);
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
    ctx.els.copy.textContent = '按 Ctrl/Cmd+C';
  }
  setTimeout(() => {
    ctx.els.copy.textContent = '复制参数';
  }, 1600);
}

export function createPanel(els, stage, getScenario) {
  const ctx = { els, stage, getScenario, rows: [] };
  buildControls(ctx);
  els.refresh.addEventListener('click', () => refreshExport(ctx));
  els.copy.addEventListener('click', () => copyExport(ctx));
  stage.subscribe((snap) => {
    sync(ctx, snap.params);
    renderGantt(ctx, snap);
    renderReadout(ctx, snap);
    refreshExport(ctx);
  });
  return { refreshExport: () => refreshExport(ctx) };
}
