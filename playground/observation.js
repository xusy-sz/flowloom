/** 观察窗验收页（票 17）：八项能力在同一张画布上按假 manifest 流走完构想 v2。
 * 载体页非库面——词表/流/宿主 UI/探针全归宿主；画布只吃公共 props 与 controller
 * 门面。历史一次性静默，新事件带入场动画 + `controller.animate` 镜头；列重码用
 * `stackNodes`；只读/剔除/缩放档/抬升/聚焦按票 07/08/09/19/21 的定稿组合。
 * `window.flObservation` 是浏览器验收句柄（票 45/46 的 puppeteer 先例）。 */
import { mount } from 'svelte';
import 'flowloom/tokens.css';
import { createCanvasController } from 'flowloom/svelte';
import ObservationCanvas from './observation-canvas.svelte';
import { createAssertionLog, createInvariantLedger } from './observation-assertions.js';
import { graphSignature, hashText } from './observation-hash.js';
import { createObservationNavigator } from './observation-navigator.js';
import { createObservationProbes } from './observation-probes.js';
import { createReadouts } from './observation-readouts.js';
import {
  createObservationScene,
  createObservationRegistry,
  UPDATE_ID,
} from './observation-scene.js';
import { createObservationStream } from './observation-stream.js';
import { createPanel } from './observation-panel.js';
import { createSnapshotProbe } from './observation-snapshot-probe.js';
import { contentLifecycle } from './observation-content-lifecycle.js';
import { mountedNodes, tierCounts } from './observation-gestures.js';
import { createObservationState } from './observation-state.svelte.js';
import { applyStoredTheme, mountThemeToggle } from './theme.js';

applyStoredTheme();
mountThemeToggle(document.getElementById('fl-theme'));

/** 动画配置：入场照 05/06 缺省节奏；镜头轨关掉（本页的飞行全走显式 animate，
 * 且同频道互斥——不能让入场 run 与飞行互相顶替）。 */
const ANIMATION = {
  version: 2,
  entryDelay: 240,
  edge: { duration: 620 },
  node: { duration: 340, stagger: 40 },
  camera: { enabled: false },
};

const scene = createObservationScene();
const state = createObservationState({
  focus: null,
  cull: true,
  lod: true,
  lift: true,
  readOnly: true,
  viewRoot: null,
});
const controller = createCanvasController({
  registry: createObservationRegistry(),
  initialGraph: scene.initialGraph,
  initialViewport: { scale: 1, offsetX: 0, offsetY: 0 },
});
const probe = createSnapshotProbe(controller);
const log = createAssertionLog();
const ledger = createInvariantLedger(controller, probe, log);
const canvasRoot = () => document.querySelector('#fl-canvas .fl-canvas');
const navigator = createObservationNavigator({
  controller,
  scene,
  state,
  crumb: document.getElementById('fl-crumb'),
  previewImage: document.getElementById('fl-preview-img'),
  previewMeta: document.getElementById('fl-preview-meta'),
});

let readouts;
const stream = createObservationStream({
  controller,
  scene,
  probe,
  ledger,
  onChange: () => {
    navigator.previewUpdate();
    readouts?.render();
  },
});

mount(ObservationCanvas, {
  target: document.getElementById('fl-canvas'),
  props: {
    controller,
    state,
    animation: ANIMATION,
    onStartFrom: (id) => navigator.startFrom(id),
  },
});
navigator.attach(canvasRoot());

const probes = createObservationProbes({
  controller,
  scene,
  state,
  navigator,
  probe,
  ledger,
  log,
  canvas: canvasRoot,
});
readouts = createReadouts({
  controller,
  scene,
  state,
  probe,
  stream,
  navigator,
  log,
  canvas: canvasRoot,
});
const panel = createPanel({ controller, state, stream, probes, navigator, readouts });
panel.wire();

let renderPending = false;
function renderSoon() {
  if (renderPending) return;
  renderPending = true;
  requestAnimationFrame(() => {
    renderPending = false;
    readouts.render();
  });
}
controller.subscribe(renderSoon);
setInterval(renderSoon, 400);

stream.bootHistory();
navigator.writeCrumb([]);
navigator.previewUpdate();

function bootFit(retries) {
  if (stream.fit() || retries <= 0) {
    renderSoon();
    return;
  }
  setTimeout(() => bootFit(retries - 1), 120);
}

function bootAssertions() {
  log.record(
    '启动',
    '只读姿态开（CanvasView prop）',
    controller.isReadOnly(),
    String(controller.isReadOnly()),
  );
  log.record(
    '启动',
    '剔除与缩放档开',
    state.cull && state.lod,
    `cull=${state.cull} lod=${state.lod}`,
  );
  log.record(
    '启动',
    '历史节点/边已落图',
    controller.getState().nodes.length >= 9,
    `${controller.getState().nodes.length} 节点`,
  );
}

setTimeout(() => {
  bootFit(4);
  bootAssertions();
  readouts.render();
}, 80);

window.flObservation = {
  controller,
  scene,
  state,
  stream,
  navigator,
  probes,
  log,
  snapshotProbe: probe,
  assertions: log.items,
  summary: () => log.summary(),
  lastAssertion: () => log.last(),
  readout: () => document.getElementById('fl-readout')?.textContent ?? '',
  assertionsText: () => document.getElementById('fl-assertions')?.textContent ?? '',
  canvas: canvasRoot,
  graphHash: () => hashText(graphSignature(controller.getState())),
  mounted: () => (canvasRoot() === null ? -1 : mountedNodes(canvasRoot())),
  tiers: () => (canvasRoot() === null ? {} : tierCounts(canvasRoot())),
  lifecycle: contentLifecycle,
  updateNodeId: UPDATE_ID,
  nextEvent: () => stream.nextEvent(),
  insertMiddle: () => stream.insertMiddle(),
  deleteHead: () => stream.deleteHead(),
  play: () => {
    stream.play();
    panel.paintPlay();
  },
  pause: () => {
    stream.pause();
    panel.paintPlay();
  },
  fit: () => stream.fit(),
  overview: () => probes.enterOverview(),
  cullRoundTrip: () => probes.cullRoundTrip(),
  readOnlyProbe: () => probes.readOnlyProbe(),
  liftCycle: (cycles) => probes.liftCycle(cycles ?? 3),
  doubleClickNode: (id) => probes.doubleClickNode(id),
  closeLift: () => controller.closeLift(),
  render: () => readouts.render(),
};
