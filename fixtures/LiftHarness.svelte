<script lang="ts">
  /** 测试夹具：CanvasView 的 lift prop 反应式容器（票 22——LiftOptions 变更即时
   * 重算几何的更新路；测试经 fixtures/lift-config.svelte.ts 改袋）。 */
  import type { CanvasController } from '../src/svelte/controller';
  import type { NodeComponent } from '../src/svelte/node-components';
  import type { LiftConfigBag } from './lift-config.svelte';
  import CanvasView from '../src/svelte/CanvasView.svelte';

  let {
    controller,
    config,
    nodeComponents,
    readOnly = false,
  }: {
    controller: CanvasController;
    config: LiftConfigBag;
    nodeComponents?: Record<string, NodeComponent>;
    readOnly?: boolean;
  } = $props();
</script>

<CanvasView
  {controller}
  lift={config.value}
  {nodeComponents}
  {readOnly}
  animation={{ mode: 'none' }}
/>
