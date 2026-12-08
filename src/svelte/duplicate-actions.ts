/** 选区复制协作者（票 03，controller 公开面 duplicateSelection 的实现体）：
 * 命令/程序化路=默认一档偏移（PASTE_OFFSET_PX 同档 20px）、新集即选区、恰一张
 * 快照；Alt 拖拽起手路=plan 零偏移克隆（副本压原位，随后的 pointer-move 由选区
 * 机带离，快照仍只在松手落一张——手势级粒度策略票 04）。两路共用 kernel
 * duplicateSelection 与同一分配器注入（ids.ts 全局查重跳号——组 id 同域）。
 * 只读姿态：本协作者不判——程序化/命令放行归门面策略（命令面按 id 拦），
 * 用户手势拦截住选区机（readOnly 在 pointer-down 前短路）。 */
import {
  PASTE_OFFSET_PX,
  duplicateSelection,
  type CanvasGraphState,
  type DuplicateIdAllocator,
  type DuplicateResult,
  type Point,
} from '../kernel/index';

/** 默认复制偏移（图坐标 px）：与粘贴首档同值——Mod+D 副本可见、不压原位叠放。 */
export const DUPLICATE_OFFSET_PX = PASTE_OFFSET_PX;

/** Alt 拖拽起手计划（不写图不提交——结果交选区机并入同一手势）。 */
export type DuplicatePlan = (
  graph: CanvasGraphState,
  selected: ReadonlySet<string>,
) => DuplicateResult;

/** 门面注入面（id 取号对根态查重——alloc* 的 graph 参数含本次已落新对象）。 */
export interface DuplicateHost {
  view(): CanvasGraphState;
  selected(): ReadonlySet<string>;
  setSelection(ids: ReadonlySet<string>): void;
  allocNode(graph: CanvasGraphState): string;
  allocEdge(graph: CanvasGraphState): string;
  allocGroup(graph: CanvasGraphState): string;
  mutate(next: CanvasGraphState): void;
}

/** 复制协作者（剪贴板 Pasteboard 同构：状态无，只持宿主闭包）。 */
export class DuplicateActions {
  constructor(private readonly host: DuplicateHost) {}

  /** Alt 拖拽起手：零偏移克隆（原节点不动）；空来源=空新集（选区机回退普通拖动）。 */
  plan: DuplicatePlan = (graph, selected) =>
    duplicateSelection(graph, selected, { offset: ZERO_OFFSET, alloc: this.alloc() });

  /** 命令/程序化路：默认一档偏移；空选区 undefined（零快照零通知）；成功恰一张快照。 */
  run(offset?: Point): ReadonlySet<string> | undefined {
    const result = duplicateSelection(this.host.view(), this.host.selected(), {
      offset: offset ?? { x: DUPLICATE_OFFSET_PX, y: DUPLICATE_OFFSET_PX },
      alloc: this.alloc(),
    });
    if (result.newIds.size === 0) return undefined;
    this.host.setSelection(result.newIds);
    this.host.mutate(result.graph); // 恰一张快照
    return result.newIds;
  }

  /** 分配器单点（plan/run 同源——门面 ids.ts 查重域含累积图，组 id 同域）。 */
  private alloc(): DuplicateIdAllocator {
    return {
      nodeId: (graph) => this.host.allocNode(graph),
      edgeId: (graph) => this.host.allocEdge(graph),
      groupId: (graph) => this.host.allocGroup(graph),
    };
  }
}

/** 拖拽起手零偏移（副本压原位上，随后由拖动位移带离——Alt 语义）。 */
const ZERO_OFFSET: Point = { x: 0, y: 0 };
