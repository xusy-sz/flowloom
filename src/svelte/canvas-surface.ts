/** CanvasView 的纯表层面（票 15 后外置，守 400 行红线）：world 层变换串、画布根
 * class、组框选中谓词——零状态、零 DOM 依赖，组件模板直读。 */
import type { CanvasViewport, ViewportMachineState } from '../kernel/index';

/** world 层 CSS 变换（屏幕 = (图 − offset) × scale 单源口径）。 */
export function worldTransformOf(viewport: CanvasViewport): string {
  const tx = (-viewport.offsetX * viewport.scale).toFixed(2);
  const ty = (-viewport.offsetY * viewport.scale).toFixed(2);
  return `translate(${tx}px, ${ty}px) scale(${viewport.scale})`;
}

/** 画布根 class 串（平移态/空格平移态两枚修饰类）。 */
export function canvasClassOf(machine: ViewportMachineState): string {
  return ['fl-canvas', machine.panning ? 'fl-panning' : '', machine.spaceDown ? 'fl-pan-mode' : '']
    .filter(Boolean)
    .join(' ');
}

/** 组框选中态（票 09）：组全成员皆在选区=整组被选中（点组框即成员全选的面）。 */
export function groupSelectedOf(
  memberIds: readonly string[],
  selected: ReadonlySet<string>,
): boolean {
  return memberIds.length > 0 && memberIds.every((id) => selected.has(id));
}
