// @vitest-environment jsdom
// CanvasView 动画挂载缝（票 12，吃 05 §8 + 21 §9 B 的入场/镜头面）：jsdom 只钉
// 「计划生成/状态机」——关档/全零时长的同步收尾、无 WAAPI 调用、run 生命周期
// （superseded/aborted/disposed）、镜头被用户接管、退场不 await、本地编辑不播、
// 不传 prop 的存量 DOM 零变化。真手感归 06 原型，不在此假装。
import { describe, expect, it } from 'vitest';
import { flushSync } from 'svelte';
import type { AnimationConfig } from '../kernel/animation';
import {
  installAnimateProbe,
  inlinePresent,
  mountController,
  mountView,
  stableHtml,
} from '../../fixtures/animation-view';

describe('存量零变化与本地编辑不播（05 §9）', () => {
  it('不传 animation prop：DOM 与传缺省配置逐字一致，节点根无 inline opacity/transform', () => {
    const bare = mountView(mountController());
    const baseline = stableHtml(bare.target);
    try {
      expect(bare.node('a')).not.toBeNull();
      expect(inlinePresent(bare.node('a')!)).toEqual([]);
    } finally {
      bare.teardown();
    }
    const configured = mountView(mountController(), {});
    try {
      expect(stableHtml(configured.target)).toBe(baseline);
      expect(inlinePresent(configured.node('a')!)).toEqual([]);
    } finally {
      configured.teardown();
    }
  });

  it('本地编辑（addNode/placeNode）不产生 run：无 pin、无 inline 呈现', () => {
    const view = mountView(mountController(), {});
    try {
      view.controller.addNode({ id: 'x', typeId: 'step', x: 0, y: 0, data: {} });
      view.controller.placeNode('step', 500, 500);
      flushSync();
      expect(view.node('x')).not.toBeNull();
      expect(inlinePresent(view.node('x')!)).toEqual([]);
      const driver = view.controller.animationDriver as
        { pinnedNodeIds(): ReadonlySet<string> } | undefined;
      expect(driver?.pinnedNodeIds().size).toBe(0);
    } finally {
      view.teardown();
    }
  });
});

describe('关档与全零时长（同步收尾，零 WAAPI）', () => {
  it("mode:'none'：DOM 同步增删、不调 element.animate、resolve instant", async () => {
    const probe = installAnimateProbe();
    const view = mountView(mountController(), { mode: 'none' });
    try {
      const result = await view.controller.applyExternal(
        {
          nodes: { upsert: [{ id: 'c', typeId: 'step', x: 600, y: 0 }] },
          edges: {
            upsert: [
              { id: 'e2', from: { nodeId: 'b', portId: 'out' }, to: { nodeId: 'c', portId: 'in' } },
            ],
          },
        },
        { animate: true },
      );
      flushSync();
      expect(result).toEqual({ completed: true, instant: true });
      expect(view.node('c')).not.toBeNull();
      expect(view.edge('e2')).not.toBeNull();
      expect(probe.calls).toHaveLength(0);
      expect(inlinePresent(view.node('c')!)).toEqual([]);
    } finally {
      view.teardown();
      probe.restore();
    }
  });

  it('全零时长配置：run 同步收尾、新增在 DOM、退场 flush 后移除、不调 WAAPI', async () => {
    const probe = installAnimateProbe();
    const zero: AnimationConfig = {
      entryDelay: 0,
      edge: { duration: 0 },
      node: { duration: 0 },
      camera: { duration: 0 },
    };
    const view = mountView(mountController(), zero);
    try {
      const added = await view.controller.applyExternal(
        { nodes: { upsert: [{ id: 'c', typeId: 'step', x: 600, y: 0 }] } },
        { animate: true },
      );
      flushSync();
      expect(added).toEqual({ completed: true, instant: true });
      expect(view.node('c')).not.toBeNull();
      const removed = await view.controller.applyExternal(
        { nodes: { remove: ['b'] } },
        { animate: true },
      );
      flushSync();
      expect(removed).toEqual({ completed: true, instant: true });
      expect(view.node('b')).toBeNull();
      expect(probe.calls).toHaveLength(0);
    } finally {
      view.teardown();
      probe.restore();
    }
  });
});

describe('run 生命周期（频道 + 单条 Promise）', () => {
  it('同频道新 run 顶替旧 run：旧入场 resolve superseded', async () => {
    const view = mountView(mountController(), {});
    try {
      const first = view.controller.applyExternal(
        {
          edges: {
            upsert: [
              { id: 'e2', from: { nodeId: 'b', portId: 'out' }, to: { nodeId: 'a', portId: 'in' } },
            ],
          },
        },
        { animate: true },
      );
      flushSync();
      await view.controller.animate({ to: { kind: 'point', x: 400, y: 200 } });
      await expect(first).resolves.toEqual({ completed: false, reason: 'superseded' });
    } finally {
      view.teardown();
    }
  });

  it('signal 取消在途入场：图已应用、resolve aborted', async () => {
    const view = mountView(mountController(), {});
    try {
      const abort = new AbortController();
      const pending = view.controller.applyExternal(
        {
          edges: {
            upsert: [
              { id: 'e2', from: { nodeId: 'b', portId: 'out' }, to: { nodeId: 'a', portId: 'in' } },
            ],
          },
        },
        { animate: true, signal: abort.signal },
      );
      abort.abort();
      await expect(pending).resolves.toEqual({ completed: false, reason: 'aborted' });
      expect(view.edge('e2')).not.toBeNull();
    } finally {
      view.teardown();
    }
  });

  it('视图卸载：在途入场 resolve disposed，驱动槽清空', async () => {
    const view = mountView(mountController(), {});
    const pending = view.controller.applyExternal(
      {
        edges: {
          upsert: [
            { id: 'e2', from: { nodeId: 'b', portId: 'out' }, to: { nodeId: 'a', portId: 'in' } },
          ],
        },
      },
      { animate: true },
    );
    flushSync();
    view.teardown();
    await expect(pending).resolves.toEqual({ completed: false, reason: 'disposed' });
    expect(view.controller.animationDriver).toBeUndefined();
  });

  it('退场不 await：删节点后 Promise 立刻 instant，DOM 仍留在 outro 中', async () => {
    const probe = installAnimateProbe();
    const view = mountView(mountController(), { node: { exitDuration: 500 } });
    try {
      const removed = view.controller.applyExternal(
        { nodes: { remove: ['b'] } },
        { animate: true },
      );
      await expect(removed).resolves.toEqual({ completed: true, instant: true });
      flushSync();
      expect(view.node('b')).not.toBeNull(); // 退场动画尚未收尾（Promise 不等它）
    } finally {
      view.teardown();
      probe.restore();
    }
  });
});

describe('镜头缓动（05 §5）', () => {
  it('用户滚轮接管：cameraInterrupted:true 且视口停在用户值', async () => {
    const view = mountView(mountController(), {});
    try {
      Object.defineProperty(view.canvas, 'clientWidth', { value: 1000, configurable: true });
      Object.defineProperty(view.canvas, 'clientHeight', { value: 800, configurable: true });
      const pending = view.controller.animate({
        to: { kind: 'point', x: 700, y: 400 },
        duration: 1000,
      });
      await new Promise((resolve) => setTimeout(resolve, 30));
      view.controller.dispatchInput({
        type: 'wheel',
        x: 500,
        y: 400,
        deltaY: -100,
        modifiers: [],
      });
      const userViewport = { ...view.controller.getViewport() };
      await expect(pending).resolves.toEqual({ completed: true, cameraInterrupted: true });
      expect(view.controller.getViewport()).toEqual(userViewport);
    } finally {
      view.teardown();
    }
  });

  it('到达终点：视口精确落在目标（点置中，scale 保持当前）', async () => {
    const view = mountView(mountController(), {});
    try {
      Object.defineProperty(view.canvas, 'clientWidth', { value: 1000, configurable: true });
      Object.defineProperty(view.canvas, 'clientHeight', { value: 800, configurable: true });
      const result = await view.controller.animate({
        to: { kind: 'point', x: 700, y: 400 },
        duration: 40,
      });
      expect(result).toEqual({ completed: true });
      expect(view.controller.getViewport()).toEqual({ scale: 1, offsetX: 200, offsetY: 0 });
    } finally {
      view.teardown();
    }
  });
});
