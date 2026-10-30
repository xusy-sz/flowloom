/** 观察窗验收页（票 17）·真浏览器可跑的功能探针（宿主取证面）：全貌档、剔除
 * 往返、抬升反复开/关、只读四入口（拖/删/改名/连线）。所有断言写进共享日志
 * （页内读数 + `window.flObservation.assertions`）；探针只读合成事件与公共 API，
 * 不改库面。 */
import { nodesBounding } from 'flowloom/kernel';
import { contentLifecycle } from './observation-content-lifecycle.js';
import { graphSignature, hashText } from './observation-hash.js';
import {
  contentCount,
  dragOn,
  keyOn,
  mountedNodes,
  mouseAt,
  nodeScreenPoint,
  pointerAt,
  portScreenPoint,
  sourceOf,
  tick,
  tierOf,
  wait,
  waitFor,
} from './observation-gestures.js';

function hashOf(controller) {
  return hashText(graphSignature(controller.getState()));
}

function viewSizeOf(controller, root) {
  const size = controller.viewSize.get();
  if (size !== undefined && size.width > 0 && size.height > 0) return size;
  return { width: root.clientWidth, height: root.clientHeight };
}

function setCentered(controller, bounds, scale, size) {
  const centerX = bounds.x + bounds.width / 2;
  const centerY = bounds.y + bounds.height / 2;
  controller.setViewport({
    scale,
    offsetX: size.width / 2 - centerX * scale,
    offsetY: size.height / 2 - centerY * scale,
  });
}

function baseContentCount(root) {
  return contentCount(root, '.fl-world [data-obs-content]');
}

/** 全貌档：整图装进视口且 scale 压到 0.25（< 低配阈值 0.3）。 */
async function enterOverview(deps) {
  const root = deps.canvas();
  const graph = deps.controller.getState();
  if (graph.nodes.length === 0) return { ok: false, reason: '空图' };
  const size = viewSizeOf(deps.controller, root);
  const bounds = nodesBounding(sourceOf(deps.controller), graph.nodes);
  const fit = Math.min(size.width / bounds.width, size.height / bounds.height) * 0.88;
  setCentered(deps.controller, bounds, Math.min(0.25, fit), size);
  await tick();
  await tick();
  deps.navigator.reset();
  return {
    ok: deps.controller.getViewport().scale <= 0.3,
    scale: deps.controller.getViewport().scale,
    mounted: mountedNodes(root),
    tier: tierOf(root, deps.scene.firstFrameId()),
  };
}

/** 正常取景（全量档 / 中间档，不保证低配）。 */
async function fitStream(deps) {
  const root = deps.canvas();
  const size = viewSizeOf(deps.controller, root);
  const ok = deps.controller.fitView(size.width, size.height, 80);
  await tick();
  return { ok, scale: deps.controller.getViewport().scale };
}

function cullSample(root) {
  return { nodes: mountedNodes(root), content: baseContentCount(root) };
}

/** 全量档取景（剔除探针要在「图片真的挂着」的档位取证——低配档内容组件本就为 0）。 */
async function fullTierView(deps, root) {
  const graph = deps.controller.getState();
  if (graph.nodes.length === 0) return;
  const bounds = nodesBounding(sourceOf(deps.controller), graph.nodes);
  setCentered(deps.controller, bounds, 0.8, viewSizeOf(deps.controller, root));
  await tick();
  await tick();
}

/** 剔除往返：移出视口卸载、移回重挂；节点挂载数与内容组件实例数同时取证。 */
async function cullRoundTrip(deps) {
  const root = deps.canvas();
  deps.state.cull = true;
  await fullTierView(deps, root);
  deps.controller.closeLift();
  await wait(420);
  keyOn(root, 'Escape');
  await tick();
  await wait(420);
  const before = cullSample(root);
  const saved = deps.controller.getViewport();
  deps.controller.setViewport({ ...saved, offsetX: 10_000_000, offsetY: 10_000_000 });
  await tick();
  await tick();
  const away = cullSample(root);
  deps.controller.setViewport(saved);
  await tick();
  await tick();
  const back = cullSample(root);
  const unloaded = away.nodes < before.nodes && away.content < before.content;
  const restored = back.nodes === before.nodes && back.content === before.content;
  const detail = JSON.stringify({ before, away, back });
  deps.log.record('剔除 · 远驶', '圈外卸载节点与内容组件', unloaded, detail);
  deps.log.record('剔除 · 回驶', '挂载数与内容实例回基线', restored, detail);
  return { before, away, back, unloaded, restored };
}

async function doubleClickNode(deps, id) {
  const root = deps.canvas();
  const point = nodeScreenPoint(deps.controller, id);
  if (point === undefined) return false;
  mouseAt(root, 'dblclick', point, 2);
  await tick();
  return true;
}

function firstFramePoint(deps) {
  const frameId = deps.scene.firstFrameId();
  return frameId === undefined ? undefined : nodeScreenPoint(deps.controller, frameId);
}

/** 只读四入口：拖节点 / Delete / 双击改名 / 拖线建边——图签名与快照零变化。 */
async function readOnlyProbe(deps) {
  await fitStream(deps);
  await wait(420);
  const root = deps.canvas();
  return deps.navigator.suspend(async () => {
    const controller = deps.controller;
    const before = { hash: hashOf(controller), commits: deps.probe.commits() };
    const point = firstFramePoint(deps);
    if (point !== undefined) dragOn(root, point, { x: point.x + 140, y: point.y + 80 });
    await tick();
    const dragOk = hashOf(controller) === before.hash;
    deps.log.record('只读 · 拖节点', '拖动意图零图变', dragOk, `hash ${hashOf(controller)}`);
    keyOn(root, 'Delete');
    await tick();
    const deleteOk = hashOf(controller) === before.hash && controller.getState().nodes.length > 0;
    deps.log.record('只读 · Delete', '删除入口被拦', deleteOk, `hash ${hashOf(controller)}`);
    const extract = nodeScreenPoint(controller, 'extract');
    if (extract !== undefined) mouseAt(root, 'dblclick', extract, 2);
    await tick();
    const renameOk = root.querySelector('[data-fl-title-editor]') === null;
    deps.log.record('只读 · 改名', '双击不开原位改名', renameOk, '无 title-editor');
    const frameId = deps.scene.firstFrameId();
    const from = portScreenPoint(controller, 'extract', 'out', 'output');
    const to =
      frameId === undefined ? undefined : portScreenPoint(controller, frameId, 'in', 'input');
    if (from !== undefined && to !== undefined) dragOn(root, from, to);
    await tick();
    const current = hashOf(controller);
    const linkOk = controller.getLinkState().gesture.kind === 'idle' && current === before.hash;
    deps.log.record(
      '只读 · 拖线',
      '端口按压不起连线手势',
      linkOk,
      controller.getLinkState().gesture.kind,
    );
    const snapshotOk = deps.probe.commits() === before.commits;
    deps.log.record('只读 · 快照', '四入口零快照', snapshotOk, `commits ${deps.probe.commits()}`);
    return { dragOk, deleteOk, renameOk, linkOk, snapshotOk, hash: current };
  });
}

function closeLiftVariant(deps, cycle) {
  const root = deps.canvas();
  if (cycle % 2 === 0) {
    const backdrop = root.querySelector('[data-fl-lift-backdrop]');
    backdrop?.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    return;
  }
  const card = root.querySelector('[data-fl-lift]');
  card?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
}

/** 一次开卡取证：只读 + 全貌档 + 低配 content 节点 → 双击开细节卡。 */
async function liftOnce(deps, id) {
  const root = deps.canvas();
  await doubleClickNode(deps, id);
  const opened = await waitFor(() => root.querySelector('[data-fl-lift]') !== null);
  return {
    opened,
    lifted: deps.controller.getLiftedId(),
    tier: tierOf(root, id),
    mounted: mountedNodes(root),
    cardContent: contentCount(root, '[data-fl-lift-content] [data-obs-content]'),
  };
}

async function checkOpen(deps, id, baseline, cycle) {
  const opened = await liftOnce(deps, id);
  const ok =
    opened.opened &&
    opened.lifted === id &&
    opened.tier === 'low' &&
    opened.mounted === baseline.mounted &&
    opened.cardContent === 1;
  deps.log.record(
    `抬升 · 开 #${cycle}`,
    '底层 low / 挂载数不变 / 卡片全量',
    ok,
    JSON.stringify(opened),
  );
  return ok;
}

async function checkClosed(deps, id, baseline, cycle) {
  const root = deps.canvas();
  closeLiftVariant(deps, cycle);
  await tick();
  await wait(260);
  await tick();
  const closed = {
    lifted: deps.controller.getLiftedId(),
    card: root.querySelector('[data-fl-lift]') === null,
    tier: tierOf(root, id),
    mounted: mountedNodes(root),
    content: contentCount(root, '[data-fl-lift-content] [data-obs-content]'),
    active: document.activeElement === root,
  };
  const ok =
    closed.lifted === undefined &&
    closed.card &&
    closed.tier === 'low' &&
    closed.mounted === baseline.mounted &&
    closed.content === 0 &&
    closed.active;
  deps.log.record(`抬升 · 关 #${cycle}`, '卡卸载 / 焦点归还画布', ok, JSON.stringify(closed));
  return ok;
}

function liftBaseline(deps, root) {
  return {
    mounted: mountedNodes(root),
    content: baseContentCount(root),
    lifecycle: contentLifecycle(),
  };
}

async function runLiftCycles(deps, id, cycles, baseline) {
  const failures = [];
  for (let cycle = 0; cycle < cycles; cycle += 1) {
    if (!(await checkOpen(deps, id, baseline, cycle))) failures.push(`open#${cycle}`);
    if (!(await checkClosed(deps, id, baseline, cycle))) failures.push(`close#${cycle}`);
  }
  const lifecycle = contentLifecycle();
  const balanced =
    lifecycle.mounted - baseline.lifecycle.mounted === cycles &&
    lifecycle.unmounted - baseline.lifecycle.unmounted === cycles;
  deps.log.record(
    '抬升 · 往返',
    '卡片内容挂/卸 1:1',
    balanced,
    JSON.stringify({ baseline: baseline.lifecycle, lifecycle }),
  );
  return { lifecycle, failures, balanced };
}

/** 抬升往返：全貌档低配块双击 → 卡开（底层仍 low、挂载计数不变）→ Esc/背板关。 */
async function liftCycle(deps, cycles = 3) {
  const root = deps.canvas();
  return deps.navigator.suspend(async () => {
    await enterOverview(deps);
    await wait(420);
    const id = deps.scene.frameIds()[1] ?? deps.scene.firstFrameId();
    await waitFor(() => tierOf(root, id) === 'low');
    const point = nodeScreenPoint(deps.controller, id);
    if (point !== undefined) {
      pointerAt(root, 'pointerdown', point, 1);
      pointerAt(root, 'pointerup', point, 0);
    }
    await tick();
    const selected = deps.controller.getSelectionState().selected.has(id);
    deps.log.record(
      '抬升 · selectionFull:false',
      '选中后底层仍低配',
      tierOf(root, id) === 'low',
      `${selected} / ${tierOf(root, id)}`,
    );
    const baseline = liftBaseline(deps, root);
    const result = await runLiftCycles(deps, id, cycles, baseline);
    return { id, baseline, ...result };
  });
}

export function createObservationProbes(deps) {
  return {
    enterOverview: () => enterOverview(deps),
    fitStream: () => fitStream(deps),
    cullRoundTrip: () => cullRoundTrip(deps),
    readOnlyProbe: () => readOnlyProbe(deps),
    liftCycle: (cycles) => liftCycle(deps, cycles),
    doubleClickNode: (id) => doubleClickNode(deps, id),
  };
}
