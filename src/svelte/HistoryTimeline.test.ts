// @vitest-environment jsdom
// HistoryTimeline 卫星组件挂载缝（jsdom + 真编译 svelte——Minimap 先例同型）：
// 票 05 钉死五面：列表语义（role=list / 按钮行 / 倒序）、当前行高亮、点击跳转、
// labels 覆盖（缺省中文）、撤销/重做按钮可选。
import { describe, expect, it } from 'vitest';
import { flushSync, mount, unmount } from 'svelte';
import { addNode, createGraph } from '../kernel/index';
import type { CanvasNode, CanvasGraphState } from '../kernel/index';
import { createNodeRegistry } from '../kernel/registry';
import { createCanvasController } from './controller';
import type { HistoryTimelineLabels } from './history-labels';
import HistoryTimeline from './HistoryTimeline.svelte';

function registry() {
  return createNodeRegistry([
    {
      typeId: 'step',
      label: '步骤',
      inputs: [{ portId: 'in', label: '入' }],
      outputs: [{ portId: 'out', label: '出' }],
    },
  ]);
}

function node(id: string, x = 0): CanvasNode {
  return { id, typeId: 'step', x, y: 0, data: {} };
}

function initialGraph(): CanvasGraphState {
  return addNode(createGraph(), node('a'));
}

interface Fixture {
  controller: ReturnType<typeof createCanvasController>;
  target: HTMLElement;
  root: HTMLElement;
  teardown: () => void;
}

function mountTimeline(
  options: { labels?: HistoryTimelineLabels; undoRedo?: boolean } = {},
): Fixture {
  const controller = createCanvasController({ registry: registry(), initialGraph: initialGraph() });
  const target = document.createElement('div');
  document.body.appendChild(target);
  const instance = mount(HistoryTimeline, {
    target,
    props: { controller, ...options },
  });
  flushSync();
  return {
    controller,
    target,
    root: target.querySelector('[data-fl-history]')!,
    teardown: () => {
      unmount(instance);
      target.remove();
    },
  };
}

/** 两笔用户操作：移动 a（index 1）、新增 b（index 2）。 */
function seedHistory(controller: ReturnType<typeof createCanvasController>): void {
  controller.moveNode('a', 40, 10);
  controller.addNode(node('b', 200));
}

function rowsOf(fixture: Fixture): HTMLButtonElement[] {
  return [...fixture.root.querySelectorAll<HTMLButtonElement>('[data-fl-history-row]')];
}

describe('HistoryTimeline 历史时间线卫星（票 05）', () => {
  it('倒序行 + role=list 按钮行 + data 钩子', () => {
    const fixture = mountTimeline();
    seedHistory(fixture.controller);
    flushSync();
    const list = fixture.root.querySelector('[role="list"]')!;
    expect(list).not.toBeNull();
    expect(list.getAttribute('aria-label')).toBe('历史记录');
    const rows = rowsOf(fixture);
    expect(rows.map((row) => row.dataset.flHistoryRow)).toEqual(['2', '1', '0']);
    expect(rows.every((row) => row.tagName === 'BUTTON')).toBe(true);
    expect(rows.every((row) => row.getAttribute('type') === 'button')).toBe(true);
    fixture.teardown();
  });

  it('当前行恰一处高亮（data 钩 + aria-current）', () => {
    const fixture = mountTimeline();
    seedHistory(fixture.controller);
    flushSync();
    const current = fixture.root.querySelectorAll('[data-fl-history-current]');
    expect(current.length).toBe(1);
    expect((current[0] as HTMLElement).dataset.flHistoryRow).toBe('2');
    expect(current[0]?.getAttribute('aria-current')).toBe('true');
    fixture.controller.undo();
    flushSync();
    const moved = fixture.root.querySelectorAll('[data-fl-history-current]');
    expect((moved[0] as HTMLElement).dataset.flHistoryRow).toBe('1');
    fixture.teardown();
  });

  it('点击行跳转（controller 指针与图同落目标档）', () => {
    const fixture = mountTimeline();
    seedHistory(fixture.controller);
    flushSync();
    const oldest = rowsOf(fixture).at(-1)!;
    oldest.click();
    flushSync();
    expect(fixture.controller.getHistory().find((entry) => entry.current)?.index).toBe(0);
    expect(fixture.controller.canUndo()).toBe(false);
    expect(fixture.controller.canRedo()).toBe(true);
    expect(fixture.controller.getState().nodes.find((n) => n.id === 'a')?.x).toBe(0);
    const current = fixture.root.querySelector('[data-fl-history-current]');
    expect((current as HTMLElement).dataset.flHistoryRow).toBe('0');
    fixture.teardown();
  });

  it('缺省中文文案；labels.change 整函数覆写', () => {
    const fixture = mountTimeline();
    seedHistory(fixture.controller);
    flushSync();
    const texts = rowsOf(fixture).map((row) => row.textContent?.trim());
    expect(texts).toEqual(['新增 1 个节点', '移动 1 项', '新增 1 个节点']);
    fixture.teardown();
    const custom = mountTimeline({
      labels: {
        list: 'History',
        change: (descriptor: { kind: string }) => `[${descriptor.kind}]`,
      },
    });
    seedHistory(custom.controller);
    flushSync();
    expect(custom.root.querySelector('[role="list"]')?.getAttribute('aria-label')).toBe('History');
    expect(rowsOf(custom).map((row) => row.textContent?.trim())).toEqual([
      '[add-nodes]',
      '[move]',
      '[add-nodes]',
    ]);
    custom.teardown();
  });

  it('撤销/重做按钮可选：缺省缺席；开启后状态联动且可点击', () => {
    const bare = mountTimeline();
    expect(bare.root.querySelector('[data-fl-history-undo]')).toBeNull();
    expect(bare.root.querySelector('[data-fl-history-redo]')).toBeNull();
    bare.teardown();
    const fixture = mountTimeline({ undoRedo: true });
    seedHistory(fixture.controller);
    flushSync();
    const undo = fixture.root.querySelector<HTMLButtonElement>('[data-fl-history-undo]')!;
    const redo = fixture.root.querySelector<HTMLButtonElement>('[data-fl-history-redo]')!;
    expect(undo.textContent?.trim()).toBe('撤销');
    expect(redo.textContent?.trim()).toBe('重做');
    expect(undo.disabled).toBe(false);
    expect(redo.disabled).toBe(true);
    undo.click();
    flushSync();
    expect(fixture.controller.getHistory().find((entry) => entry.current)?.index).toBe(1);
    expect(redo.disabled).toBe(false);
    redo.click();
    flushSync();
    expect(fixture.controller.getHistory().find((entry) => entry.current)?.index).toBe(2);
    fixture.teardown();
  });
});
