/** PROTOTYPE（wayfinder 06，保留为调参台种子）：观察窗三步节奏的手感验证台。
 * 单页、假数据、零依赖；`npm run play` 或任意静态服务器打开即可（见票 06）。
 * 六个手感问题各一个场景；⑧ 是 01 §5.4 的 dash 单位标定。 */
import { createStage } from './observation-proto-stage.js';
import { createPanel } from './observation-proto-panel.js';
import { createCalibration } from './observation-proto-calibrate.js';

const $ = (id) => document.getElementById(id);

const SCENARIOS = [
  {
    id: 'q1dur',
    tab: '① 边时长',
    tag: 'Q1',
    mode: 'replay',
    title: 'Q1 · 边生长 200 / 300 / 400 / 600ms',
    body: '默认 600ms（2026-10-29 定稿）。快速按钮只改时长；揭示方式在 ② 对照。',
    quick: [
      { label: '200 ms', patch: { edgeDur: 200 } },
      { label: '300 ms', patch: { edgeDur: 300 } },
      { label: '400 ms', patch: { edgeDur: 400 } },
      { label: '600 ms（默认）', patch: { edgeDur: 600 } },
    ],
  },
  {
    id: 'q1reveal',
    tab: '② 揭示',
    tag: 'Q1',
    mode: 'replay',
    title: 'Q1 · dash 揭示 vs 端点插值',
    body: '默认端点插值（2026-10-29 定稿），dash 保留为选项。同 600ms 交替看：dash 是描边按 pathLength 揭开；端点是折线从起点长到终点。',
    quick: [
      { label: 'dash 揭示', patch: { reveal: 'dash' } },
      { label: '端点插值', patch: { reveal: 'endpoint' } },
    ],
  },
  {
    id: 'q2node',
    tab: '③ 节点',
    tag: 'Q2',
    mode: 'replay',
    title: 'Q2 · 节点淡入：纯 opacity vs 父方向位移',
    body: '默认纯 opacity · 340ms · linear · 重叠 35%（2026-10-29 定稿）。位移档只作对照；再拖「与边重叠」看节点该在边生长到多少时开始。',
    quick: [
      { label: '纯 opacity', patch: { nodeStyle: 'opacity' } },
      { label: '位移 8px', patch: { nodeStyle: 'offset', nodeOffset: 8 } },
      { label: '位移 16px', patch: { nodeStyle: 'offset', nodeOffset: 16 } },
      { label: '位移 28px', patch: { nodeStyle: 'offset', nodeOffset: 28 } },
    ],
  },
  {
    id: 'q3cam',
    tab: '④ 镜头',
    tag: 'Q3',
    mode: 'replay',
    title: 'Q3 · 镜头跟随：pan / pan+zoom / spring / 先后',
    body:
      '默认 pan+zoom 0.86 · 落点 50% · 1000ms · ease-out · 与边同步（2026-10-29 定稿）。' +
      '对照 pan、spring、节点后起步；「落点」滑杆试 50% vs 70% 宽度。',
    quick: [
      { label: 'pan', patch: { camMode: 'pan' } },
      { label: 'pan+zoom', patch: { camMode: 'zoom' } },
      { label: 'spring', patch: { camEase: 'spring' } },
      { label: '落点 70%', patch: { camAnchor: 0.7 } },
      { label: '与边同步（默认）', patch: { camDelay: 'parallel' } },
      { label: '节点后起步', patch: { camDelay: 'afterNodes' } },
    ],
  },
  {
    id: 'q4stagger',
    tab: '⑤ 错峰',
    tag: 'Q4',
    mode: 'replay',
    title: 'Q4 · 同列扇出：整列一起 vs 错峰 40 / 60 / 80ms',
    body: '默认整列一起入场（stagger 0，2026-10-29 定稿）。对照 40/60/80ms，看最后节点与镜头起步的挤压。',
    quick: [
      { label: '整列一起', patch: { stagger: 0 } },
      { label: '40 ms', patch: { stagger: 40 } },
      { label: '60 ms', patch: { stagger: 60 } },
      { label: '80 ms', patch: { stagger: 80 } },
    ],
  },
  {
    id: 'q5history',
    tab: '⑥ 历史',
    tag: 'Q5',
    mode: 'event',
    title: 'Q5 · 历史瞬现 vs 新事件动画',
    body: '先瞬现 5 列历史（G9 关闭档），再按「新事件 +1」看动画。历史无感、新事件有感——这个切换成不成立？',
    quick: [
      { label: '瞬现 5 列', action: 'history', n: 5 },
      { label: '新事件 +1', action: 'next' },
      { label: '整图 8 列（fit）', action: 'history', n: 8, fit: true },
    ],
  },
  {
    id: 'q6flight',
    tab: '⑦ 飞行',
    tag: 'Q6',
    mode: 'replay',
    title: 'Q6 · 点节点置中 / ← → 逐列 / ⇥ 最新',
    body: '点节点 → 置中放大 1.7×（460ms 短飞）；← → 与 ⇥ 最新沿用镜头 1000ms/ease-out。事件跟随是 1000ms、与边同步。',
    quick: [
      { label: '⟲ 重放', action: 'replay' },
      { label: '⇥ 最新', action: 'latest' },
    ],
  },
  {
    id: 'cal',
    tab: '⑧ 标定',
    tag: '01 §5.4',
    mode: 'none',
    title: 'dash 单位标定（01 号票留的待测面）',
    body: 'vector-effect 与祖先 CSS scale 同时存在时，dash 按用户空间还是 host space 换算？打开标定面板，看 Chrome 实测覆盖率全表。',
    quick: [{ label: '重开标定', action: 'cal' }],
  },
];

let current = null;
const getScenario = () => (current ? current.id : null);
let bootTimer = 0;

const stage = createStage({
  stage: $('stage'),
  world: $('world'),
  svg: $('edges'),
  nodes: $('nodes'),
  hud: $('hud'),
  clock: $('clock'),
  scrub: $('scrub'),
});

const panel = createPanel(
  {
    controls: $('controls'),
    gantt: $('gantt'),
    readout: $('readout'),
    export: $('export'),
    refresh: $('refresh-export'),
    copy: $('copy-export'),
  },
  stage,
  getScenario,
);

const cal = createCalibration($('cal'), { onResult: () => panel.refreshExport() });

function runQuick(q) {
  if (q.action === 'history') stage.showHistory(q.n, undefined, Boolean(q.fit));
  else if (q.action === 'next') stage.nextEvent();
  else if (q.action === 'replay') stage.replay({ enter: 3, fromCol: 2 });
  else if (q.action === 'latest') stage.flyLatest();
  else if (q.action === 'cal') cal.open();
  else if (q.patch) {
    stage.setParams(q.patch);
    stage.replay({ enter: 3, fromCol: 2 });
  }
}

function renderNote(sc) {
  $('note').innerHTML =
    `<div class="note-head"><b>${sc.title}</b><span class="note-tag">${sc.tag}</span></div>` +
    `<p>${sc.body}</p>` +
    `<div class="quick">${sc.quick
      .map((q, i) => `<button data-q="${i}">${q.label}</button>`)
      .join('')}</div>`;
  $('note')
    .querySelectorAll('[data-q]')
    .forEach((btn) => {
      btn.addEventListener('click', () => runQuick(sc.quick[Number(btn.dataset.q)]));
    });
}

function activate(sc, play = true) {
  if (play && bootTimer) {
    clearTimeout(bootTimer);
    bootTimer = 0;
  }
  current = sc;
  [...$('tabs').children].forEach((btn) => {
    btn.classList.toggle('on', btn.dataset.id === sc.id);
  });
  renderNote(sc);
  if (sc.id === 'cal') {
    cal.open();
    return;
  }
  cal.close();
  if (sc.id === 'q5history') stage.showHistory(5);
  else if (play) stage.replay({ enter: 3, fromCol: 2 });
  else stage.showHistory(3, 2);
}

function primary() {
  if (current && current.id === 'cal') return cal.open();
  if (current && current.mode === 'event') stage.nextEvent();
  else stage.replay({ enter: 3, fromCol: 2 });
}

function togglePause() {
  const snap = stage.getSnapshot();
  if (snap.playing) stage.pause();
  else if (snap.t >= snap.total - 1) primary();
  else stage.resume();
}

SCENARIOS.forEach((sc) => {
  const btn = document.createElement('button');
  btn.dataset.id = sc.id;
  btn.textContent = sc.tab;
  btn.addEventListener('click', () => activate(sc));
  $('tabs').append(btn);
});

$('replay').addEventListener('click', primary);
$('pause').addEventListener('click', togglePause);
$('history').addEventListener('click', () => stage.showHistory(8, 7, true));
$('prev').addEventListener('click', () => stage.flyBy(-1));
$('next').addEventListener('click', () => stage.flyBy(1));
$('latest').addEventListener('click', () => stage.flyLatest());

stage.subscribe((snap) => {
  $('pause').textContent = snap.playing ? '⏸ 暂停' : '▶ 继续';
  $('pause').disabled = snap.enter === null;
});

window.addEventListener('keydown', (ev) => {
  const tag = ev.target.tagName;
  if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
  if (ev.code === 'Space' && tag !== 'BUTTON') {
    ev.preventDefault();
    primary();
  } else if (ev.key === 'ArrowLeft') stage.flyBy(-1);
  else if (ev.key === 'ArrowRight') stage.flyBy(1);
  else if (/^[1-8]$/.test(ev.key)) activate(SCENARIOS[Number(ev.key) - 1]);
});

window.__proto = { stage, cal, activate, scenarios: SCENARIOS };
activate(SCENARIOS[0], false);
bootTimer = setTimeout(() => {
  bootTimer = 0;
  stage.replay({ enter: 3, fromCol: 2 });
}, 650);
