/** CanvasView 渲染层接线（票 01 抽件，守 400 行红线）：命令执行体覆写、面包屑
 * 前缀跳转、实例 fitView 实现——纯搬移自组件 script，行为/DOM 逐字不变；组件
 * 只留 runes 与模板（后续 input/出口命令在此加线）。 */
import type { CanvasController } from './controller';
import { BUILTIN_COMMANDS } from './command-actions';
import { focusOutsideCanvas } from './canvas-focus';
import { canvasGestureActive } from './canvas-gesture';
import { copyToSystemClipboard, pasteFromSystemClipboard } from './clipboard';
import type { NodePlacement } from './placement.svelte';

/** 拖线空白落点钩子接线（票 03）：连线机空白终局→同款搜索面板（携起拖端口）。
 * 返回清理面：仅当钩子仍指向本次装载的入口时清位（宿主改写不被冲掉）。 */
export function attachLinkEmptyDrop(
  controller: CanvasController,
  place: Pick<NodePlacement, 'openLinkSearch'>,
): () => void {
  controller.onLinkEmptyDrop = place.openLinkSearch;
  return () => {
    if (controller.onLinkEmptyDrop === place.openLinkSearch) {
      controller.onLinkEmptyDrop = undefined;
    }
  };
}

/** 命令执行体的渲染层覆写（票 14）：量测/系统桥类闭包画布根与系统剪贴板——无头
 * 占位在此替换；键位与工具条按钮同走 controller.commands（票 50 增 activate-selection）。 */
export function attachCommandRunners(
  controller: CanvasController,
  fitView: (margin?: number) => boolean,
  place: Pick<NodePlacement, 'activateSelection'>,
): void {
  controller.commands.setRunner('fl:fit-view', fitView);
  controller.commands.setRunner('fl:activate-selection', place.activateSelection);
  controller.commands.setRunner('fl:copy', () => copyToSystemClipboard(controller));
  controller.commands.setRunner('fl:paste', () => void pasteFromSystemClipboard(controller));
}

/** 出口命令的渲染层覆写（票 03）：DOM 焦点移出画布（向前/向后）。有在途手势
 * （选区框/拖、连线、reroute）时 no-op——手势取消仍归 Esc 既有取消路，出口不抢；
 * 右键菜单开面期同样 no-op（复核 B：Shift+Esc 不得把焦点从菜单下抽走）；只读姿态
 * 不拦（出口是导航，spec §4.3）。root getter 事件时取值（挂载/换代安全）。 */
export function attachExitRunners(
  controller: CanvasController,
  root: () => HTMLElement | undefined,
): void {
  const blocked = (): boolean =>
    canvasGestureActive(controller) || controller.getContextMenuState() !== undefined;
  controller.commands.setRunner(BUILTIN_COMMANDS.exitCanvas, () => {
    if (blocked()) return;
    focusOutsideCanvas(root(), 'forward');
  });
  controller.commands.setRunner(BUILTIN_COMMANDS.exitCanvasBackward, () => {
    if (blocked()) return;
    focusOutsideCanvas(root(), 'backward');
  });
}

/** 面包屑点击：跳到该前缀路径（量自身容器尺寸做适配兜底——无 LRU 记忆时）。 */
export function createCrumbTarget(
  controller: CanvasController,
  root: () => HTMLElement | undefined,
): (index: number) => void {
  return (index) => {
    const path = controller.getNavPath().slice(0, index);
    const el = root();
    const fitSize =
      el === undefined ? undefined : { width: el.clientWidth, height: el.clientHeight };
    controller.navigateTo(path, fitSize);
  };
}

/** 一键全图适配（量自身容器尺寸；空图/零尺寸 no-op）。 */
export function fitViewOf(
  controller: CanvasController,
  root: HTMLElement | undefined,
  margin?: number,
): boolean {
  if (root === undefined) return false;
  return controller.fitView(root.clientWidth, root.clientHeight, margin);
}
