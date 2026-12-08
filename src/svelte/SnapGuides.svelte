<script lang="ts">
  /** 吸附参考线世界坐标渲染层（票 08，spec §4.2）：挂 `.fl-world` 变换层内、
   * 节点之后——参考线位置=图坐标，随平移缩放单一 transform 随动。层与每条线恒
   * `pointer-events:none`（inline+CSS 双保险），不合成画布事件、不进图/undo/
   * 序列化；视觉走 `--fl-guide` token（宿主可覆盖，库给缺省色）。空集零 DOM
   * （CanvasView.snap 缺省关=逐字零变化）。
   *
   * 线长按当前视口图矩形裁（world 层布局盒≠可视图范围，缩放/平移后必须显式
   * 取 visibleGraphRect）；视口尺寸未发布（jsdom/首帧）退化为零长线——DOM 钩子
   * 与位置仍可断言。`spacing` 变体是**票 09** 扩展位：本组件只画 alignment，
   * 等间距标注（含 `--fl-guide-label-bg/-fg` token）随票 09 在此加段。 */
  import { visibleGraphRect } from '../kernel/index';
  import type {
    AlignmentSnapGuide,
    Bounds,
    CanvasViewport,
    Size,
    SnapAxis,
    SnapGuide,
  } from '../kernel/index';

  interface Props {
    guides: readonly SnapGuide[];
    viewport: CanvasViewport;
    viewSize: Size | undefined;
  }

  let { guides, viewport, viewSize }: Props = $props();

  /** 一条线：图坐标左/上+宽高（竖线 width=1、横线 height=1，另轴取视口图范围）。 */
  interface GuideLine {
    axis: SnapAxis;
    x: number;
    y: number;
    width: number;
    height: number;
  }

  /** 零范围（视口尺寸未发布：jsdom/首帧——线长 0 但 DOM 钩子与位置照常）。 */
  const ZERO_EXTENT: Bounds = { minX: 0, minY: 0, maxX: 0, maxY: 0 };

  /** 当前可视世界范围（线长按此裁——world 层布局盒≠可视图范围）。 */
  function extentOf(view: CanvasViewport, size: Size | undefined): Bounds {
    if (size === undefined) return ZERO_EXTENT;
    const rect = visibleGraphRect(view, size, 0);
    return rect === undefined ? ZERO_EXTENT : rect;
  }

  /** 单条对齐线几何：竖线 1px 宽、横线 1px 高，另一轴取视口范围。 */
  function lineOf(guide: AlignmentSnapGuide, extent: Bounds): GuideLine {
    return guide.axis === 'vertical'
      ? {
          axis: 'vertical',
          x: guide.position,
          y: extent.minY,
          width: 1,
          height: extent.maxY - extent.minY,
        }
      : {
          axis: 'horizontal',
          x: extent.minX,
          y: guide.position,
          width: extent.maxX - extent.minX,
          height: 1,
        };
  }

  /** 参考线→几何行：只认 alignment（票 09 spacing 位）。 */
  function linesOf(
    list: readonly SnapGuide[],
    view: CanvasViewport,
    size: Size | undefined,
  ): GuideLine[] {
    const extent = extentOf(view, size);
    const lines: GuideLine[] = [];
    for (const guide of list) {
      if (guide.kind !== 'alignment') continue;
      lines.push(lineOf(guide, extent));
    }
    return lines;
  }

  const lines = $derived(linesOf(guides, viewport, viewSize));
</script>

{#if lines.length > 0}
  <div class="fl-snap-guides" data-fl-snap-guides style:pointer-events="none" aria-hidden="true">
    {#each lines as line, index (`${line.axis}-${index}`)}
      <div
        class="fl-snap-guide"
        data-fl-snap-guide={line.axis}
        style:left="{line.x}px"
        style:top="{line.y}px"
        style:width="{line.width}px"
        style:height="{line.height}px"
      ></div>
    {/each}
  </div>
{/if}

<style>
  /* 世界坐标图层：绝对定位满铺世界层、不吃指针（票 08 §4.2——参考线不拦手势）。 */
  .fl-snap-guides {
    position: absolute;
    inset: 0;
    pointer-events: none;
  }
  /* 线体：1px 实线，颜色走 token（库零内建色也可用缺省值）。 */
  .fl-snap-guide {
    position: absolute;
    background: var(--fl-guide, #ec4899);
    pointer-events: none;
  }
</style>
