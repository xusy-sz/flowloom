<script module lang="ts">
  /** 挂/卸计数（票 20 换档往返无泄漏面）：实例计数不随组件树重建。 */
  export const contentProbe = {
    mounts: 0,
    unmounts: 0,
    reset(): void {
      contentProbe.mounts = 0;
      contentProbe.unmounts = 0;
    },
  };
</script>

<script lang="ts">
  /** 测试夹具：带挂/卸计数的内容组件（票 20 换档往返用）。props 契约同
   * ContentFixture；额外暴露 `lod` 供中间档断言。居 fixtures/ 不入 npm files 面。 */
  import { onMount } from 'svelte';
  import type { NodeContentProps } from '../src/svelte/node-components';

  let { id, typeId, width, height, lod }: NodeContentProps = $props();
  onMount(() => {
    contentProbe.mounts += 1;
    return () => {
      contentProbe.unmounts += 1;
    };
  });
</script>

<div
  class="lod-content-probe"
  data-fl-lod-content={id}
  data-fl-lod-content-type={typeId}
  data-fl-lod-content-width={String(width)}
  data-fl-lod-content-height={String(height)}
  data-fl-lod-content-tier={lod}
></div>
