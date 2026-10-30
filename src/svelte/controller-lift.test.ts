/** controller 抬升侧车（票 22，21 §4/§7/§9B）：lift/closeLift/getLiftedId 加性面、
 * 无效 lift = noop 零通知、开场 run 的 Promise 收口（completed/aborted/superseded/
 * instant）、同节点重激活 no-op、切换瞬时、节点删除/切容器/undo 的瞬时清场、
 * applyExternal 不冲侧车、零图数据污染。node 环境直测（驱动用假体）。 */
import { describe, expect, it } from 'vitest';
import { createGraph } from '../kernel/graph';
import { createNodeRegistry } from '../kernel/registry';
import type { CanvasGraphState, CanvasNode } from '../kernel/types';
import type {
  AnimationChannel,
  AnimationResult,
  AnimationResultReason,
  AnimationRun,
} from '../kernel/animation';
import { createCanvasController } from './controller';
import type { AnimationDriver } from './controller-types';

const registry = createNodeRegistry([
  {
    typeId: 'shot',
    label: '截图',
    chrome: 'content',
    defaultSize: { width: 320, height: 240 },
    inputs: [],
    outputs: [],
  },
  {
    typeId: 'step',
    label: '步骤',
    inputs: [],
    outputs: [],
  },
]);

function graphWith(a: CanvasNode, extra: CanvasNode[] = []): CanvasGraphState {
  return { ...createGraph(), nodes: [a, ...extra] };
}

function contentNode(id = 'a', over: Partial<CanvasNode> = {}): CanvasNode {
  return { id, typeId: 'shot', x: 0, y: 0, data: {}, ...over };
}

/** 假驱动：openLift 录参并交可控 run；其余频道同接口。 */
interface FakeDriver extends AnimationDriver {
  lifted: CanvasNode[];
  openLift(node: CanvasNode): AnimationRun;
  settleAll(result: AnimationResult): void;
  runCount(): number;
}

function createFakeDriver(): FakeDriver {
  const settles = new Set<(result: AnimationResult) => void>();
  let runs = 0;
  const makeRun = (channel: AnimationChannel): AnimationRun => {
    runs += 1;
    let settle!: (result: AnimationResult) => void;
    const finished = new Promise<AnimationResult>((resolve) => {
      settle = resolve;
    });
    settles.add(settle);
    return {
      channel,
      finished,
      abort(reason: AnimationResultReason) {
        settle({ completed: false, reason });
      },
    };
  };
  const driver: FakeDriver = {
    lifted: [],
    settleAll(result) {
      for (const settle of [...settles]) settle(result);
      settles.clear();
    },
    runCount: () => runs,
    entry: () => makeRun('graph'),
    fly: () => makeRun('graph'),
    lift: () => makeRun('lift'),
    openLift(node: CanvasNode) {
      driver.lifted.push(node);
      return makeRun('lift');
    },
    abort() {
      /* 测试不消费 */
    },
  };
  return driver;
}

function mount(node: CanvasNode = contentNode()) {
  const controller = createCanvasController({
    registry,
    initialGraph: graphWith(node),
  });
  const driver = createFakeDriver();
  controller.animationDriver = driver;
  let notifies = 0;
  controller.subscribe(() => {
    notifies += 1;
  });
  return {
    controller,
    driver,
    notifications: () => notifies,
    reset: () => {
      notifies = 0;
    },
  };
}

describe('lift 有效性（noop 零状态变化零通知）', () => {
  it('未知 id / 非 content 档 / 保留型 / 不在当前容器 → noop', async () => {
    const m = mount(contentNode('a', { x: 0 }));
    m.controller.addNode({ id: 'b', typeId: 'step', x: 400, y: 0, data: {} });
    m.reset();
    await expect(m.controller.lift('missing')).resolves.toEqual({
      completed: false,
      reason: 'noop',
    });
    await expect(m.controller.lift('b')).resolves.toEqual({ completed: false, reason: 'noop' });
    expect(m.notifications()).toBe(0);
    expect(m.driver.lifted).toHaveLength(0);
    expect(m.controller.getLiftedId()).toBeUndefined();
    // 切容器后原节点不在当前视图：noop（转换把 a 迁入子图记录）
    m.controller.dispatchInput({ type: 'pointer-down', x: 5, y: 5, button: 0, modifiers: [] });
    m.controller.dispatchInput({ type: 'pointer-up', x: 5, y: 5, modifiers: [] });
    expect(m.controller.convertSelectionToSubgraph()).toBe(true);
    m.reset();
    await expect(m.controller.lift('a')).resolves.toEqual({ completed: false, reason: 'noop' });
    expect(m.notifications()).toBe(0);
  });

  it('保留型节点（子图占位）无效', async () => {
    const m = mount();
    m.controller.dispatchInput({ type: 'pointer-down', x: 5, y: 5, button: 0, modifiers: [] });
    m.controller.dispatchInput({ type: 'pointer-up', x: 5, y: 5, modifiers: [] });
    m.controller.convertSelectionToSubgraph();
    const placeholder = m.controller.getState().nodes[0]!;
    expect(placeholder.typeId).toBe('fl:subgraph');
    m.reset();
    await expect(m.controller.lift(placeholder.id)).resolves.toEqual({
      completed: false,
      reason: 'noop',
    });
    expect(m.notifications()).toBe(0);
  });
});

describe('开场 run（open / reactivate / switch / close）', () => {
  it('有效 lift：侧车置位、恰一次通知、返回开场 run 的 finished', async () => {
    const m = mount();
    m.reset();
    const done = m.controller.lift('a');
    expect(m.controller.getLiftedId()).toBe('a');
    expect(m.notifications()).toBe(1);
    expect(m.driver.lifted.map((n) => n.id)).toEqual(['a']);
    expect(m.controller.getSelectionState().selected.size).toBe(0); // 不改选区
    m.driver.settleAll({ completed: true });
    await expect(done).resolves.toEqual({ completed: true });
  });

  it('重激活同一节点：在途返回同一 finished、完成之后 instant——零新 run 零通知', async () => {
    const m = mount();
    m.reset();
    const first = m.controller.lift('a');
    const again = m.controller.lift('a');
    expect(again).toBe(first);
    expect(m.driver.runCount()).toBe(1);
    expect(m.notifications()).toBe(1);
    m.driver.settleAll({ completed: true });
    await first;
    await expect(m.controller.lift('a')).resolves.toEqual({ completed: true, instant: true });
    expect(m.driver.runCount()).toBe(1);
    expect(m.notifications()).toBe(1);
  });

  it('开着时 lift(id2)：瞬时换内容、旧开场 run superseded、恰一次通知', async () => {
    const m = mount(contentNode('a'));
    m.controller.addNode(contentNode('b', { x: 800 }));
    m.reset();
    const first = m.controller.lift('a');
    const switched = m.controller.lift('b');
    expect(m.controller.getLiftedId()).toBe('b');
    expect(m.notifications()).toBe(2); // 开 a 一次 + 切 b 一次（reset 后）
    await expect(first).resolves.toEqual({ completed: false, reason: 'superseded' });
    await expect(switched).resolves.toEqual({ completed: true, instant: true });
    expect(m.driver.lifted.map((n) => n.id)).toEqual(['a']);
  });

  it('closeLift 中途收起：aborted、getLiftedId 立即 undefined、恰一次通知；重复 close 零通知', async () => {
    const m = mount();
    m.reset();
    const done = m.controller.lift('a');
    m.reset();
    m.controller.closeLift();
    expect(m.controller.getLiftedId()).toBeUndefined();
    expect(m.notifications()).toBe(1);
    await expect(done).resolves.toEqual({ completed: false, reason: 'aborted' });
    m.reset();
    m.controller.closeLift();
    expect(m.notifications()).toBe(0);
  });
});

describe('失效清场与旁挂纪律', () => {
  it('node 删除（命令路）→ aborted + 清侧车；恰一次通知', async () => {
    const m = mount();
    const done = m.controller.lift('a');
    m.reset();
    m.controller.removeNode('a');
    expect(m.controller.getLiftedId()).toBeUndefined();
    expect(m.notifications()).toBe(1);
    await expect(done).resolves.toEqual({ completed: false, reason: 'aborted' });
  });

  it('undo 移除节点 → aborted + 清侧车', async () => {
    const m = mount();
    m.controller.addNode(contentNode('b', { x: 500 }));
    const done = m.controller.lift('b');
    m.controller.undo();
    expect(m.controller.getLiftedId()).toBeUndefined();
    await expect(done).resolves.toEqual({ completed: false, reason: 'aborted' });
  });

  it('切容器（转为子图）→ aborted + 清侧车', async () => {
    const m = mount();
    const done = m.controller.lift('a');
    m.controller.dispatchInput({ type: 'pointer-down', x: 5, y: 5, button: 0, modifiers: [] });
    m.controller.dispatchInput({ type: 'pointer-up', x: 5, y: 5, modifiers: [] });
    m.controller.convertSelectionToSubgraph();
    expect(m.controller.getLiftedId()).toBeUndefined();
    await expect(done).resolves.toEqual({ completed: false, reason: 'aborted' });
  });

  it('applyExternal 数据更新不冲侧车；删节点才清', async () => {
    const m = mount();
    m.controller.lift('a');
    m.controller.applyExternal({
      nodes: { upsert: [{ id: 'a', typeId: 'shot', x: 0, y: 0, data: { caption: 'new' } }] },
    });
    expect(m.controller.getLiftedId()).toBe('a');
    m.controller.applyExternal({ nodes: { remove: ['a'] } });
    expect(m.controller.getLiftedId()).toBeUndefined();
  });

  it('侧车不进 getState/toUiFormat：lift 前后图与 UI 格式零变化', () => {
    const m = mount();
    const before = JSON.stringify(m.controller.toUiFormat());
    m.controller.lift('a');
    expect(JSON.stringify(m.controller.toUiFormat())).toBe(before);
    expect(Object.keys(m.controller.getState()).sort()).toEqual(
      ['edges', 'groups', 'nodes', 'subgraphs'].sort(),
    );
  });

  it('无驱动层：状态开、Promise instant；close 照常回 undefined', async () => {
    const controller = createCanvasController({
      registry,
      initialGraph: graphWith(contentNode()),
    });
    let notifies = 0;
    controller.subscribe(() => {
      notifies += 1;
    });
    await expect(controller.lift('a')).resolves.toEqual({ completed: true, instant: true });
    expect(controller.getLiftedId()).toBe('a');
    expect(notifies).toBe(1);
  });
});
