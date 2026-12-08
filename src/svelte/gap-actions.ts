/** 间距手柄手势写面（票 07 自 controller 抽出——layout-actions/node-edge-actions
 * 协作件先例）：批量位置预览+手势末恰一张快照。门面 moveNode 是命令式逐次写
 * （每调一次一张快照），手柄拖动逐帧落位会碎成 N 张——本模块把「拖动帧只写
 * 视图、松手收口一次」的快照粒度收在协作件内，门面只留一行委托。
 * 预览走 moveNodesTo（绝对坐标单趟落位，组框不随动——v1 手柄只处理普通节点，
 * 组框几何不进本路）；无命中/同坐标帧零写零通知。收口只提交**未落账的预览
 * 位移**：无预览或位移已被外部收口时 false 零快照。选区/边/手势机不动（位置
 * 写面，非编辑语义）。 */
import type { CanvasGraphState, Point } from '../kernel/index';
import { moveNodesTo } from '../kernel/index';

export interface GapActionsHost {
  /** 当前容器视图（手柄拖动的图域）。 */
  view(): CanvasGraphState;
  /** 容器写回（含级联 prune——预热帧不落快照）。 */
  writeView(next: CanvasGraphState): void;
  /** 图编辑快照落账（手势末恰一张）。 */
  commit(): void;
  /** 订阅通知（预览有图变化恰一次；收口自身也通知——undo 栈可逆态翻转）。 */
  notify(): void;
}

export class GapActions {
  /** 自上次收口以来是否有未落账的预览位移（多次预览合并为一张快照）。 */
  private pending = false;

  constructor(private readonly host: GapActionsHost) {}

  /** 预览帧：整批绝对坐标写视图、不落快照；无实际位移=同引用零写零通知。 */
  preview(positions: ReadonlyMap<string, Point>): void {
    const view = this.host.view();
    const next = moveNodesTo(view, positions);
    if (next === view) return;
    this.host.writeView(next);
    this.pending = true;
    this.host.notify();
  }

  /** 松手收口：有未落账位移恰一张快照；否则 false（无空快照噪声）。 */
  commit(): boolean {
    if (!this.pending) return false;
    this.pending = false;
    this.host.commit();
    this.host.notify();
    return true;
  }
}
