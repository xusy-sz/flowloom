/** 渲染层动画驱动·状态机面（票 12）：节点窗口编排/位移向量/退场时长、配置按 run
 * 缓存、减动探针惰性、频道 run 句柄——node 环境（无 DOM 根）直测；DOM 视觉归
 * CanvasViewAnimation 的 jsdom 面与 06 原型。 */
import { afterEach, describe, expect, it } from 'vitest';
import { addEdge, addNode, createGraph } from '../kernel/index';
import { createNodeRegistry } from '../kernel/registry';
import type { CanvasGraphState } from '../kernel/types';
import type { AnimationConfig } from '../kernel/animation';
import { createCanvasController, type CanvasController } from './controller';
import { createAnimationDriver, type RendererAnimationDriver } from './animation-driver';

const registry = createNodeRegistry([
  {
    typeId: 'step',
    label: '步骤',
    inputs: [{ portId: 'in', label: '入' }],
    outputs: [{ portId: 'out', label: '出' }],
  },
]);

function baseGraph(): CanvasGraphState {
  let graph = createGraph();
  graph = addNode(graph, { id: 'a', typeId: 'step', x: 10, y: 10, data: {} });
  graph = addNode(graph, { id: 'b', typeId: 'step', x: 300, y: 10, data: {} });
  return addEdge(graph, {
    id: 'e1',
    from: { nodeId: 'a', portId: 'out' },
    to: { nodeId: 'b', portId: 'in' },
  });
}

function setup(config: AnimationConfig = {}) {
  const controller: CanvasController = createCanvasController({
    registry,
    initialGraph: baseGraph(),
  });
  let current: AnimationConfig = config;
  const driver: RendererAnimationDriver = createAnimationDriver({
    controller,
    root: () => undefined,
    config: () => current,
    edgeShape: () => undefined,
    edgeJump: () => false,
  });
  return {
    controller,
    driver,
    setConfig: (next: AnimationConfig) => {
      current = next;
    },
  };
}

function targets(nodes: string[], removedNodes: string[] = []) {
  return { nodes, edges: [], removedNodes, removedEdges: [] };
}

afterEach(() => {
  // 减动探针是全局桩：逐个用例自清（jsdom/node 原生无 matchMedia）。
  delete (globalThis as { matchMedia?: unknown }).matchMedia;
});

describe('节点窗口编排（05 §4 错峰次序 = (y,x,id) 升序）', () => {
  it('窗口起点按序递增 stagger；进场吃 node.duration、退场吃 exitDuration', () => {
    const { driver } = setup({ node: { duration: 100, stagger: 60, exitDuration: 25 } });
    const run = driver.entry(targets(['b', 'a'], ['b']), {});
    const first = driver.nodeTransitionParams('a');
    const second = driver.nodeTransitionParams('b');
    expect(first.in.duration).toBe(100);
    expect(second.in.duration).toBe(100);
    // nodeStart = 320 + 600×0.35 = 530；a 在前（x 小）
    expect(first.in.delay).toBeGreaterThan(500);
    expect(Math.abs(second.in.delay - first.in.delay - 60)).toBeLessThan(5);
    expect(second.out.duration).toBe(25);
    expect(first.out.duration).toBe(0);
    run.abort('aborted');
    expect(driver.nodeTransitionParams('a')).toEqual({
      in: { duration: 0, delay: 0, easing: expect.any(Function), offsetX: 0, offsetY: 0 },
      out: { duration: 0 },
    });
  });

  it('style:offset 起点 = 入边邻居方向 × offset（无入边向左）', () => {
    const { driver, controller } = setup({ node: { style: 'offset', offset: 10 } });
    controller.addNode({ id: 'c', typeId: 'step', x: 0, y: 300, data: {} });
    controller.addEdge({
      id: 'e2',
      from: { nodeId: 'c', portId: 'out' },
      to: { nodeId: 'a', portId: 'in' },
    });
    const run = driver.entry(targets(['a']), {});
    const params = driver.nodeTransitionParams('a');
    // c 中心 (80,324)；a 中心 (90,34) → 方向左偏下
    expect(params.in.offsetX).toBeLessThan(0);
    expect(params.in.offsetY).toBeGreaterThan(0);
    expect(Math.hypot(params.in.offsetX, params.in.offsetY)).toBeCloseTo(10, 5);
    run.abort('aborted');
  });

  it('pin 名单 = 新增 ∪ 退场（票 15 剔除缝）', () => {
    const { driver } = setup();
    const run = driver.entry(targets(['a'], ['b']), {});
    expect([...driver.pinnedNodeIds()].sort()).toEqual(['a', 'b']);
    run.abort('aborted');
    expect(driver.pinnedNodeIds().size).toBe(0);
  });

  it('边 pin 名单 = 本批新增 ∪ 退场边；run 结束解除（票 15 剔除缝）', () => {
    const { driver } = setup();
    const run = driver.entry(
      { nodes: [], edges: ['e1'], removedNodes: [], removedEdges: ['e2'] },
      {},
    );
    expect([...driver.pinnedEdgeIds()].sort()).toEqual(['e1', 'e2']);
    run.abort('aborted');
    expect(driver.pinnedEdgeIds().size).toBe(0);
    const nodeOnly = driver.entry(targets(['a']), {});
    expect(driver.pinnedEdgeIds().size).toBe(0);
    nodeOnly.abort('aborted');
  });

  it('subscribeRuns：run 起与 settle 各一次；退订后不再通知（票 15 复核）', () => {
    const { driver } = setup({ node: { duration: 100 } });
    let calls = 0;
    const off = driver.subscribeRuns(() => {
      calls += 1;
    });
    const run = driver.entry(targets(['a']), {});
    expect(calls).toBe(1);
    run.abort('aborted');
    expect(calls).toBe(2);
    off();
    const again = driver.entry(targets(['a']), {});
    again.abort('aborted');
    expect(calls).toBe(2);
  });
});

describe('配置按 run 缓存（改配置只影响下一次）', () => {
  it('第二次 run 读到新 node.duration（第一次的窗口不回改）', () => {
    const { driver, setConfig } = setup({ node: { duration: 100 } });
    const first = driver.entry(targets(['a']), {});
    expect(driver.nodeTransitionParams('a').in.duration).toBe(100);
    setConfig({ node: { duration: 900 } });
    expect(driver.nodeTransitionParams('a').in.duration).toBe(100); // 在途 run 不受影响
    first.abort('aborted');
    const second = driver.entry(targets(['a']), {});
    expect(driver.nodeTransitionParams('a').in.duration).toBe(900);
    second.abort('aborted');
  });
});

describe('关档与减动（run 开始时惰性探针）', () => {
  it("mode:'none' → instant，不立 run、过渡参数全零", async () => {
    const { driver } = setup({ mode: 'none' });
    const run = driver.entry(targets(['a']), {});
    await expect(run.finished).resolves.toEqual({ completed: true, instant: true });
    expect(driver.runOf('graph')).toBeUndefined();
    expect(driver.nodeTransitionParams('a').in.duration).toBe(0);
  });

  it("mode:'system' + matchMedia 命中减动 → instant；未命中照常立 run", async () => {
    (globalThis as { matchMedia?: unknown }).matchMedia = () => ({ matches: true });
    const reduced = setup({ mode: 'system' });
    await expect(reduced.driver.entry(targets(['a']), {}).finished).resolves.toEqual({
      completed: true,
      instant: true,
    });
    (globalThis as { matchMedia?: unknown }).matchMedia = () => ({ matches: false });
    const full = setup({ mode: 'system' });
    const run = full.driver.entry(targets(['a']), {});
    expect(full.driver.runOf('graph')).toBe(run);
    run.abort('aborted');
  });
});

describe('频道 run 句柄', () => {
  it('同频道顶替 superseded；abort 收尾 aborted；lift 频道独立开/顶替', async () => {
    const { driver } = setup();
    const first = driver.entry(targets(['a']), {});
    const second = driver.entry(targets(['a']), {});
    await expect(first.finished).resolves.toEqual({ completed: false, reason: 'superseded' });
    expect(driver.runOf('graph')).toBe(second);
    second.abort('aborted');
    await expect(second.finished).resolves.toEqual({ completed: false, reason: 'aborted' });
    const lift = driver.lift({
      nodeId: 'a',
      from: { x: 0, y: 0, width: 10, height: 10 },
      to: { x: 0, y: 0, width: 10, height: 10 },
      viewSize: { width: 100, height: 100 },
      config: {
        shape: 'flip',
        duration: 640,
        easing: 'spring',
        exitDuration: 160,
        fromScale: 0.94,
      },
    });
    expect(driver.runOf('lift')).toBe(lift);
    lift.abort('aborted');
    await expect(lift.finished).resolves.toEqual({ completed: false, reason: 'aborted' });
  });
});
