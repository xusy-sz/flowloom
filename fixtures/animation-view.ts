/** 动画挂载缝测试夹具（票 12）：jsdom 下挂 CanvasView 的共享脚手架——
 * 注册表/基线图/mount 助手/WAAPI 探针/inline 呈现读取/waitFor。两个动画测试文件
 * （主缝与边生长）共用，避免各自复制。 */
import { flushSync, mount, unmount } from 'svelte';
import { addEdge, addNode, createGraph } from '../src/kernel/index';
import { createNodeRegistry } from '../src/kernel/registry';
import type { CanvasGraphState } from '../src/kernel/types';
import type { AnimationConfig } from '../src/kernel/animation';
import { createCanvasController, type CanvasController } from '../src/svelte/controller';
import CanvasView from '../src/svelte/CanvasView.svelte';

const registry = createNodeRegistry([
  {
    typeId: 'step',
    label: '步骤',
    inputs: [{ portId: 'in', label: '入' }],
    outputs: [{ portId: 'out', label: '出' }],
  },
]);

/** a(10,10)/b(300,10)；e1=a→b。 */
export function baseGraph(): CanvasGraphState {
  let graph = createGraph();
  graph = addNode(graph, { id: 'a', typeId: 'step', x: 10, y: 10, data: {} });
  graph = addNode(graph, { id: 'b', typeId: 'step', x: 300, y: 10, data: {} });
  return addEdge(graph, {
    id: 'e1',
    from: { nodeId: 'a', portId: 'out' },
    to: { nodeId: 'b', portId: 'in' },
  });
}

export function mountController(): CanvasController {
  return createCanvasController({ registry, initialGraph: baseGraph() });
}

export interface Mounted {
  controller: CanvasController;
  target: HTMLElement;
  canvas: HTMLElement;
  node: (id: string) => HTMLElement | null;
  edge: (id: string) => SVGPathElement | null;
  teardown: () => void;
}

export function mountView(
  controller: CanvasController,
  animation?: AnimationConfig,
  extras: { edgeJump?: boolean } = {},
): Mounted {
  const target = document.createElement('div');
  document.body.appendChild(target);
  const props = {
    controller,
    ...(animation === undefined ? {} : { animation }),
    ...extras,
  };
  const instance = mount(CanvasView, { target, props });
  flushSync();
  return {
    controller,
    target,
    canvas: target.querySelector('.fl-canvas')!,
    node: (id) => target.querySelector(`.fl-node[data-fl-node="${id}"]`),
    edge: (id) => target.querySelector(`[data-fl-edge="${id}"]`),
    teardown: () => {
      unmount(instance);
      target.remove();
    },
  };
}

/** 节点根上的库写 inline 呈现（动画期间只允许 opacity/transform 这两个键）。 */
export function inlinePresent(node: Element): string[] {
  return [node, ...node.querySelectorAll('*')]
    .map((el) => (el instanceof HTMLElement || el instanceof SVGElement ? el.style.cssText : ''))
    .flatMap((css) =>
      css
        .split(';')
        .map((part) => part.trim())
        .filter(Boolean),
    )
    .filter((part) => part.startsWith('opacity') || part.startsWith('transform'));
}

/** 装一个 Element.animate 探针（jsdom 无 WAAPI）：记录调用、可按需永不收尾。 */
export function installAnimateProbe() {
  const calls: { keyframes: unknown; options: unknown }[] = [];
  const fake = (_element: Element, keyframes: unknown, options: unknown) => {
    calls.push({ keyframes, options });
    const animation = {
      onfinish: null as null | (() => void),
      cancel: () => {},
      effect: null,
      currentTime: 0,
      playState: 'running',
    };
    return animation;
  };
  const had = Object.getOwnPropertyDescriptor(Element.prototype, 'animate');
  Object.defineProperty(Element.prototype, 'animate', {
    value: function (this: Element, keyframes: unknown, options: unknown) {
      return fake(this, keyframes, options);
    },
    configurable: true,
    writable: true,
  });
  return {
    calls,
    restore: () => {
      if (had === undefined) delete (Element.prototype as { animate?: unknown }).animate;
      else Object.defineProperty(Element.prototype, 'animate', had);
    },
  };
}

/** 等一个条件成立（rAF 推进的中间态断言；超时即失败，避免静默通过）。 */
export async function waitFor(predicate: () => boolean, timeout = 800): Promise<void> {
  const start = performance.now();
  while (!predicate()) {
    if (performance.now() - start > timeout) throw new Error('waitFor 超时');
    await new Promise((resolve) => setTimeout(resolve, 8));
  }
}

export function stableHtml(target: HTMLElement): string {
  return target.innerHTML.replace(/id="fl-[a-z0-9]+-/g, 'id="fl-PREFIX-');
}
