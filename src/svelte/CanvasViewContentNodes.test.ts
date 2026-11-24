// @vitest-environment jsdom
// CanvasView 富内容节点槽挂载缝（票 04 定稿）：content 档渲染标题条+内容区（无端口
// 行/widget 行/折叠 chevron）、内容组件经 nodeComponents[typeId] 挂载并收到精确
// 内容区尺寸（宽=nodeSize.width、高=max(0, 高-24)）、未注册组件=空内容区不回退
// 三段式、默认档零变化（DOM 无新钩/行照旧）、content 忽略存储 collapsed +
// toggleNodeCollapsed no-op、双击先问 onNodeDoubleClick（不吃=no-op 不进原位改名）、
// 内容包裹不吞 pointer、端口点 data-fl-node/data-fl-type 钩与内容区锚点。
// jsdom 无 PointerEvent 构造器——MouseEvent 携同型字段（既有先例）。
import { describe, expect, it } from 'vitest';
import { flushSync, mount, unmount } from 'svelte';
import type { CanvasGraphState, CanvasNode } from '../kernel/index';
import { createNodeRegistry } from '../kernel/registry';
import { createCanvasController, type CanvasController } from './controller';
import CanvasView from './CanvasView.svelte';
import type { NodeComponent } from './node-components';
import ContentFixture from '../../fixtures/ContentFixture.svelte';

/** content 型（词表 widgets 仍供属性面板——节点体不画行；端口供边/命中/端口点）。 */
const SHOT = {
  typeId: 'shot',
  label: '截图',
  chrome: 'content' as const,
  defaultSize: { width: 320, height: 240 },
  inputs: [{ portId: 'in', label: '入' }],
  outputs: [{ portId: 'out', label: '出' }],
  widgets: [{ name: 'caption', kind: 'text', label: '说明' }],
};
/** 未注册组件的 content 型（空内容区用例）。 */
const GRID = { typeId: 'grid', label: '网格', chrome: 'content' as const, inputs: [], outputs: [] };
/** 默认档三段形（基线对照）。 */
const GADGET = {
  typeId: 'gadget',
  label: '参数器',
  inputs: [{ portId: 'in', label: '入' }],
  outputs: [{ portId: 'out', label: '出' }],
  widgets: [{ name: 'tune', kind: 'number' }],
};

interface Mounted {
  controller: CanvasController;
  target: HTMLElement;
  canvas: HTMLElement;
  nodeBox: (id: string) => HTMLElement | null;
  contentArea: (id: string) => HTMLElement | null;
  fixture: (id: string) => HTMLElement | null;
  editor: () => Element | null;
  searchPanel: () => Element | null;
  teardown: () => void;
}

function mountView(
  graph: CanvasGraphState,
  nodeComponents?: Record<string, NodeComponent>,
): Mounted {
  const registry = createNodeRegistry([SHOT, GRID, GADGET]);
  const controller = createCanvasController({ registry, initialGraph: graph });
  const target = document.createElement('div');
  document.body.appendChild(target);
  const instance = mount(CanvasView, {
    target,
    props: nodeComponents === undefined ? { controller } : { controller, nodeComponents },
  });
  flushSync();
  return {
    controller,
    target,
    canvas: target.querySelector('.fl-canvas')!,
    nodeBox: (id) => target.querySelector(`.fl-node[data-fl-node="${id}"]`),
    contentArea: (id) =>
      target.querySelector(`.fl-node[data-fl-node="${id}"] [data-fl-node-content]`),
    fixture: (id) => target.querySelector(`[data-fl-content-fixture="${id}"]`),
    editor: () => target.querySelector('[data-fl-title-editor]'),
    searchPanel: () => target.querySelector('[data-fl-search]'),
    teardown: () => {
      unmount(instance);
      target.remove();
    },
  };
}

const shotNode = (id: string, x = 0, y = 0, over: Partial<CanvasNode> = {}): CanvasNode => ({
  id,
  typeId: 'shot',
  x,
  y,
  data: { caption: 'hello' },
  ...over,
});

function graphOf(nodes: CanvasNode[], edges: CanvasGraphState['edges'] = []): CanvasGraphState {
  return { nodes, edges, groups: [], subgraphs: [] };
}

/** 画布上双击节点中心（jsdom rect 全零：client 即画布本地坐标）。 */
function dblClickAt(f: Mounted, x: number, y: number): void {
  f.canvas.dispatchEvent(
    new MouseEvent('dblclick', { bubbles: true, cancelable: true, clientX: x, clientY: y }),
  );
  flushSync();
}

function clickAt(f: Mounted, x: number, y: number): void {
  f.canvas.dispatchEvent(
    new MouseEvent('pointerdown', {
      bubbles: true,
      cancelable: true,
      button: 0,
      clientX: x,
      clientY: y,
    }),
  );
  f.canvas.dispatchEvent(
    new MouseEvent('pointerup', { bubbles: true, cancelable: true, clientX: x, clientY: y }),
  );
  flushSync();
}

describe('content 档渲染（票 04 §2：标题条恒在、内容区整块归宿主）', () => {
  it('标题条+内容区：无端口行/widget 行/chevron；根/包裹/档位钩齐备', () => {
    const f = mountView(graphOf([shotNode('s', 100, 50)]), { shot: ContentFixture });
    try {
      const box = f.nodeBox('s')!;
      expect(box.classList.contains('fl-node-content')).toBe(true);
      expect(box.classList.contains('fl-node-rich')).toBe(false);
      expect(box.getAttribute('data-fl-chrome')).toBe('content');
      expect(box.style.width).toBe('320px');
      expect(box.style.height).toBe('240px');
      expect(box.getAttribute('role')).toBe('group');
      expect(box.getAttribute('aria-label')).toBe('截图');
      expect(box.querySelector('.fl-node-title')?.textContent).toBe('截图');
      expect(box.querySelector('[data-fl-node-badge]')).not.toBeNull(); // 徽章结构位照旧
      expect(box.querySelector('.fl-node-ports')).toBeNull();
      expect(box.querySelector('.fl-node-port-row')).toBeNull();
      expect(box.querySelector('.fl-node-widget')).toBeNull();
      expect(box.querySelector('[data-fl-collapse]')).toBeNull();
      // 内容区=标题条以下整块；内容组件挂在里面
      const area = f.contentArea('s')!;
      expect(area.parentElement).toBe(box);
      expect(area.querySelector('[data-fl-content-fixture="s"]')).not.toBeNull();
    } finally {
      f.teardown();
    }
  });

  it('内容组件 props：id/typeId/data/selected/内容区尺寸（宽=nodeSize.width、高=高-24）', () => {
    const f = mountView(graphOf([shotNode('s', 100, 50)]), { shot: ContentFixture });
    try {
      const fixture = f.fixture('s')!;
      expect(fixture.getAttribute('data-fl-content-type')).toBe('shot');
      expect(fixture.getAttribute('data-fl-content-width')).toBe('320');
      expect(fixture.getAttribute('data-fl-content-height')).toBe('216'); // 240-24
      expect(fixture.getAttribute('data-fl-content-selected')).toBe('false');
      expect(fixture.getAttribute('data-fl-content-data')).toBe('{"caption":"hello"}');
      // 选中态经同一 prop 透传
      clickAt(f, 110, 60);
      expect(f.controller.getSelectionState().selected.has('s')).toBe(true);
      expect(f.fixture('s')!.getAttribute('data-fl-content-selected')).toBe('true');
    } finally {
      f.teardown();
    }
  });

  it('未注册组件=空内容区（不回退三段式、不抛错）', () => {
    const f = mountView(graphOf([{ id: 'g', typeId: 'grid', x: 0, y: 0, data: {} }]), {});
    try {
      const box = f.nodeBox('g')!;
      expect(box.getAttribute('data-fl-chrome')).toBe('content');
      const area = f.contentArea('g')!;
      expect(area.childElementCount).toBe(0);
      expect(box.querySelector('.fl-node-ports')).toBeNull();
      expect(box.querySelector('.fl-node-widget')).toBeNull();
      expect(box.querySelector('[data-fl-collapse]')).toBeNull();
    } finally {
      f.teardown();
    }
  });

  it('默认档零变化：无内容档钩/包裹，三段形照旧（rich/端口行/widget 行/chevron）', () => {
    const f = mountView(
      graphOf([
        { id: 'g', typeId: 'gadget', x: 0, y: 0, data: {} },
        { id: 'p', typeId: 'plain', x: 300, y: 0, data: {} },
      ]),
      { shot: ContentFixture },
    );
    try {
      const box = f.nodeBox('g')!;
      expect(box.classList.contains('fl-node-content')).toBe(false);
      expect(box.getAttribute('data-fl-chrome')).toBeNull(); // 默认档字节不变（无新钩）
      expect(box.classList.contains('fl-node-rich')).toBe(true);
      expect(f.contentArea('g')).toBeNull();
      expect(box.querySelector('.fl-node-port-row')).not.toBeNull();
      expect(box.querySelector('.fl-node-widget')).not.toBeNull();
      expect(box.querySelector('[data-fl-collapse]')).not.toBeNull();
      expect(box.style.height).toBe('76px'); // 24+20+24+8（既有派生）
      const plain = f.nodeBox('p')!;
      expect(plain.getAttribute('data-fl-chrome')).toBeNull();
      expect(plain.style.width).toBe('160px');
      expect(plain.style.height).toBe('48px');
    } finally {
      f.teardown();
    }
  });

  it('外部写尺寸即重渲染（applyExternal → 内容区 props 跟随）', () => {
    const f = mountView(graphOf([shotNode('s')]), { shot: ContentFixture });
    try {
      f.controller.applyExternal({ nodes: { upsert: [{ id: 's', width: 500, height: 300 }] } });
      flushSync();
      expect(f.nodeBox('s')!.style.width).toBe('500px');
      expect(f.nodeBox('s')!.style.height).toBe('300px');
      expect(f.fixture('s')!.getAttribute('data-fl-content-width')).toBe('500');
      expect(f.fixture('s')!.getAttribute('data-fl-content-height')).toBe('276');
    } finally {
      f.teardown();
    }
  });
});

describe('content 档折叠与改名边界（票 04 §2）', () => {
  it('忽略存储 collapsed：几何不收缩、无折叠类/chevron；toggle 为 no-op 返回 false', () => {
    const f = mountView(graphOf([shotNode('s', 0, 0, { collapsed: true })]), {
      shot: ContentFixture,
    });
    try {
      const box = f.nodeBox('s')!;
      expect(box.style.height).toBe('240px'); // 存储 collapsed 不参与 content 几何
      expect(box.classList.contains('fl-node-collapsed')).toBe(false);
      expect(box.querySelector('[data-fl-collapse]')).toBeNull();
      expect(f.controller.toggleNodeCollapsed('s')).toBe(false);
      expect(f.controller.canUndo()).toBe(false); // 零快照
      expect(f.controller.getState().nodes[0]!.collapsed).toBe(true); // 状态面不被涂写
      flushSync();
      expect(box.style.height).toBe('240px');
    } finally {
      f.teardown();
    }
  });

  it('双击/Enter 先问 onNodeDoubleClick：宿主不吃=no-op（不进原位改名）', () => {
    const f = mountView(
      graphOf([shotNode('s', 100, 100), { id: 'p', typeId: 'gadget', x: 500, y: 100, data: {} }]),
      {
        shot: ContentFixture,
      },
    );
    try {
      const calls: string[] = [];
      f.controller.onNodeDoubleClick = (node) => {
        calls.push(node.id);
        return false; // 显式拒接——content 档仍不回落改名
      };
      dblClickAt(f, 180, 124); // shot 中心
      expect(calls).toEqual(['s']);
      expect(f.editor()).toBeNull();
      expect(f.searchPanel()).toBeNull();
      // 默认档同钩子返回 false 照旧回落改名（既有行为不迁）
      dblClickAt(f, 580, 124);
      expect(calls).toEqual(['s', 'p']);
      expect(f.editor()).not.toBeNull();
      f.editor()!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      flushSync();
      expect(f.editor()).toBeNull();
      // Enter 激活面同路：选中 content 节点→Enter 唤钩不唤改名
      clickAt(f, 110, 110);
      f.canvas.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }),
      );
      flushSync();
      expect(calls).toEqual(['s', 'p', 's']);
      expect(f.editor()).toBeNull();
    } finally {
      f.teardown();
    }
  });

  it('钩子缺省=content 双击 no-op；宿主返回 true 消费同路', () => {
    const f = mountView(graphOf([shotNode('s', 100, 100)]), { shot: ContentFixture });
    try {
      dblClickAt(f, 180, 124);
      expect(f.editor()).toBeNull(); // 无钩子：content 不进入改名
      let consumed = 0;
      f.controller.onNodeDoubleClick = () => {
        consumed += 1;
        return true;
      };
      dblClickAt(f, 180, 124);
      expect(consumed).toBe(1);
      expect(f.editor()).toBeNull();
    } finally {
      f.teardown();
    }
  });
});

describe('content 档指针与端口钩（票 04 §4/§5）', () => {
  it('内容包裹默认不吞 pointer：事件照达画布（拖动/框选不被截）', () => {
    const f = mountView(graphOf([shotNode('s', 100, 100)]), { shot: ContentFixture });
    try {
      const area = f.contentArea('s')!;
      area.dispatchEvent(
        new MouseEvent('pointerdown', { bubbles: true, button: 0, clientX: 150, clientY: 150 }),
      );
      flushSync();
      expect(f.controller.getSelectionState().selected.has('s')).toBe(true);
    } finally {
      f.teardown();
    }
  });

  it('端口点 data-fl-node/data-fl-type 钩 + 内容区锚点（单口 y=内容区中心）', () => {
    const f = mountView(
      graphOf(
        [shotNode('s', 0, 0), shotNode('t', 400, 0)],
        [{ id: 'e1', from: { nodeId: 's', portId: 'out' }, to: { nodeId: 't', portId: 'in' } }],
      ),
      { shot: ContentFixture },
    );
    try {
      const dots = [...f.target.querySelectorAll('.fl-port')];
      expect(dots.length).toBe(4); // 两节点各入/出
      for (const dot of dots) {
        expect(dot.getAttribute('data-fl-node')).toMatch(/^[st]$/);
        expect(dot.getAttribute('data-fl-type')).toBe('shot');
      }
      const out = dots.find(
        (d) =>
          d.getAttribute('data-fl-node') === 's' &&
          d.getAttribute('data-fl-port-side') === 'output',
      )!;
      expect(out.getAttribute('cx')).toBe('320'); // 内容区右缘
      expect(out.getAttribute('cy')).toBe('132'); // 24 + 216/2（单口=内容区中心）
      const input = dots.find(
        (d) =>
          d.getAttribute('data-fl-node') === 't' && d.getAttribute('data-fl-port-side') === 'input',
      )!;
      expect(input.getAttribute('cx')).toBe('400');
      expect(input.getAttribute('cy')).toBe('132');
    } finally {
      f.teardown();
    }
  });
});
