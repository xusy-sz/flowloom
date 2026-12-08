<script lang="ts">
  /** CanvasEdgeLayer 内部件（票 18，spec §4.15）：简单边基础描边的单张 2D 位图。
   * 层序住 .fl-world 内、组框之后、SVG 连线层之前——基础描边在箭头/端口点/复杂边
   * 之下；`pointer-events:none` 不合成画布手势。canvas 盒住图坐标 offset、CSS 尺寸
   * =视口/scale（world 层 CSS 变换后正好落满视口，位图像素按 DPR 放大不糊）。
   *
   * 绘制面全在 edge-layer-canvas.ts（假 context 可直测）；本件只读环境、拿 context、
   * 调 paintEdgeCanvas。真 getContext 返回 null（探测通过但环境残缺）→ `onFail` 让
   * 接线层翻回 SVG（简单边轨道在 SVG 侧重新挂载，不空白）。色值按 typeId 记忆化
   * ——首次遇到该型读 computed style，不逐帧读（宿主主题变更需重挂，已知限制）。 */
  import type { CanvasViewport } from '../kernel/index';
  import { EdgeCanvasColorCache, paintEdgeCanvas, type EdgeCanvasPlan } from './edge-layer-canvas';

  let {
    plan,
    viewport,
    onFail,
  }: {
    plan: EdgeCanvasPlan;
    viewport: CanvasViewport;
    /** 2D 上下文实测失败回调（接线层翻回 SVG 档）。 */
    onFail: () => void;
  } = $props();

  let canvas: HTMLCanvasElement | undefined = $state();
  /** typeId→描边色记忆表（undefined=中性 --fl-link；实例住组件，不落模块态）。 */
  const colors = new EdgeCanvasColorCache();
  let failedReported = false;

  /** 画布盒世界定位/尺寸（world 坐标）：左上角=图坐标 offset，宽高=视口/scale。 */
  const box = $derived.by(() => {
    const css = plan.cssSize;
    if (css === undefined) return undefined;
    const scale = viewport.scale > 0 ? viewport.scale : 1;
    return {
      left: `${viewport.offsetX}px`,
      top: `${viewport.offsetY}px`,
      width: `${css.width / scale}px`,
      height: `${css.height / scale}px`,
    };
  });

  /** 描边色（类型色 token 链；缺失回退中性色；按 typeId 记忆化）。 */
  const colorOf = (typeId: string | undefined): string =>
    colors.colorOf(canvas?.parentElement ?? undefined, typeId);

  $effect(() => {
    const el = canvas;
    const bitmap = plan.bitmap;
    const rect = plan.rect;
    if (el === undefined || bitmap === undefined || rect === undefined) return;
    if (el.width !== bitmap.width) el.width = bitmap.width;
    if (el.height !== bitmap.height) el.height = bitmap.height;
    const ctx = el.getContext('2d');
    if (ctx === null) {
      if (!failedReported) {
        failedReported = true;
        onFail();
      }
      return;
    }
    const stats = paintEdgeCanvas({
      ctx,
      bitmap,
      scale: viewport.scale,
      viewport,
      rect,
      paths: plan.paths,
      ids: plan.canvasEdgeIds,
      colorOf,
      pathOf: (d) => new Path2D(d),
    });
    el.dataset.flCanvasDrawn = String(stats.drawn);
  });
</script>

<canvas
  bind:this={canvas}
  class="fl-edge-canvas"
  data-fl-edge-canvas
  data-fl-canvas-edge-count={plan.canvasEdgeIds.size}
  data-fl-canvas-rebuilds={plan.rebuilds ?? 0}
  aria-hidden="true"
  style:left={box?.left}
  style:top={box?.top}
  style:width={box?.width}
  style:height={box?.height}
></canvas>

<style>
  /* 位图盒（票 18）：世界坐标绝对定位、不吃指针；世界层 CSS 变换负责随动。 */
  .fl-edge-canvas {
    position: absolute;
    pointer-events: none;
  }
</style>
