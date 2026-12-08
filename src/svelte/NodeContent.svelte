<script lang="ts">
  /** 内容区（票 04，自 CanvasNodes 抽出守 400 行红线）：content 档节点标题条以下
   * 整块交宿主内容组件（nodeComponents[typeId]）填满——未注册=空内容区，不回退
   * 三段式（内核几何/锚点已按 content 算，回退自相矛盾）。包裹默认不吞 pointer
   * （画布拖动/框选照常）；需要交互的内容用 satelliteIsolation 自断，图片自设
   * draggable=false。1px 边框含在节点盒内——组件根经直接子代选择器拉伸填满。
 * 票 20：`lod`（'full'|'mid'）原样透传——低配档整块不挂。票 17：词表声明
 * lowTier:'content' 的内容型在低配档仍挂宿主内容组件并传 `lod:'low'`（廉价
 * 缩略图归宿主）——低配档无标题条，组件收节点全盒尺寸（非标题条以下内容区）。 */
  import type { CanvasNode } from '../kernel/index';
  import type { NodeComponent } from './node-components';

  let {
    node,
    component,
    selected,
    width,
    height,
    readOnly = false,
    lod = 'full',
  }: {
    node: CanvasNode;
    component: NodeComponent | undefined;
    selected: boolean;
    /** 内容区宽（= nodeSize.width）。 */
    width: number;
    /** 内容区高（= max(0, nodeSize.height - NODE_HEADER_HEIGHT)）。 */
    height: number;
    /** 只读姿态（票 14 加性）：原样透传给宿主内容组件自决只读脸。 */
    readOnly?: boolean;
    /** 缩放档（票 20 加性；票 17 增 'low'）：`'mid'`=中间档挂载/`'full'`=全量档/
     * `'low'`=低配档宿主内容槽（无标题条，宽高=节点全盒）。 */
    lod?: 'full' | 'mid' | 'low';
  } = $props();
</script>

<div
  class="fl-node-content-body"
  class:fl-node-content-fill={lod === 'low'}
  data-fl-node-content
>
  {#if component !== undefined}
    {@const Content = component}
    <Content
      id={node.id}
      typeId={node.typeId}
      data={node.data}
      {selected}
      {width}
      {height}
      {readOnly}
      {lod}
    />
  {/if}
</div>

<style>
  .fl-node-content-body {
    position: relative;
    display: flex;
    flex: 1;
    min-height: 0;
    overflow: hidden;
    border-radius: 0 0 5px 5px;
  }
  /* 低配档宿主内容槽（票 17）：无标题条，内容盒铺满节点全盒——四角同根部圆角
   * （存量中/全量档仍只圆下缘）。 */
  .fl-node-content-body.fl-node-content-fill {
    border-radius: 5px;
  }
  .fl-node-content-body > :global(*) {
    flex: 1 1 auto;
    min-width: 0;
    min-height: 0;
  }
</style>
