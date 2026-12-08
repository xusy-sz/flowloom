/** 吸附协作者（票 08，spec §4.2）：`CanvasView.snap` prop 配置槽 + 拖动候选场 +
 * 当前参考线三件。控制器持实例，派发环与渲染层各经内部缝读写——宿主 API 只有
 * `CanvasView.snap`（本类不出 barrel）。
 *
 * 候选场在渲染层先剔除：视口图矩形（含 overscan，屏幕 px 折图单位）∩可见节点，
 * 再排除本次拖动的 id——内核 computeSnap 只做锚点最近对齐，不做全图扫描。视图
 * 尺寸未发布/0×0（jsdom/首帧）回退全量节点：候选构建仍是 O(N) 线性，语义不打折。
 * 票 09：候选场同时携带组框表（组数远小于节点数，全量搬运）——选区侧据此识别
 * 整组拖动并按组框吸附；组框不是候选（候选仍只认节点矩形）。
 * 配置与参考线均零通知零快照：参考线是侧车呈现态（不进图/undo/序列化）。 */
import {
  hittableNodes,
  nodeRect,
  resolveSnapOptions,
  visibleGraphRect,
  visibleNodes,
} from '../kernel/index';
import type {
  CanvasGraphState,
  CanvasGroup,
  CanvasViewport,
  DefSource,
  ResolvedSnapOptions,
  Size,
  SnapArena,
  SnapGroupFrame,
  SnapGuide,
  SnapOptions,
  SnapRect,
} from '../kernel/index';

/** 候选保留圈（屏幕 px——与剔除缺省同档；只影响吸附候选，不影响 DOM 挂载）。 */
export const SNAP_CANDIDATE_OVERSCAN_PX = 200;

/** 空参考线稳定引用（清空路径不分配）。 */
export const EMPTY_SNAP_GUIDES: readonly SnapGuide[] = [];

export class SnapActions {
  private options: ResolvedSnapOptions | undefined;
  /** 当前参考线（拖动帧写入；手势结束由选区机空数组清空）。 */
  guides: readonly SnapGuide[] = EMPTY_SNAP_GUIDES;

  constructor(private readonly viewSize: () => Size | undefined) {}

  /** 配置写入（CanvasView.snap 声明式绑定）：归一后关档清参考线；零通知零快照。 */
  setOptions(snap: boolean | SnapOptions | undefined): void {
    this.options = resolveSnapOptions(snap);
    if (this.options === undefined) this.guides = EMPTY_SNAP_GUIDES;
  }

  /** 参考线写入（派发环选区结果单点）。 */
  setGuides(guides: readonly SnapGuide[]): void {
    this.guides = guides;
  }

  /** 渲染层读面（票 08）：只有拖动手势中才暴露当前参考线；空闲/框选/手势结束=
   * 空集稳定引用（不泄漏上一次拖动的线）。 */
  visibleGuides(dragging: boolean): readonly SnapGuide[] {
    return dragging ? this.guides : EMPTY_SNAP_GUIDES;
  }

  /** 拖动候选场：视口剔除→排除移动 id→矩形表；关档 undefined（拖动零变化）。
   * 候选只取 hittableNodes（票 10 复核 P0）：折叠组的隐藏成员不吸引吸附——它们
   * 没有挂载面，吸附到看不见的边会让拖动「凭空跳」。 */
  arena(
    graph: CanvasGraphState,
    viewport: CanvasViewport,
    source: DefSource,
    movingIds: ReadonlySet<string>,
  ): SnapArena | undefined {
    const options = this.options;
    if (options === undefined) return undefined;
    const size = this.viewSize();
    const rect =
      size === undefined ? undefined : visibleGraphRect(viewport, size, SNAP_CANDIDATE_OVERSCAN_PX);
    const nodes = hittableNodes(graph);
    const visible = rect === undefined ? nodes : visibleNodes(source, nodes, rect);
    const candidates: SnapRect[] = [];
    for (const node of visible) {
      if (movingIds.has(node.id)) continue;
      candidates.push({ id: node.id, ...nodeRect(source, node) });
    }
    return { options, candidates, groups: graph.groups.map(groupFrameOf) };
  }
}

/** 组记录→组框吸附代理（成员名单+组框矩形；组框=成员包围盒+padding）。 */
function groupFrameOf(group: CanvasGroup): SnapGroupFrame {
  return {
    id: group.id,
    memberIds: group.memberIds,
    x: group.x,
    y: group.y,
    width: group.width,
    height: group.height,
  };
}
