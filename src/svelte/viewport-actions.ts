/** 视口动作命令（票 22 自 controller 抽出守 400 行红线——keyboard-actions 先例；
 * 票 01 加 ViewportCommands 协作件；票 04 扩缩放面）：全图适配的尺寸读数与 kernel
 * 目标计算在渲染层调用方（CanvasView.fitView 量容器），本模块做「尺寸 → 视口 →
 * setViewport」的 kernel 接线；setZoom/zoomBy/缩放锁定同居此类——夹取与锚点数学
 * 全部复用 kernel zoomTo（滚轮 zoomAt 同源），门面只留一行委托。锁定是旁挂交互态：
 * 真源住本类，镜像写派发环（滚轮/捏合拦截），不进图/undo/序列化。 */
import type {
  CanvasGraphState,
  CanvasViewport,
  NodeRegistry,
  Point,
  ViewportLimits,
} from '../kernel/index';
import {
  FIT_VIEW_MARGIN,
  centerViewportOn,
  fitView as fitViewKernel,
  screenToGraph,
  zoomAt,
  zoomTo,
} from '../kernel/index';
import type { SetZoomOptions } from './controller-types-state';
import type { ViewSizeSlot } from './view-size';

export interface ViewportHost {
  /** 当前容器视图（fit 的节点/子图输入；set 不读）。 */
  view(): CanvasGraphState;
  /** 词表（fit 的节点派生尺寸源）。 */
  readonly registry: NodeRegistry;
  /** 缩放上下限（fit/缩放目标夹取单源）。 */
  readonly limits: ViewportLimits;
  /** 当前镜头（锁定适配的「只居中」基准）。 */
  viewport(): CanvasViewport;
  /** 视口尺寸旁挂槽（缩放锚点缺省中心——票 45 同源；未发布回退屏幕原点）。 */
  readonly viewSize: ViewSizeSlot;
  /** 视口静默写入（写后不通知——通知归本模块与门面既有次序收口）。 */
  write(viewport: CanvasViewport): void;
  /** 订阅通知（set/fit/缩放成功恰一次——既有 setViewport 语义）。 */
  notify(): void;
  /** 缩放锁定镜像写入派发环（滚轮/捏合拦截判据——真源仍在 ViewportCommands）。 */
  setZoomLocked(locked: boolean): void;
}

/** 视口命令协作件（票 01/04）：setViewport=静默写+通知（视口不入 undo）；
 * fit=渲染层尺寸读数后的全图适配（空图/零尺寸 no-op false，零通知）；setZoom/
 * zoomBy=同一夹取+锚点数学；锁定为旁挂布尔（值语义通知）。 */
export class ViewportCommands {
  /** 缩放锁定真源（票 04——派发环镜像与门面查询共读此处）。 */
  private zoomLocked = false;

  constructor(private readonly host: ViewportHost) {}

  set(viewport: CanvasViewport): void {
    this.host.write(viewport);
    this.host.notify();
  }

  /** 全图适配（票 04 锁定时只居中不缩放）：目标仍由 kernel fitView 算（同一包围盒
   * 中心），锁定中取目标中心 + 当前 scale 重组视口——导航不因锁死镜头而失效。 */
  fit(width: number, height: number, margin: number = FIT_VIEW_MARGIN): boolean {
    const view = this.host.view();
    const next = fitViewKernel(
      { registry: this.host.registry, subgraphs: view.subgraphs },
      view.nodes,
      { width, height },
      { margin, limits: this.host.limits },
    );
    if (next === undefined) return false;
    if (this.zoomLocked) {
      const center = screenToGraph(next, { x: width / 2, y: height / 2 });
      this.set(centerViewportOn(this.host.viewport(), center, width, height));
      return true;
    }
    this.set(next);
    return true;
  }

  /** 绝对缩放（票 04）：锁定/无效/同值 no-op false；夹取+锚点委托 kernel zoomTo。 */
  setZoom(scale: number, options?: SetZoomOptions): boolean {
    if (this.zoomLocked || !(scale > 0)) return false;
    const anchor = options?.anchor ?? this.centerAnchor();
    return this.apply(zoomTo(this.host.viewport(), anchor, scale, this.host.limits));
  }

  /** 相对缩放（票 04）：缺省锚=视口中心（viewSize 槽）；滚轮同款 kernel zoomAt。 */
  zoomBy(factor: number): boolean {
    if (this.zoomLocked || !(factor > 0) || factor === 1) return false;
    const anchor = this.centerAnchor();
    return this.apply(zoomAt(this.host.viewport(), anchor, factor, this.host.limits));
  }

  /** 锁定翻转（票 04）：值语义恰一次通知（组件订阅重渲）；镜像进派发环。 */
  setZoomLocked(locked: boolean): void {
    const value = !!locked;
    if (value === this.zoomLocked) return;
    this.zoomLocked = value;
    this.host.setZoomLocked(value);
    this.host.notify();
  }

  isZoomLocked(): boolean {
    return this.zoomLocked;
  }

  /** 缩放落账：同引用=no-op false（贴限/同值——订阅去抖）；实际变化静默写+通知。 */
  private apply(next: CanvasViewport): boolean {
    if (next === this.host.viewport()) return false;
    this.set(next);
    return true;
  }

  /** 缩放缺省锚：视口中心（viewSize 槽已发布且非零尺寸）；否则屏幕原点（无头回退
   * ——票 47 裁 5 的键盘缩放回退语义，键位/按钮/宿主 API 三面一致）。 */
  private centerAnchor(): Point {
    const size = this.host.viewSize.get();
    if (size !== undefined && size.width > 0 && size.height > 0) {
      return { x: size.width / 2, y: size.height / 2 };
    }
    return { x: 0, y: 0 };
  }
}
