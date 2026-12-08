/** 视口动作命令（票 22 自 controller 抽出守 400 行红线——keyboard-actions 先例；
 * 票 01 加 ViewportCommands 协作件）：全图适配的尺寸读数与 kernel 目标计算在渲染层
 * 调用方（CanvasView.fitView 量容器），本模块只做「尺寸 → fitView 视口 →
 * setViewport」的 kernel 接线。setViewport/fitView 两门面方法委托本类，后续缩放
 * 控制（票 04 setZoom/zoomBy/zoomLocked）在此扩面，不挤门面。 */
import type {
  CanvasGraphState,
  CanvasViewport,
  NodeRegistry,
  ViewportLimits,
} from '../kernel/index';
import { FIT_VIEW_MARGIN, fitView as fitViewKernel } from '../kernel/index';

export interface ViewportHost {
  /** 当前容器视图（fit 的节点/子图输入；set 不读）。 */
  view(): CanvasGraphState;
  /** 词表（fit 的节点派生尺寸源）。 */
  readonly registry: NodeRegistry;
  /** 缩放上下限（fit 目标夹取）。 */
  readonly limits: ViewportLimits;
  /** 视口静默写入（写后不通知——通知归本模块与门面既有次序收口）。 */
  write(viewport: CanvasViewport): void;
  /** 订阅通知（set/fit 成功恰一次——既有 setViewport 语义）。 */
  notify(): void;
}

/** 视口命令协作件（票 01）：setViewport=静默写+通知（视口不入 undo）；
 * fit=渲染层尺寸读数后的全图适配（空图/零尺寸 no-op false，零通知）。 */
export class ViewportCommands {
  constructor(private readonly host: ViewportHost) {}

  set(viewport: CanvasViewport): void {
    this.host.write(viewport);
    this.host.notify();
  }

  fit(width: number, height: number, margin: number = FIT_VIEW_MARGIN): boolean {
    const view = this.host.view();
    const next = fitViewKernel(
      { registry: this.host.registry, subgraphs: view.subgraphs },
      view.nodes,
      { width, height },
      { margin, limits: this.host.limits },
    );
    if (next === undefined) return false;
    this.set(next);
    return true;
  }
}
