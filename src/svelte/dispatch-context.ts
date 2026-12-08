/** 右键菜单旁挂观察（票 31；票 13 自 dispatch-loop 抽出守 400 行红线）：contextmenu
 * 不进四机（契约 v2 四机不认），环外观察——让位两吞（手势在途/空格平移态）→
 * resolveContextHit 命中解析→Windows 规则改选→开面态；菜单开面期 Escape 归关
 * 菜单（不清选区——Windows 习惯，ComfyUI 缺 Esc 的补位）。不改图零快照，开/关
 * 各恰一次通知（订阅去抖）。 */
import type {
  CanvasGraphState,
  CanvasViewport,
  ContextHit,
  ContextMenuOpen,
  KernelInputEvent,
  LinkMachineState,
  LinkWorld,
  RerouteMachineState,
  SelectionMachineState,
  ViewportMachineState,
} from '../kernel/index';
import { resolveContextHit } from '../kernel/index';

const ESCAPE_KEY = 'Escape';

/** 观察面依赖（dispatch-loop 的读面与两个写回调——一包传递兼合参数红线）。 */
export interface ContextMenuHost {
  view(): CanvasGraphState;
  viewport(): CanvasViewport;
  /** 完整机世界投影（命中解析吃边形状/锁单/校验单）。 */
  world(view: CanvasGraphState): LinkWorld;
  machine(): ViewportMachineState;
  selection(): SelectionMachineState;
  link(): LinkMachineState;
  reroute(): RerouteMachineState;
  /** 一次左键点选（按下+松开由本观察面成对构造——选区机唯一入口）。 */
  applySelection(event: KernelInputEvent): void;
  notify(): void;
}

export class ContextMenuObserver {
  /** 开面态（渲染层经 DispatchLoop.contextMenu 观察读；undefined=未开）。 */
  state: ContextMenuOpen | undefined;

  constructor(private readonly host: ContextMenuHost) {}

  /** 旁路路由：contextmenu 归本观察面；开面期 Escape 归关菜单。返回是否终局处置。 */
  route(event: KernelInputEvent): boolean {
    if (event.type === 'contextmenu') {
      this.open(event);
      return true;
    }
    if (event.type === 'key-down' && event.key === ESCAPE_KEY && this.state !== undefined) {
      this.close();
      return true;
    }
    return false;
  }

  /** 菜单开面收场（渲染层关闭交互的外点/Esc/点项终局都汇此单点；未开 no-op）。 */
  close(): void {
    if (this.state === undefined) return;
    this.state = undefined;
    this.host.notify();
  }

  /** 静默收场（票 31/13 复核 P1：只读翻转等程序化收场用）：只清开面态、不通知——
   * 通知归调用方合并一次发（settleReadOnly 契约），调用方不必伸手改 state。 */
  closeSilent(): void {
    this.state = undefined;
  }

  /** contextmenu 观察（让位两吞→命中解析→Windows 改选→开面；不改图零快照）。 */
  private open(event: Extract<KernelInputEvent, { type: 'contextmenu' }>): void {
    if (this.yielded()) return;
    const hit = resolveContextHit(this.host.viewport(), this.host.world(this.host.view()), event);
    this.reselect(event, hit);
    this.state = { hit, screen: { x: event.x, y: event.y } };
    this.host.notify();
  }

  /** 让位两吞（票 31 件 4）：四机手势在途（对齐 ComfyUI 拖动不弹）+空格平移态。 */
  private yielded(): boolean {
    return (
      this.host.machine().panning ||
      this.host.machine().spaceDown ||
      this.host.selection().gesture.kind !== 'idle' ||
      this.host.link().gesture.kind !== 'idle' ||
      this.host.reroute().gesture.kind !== 'idle'
    );
  }

  /** 右键改选 Windows 规则（票 31 件 5，票 27 追加裁定）：命中节点/端口且在选区
   * 外→喂既有 select 面一次左键点选（按下+松开一对——松开收拖动手势；同坐标同
   * 几何源必中同一节点，端口锚点在节点矩形内）；命中空白/边/reroute/组框不动
   * 选区。无位移零快照（commit 同引用被忽略）、零 semanticHash 扰动——选区=交互态。
   * 增选修饰随事件（ctrl 右键=并入，与左键同语义）。 */
  private reselect(
    event: Extract<KernelInputEvent, { type: 'contextmenu' }>,
    hit: ContextHit,
  ): void {
    if (hit.kind !== 'node' && hit.kind !== 'port') return;
    if (this.host.selection().selected.has(hit.nodeId)) return; // 命中在选区内=保选不动
    this.host.applySelection({
      type: 'pointer-down',
      x: event.x,
      y: event.y,
      button: 0,
      modifiers: event.modifiers,
    });
    this.host.applySelection({
      type: 'pointer-up',
      x: event.x,
      y: event.y,
      modifiers: event.modifiers,
    });
  }
}
