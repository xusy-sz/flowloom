/** 外部摄入·既有节点写入（票 04 自 external.ts 分出守 400 行红线）：保留型拒涂写
 * 由调用方先行；本模块裁 data 整包替换 + **宽高仅 content 档可写**（富内容节点几何
 * 归宿主，default 档严格路抛教学错、resilient 路跳尺寸仍应用 data）。data 与尺寸
 * 全同值返回原节点引用（no-op 契约——调用方同引用返回原图）。
 * 变更单/字段政策语义面仍以 external.ts 文件头为单一叙事。 */
import type { CanvasGraphState, CanvasNode } from './types';
import type { DefSource } from './geometry';
import { nodeChrome } from './geometry';
import { dataEquals } from './data-equal';
import type { ExternalNodeChange } from './external';

/** 既有节点写入裁决（票 04）：content 档可写宽高；default 档严格路抛教学错、
 * resilient 路跳尺寸仍应用 data。返回新节点或原引用（全同值 no-op）。 */
export function patchExistingNode(
  source: DefSource,
  existing: CanvasNode,
  entry: ExternalNodeChange,
  resilient: boolean,
): CanvasNode {
  const writeSizes = sizeWritable(source, existing, entry, resilient);
  return patchedNode(existing, entry, writeSizes);
}

/** 宽高写入裁决（票 04 §6）：content 档=富节点几何归宿主；default 档仍词表派生
 * （严格路 fail-loud，resilient 栈再锚路跳过尺寸）。 */
function sizeWritable(
  source: DefSource,
  node: CanvasNode,
  entry: ExternalNodeChange,
  resilient: boolean,
): boolean {
  if (entry.width === undefined && entry.height === undefined) return false;
  if (nodeChrome(source, node) === 'content') return true;
  if (resilient) return false;
  throw new Error(
    `变更单 nodes.upsert「${entry.id}」：宽高只对 content 档节点开放` +
      `（「${node.typeId}」是 default 档，尺寸由词表派生）` +
      `——改词表项声明 chrome:'content'，或改用 defaultSize 表达缺省尺寸`,
  );
}

/** data 与/或宽高的最小差分写入（data 浅拷贝防宿主对象别名——不可变值语义）。 */
function patchedNode(
  existing: CanvasNode,
  entry: ExternalNodeChange,
  writeSizes: boolean,
): CanvasNode {
  const data = { ...(entry.data ?? {}) };
  const patched = dataEquals(existing.data, data) ? existing : { ...existing, data };
  if (!writeSizes) return patched;
  const width = entry.width ?? existing.width;
  const height = entry.height ?? existing.height;
  if (width === existing.width && height === existing.height) return patched;
  const next = { ...patched };
  if (entry.width !== undefined) next.width = entry.width;
  if (entry.height !== undefined) next.height = entry.height;
  return next;
}

/** 同引用图返回（写入无命中——no-op 契约的单点收口，供调用方无需再判）。 */
export function withPatchedNode(
  graph: CanvasGraphState,
  existing: CanvasNode,
  patched: CanvasNode,
): CanvasGraphState {
  if (patched === existing) return graph;
  return { ...graph, nodes: graph.nodes.map((n) => (n.id === existing.id ? patched : n)) };
}
