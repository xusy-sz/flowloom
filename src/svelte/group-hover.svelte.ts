/** 分组悬浮观察面（票 10）：CanvasView 工具模块（hover-tooltip/title-edit 先例）——
 * 画布根 pointermove 记画布本地屏幕点，命中组框（内核 hitTestGroup 单源，折叠组
 * 吃压缩卡片盒）即得悬浮组 id；pointerleave 清空。仅用于折叠钮显现条件（组框悬浮
 * 或成员选中），零图面影响、零快照、不入序列化。$derived 跟随图变化（组移动/折叠
 * 后悬浮 id 自动重算）；根元素晚绑定/重挂由 bind 的返回值收口。 */
import { hitTestGroup } from '../kernel/index';
import type { CanvasGraphState, CanvasViewport, Point } from '../kernel/index';
import { elementRect } from './input-normalize';

export interface GroupHoverDeps {
  graph(): CanvasGraphState;
  viewport(): CanvasViewport;
  root(): HTMLElement | undefined;
}

export interface GroupHoverView {
  readonly hoveredGroupId: string | undefined;
}

/** 建悬浮观察面并挂根监听（组件初始化期调用一次；根变化自动重挂）。 */
export function createGroupHoverView(deps: GroupHoverDeps): GroupHoverView {
  let point = $state<Point>();
  const hoveredGroupId = $derived.by(() => {
    const p = point;
    return p === undefined ? undefined : hitTestGroup(deps.viewport(), deps.graph().groups, p)?.id;
  });

  function bind(): () => void {
    const el = deps.root();
    if (el === undefined) return () => {};
    const onMove = (e: PointerEvent): void => {
      const rect = elementRect(el);
      point = { x: e.clientX - rect.left, y: e.clientY - rect.top };
    };
    const onLeave = (): void => {
      point = undefined;
    };
    el.addEventListener('pointermove', onMove);
    el.addEventListener('pointerleave', onLeave);
    return () => {
      el.removeEventListener('pointermove', onMove);
      el.removeEventListener('pointerleave', onLeave);
    };
  }

  $effect(() => bind());
  return {
    get hoveredGroupId() {
      return hoveredGroupId;
    },
  };
}
