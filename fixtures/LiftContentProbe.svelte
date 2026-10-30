<script module lang="ts">
  /** 挂/卸计数（票 22 开/关往返与换节点键控面）：实例计数不随组件树重建。 */
  export const liftProbe = {
    mounts: 0,
    unmounts: 0,
    reset(): void {
      liftProbe.mounts = 0;
      liftProbe.unmounts = 0;
    },
  };
</script>

<script lang="ts">
  /** 测试夹具：抬升卡内容组件（票 22）——props 全暴露 + 两个可聚焦钮（焦点陷阱/
   * 焦点进入用）；不写 DOM id（graph id 不得当 DOM id——卡片与基座两份挂载）。 */
  import { onMount } from 'svelte';
  import type { NodeContentProps } from '../src/svelte/node-components';

  let { id, typeId, data, selected, width, height, readOnly, lod }: NodeContentProps = $props();
  onMount(() => {
    liftProbe.mounts += 1;
    return () => {
      liftProbe.unmounts += 1;
    };
  });
</script>

<div
  data-fl-lift-probe={id}
  data-fl-probe-type={typeId}
  data-fl-probe-width={String(width)}
  data-fl-probe-height={String(height)}
  data-fl-probe-lod={lod}
  data-fl-probe-readonly={String(readOnly)}
  data-fl-probe-selected={String(selected)}
  data-fl-probe-data={JSON.stringify(data)}
>
  <button type="button" data-fl-probe-a>一</button>
  <button type="button" data-fl-probe-b>二</button>
</div>
