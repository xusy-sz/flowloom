/** 动画触发面·controller 门（票 12，吃 05 §2/§3 与 21 §4）：重载两形、入场目标
 * 差集（吸收后根态、排保留型/机器边）、无驱动/空目标/关档的 instant 收口、
 * signal 取消、自由飞行、本地编辑不播——node 环境（无 DOM）直测。 */
import { describe, expect, it } from 'vitest';
import { createGraph } from '../kernel/graph';
import { createNodeRegistry } from '../kernel/registry';
import type { CanvasGraphState } from '../kernel/types';
import type {
  AnimationChannel,
  AnimationResult,
  AnimationResultReason,
  AnimationRun,
} from '../kernel/animation';
import { createCanvasController } from './controller';
import type { AnimationDriver, EntryRunOptions, EntryTargets, FlyPlan } from './controller-types';

/** 假驱动：录参 + 可控收尾（auto=false 时手动 abort/完成）。 */
interface FakeDriver extends AnimationDriver {
  entries: { targets: EntryTargets; options: EntryRunOptions }[];
  flies: FlyPlan[];
  aborts: { reason: AnimationResultReason; channel?: AnimationChannel }[];
  runs: AnimationRun[];
  settleAll(result: AnimationResult): void;
}

/** 可收尾假 run（auto=true 立即完成；false 等 abort/settleAll）。 */
function createFakeRun(
  driver: FakeDriver,
  channel: AnimationChannel,
  settles: ((result: AnimationResult) => void)[],
  auto: boolean,
): AnimationRun {
  let settle!: (result: AnimationResult) => void;
  const finished = new Promise<AnimationResult>((resolve) => {
    settle = resolve;
  });
  settles.push(settle);
  const run: AnimationRun = {
    channel,
    finished,
    abort(reason) {
      settle({ completed: false, reason });
    },
  };
  if (auto) settle({ completed: true });
  driver.runs.push(run);
  return run;
}

function createFakeDriver(auto = true): FakeDriver {
  const settles: ((result: AnimationResult) => void)[] = [];
  const later = (channel: AnimationChannel): AnimationRun =>
    createFakeRun(driver, channel, settles, auto);
  const driver: FakeDriver = {
    entries: [],
    flies: [],
    aborts: [],
    runs: [],
    entry(targets, options) {
      driver.entries.push({ targets, options });
      return later('graph');
    },
    fly(plan) {
      driver.flies.push(plan);
      return later('graph');
    },
    lift() {
      return later('lift');
    },
    abort(reason, channel) {
      driver.aborts.push({ reason, channel });
    },
    settleAll(result) {
      for (const settle of settles) settle(result);
    },
  };
  return driver;
}

const registry = createNodeRegistry([
  {
    typeId: 'step',
    label: '步骤',
    inputs: [{ portId: 'in', label: '入' }],
    outputs: [{ portId: 'out', label: '出' }],
  },
]);

/** 基线：a(10,10) → b(300,10)；边 e1。 */
function baseGraph(): CanvasGraphState {
  return {
    ...createGraph(),
    nodes: [
      { id: 'a', typeId: 'step', x: 10, y: 10, data: {} },
      { id: 'b', typeId: 'step', x: 300, y: 10, data: {} },
    ],
    edges: [{ id: 'e1', from: { nodeId: 'a', portId: 'out' }, to: { nodeId: 'b', portId: 'in' } }],
  };
}

function mountController(initialGraph = createGraph()) {
  return createCanvasController({ registry, initialGraph });
}

describe('applyExternal 重载两形（票 12 入口一：入场糖）', () => {
  it('不带 options 保持 void：无 run、图照变（存量零变化）', () => {
    const controller = mountController();
    const driver = createFakeDriver();
    controller.animationDriver = driver;
    const returned = controller.applyExternal({
      nodes: { upsert: [{ id: 'a', typeId: 'step', x: 0, y: 0 }] },
    });
    expect(returned).toBeUndefined();
    expect(controller.getState().nodes.map((n) => n.id)).toEqual(['a']);
    expect(driver.entries).toHaveLength(0);
  });

  it('{animate:true}：目标=吸收后根态 id 差集（新增节点/边、并集矩形），camera 缺省 true', async () => {
    const controller = mountController(baseGraph());
    const driver = createFakeDriver();
    controller.animationDriver = driver;
    const done = controller.applyExternal(
      {
        nodes: {
          upsert: [
            { id: 'c', typeId: 'step', x: 600, y: 200 },
            { id: 'd', typeId: 'step', x: 800, y: 400 },
          ],
        },
        edges: {
          upsert: [
            { id: 'e2', from: { nodeId: 'b', portId: 'out' }, to: { nodeId: 'c', portId: 'in' } },
          ],
        },
      },
      { animate: true },
    );
    expect(done).toBeInstanceOf(Promise);
    await expect(done).resolves.toEqual({ completed: true });
    expect(driver.entries).toHaveLength(1);
    const { targets, options } = driver.entries[0]!;
    expect(targets.nodes).toEqual(['c', 'd']);
    expect(targets.edges).toEqual(['e2']);
    expect(targets.removedNodes).toEqual([]);
    expect(targets.removedEdges).toEqual([]);
    // step 型 160×48：包围盒 (600,200)–(960,448)
    expect(targets.rect).toEqual({ minX: 600, minY: 200, maxX: 960, maxY: 448 });
    expect(options).toEqual({}); // camera 缺省 true 由驱动解释（不重复默认值）
  });

  it('删节点：removedNodes 取反集；相机开关可关（{camera:false} 透传）', async () => {
    const controller = mountController(baseGraph());
    const driver = createFakeDriver();
    controller.animationDriver = driver;
    await controller.applyExternal({ nodes: { remove: ['b'] } }, { animate: { camera: false } });
    expect(driver.entries[0]!.targets.removedNodes).toEqual(['b']);
    expect(driver.entries[0]!.targets.removedEdges).toEqual(['e1']);
    expect(driver.entries[0]!.options).toEqual({ camera: false });
  });

  it('保留型节点与机器边不进名单', async () => {
    const subgraph: CanvasGraphState['subgraphs'][number] = {
      id: 'p',
      name: '子图',
      inputs: [],
      outputs: [],
      nodes: [],
      edges: [],
      groups: [],
    };
    const graph: CanvasGraphState = {
      ...createGraph(),
      nodes: [
        { id: 'b', typeId: 'step', x: 0, y: 0, data: {} },
        { id: 'p', typeId: 'fl:subgraph', x: 300, y: 0, data: {} },
      ],
      edges: [{ id: 'e', from: { nodeId: 'b', portId: 'out' }, to: { nodeId: 'p', portId: 'in' } }],
      subgraphs: [subgraph],
    };
    const controller = mountController(graph);
    const driver = createFakeDriver();
    controller.animationDriver = driver;
    await controller.applyExternal({ nodes: { remove: ['b'] } }, { animate: true });
    expect(driver.entries[0]!.targets.removedNodes).toEqual(['b']);
    expect(driver.entries[0]!.targets.removedEdges).toEqual([]);
  });

  it('空目标（纯 data 更新）→ instant，不立 run', async () => {
    const controller = mountController(baseGraph());
    const driver = createFakeDriver();
    controller.animationDriver = driver;
    const result = await controller.applyExternal(
      { nodes: { upsert: [{ id: 'a', data: { v: 1 } }] } },
      { animate: true },
    );
    expect(result).toEqual({ completed: true, instant: true });
    expect(driver.entries).toHaveLength(0);
  });

  it('无驱动层（无头/jsdom）：图照应用，Promise 立即 instant', async () => {
    const controller = mountController();
    const result = await controller.applyExternal(
      { nodes: { upsert: [{ id: 'a', typeId: 'step', x: 0, y: 0 }] } },
      { animate: true },
    );
    expect(result).toEqual({ completed: true, instant: true });
    expect(controller.getState().nodes).toHaveLength(1);
  });

  it('signal 已取消：图照应用，resolve aborted（不调入口）', async () => {
    const controller = mountController();
    const driver = createFakeDriver();
    controller.animationDriver = driver;
    const abort = new AbortController();
    abort.abort();
    const result = await controller.applyExternal(
      { nodes: { upsert: [{ id: 'a', typeId: 'step', x: 0, y: 0 }] } },
      { animate: true, signal: abort.signal },
    );
    expect(result).toEqual({ completed: false, reason: 'aborted' });
    expect(controller.getState().nodes).toHaveLength(1);
    expect(driver.entries).toHaveLength(0);
  });

  it('signal 取消在途 run：run.abort(aborted) 收尾，Promise resolve aborted', async () => {
    const controller = mountController();
    const driver = createFakeDriver(false);
    controller.animationDriver = driver;
    const abort = new AbortController();
    const done = controller.applyExternal(
      { nodes: { upsert: [{ id: 'a', typeId: 'step', x: 0, y: 0 }] } },
      { animate: true, signal: abort.signal },
    );
    abort.abort();
    await expect(done).resolves.toEqual({ completed: false, reason: 'aborted' });
  });
});

describe('applyExternalGraph / applyGraph 重载（票 12 入口一同款）', () => {
  it('整图门 {animate:true}：差集来自整图差分，别名与主名同效', async () => {
    const controller = mountController();
    const driver = createFakeDriver();
    controller.animationDriver = driver;
    const graph = {
      nodes: [{ id: 'a', typeId: 'step', x: 0, y: 0 }],
      edges: [],
      groups: [],
    };
    await controller.applyExternalGraph(graph, { animate: true });
    expect(driver.entries[0]!.targets.nodes).toEqual(['a']);
    await controller.applyGraph(
      { nodes: [{ id: 'b', typeId: 'step', x: 300, y: 0 }], edges: [], groups: [] },
      { animate: true },
    );
    expect(driver.entries[1]!.targets.nodes).toEqual(['b']);
    expect(driver.entries[1]!.targets.removedNodes).toEqual(['a']);
  });
});

describe('controller.animate（入口二：自由飞行）', () => {
  it('有驱动：交给 driver.fly 并透传结果；无驱动 instant', async () => {
    const controller = mountController();
    const plan: FlyPlan = { to: { kind: 'ids', ids: ['a'] }, scale: 1.4, duration: 600 };
    await expect(controller.animate(plan)).resolves.toEqual({ completed: true, instant: true });
    const driver = createFakeDriver();
    controller.animationDriver = driver;
    await expect(controller.animate(plan)).resolves.toEqual({ completed: true });
    expect(driver.flies).toEqual([plan]);
  });

  it('signal 已取消 → aborted 且不调 driver', async () => {
    const controller = mountController();
    const driver = createFakeDriver();
    controller.animationDriver = driver;
    const abort = new AbortController();
    abort.abort();
    const result = await controller.animate(
      { to: { kind: 'point', x: 1, y: 2 } },
      {
        signal: abort.signal,
      },
    );
    expect(result).toEqual({ completed: false, reason: 'aborted' });
    expect(driver.flies).toHaveLength(0);
  });
});

describe('口径与旁挂面', () => {
  it('viewportLimits 只读暴露（options 同源）；animationDriver 可赋值清空', () => {
    const controller = createCanvasController({
      registry,
      viewportLimits: { minScale: 0.2, maxScale: 3 },
    });
    expect(controller.viewportLimits).toEqual({ minScale: 0.2, maxScale: 3 });
    const driver = createFakeDriver();
    controller.animationDriver = driver;
    expect(controller.animationDriver).toBe(driver);
    controller.animationDriver = undefined;
    expect(controller.animationDriver).toBeUndefined();
  });

  it('本地编辑不播：addNode/placeNode/moveNode/removeNode/setNodeData 零 driver 调用', () => {
    const controller = mountController(baseGraph());
    const driver = createFakeDriver();
    controller.animationDriver = driver;
    controller.addNode({ id: 'x', typeId: 'step', x: 0, y: 0, data: {} });
    controller.placeNode('step', 100, 100);
    controller.moveNode('a', 20, 20);
    controller.setNodeData('a', { v: 1 });
    controller.removeNode('x');
    expect(driver.entries).toHaveLength(0);
    expect(driver.flies).toHaveLength(0);
  });

  it('动画不写 node.data / 快照 / semanticHash（图值语义原样）', async () => {
    const controller = mountController(baseGraph());
    controller.animationDriver = createFakeDriver();
    const before = controller.getState().nodes.map((n) => n.data);
    await controller.applyExternal(
      { nodes: { upsert: [{ id: 'c', typeId: 'step', x: 500, y: 0 }] } },
      { animate: true },
    );
    expect(
      controller
        .getState()
        .nodes.slice(0, 2)
        .map((n) => n.data),
    ).toEqual(before);
  });
});
