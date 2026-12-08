<script lang="ts">
  /** 测试夹具：边内容组件最小形（票 15 单槽用例消费）——把四个 props 全量暴露为
   * data 属性，供断言 edge/selected/hovered/scale 的传递与 data 分支取用。
   * 居 fixtures/ 不入 npm files 面，不入 barrel 不对外。 */
  import type { EdgeComponentProps } from '../src/svelte/edge-components';

  let { edge, selected, hovered, scale }: EdgeComponentProps = $props();
</script>

<g
  data-fl-edge-fixture={edge.id}
  data-fl-edge-fixture-selected={String(selected)}
  data-fl-edge-fixture-hovered={String(hovered)}
  data-fl-edge-fixture-scale={String(scale)}
  data-fl-edge-fixture-data={edge.data === undefined ? '' : JSON.stringify(edge.data)}
>
  <rect x="0" y="0" width="10" height="10" data-fl-edge-fixture-mark />
</g>
