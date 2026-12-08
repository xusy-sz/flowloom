<script lang="ts">
  /** ZoomControl 缩放卫星（票 04）——卫星件族（Minimap/SelectionToolbox 先例）：宿主
   * 挂载并负责摆放/外壳样式；共享同一 controller。功能=适配、预设档（缺省
   * 35%/50%/100%）、加减、缩放锁定。**全部按钮与 F/+/- 同源**：适配/越界夹取走
   * controller.fitView/setZoom/zoomBy（内建 fl:zoom-in/out 命令执行体也委托
   * controller.zoomBy——键位与按钮不会分叉）；锁定走 setZoomLocked，真源在
   * controller（组件卸载不解除）。锁定中缩放按钮禁用但适配保留（fitView 退化为
   * 只居中不缩放）。aria 文案经 labels props 覆写；data-fl-zoom-* 为测试钩子。
   * onViewportChange 只随视口值变化触发（同引用比较——图变化/锁定翻转不发），
   * 供宿主持久化；库不写 localStorage。 */
  import type { CanvasViewport } from '../kernel/index';
  import { BUILTIN_COMMANDS, KEYBOARD_ZOOM_FACTOR } from './command-actions';
  import type { CanvasController } from './controller';
  import { satelliteIsolation } from './satellite';
  import {
    ZOOM_CONTROL_PRESETS,
    resolveZoomControlLabels,
    sameZoom,
    zoomPercent,
    type ZoomControlLabels,
  } from './zoom-control';

  let {
    controller,
    presets = ZOOM_CONTROL_PRESETS,
    labels,
    onViewportChange,
  }: {
    controller: CanvasController;
    /** 预设倍率档（缺省 35%/50%/100%；文案自动取整数百分比，点击经 setZoom 夹取）。 */
    presets?: readonly number[];
    /** aria 文案覆写（未传键走缺省中文——labels.ts 同款姿态）。 */
    labels?: ZoomControlLabels;
    /** 视口变化回调（宿主自行持久化；库不写 localStorage）：只在视口值变化时触发
     * （引用比较——图变化/锁定翻转不发），卸载即停。 */
    onViewportChange?: (viewport: CanvasViewport) => void;
  } = $props();

  const text = $derived(resolveZoomControlLabels(labels));
  // 初值捕获是有意的：controller 是外部可变状态（卫星件模式同 CanvasView）
  // svelte-ignore state_referenced_locally
  let viewport = $state(controller.getViewport());
  // svelte-ignore state_referenced_locally
  let locked = $state(controller.isZoomLocked());

  $effect(() => {
    let last = controller.getViewport();
    const off = controller.subscribe(() => {
      const next = controller.getViewport();
      viewport = next;
      locked = controller.isZoomLocked();
      if (next === last) return; // 非视口变更（图/锁定）不回调
      last = next;
      onViewportChange?.(next);
    });
    return off;
  });

  /** 适配：CanvasView 发布的视口尺寸直连 controller.fitView（F 命令同底）；非常规
   * 装配未发布时回落命令面（渲染层覆写 runner 或 no-op 占位）。 */
  function fit(): void {
    const size = controller.viewSize.get();
    if (size !== undefined && size.width > 0 && size.height > 0) {
      controller.fitView(size.width, size.height);
      return;
    }
    controller.commands.executeCommand(BUILTIN_COMMANDS.fitView);
  }

  /** 预设渲染面：文案=整数百分比；活动档按当前 scale 同值容差高亮。 */
  const presetItems = $derived(
    presets.map((scale) => ({
      scale,
      percent: zoomPercent(scale),
      active: sameZoom(viewport.scale, scale),
    })),
  );
</script>

<div
  class="fl-zoom"
  role="group"
  aria-label={text.group}
  data-fl-zoom-control
  data-fl-zoom-locked={locked ? 'true' : undefined}
  data-fl-satellite=""
  {...satelliteIsolation}
>
  <button
    type="button"
    class="fl-zoom-btn"
    data-fl-zoom-fit
    title={text.fit}
    aria-label={text.fit}
    onclick={fit}>适配</button
  >
  {#each presetItems as item (item.scale)}
    <button
      type="button"
      class="fl-zoom-btn"
      data-fl-zoom-preset={String(item.percent)}
      data-fl-zoom-active={item.active ? 'true' : undefined}
      title={text.preset(item.percent)}
      aria-label={text.preset(item.percent)}
      disabled={locked}
      onclick={() => controller.setZoom(item.scale)}>{item.percent}%</button
    >
  {/each}
  <button
    type="button"
    class="fl-zoom-btn"
    data-fl-zoom-in
    title={text.zoomIn}
    aria-label={text.zoomIn}
    disabled={locked}
    onclick={() => controller.zoomBy(KEYBOARD_ZOOM_FACTOR)}>+</button
  >
  <button
    type="button"
    class="fl-zoom-btn"
    data-fl-zoom-out
    title={text.zoomOut}
    aria-label={text.zoomOut}
    disabled={locked}
    onclick={() => controller.zoomBy(1 / KEYBOARD_ZOOM_FACTOR)}>-</button
  >
  <button
    type="button"
    class="fl-zoom-btn"
    data-fl-zoom-lock
    title={locked ? text.unlock : text.lock}
    aria-label={locked ? text.unlock : text.lock}
    aria-pressed={locked ? 'true' : 'false'}
    onclick={() => controller.setZoomLocked(!locked)}>{locked ? '解锁' : '锁定'}</button
  >
</div>

<style>
  /* 无壳（Minimap 先例）：宿主 overlay 负责定位；根只做按钮栈+token 视觉。
   * 锁定/活动档背景走 --fl-zoom-active-bg（tokens.css 已备四色），缺省回退浅蓝。 */
  .fl-zoom {
    display: inline-flex;
    flex-direction: column;
    gap: 2px;
    padding: 4px;
    border: 1px solid var(--fl-zoom-border, #e2e8f0);
    border-radius: 6px;
    background: var(--fl-zoom-bg, #ffffff);
    color: var(--fl-zoom-fg, #334155);
    font: 12px/1.4 system-ui, sans-serif;
    pointer-events: auto;
  }
  .fl-zoom-btn {
    min-width: 48px;
    padding: 2px 6px;
    border: 1px solid transparent;
    border-radius: 4px;
    background: none;
    color: inherit;
    font: inherit;
    cursor: pointer;
  }
  .fl-zoom-btn:hover:not(:disabled) {
    background: var(--fl-zoom-active-bg, #eff6ff);
  }
  .fl-zoom-btn[data-fl-zoom-active='true'],
  .fl-zoom-btn[aria-pressed='true'] {
    border-color: var(--fl-zoom-border, #e2e8f0);
    background: var(--fl-zoom-active-bg, #eff6ff);
  }
  .fl-zoom-btn:disabled {
    cursor: default;
    opacity: 0.45;
  }
</style>
