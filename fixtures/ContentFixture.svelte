<script lang="ts">
  /** 测试夹具：内容组件的最小形（票 04 注册位用例消费）——演示宿主内容组件的
   * props 契约（id/typeId/data/selected/内容区宽高）。数据属性暴露每个 prop 便于
   * 断言「内容组件收到精确内容区尺寸」。居 fixtures/ 不入 npm files 面，不入
   * barrel 不对外。 */
  import type { NodeContentProps } from '../src/svelte/node-components';

  let { id, typeId, data, selected, width, height, readOnly, lod }: NodeContentProps = $props();
</script>

<div
  class="content-fixture"
  data-fl-content-fixture={id}
  data-fl-content-type={typeId}
  data-fl-content-selected={String(selected)}
  data-fl-content-width={String(width)}
  data-fl-content-height={String(height)}
  data-fl-content-readonly={String(readOnly)}
  data-fl-content-lod={lod}
  data-fl-content-data={JSON.stringify(data)}
>
  <button type="button" data-fl-content-probe>内容</button>
</div>
