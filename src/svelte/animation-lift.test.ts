// @vitest-environment jsdom
// 渲染层驱动的抬升效果（票 22，21 §4）：lift 频道独立 run、卡片/背板 inline 帧写入
// 与撤净、关档/零时长的 instant、openLift 的 lift 开关与配置起点读。时间走假
// performance.now + 假 setTimeout（FrameClock 无 rAF 回落），逐帧可读。
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createGraph } from '../kernel/graph';
import { createNodeRegistry } from '../kernel/registry';
import type { CanvasGraphState } from '../kernel/types';
import type { AnimationConfig } from '../kernel/animation';
import type { LiftProp } from './lift-props';
import { createCanvasController, type CanvasController } from './controller';
import { createAnimationDriver, type RendererAnimationDriver } from './animation-driver';

const registry = createNodeRegistry([
  {
    typeId: 'shot',
    label: '截图',
    chrome: 'content',
    defaultSize: { width: 320, height: 240 },
    inputs: [],
    outputs: [],
  },
]);

function baseGraph(): CanvasGraphState {
  return {
    ...createGraph(),
    nodes: [{ id: 'a', typeId: 'shot', x: 40, y: 60, data: {} }],
  };
}

interface Stage {
  card: HTMLElement;
  backdrop: HTMLElement;
}

function mountStage(): Stage {
  const root = document.createElement('div');
  const backdrop = document.createElement('div');
  backdrop.setAttribute('data-fl-lift-backdrop', '');
  const card = document.createElement('div');
  card.setAttribute('data-fl-lift', '');
  root.append(backdrop, card);
  document.body.appendChild(root);
  return { card, backdrop };
}

let clock = 0;

function makeDriver(
  stage: Stage | undefined,
  lift: LiftProp | undefined,
  config: AnimationConfig = {},
) {
  const controller: CanvasController = createCanvasController({
    registry,
    initialGraph: baseGraph(),
  });
  controller.viewSize.set({ width: 1280, height: 800 });
  const driver: RendererAnimationDriver = createAnimationDriver({
    controller,
    root: () => stage?.card.parentElement ?? undefined,
    config: () => config,
    edgeShape: () => undefined,
    edgeJump: () => false,
    liftOptions: () => lift,
  });
  return { controller, driver };
}

beforeEach(() => {
  clock = 0;
  vi.useFakeTimers();
  vi.stubGlobal('requestAnimationFrame', undefined);
  vi.stubGlobal('performance', { now: () => clock });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  document.body.replaceChildren();
});

describe('lift 频道与帧写入（flip 缺省）', () => {
  it('起 run 即写起点帧（origin 0 0 / 背板 0）；到点撤净并摘频道', async () => {
    const stage = mountStage();
    const { driver } = makeDriver(stage, true, { lift: { duration: 640 } });
    const run = driver.openLift({ id: 'a', typeId: 'shot', x: 40, y: 60, data: {} });
    expect(driver.runOf('lift')).toBe(run);
    expect(stage.card.style.transformOrigin).toBe('0 0');
    expect(stage.card.style.transform).toContain('translate(');
    expect(stage.card.style.transform).toContain('scale(');
    expect(stage.backdrop.style.opacity).toBe('0');
    clock = 320;
    vi.advanceTimersByTime(16);
    expect(stage.card.style.transform).toContain('translate(');
    clock = 700;
    vi.advanceTimersByTime(16);
    await expect(run.finished).resolves.toEqual({ completed: true });
    expect(stage.card.style.transform).toBe('');
    expect(stage.card.style.transformOrigin).toBe('');
    expect(stage.card.style.opacity).toBe('');
    expect(stage.backdrop.style.opacity).toBe('');
    expect(driver.runOf('lift')).toBeUndefined();
  });

  it('grow/center 用中心 origin；abort 保留末帧（退场从当前视觉淡出）', async () => {
    const stage = mountStage();
    const { driver } = makeDriver(stage, true, { lift: { shape: 'grow' } });
    const run = driver.openLift({ id: 'a', typeId: 'shot', x: 40, y: 60, data: {} });
    expect(stage.card.style.transformOrigin).toBe('center');
    const transform = stage.card.style.transform;
    run.abort('aborted');
    await expect(run.finished).resolves.toEqual({ completed: false, reason: 'aborted' });
    expect(stage.card.style.transform).toBe(transform);
    expect(stage.card.style.transform).toContain('scale(');
    expect(stage.card.style.opacity).toBe('0.35'); // grow 起点 opacity
  });

  it('同频道新 run 顶替旧 run（superseded），不同频道互不打断', async () => {
    const stage = mountStage();
    const { controller, driver } = makeDriver(stage, true, { lift: { duration: 640 } });
    const entry = driver.entry({ nodes: [], edges: [], removedNodes: [], removedEdges: [] }, {});
    const first = driver.openLift({ id: 'a', typeId: 'shot', x: 40, y: 60, data: {} });
    const second = driver.openLift({ id: 'a', typeId: 'shot', x: 40, y: 60, data: {} });
    await expect(first.finished).resolves.toEqual({ completed: false, reason: 'superseded' });
    expect(driver.runOf('lift')).toBe(second);
    expect(controller.getState().nodes).toHaveLength(1);
    second.abort('aborted');
    entry.abort('aborted');
  });
});

describe('关档与零时长（instant，不刷 DOM）', () => {
  it("mode:'none' / duration 0 / lift 关 → instant，无 inline 覆写", async () => {
    const stage = mountStage();
    const none = makeDriver(stage, true, { mode: 'none' });
    await expect(
      none.driver.openLift({ id: 'a', typeId: 'shot', x: 40, y: 60, data: {} }).finished,
    ).resolves.toEqual({ completed: true, instant: true });
    expect(stage.card.style.transform).toBe('');
    const zero = makeDriver(stage, true, { lift: { duration: 0 } });
    await expect(
      zero.driver.openLift({ id: 'a', typeId: 'shot', x: 40, y: 60, data: {} }).finished,
    ).resolves.toEqual({ completed: true, instant: true });
    const off = makeDriver(stage, undefined, {});
    await expect(
      off.driver.openLift({ id: 'a', typeId: 'shot', x: 40, y: 60, data: {} }).finished,
    ).resolves.toEqual({ completed: true, instant: true });
  });

  it('change config only affects next run（request 配置在起点缓存）', async () => {
    const stage = mountStage();
    let config: AnimationConfig = { lift: { duration: 640 } };
    const controller = createCanvasController({ registry, initialGraph: baseGraph() });
    controller.viewSize.set({ width: 1280, height: 800 });
    const driver = createAnimationDriver({
      controller,
      root: () => stage.card.parentElement ?? undefined,
      config: () => config,
      edgeShape: () => undefined,
      edgeJump: () => false,
      liftOptions: () => true,
    });
    const first = driver.openLift({ id: 'a', typeId: 'shot', x: 40, y: 60, data: {} });
    config = { lift: { duration: 1 } };
    clock = 400;
    vi.advanceTimersByTime(16);
    // 第一次 run 仍按 640：400ms 时未完成
    expect(driver.runOf('lift')).toBe(first);
    first.abort('aborted');
    clock = 500;
    const second = driver.openLift({ id: 'a', typeId: 'shot', x: 40, y: 60, data: {} });
    clock = 520;
    vi.advanceTimersByTime(16);
    await expect(second.finished).resolves.toEqual({ completed: true });
  });
});
