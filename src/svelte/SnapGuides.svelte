<script lang="ts">
  /** 吸附参考线世界坐标渲染层（票 08，spec §4.2）：挂 `.fl-world` 变换层内、
   * 节点之后——参考线位置=图坐标，随平移缩放单一 transform 随动。层与每条线恒
   * `pointer-events:none`（inline+CSS 双保险），不合成画布事件、不进图/undo/
   * 序列化；视觉走 `--fl-guide` token（宿主可覆盖，库给缺省色）。空集零 DOM
   * （CanvasView.snap 缺省关=逐字零变化）。
   *
   * 线长按当前视口图矩形裁（world 层布局盒≠可视图范围，缩放/平移后必须显式
   * 取 visibleGraphRect）；视口尺寸未发布（jsdom/首帧）退化为零长线——DOM 钩子
   * 与位置仍可断言。
   * 票 09 增等间距标注：`spacing` 参考线画两段括号（主轴线段+端点短刻度）与
   * 距离标签（两段同值，标签背景/前景走 `--fl-guide-label-bg/-fg` token）；位置
   * 全图坐标，标签按段中点居中。 */
  import { visibleGraphRect } from '../kernel/index';
  import type {
    AlignmentSnapGuide,
    Bounds,
    CanvasViewport,
    Size,
    SnapAxis,
    SnapGuide,
    SnapSpacingAxis,
    SpacingSegment,
    SpacingSnapGuide,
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

  /** 世界坐标矩形（括号线段/端点刻度共用）。 */
  interface GuideRect {
    x: number;
    y: number;
    width: number;
    height: number;
  }

  /** 距离标签：段中点（CSS translate(-50%,-50%) 居中）。 */
  interface GuideLabel {
    x: number;
    y: number;
    text: string;
  }

  /** 一条等间距参考线的渲染几何（两段等长间隙）。 */
  interface SpacingRender {
    axis: SnapSpacingAxis;
    segments: GuideRect[];
    ticks: GuideRect[];
    labels: GuideLabel[];
  }

  /** 端点刻度长（图坐标 px——随世界层缩放，与线体同域）。 */
  const TICK_LENGTH = 6;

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

  /** 参考线→对齐线行（只认 alignment；spacing 走 spacingsOf）。 */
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

  /** 单段括号线：横排=沿 x 的 1px 线，竖排=沿 y 的 1px 线，交叉轴取 crossPosition。 */
  function segmentOf(
    axis: SnapSpacingAxis,
    cross: number,
    segment: SpacingSegment,
  ): GuideRect {
    return axis === 'horizontal'
      ? { x: segment.from, y: cross, width: segment.to - segment.from, height: 1 }
      : { x: cross, y: segment.from, width: 1, height: segment.to - segment.from };
  }

  /** 端点短刻度（垂直于间距方向的 6px 线，两端各一）。 */
  function tickAt(x: number, y: number, width: number, height: number): GuideRect {
    return { x: x - width / 2, y: y - height / 2, width, height };
  }

  /** 单段两端刻度：横排=段起止处的竖刻度，竖排=段起止处的横刻度。 */
  function ticksOf(
    axis: SnapSpacingAxis,
    cross: number,
    segment: SpacingSegment,
  ): GuideRect[] {
    return axis === 'horizontal'
      ? [tickAt(segment.from, cross, 1, TICK_LENGTH), tickAt(segment.to, cross, 1, TICK_LENGTH)]
      : [tickAt(cross, segment.from, TICK_LENGTH, 1), tickAt(cross, segment.to, TICK_LENGTH, 1)];
  }

  /** 距离文本：图单位取整（与节点坐标同域；不做小数噪声）。 */
  function distanceText(distance: number): string {
    return String(Math.round(distance));
  }

  /** 单段距离标签位置：段中点落在括号线上（横排 y=cross，竖排 x=cross）。 */
  function labelOf(
    axis: SnapSpacingAxis,
    cross: number,
    segment: SpacingSegment,
    text: string,
  ): GuideLabel {
    const middle = (segment.from + segment.to) / 2;
    return axis === 'horizontal'
      ? { x: middle, y: cross, text }
      : { x: cross, y: middle, text };
  }

  /** 单条 spacing 参考线→渲染几何（段/刻度/标签三段同源）。 */
  function spacingOf(guide: SpacingSnapGuide): SpacingRender {
    const segments = guide.segments.map((segment) =>
      segmentOf(guide.axis, guide.crossPosition, segment),
    );
    const ticks = guide.segments.flatMap((segment) =>
      ticksOf(guide.axis, guide.crossPosition, segment),
    );
    const text = distanceText(guide.distance);
    const labels = guide.segments.map((segment) =>
      labelOf(guide.axis, guide.crossPosition, segment, text),
    );
    return { axis: guide.axis, segments, ticks, labels };
  }

  /** 参考线→等间距渲染行（只认 spacing）。 */
  function spacingsOf(list: readonly SnapGuide[]): SpacingRender[] {
    const spacings: SpacingRender[] = [];
    for (const guide of list) if (guide.kind === 'spacing') spacings.push(spacingOf(guide));
    return spacings;
  }

  const lines = $derived(linesOf(guides, viewport, viewSize));
  const spacings = $derived(spacingsOf(guides));
</script>

{#if lines.length > 0 || spacings.length > 0}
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
    {#each spacings as spacing, index (`spacing-${spacing.axis}-${index}`)}
      <div class="fl-snap-spacing" data-fl-snap-spacing-guide={spacing.axis}>
        {#each spacing.segments as segment, segmentIndex (`segment-${segmentIndex}`)}
          <div
            class="fl-snap-spacing-segment"
            data-fl-snap-spacing-segment
            style:left="{segment.x}px"
            style:top="{segment.y}px"
            style:width="{segment.width}px"
            style:height="{segment.height}px"
          ></div>
        {/each}
        {#each spacing.ticks as tick, tickIndex (`tick-${tickIndex}`)}
          <div
            class="fl-snap-spacing-tick"
            data-fl-snap-spacing-tick
            style:left="{tick.x}px"
            style:top="{tick.y}px"
            style:width="{tick.width}px"
            style:height="{tick.height}px"
          ></div>
        {/each}
        {#each spacing.labels as label, labelIndex (`label-${labelIndex}`)}
          <div
            class="fl-snap-spacing-label"
            data-fl-snap-spacing-label
            style:left="{label.x}px"
            style:top="{label.y}px"
          >
            {label.text}
          </div>
        {/each}
      </div>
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
  /* 等间距分组层：满铺世界层，子元素仍用世界坐标定位（票 09）。 */
  .fl-snap-spacing {
    position: absolute;
    inset: 0;
    pointer-events: none;
  }
  /* 括号线段与端点刻度：与对齐线同色（--fl-guide）。 */
  .fl-snap-spacing-segment,
  .fl-snap-spacing-tick {
    position: absolute;
    background: var(--fl-guide, #ec4899);
    pointer-events: none;
  }
  /* 距离标签：段中点居中，背景/前景走 label token；不吃指针。 */
  .fl-snap-spacing-label {
    position: absolute;
    transform: translate(-50%, -50%);
    padding: 2px 4px;
    border-radius: 3px;
    background: var(--fl-guide-label-bg, #ec4899);
    color: var(--fl-guide-label-fg, #ffffff);
    font-size: 11px;
    font-variant-numeric: tabular-nums;
    line-height: 1;
    white-space: nowrap;
    pointer-events: none;
  }
</style>
