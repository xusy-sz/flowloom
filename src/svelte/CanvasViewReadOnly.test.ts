// @vitest-environment jsdom
// CanvasView 只读姿态挂载缝（票 14，吃票 08 定稿）：画布根 data-fl-read-only、
// 折叠 chevron 不渲染、内建五型 widget disabled（盒契约高不变、提交兜底 no-op）、
// 自定义 widget/内容组件收加性 readOnly prop、PropertiesPanel/SelectionToolbox
// 观察 controller、双击空白/改名/拖放拦、子图导航与复制保留。翻转收场与 prop
// 绑定语义见 CanvasViewReadOnlyFlip.test.ts。
import { describe, expect, it } from 'vitest';
import { flushSync } from 'svelte';
import type { NodeComponent } from './node-components';
import type { WidgetComponent } from './widgets';
import { FLOWLOOM_NODE_MIME } from './dragdrop';
import WidgetFixture from '../../fixtures/WidgetFixture.svelte';
import ContentFixture from '../../fixtures/ContentFixture.svelte';
import {
  baseGraph,
  clickCanvas,
  controlOf,
  dblClick,
  fireDrag,
  flip,
  mountView,
  node,
  nodeBox,
  setWidgetValue,
} from '../../fixtures/readonly-canvas';

describe('只读姿态·画布根与节点体（票 14）', () => {
  it('data-fl-read-only 仅 true 时出现；chevron 隐藏；五型控件 disabled 值可见、盒高不变，提交 no-op', () => {
    const f = mountView();
    try {
      const height = (nodeBox(f, 'g') as HTMLElement).style.height;
      expect(f.canvas.hasAttribute('data-fl-read-only')).toBe(false);
      expect(f.target.querySelector('[data-fl-collapse="g"]')).not.toBeNull();
      flip(f, true);
      expect(f.canvas.getAttribute('data-fl-read-only')).toBe('true');
      expect(f.target.querySelector('[data-fl-collapse="g"]')).toBeNull();
      const input = controlOf(f, 'g', 'tune')!;
      expect(input.disabled).toBe(true);
      expect(input.value).toBe('5'); // 值仍可见
      expect((nodeBox(f, 'g') as HTMLElement).style.height).toBe(height); // 盒契约不变
      setWidgetValue(input, '9');
      expect(f.controller.getState().nodes[0]!.data).toEqual({ tune: 5, note: '草稿' });
      expect(f.controller.canUndo()).toBe(false);
      flip(f, false);
      expect(f.canvas.hasAttribute('data-fl-read-only')).toBe(false);
      expect(f.target.querySelector('[data-fl-collapse="g"]')).not.toBeNull();
      expect(controlOf(f, 'g', 'tune')!.disabled).toBe(false);
      setWidgetValue(controlOf(f, 'g', 'tune')!, '9');
      expect(f.controller.getState().nodes[0]!.data.tune).toBe(9);
    } finally {
      f.teardown();
    }
  });

  it('自定义 widget 收 readOnly prop：只读下提交兜底 no-op，恢复后可提交', () => {
    const graph = baseGraph();
    graph.nodes.push(node('c', 'custom', [600, 360], { hue: '蓝' }));
    const widgetComponents: Record<string, WidgetComponent> = { color: WidgetFixture };
    const f = mountView({ graph, extra: { widgetComponents } });
    try {
      flip(f, true);
      const fixture = () => f.target.querySelector('[data-fl-fixture-widget="hue"]')!;
      expect(fixture().getAttribute('data-fl-fixture-readonly')).toBe('true');
      (f.target.querySelector('[data-fl-fixture-commit]') as HTMLButtonElement).click();
      flushSync();
      expect(f.controller.getState().nodes.find((n) => n.id === 'c')!.data.hue).toBe('蓝');
      expect(f.controller.canUndo()).toBe(false);
      flip(f, false);
      expect(fixture().getAttribute('data-fl-fixture-readonly')).toBe('false');
      (f.target.querySelector('[data-fl-fixture-commit]') as HTMLButtonElement).click();
      flushSync();
      expect(f.controller.getState().nodes.find((n) => n.id === 'c')!.data.hue).toBe('红');
    } finally {
      f.teardown();
    }
  });

  it('内容组件收 readOnly prop（加性 NodeContentProps）', () => {
    const nodeComponents: Record<string, NodeComponent> = { shot: ContentFixture };
    const f = mountView({ extra: { nodeComponents } });
    try {
      const content = () => f.target.querySelector('[data-fl-content-fixture="s"]')!;
      expect(content().getAttribute('data-fl-content-readonly')).toBe('false');
      flip(f, true);
      expect(content().getAttribute('data-fl-content-readonly')).toBe('true');
    } finally {
      f.teardown();
    }
  });
});

describe('只读姿态·宿主挂载供件（票 14）', () => {
  it('PropertiesPanel 观察 controller：控件 disabled、提交不写；恢复后可写', () => {
    const f = mountView({ panel: true });
    try {
      clickCanvas(f, 90, 34); // 选 g
      const row = () => f.target.querySelector('[data-fl-props] [data-fl-widget="tune"] input');
      expect(row()).not.toBeNull();
      flip(f, true);
      expect((row() as HTMLInputElement).disabled).toBe(true);
      setWidgetValue(row() as HTMLInputElement, '9');
      expect(f.controller.getState().nodes[0]!.data.tune).toBe(5);
      flip(f, false);
      expect((row() as HTMLInputElement).disabled).toBe(false);
    } finally {
      f.teardown();
    }
  });

  it('SelectionToolbox 只读下整条隐藏、恢复后按选区复显', () => {
    const f = mountView({ toolbox: true });
    try {
      clickCanvas(f, 90, 34);
      expect(f.target.querySelector('[data-fl-toolbox]')).not.toBeNull();
      flip(f, true);
      expect(f.target.querySelector('[data-fl-toolbox]')).toBeNull();
      flip(f, false);
      expect(f.target.querySelector('[data-fl-toolbox]')).not.toBeNull();
    } finally {
      f.teardown();
    }
  });
});

describe('只读姿态·双击/拖放入口（票 14）', () => {
  it('双击空白不弹搜索；双击普通节点照触发钩子但不回落改名；恢复后可改名', () => {
    const f = mountView();
    try {
      flip(f, true);
      dblClick(f, 900, 500);
      expect(f.target.querySelector('[data-fl-search]')).toBeNull();
      const calls: string[] = [];
      f.controller.onNodeDoubleClick = (hit) => {
        calls.push(hit.id);
        return false; // 显式拒接=只读下也不得回落改名
      };
      dblClick(f, 90, 34);
      expect(calls).toEqual(['g']);
      expect(f.target.querySelector('[data-fl-title-editor]')).toBeNull();
      flip(f, false);
      dblClick(f, 90, 34);
      expect(f.target.querySelector('[data-fl-title-editor]')).not.toBeNull();
    } finally {
      f.teardown();
    }
  });

  it('Enter 激活普通节点同样只触发宿主钩子、不回落改名（只读）', () => {
    const f = mountView();
    try {
      flip(f, true);
      clickCanvas(f, 90, 34); // 选 g（Enter 锚=图序末位选中）
      const calls: string[] = [];
      f.controller.onNodeDoubleClick = (hit) => {
        calls.push(hit.id);
        return false; // 显式拒接=只读下也不得回落改名
      };
      f.canvas.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }),
      );
      flushSync();
      expect(calls).toEqual(['g']);
      expect(f.target.querySelector('[data-fl-title-editor]')).toBeNull();
    } finally {
      f.teardown();
    }
  });

  it('拖放落位只读下不响应（dragover 不放行/drop 不落）；恢复后照常', () => {
    const f = mountView();
    try {
      flip(f, true);
      const payload = { [FLOWLOOM_NODE_MIME]: 'gadget' };
      expect(fireDrag(f.canvas, 'dragover', { payload })).toBe(true); // 未 preventDefault
      expect(fireDrag(f.canvas, 'drop', { payload, clientX: 150, clientY: 90 })).toBe(true);
      flushSync();
      expect(f.controller.getState().nodes).toHaveLength(3);
      flip(f, false);
      expect(fireDrag(f.canvas, 'dragover', { payload })).toBe(false);
      expect(fireDrag(f.canvas, 'drop', { payload, clientX: 150, clientY: 90 })).toBe(false);
      flushSync();
      expect(f.controller.getState().nodes).toHaveLength(4);
    } finally {
      f.teardown();
    }
  });

  it('子图占位双击导航与复制保留（只读只拦用户发起的手）', () => {
    const f = mountView();
    try {
      flip(f, true);
      f.controller.dispatchInput({ type: 'pointer-down', x: 90, y: 34, button: 0, modifiers: [] });
      expect(f.controller.copySelection()).toBeTruthy(); // 复制保留（读图）
      f.controller.dispatchInput({ type: 'pointer-up', x: 90, y: 34, modifiers: [] });
      f.controller.dispatchInput({
        type: 'pointer-down',
        x: 380,
        y: 34,
        button: 0,
        modifiers: ['ctrl'],
      });
      f.controller.dispatchInput({ type: 'pointer-up', x: 380, y: 34, modifiers: ['ctrl'] });
      expect(f.controller.getSelectionState().selected).toEqual(new Set(['g', 'p']));
      expect(f.controller.convertSelectionToSubgraph()).toBe(true); // 程序面放行
      const holder = f.controller.getState().nodes.find((n) => n.typeId === 'fl:subgraph')!;
      dblClick(f, holder.x + 10, holder.y + 10);
      expect(f.controller.getNavPath()).toEqual(['fls-1']);
      expect(f.target.querySelector('[data-fl-breadcrumb]')).not.toBeNull();
    } finally {
      f.teardown();
    }
  });
});
