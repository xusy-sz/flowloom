// @vitest-environment jsdom
// 世界坐标 overlay 槽（票 19，spec §4.14）：宿主 Snippet 挂 `.fl-world`（随平移缩放）、
// 缺省零 DOM、默认 pointer-events:none / overlayInteractive=true 切 auto、DOM 序在
// 节点之后（无 z-index 的固定层序）、不进图/undo/序列化、卸载清理。
import { describe, expect, it } from 'vitest';
import { createRawSnippet, flushSync, mount, unmount } from 'svelte';
import { addNode, createGraph } from '../kernel/index';
import { createNodeRegistry } from '../kernel/registry';
import { semanticHash } from '../kernel/serialize';
import type { CanvasViewProps } from './canvas-props';
import { createCanvasController } from './controller';
import CanvasView from './CanvasView.svelte';

const registry = createNodeRegistry([{ typeId: 'step', label: '步骤', inputs: [], outputs: [] }]);

/** 宿主 overlay snippet：渲染一段世界坐标标注（无参，内容直接落世界层）。 */
function overlaySnippet() {
  return createRawSnippet(() => ({
    render: () => '<span data-fl-overlay-probe>世界标注</span>',
  }));
}

/** 挂 CanvasView 并记录挂载前的图/语义 hash（overlay 不进图/序列化的对照面）。 */
function mountView(extra: Omit<Partial<CanvasViewProps>, 'controller'> = {}) {
  const graph = addNode(createGraph(), { id: 'a', typeId: 'step', x: 40, y: 30, data: {} });
  const controller = createCanvasController({ registry, initialGraph: graph });
  const beforeUi = JSON.stringify(controller.toUiFormat());
  const beforeHash = semanticHash(controller.toUiFormat());
  const target = document.createElement('div');
  document.body.appendChild(target);
  const instance = mount(CanvasView, { target, props: { controller, ...extra } });
  flushSync();
  return {
    controller,
    target,
    beforeUi,
    beforeHash,
    world: target.querySelector('[data-fl-world]') as HTMLElement,
    teardown: () => {
      unmount(instance);
      target.remove();
    },
  };
}

describe('CanvasView 世界坐标 overlay 槽（票 19）', () => {
  it('缺省不渲染 overlay 层；overlayInteractive 单独开启同样零 DOM', () => {
    const f = mountView({ overlayInteractive: true });
    try {
      expect(f.world.querySelector('[data-fl-overlay]')).toBeNull();
      expect(f.world.querySelector('[data-fl-overlay-probe]')).toBeNull();
    } finally {
      f.teardown();
    }
  });

  it('snippet 渲染在 .fl-world 内，随视口平移缩放（世界层单一 transform）', () => {
    const f = mountView({ overlay: overlaySnippet() });
    try {
      const probe = f.target.querySelector('[data-fl-overlay-probe]') as HTMLElement;
      const layer = probe.closest('[data-fl-overlay]') as HTMLElement;
      expect(probe.textContent).toBe('世界标注');
      expect(layer.closest('[data-fl-world]')).toBe(f.world);
      expect(f.world.style.transform).toBe('translate(0.00px, 0.00px) scale(1)');
      expect(layer.style.transform).toBe('');
      f.controller.setViewport({ scale: 2, offsetX: 10, offsetY: 20 });
      flushSync();
      expect(f.world.style.transform).toBe('translate(-20.00px, -40.00px) scale(2)');
      expect(layer.closest('[data-fl-world]')).toBe(f.world);
    } finally {
      f.teardown();
    }
  });

  it('默认 pointer-events:none；overlayInteractive=true 切为 auto（命中宿主自管）', () => {
    const off = mountView({ overlay: overlaySnippet() });
    try {
      const layer = off.target.querySelector('[data-fl-overlay]') as HTMLElement;
      expect(layer.style.pointerEvents).toBe('none');
    } finally {
      off.teardown();
    }
    const on = mountView({ overlay: overlaySnippet(), overlayInteractive: true });
    try {
      const layer = on.target.querySelector('[data-fl-overlay]') as HTMLElement;
      expect(layer.style.pointerEvents).toBe('auto');
    } finally {
      on.teardown();
    }
  });

  it('层序固定：overlay 在节点之后（无 z-index，DOM 序即绘制序）', () => {
    const f = mountView({ overlay: overlaySnippet() });
    try {
      const node = f.target.querySelector('.fl-node') as HTMLElement;
      const layer = f.target.querySelector('[data-fl-overlay]') as HTMLElement;
      expect(node.compareDocumentPosition(layer) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(f.world.lastElementChild).toBe(layer);
    } finally {
      f.teardown();
    }
  });

  it('不进图/undo/序列化：挂载前后图与语义 hash 不变、零新快照', () => {
    const f = mountView({ overlay: overlaySnippet() });
    try {
      expect(JSON.stringify(f.controller.toUiFormat())).toBe(f.beforeUi);
      expect(semanticHash(f.controller.toUiFormat())).toBe(f.beforeHash);
      expect(f.controller.canUndo()).toBe(false);
    } finally {
      f.teardown();
    }
  });

  it('卸载清理：overlay DOM 随画布根移除，图/快照仍零变化', () => {
    const f = mountView({ overlay: overlaySnippet() });
    expect(f.target.querySelector('[data-fl-overlay]')).not.toBeNull();
    f.teardown();
    expect(f.target.childElementCount).toBe(0);
    expect(f.controller.canUndo()).toBe(false);
    expect(JSON.stringify(f.controller.toUiFormat())).toBe(f.beforeUi);
  });
});
