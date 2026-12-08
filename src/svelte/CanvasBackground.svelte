<script lang="ts">
  /** 点阵/网格/十字背景（票 02，spec §4.10）：挂在 `.fl-world` 首子的纯呈现层——
   * 缺省 `background` undefined 不渲染任何元素（1.34.0 DOM 不变）；开启后自身按
   * 1/scale 反变换铺满视口，渐变在屏幕坐标重复并随世界位移取相位，因而平移缩放
   * 都跟随内容；屏幕格距由 background-props.ts 的 2 的幂步进夹在 [gap, 2×gap)。
   * `pointer-events: none`：不合成也不拦截画布手势；颜色/尺寸只走 --fl-bg-* token。
   * 背景不进图/undo/序列化/semanticHash，PNG/SVG 导出走独立生成器保持中性底。 */
  import type { CanvasViewport } from '../kernel/index';
  import { backgroundLayerOf, type BackgroundOptions } from './background-props';

  interface Props {
    /** 缺省 undefined=关闭（零背景元素）；对象=开启（variant 必填）。 */
    background?: BackgroundOptions;
    /** 视口（平移/缩放随动与自适应格距的唯一输入）。 */
    viewport: CanvasViewport;
  }

  let { background, viewport }: Props = $props();

  const layer = $derived(
    background === undefined ? undefined : backgroundLayerOf(background, viewport),
  );
</script>

{#if layer !== undefined}
  <div
    class="fl-background"
    data-fl-background={layer.variant}
    aria-hidden="true"
    style={layer.style}
  ></div>
{/if}
