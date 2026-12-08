/** 选区投影/锚点/遍历/框选矩形工具（票 13 自 selection.ts 抽出守 400 行红线；
 * 既有导出面经 selection.ts 再导出不变）：选区 id 集→节点对象投影、图序末位锚、
 * 键盘遍历步进、框选手势规范矩形——纯函数零 DOM/零 Svelte，消费方仍从 kernel
 * barrel 或 './selection' 取（本文件不入 barrel，selection 面再导出）。 */
import type { CanvasGraphState, CanvasNode } from './types';
import type { SelectionGesture } from './selection';
import type { Rect } from './geometry';

/** 空边集哨兵（单一共享常量，票 13 复核）：选区机 `edges` 为加性可选字段，读面
 * 统一 `state.edges ?? EMPTY_EDGES`；空集只读不改写——所有缺省读面同引用。 */
export const EMPTY_EDGES: ReadonlySet<string> = new Set<string>();

/** 选区 id 集→节点对象投影（票 44 宿主便捷面单源）：图序保形（与点选次序无关）、
 * 节点对象同引用（图不可变值语义——未变节点恒同对象，store 面去抖依据）；空集
 * 空数组。controller.getSelectedNodes 与 selection store 两消费方同实现。 */
export function selectedNodes(
  graph: CanvasGraphState,
  selected: ReadonlySet<string>,
): CanvasNode[] {
  return graph.nodes.filter((node) => selected.has(node.id));
}

/** 图序末位选中锚点（票 50 遍历/aria-activedescendant/Enter 激活面的单源锚）：
 * 选中集在 graph.nodes 序中的最后一个（与点选次序无关）；空选区/空图 undefined。
 * 多选「只指一个」的已知边界以此锚定（票 47 裁 2）。泛型签名：消费面既喂
 * CanvasNode[]（命令/激活）也喂结构面 {id}[]（labels 引用面）。 */
export function selectionAnchor<T extends { id: string }>(
  nodes: readonly T[],
  selected: ReadonlySet<string>,
): T | undefined {
  let anchor: T | undefined;
  for (const node of nodes) if (selected.has(node.id)) anchor = node;
  return anchor;
}

/** 键盘遍历改选区（票 50，Tab/Shift+Tab 命令执行体的 kernel 纯函数）：无选区=
 * 图序首（step=1）/末（step=-1）；有选区=自锚点（图序末位选中）步进一位替换单选
 * ——多选收窄为步进落点（锚点语义见 selectionAnchor），图序循环 wrap（末位后回
 * 首位）。空图 undefined（命令 no-op）；图序=graph.nodes 序（确定稳定，票 47 裁 2）。 */
export function traverseSelection(
  nodes: readonly CanvasNode[],
  selected: ReadonlySet<string>,
  step: 1 | -1,
): ReadonlySet<string> | undefined {
  if (nodes.length === 0) return undefined;
  const anchor = selectionAnchor(nodes, selected);
  if (anchor === undefined) return new Set([nodes[step === 1 ? 0 : nodes.length - 1]!.id]);
  const index = (nodes.indexOf(anchor) + step + nodes.length) % nodes.length;
  return new Set([nodes[index]!.id]);
}

/** 两点→规范矩形（左上角+正宽高）；与渲染共用同一几何源（单一几何源先例同 nodeSize）。 */
export function boxRect(gesture: Extract<SelectionGesture, { kind: 'box' }>): Rect {
  return {
    x: Math.min(gesture.anchor.x, gesture.current.x),
    y: Math.min(gesture.anchor.y, gesture.current.y),
    width: Math.abs(gesture.anchor.x - gesture.current.x),
    height: Math.abs(gesture.anchor.y - gesture.current.y),
  };
}
