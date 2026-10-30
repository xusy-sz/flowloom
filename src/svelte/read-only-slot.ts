/** 只读姿态旁挂槽（票 14，view-size.ts / export-actions.ts 先例）：controller 实例上
 * 的被动声明面——**真源住门面**（不是图数据）。槽持布尔值、镜像进派发环（三机世界
 * readOnly 参数的单一来源）、翻转时触发环上收场（settleReadOnly：拖动/rereoute
 * 按松手收尾、连线中止、框选取消、菜单关闭）并通知一次。同值不通知；入参布尔化
 * （!!，undefined 同 opt-out 惯例按 false）。旁挂纪律：不进 node.data / undo /
 * semanticHash / UI 格式 / 导出、恒不落快照、不被 applyExternal 整包替换冲掉、
 * 不持久化（宿主偏好，存储归宿主）。 */
import type { DispatchLoop } from './dispatch-loop';

export class ReadOnlySlot {
  private readOnly = false;

  constructor(
    /** 派发环取用面（controller 装配期闭包惰性求值——成员初始化序不敏感）。 */
    private readonly loop: () => DispatchLoop,
    /** 翻转通知单点（controller.notify——收场合并进此次）。 */
    private readonly notify: () => void,
  ) {}

  get value(): boolean {
    return this.readOnly;
  }

  set(next: boolean): void {
    const value = !!next;
    if (value === this.readOnly) return;
    this.readOnly = value;
    const loop = this.loop();
    loop.readOnly = value;
    if (value) loop.settleReadOnly(); // 翻转立即生效并收场（零自身通知）
    this.notify();
  }
}
