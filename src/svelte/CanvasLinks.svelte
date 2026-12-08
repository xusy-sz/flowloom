<script lang="ts">
  /** CanvasLinks 连线渲染内部件（票 15 自 CanvasView 抽出守 400 行文件红线——
   * RerouteDots 抽取同款先例，行为零改既有挂载缝测试为对照面）：既有边分段曲线
   * +to 端箭头（票 35 实心三角，屏幕恒定经 scale 补偿）+中继点 dots+端口点+拖动
   * 实时预览，模型单源 link-render（端口源含根记录集——占位/代理口合成，票 10；
   * reroute 机态供拖点高亮，票 11）。票 22 增类型色消费点：端口点/连线按词表
   * typeId 取 --fl-port-{typeId}/--fl-link-{typeId}（宿主 CSS 供值的开放集；未声明
   * 走中性缺省）。票 13 增聚焦/调暗标记：focus prop 自查 id 落边轨道 path+箭头
   * path 的 data-fl-focus/data-fl-dim（箭头随边；零内建视觉）。票 15 增剔除面：
   * cull prop 过滤边/端口点/中继点与跨线桥输入集，svg 携挂载边数读数。票 20 增
   * 缩放档：低配档只留骨架路径（无箭头/中继点/桥、端口点只给回全量节点），svg 根
   * `data-fl-lod`=基准档（不受逐节点覆盖影响）。票 18 增 2D 边层撤轨面：canvas 档
   * 简单边的轨道 path 不挂（箭头仍挂），命中/选中/复杂边归 SVG。不出 barrel。 */
  import type {
    Bounds,
    CanvasGraphState,
    CanvasSubgraph,
    EdgeCullOptions,
    EdgeShape,
    LinkGesture,
    NodeRegistry,
    RerouteGesture,
  } from '../kernel/index';
  import RerouteDots from './RerouteDots.svelte';
  import { focusMark, type FocusSet } from './focus-props';
  import { linkRenderModel } from './link-render';
  import type { LodView } from './lod-view.svelte';
  import type { EdgeComponent } from './edge-components';

  let {
    registry,
    subgraphs,
    graph,
    linkGesture,
    rerouteGesture,
    selected,
    edgeSelection,
    hoveredEdge,
    scale = 1,
    edgeShape,
    edgeJump = false,
    focus,
    cull,
    lod,
    edgeComponent,
    canvasEdgeIds,
  }: {
    registry: NodeRegistry;
    subgraphs: readonly CanvasSubgraph[];
    graph: CanvasGraphState;
    linkGesture: LinkGesture;
    rerouteGesture: RerouteGesture;
    selected: ReadonlySet<string>;
    /** 边选中集（票 13）：逐边自查落 data-fl-edge-selected（库零内建颜色，token 供色）。 */
    edgeSelection?: ReadonlySet<string>;
    /** 悬停边 id（票 13）：pointer-move 内核命中经渲染层内部缝贯入，落 data-fl-edge-hover。 */
    hoveredEdge?: string;
    /** 镜头缩放（票 35）：箭头屏幕恒定补偿（11/scale 世界长）；缺省 1。 */
    scale?: number;
    /** 边形状全局缺省（票 52）：词表 per-type 覆盖优先；缺省 'bezier'。 */
    edgeShape?: EdgeShape;
    /** 跨线桥开关（票 53）：边-边交叉处半圆弧跳过；缺省 false 零行为变化。 */
    edgeJump?: boolean;
    /** 聚焦/调暗集（票 13）：逐元素自查落属性；缺省=关闭（无标记）。 */
    focus?: FocusSet | null;
    /** 视口剔除（票 15）：rect=剔除矩形+边粗筛参数；缺省=关（全量逐字不变）。
     * 过滤边/端口点/中继点与跨线桥输入集（gesture/pinned 边由接线层钉住）。 */
    cull?: EdgeCullOptions & { rect: Bounds };
    /** 缩放档（票 20，19 §5）：低配档边=骨架（路径保留；无箭头/中继点/桥，
     * 端口点只给回全量节点）；`data-fl-lod` 挂 svg 根=基准档（不受逐节点覆盖）。 */
    lod?: LodView;
    /** 自定义边内容单槽（票 15，spec §4.6/D2）：宿主返回 SVG 内容，挂在每条边
     * 路径与箭头之后（`data-fl-edge-content`=边 id 包裹）；库仍负责路径/箭头/命中
     * 与选中/悬停 data 钩子。不传=零 DOM 零行为变化；低配档仍挂（槽归宿主自决
     * 内容成本）。 */
    edgeComponent?: EdgeComponent;
    /** canvas 承担的边 id（票 18，2D 基础边层）：命中时撤掉轨道 path（箭头/端口点/
     * 复杂边仍由 SVG 负责）；缺省空集=全量 SVG 轨道（1.34.0 行为不变）。 */
    canvasEdgeIds?: ReadonlySet<string>;
  } = $props();

  /** 边侧基准档（票 20，19 §5）：只有 low 退化；关档/中间档与全量逐字相同。 */
  const lodTier = $derived(lod?.enabled === true ? lod.baseTier : 'full');

  /** 边 id→原记录索引（票 15 内容槽）：links 视图只带渲染投影，槽要拿 data 原边。 */
  const edgeById = $derived(new Map(graph.edges.map((edge) => [edge.id, edge])));

  const links = $derived(
    linkRenderModel({ registry, subgraphs }, graph, linkGesture, {
      reroute: rerouteGesture,
      selected,
      scale,
      edgeShape,
      edgeJump,
      cull,
      lod: lodTier,
      lodFullNodeIds: lodTier === 'low' ? lod?.fullIds : undefined,
    }),
  );

  /** 类型色 var 链（票 22）：token 名形状守卫——typeId 非安全形状（词表宿主数据
   * 不设信）走 undefined=中性缺省，不产坏 var 名。 */
  function typeColorVar(family: 'port' | 'link', typeId: string | undefined): string | undefined {
    if (typeId === undefined || !/^[A-Za-z0-9_-]+$/.test(typeId)) return undefined;
    const neutral = family === 'port' ? '--fl-port' : '--fl-link';
    return `var(--fl-${family}-${typeId}, var(${neutral}, #64748b))`;
  }
</script>

<svg
  class="fl-edges"
  data-fl-mounted-edge-count={links.edges.length}
  data-fl-lod={lod?.enabled === true ? lodTier : undefined}
>
  {#each links.edges as view (view.id)}
    {#if canvasEdgeIds?.has(view.id) !== true}
      <path
        d={view.d}
        data-fl-edge={view.id}
        data-fl-focus={focusMark(focus?.edges, view.id)}
        data-fl-dim={focusMark(focus?.dim?.edges, view.id)}
        data-fl-edge-selected={edgeSelection?.has(view.id) ? '' : undefined}
        data-fl-edge-hover={hoveredEdge === view.id ? '' : undefined}
        class:fl-edge-highlighted={view.highlighted}
        style:--fl-link-own={typeColorVar('link', view.typeId)}
        vector-effect="non-scaling-stroke"
      />
    {/if}
  {/each}
  {#if lodTier !== 'low'}
    {#each links.edges as view (view.id)}
      <!-- to 端箭头（票 35）：层序=边路径之上端口点之下（点压箭头尖=箭入端口）；
           低配档整趟不挂（票 20，19 §5） -->
      <path
        class="fl-arrow"
        data-fl-arrow={view.id}
        data-fl-focus={focusMark(focus?.edges, view.id)}
        data-fl-dim={focusMark(focus?.dim?.edges, view.id)}
        data-fl-edge-selected={edgeSelection?.has(view.id) ? '' : undefined}
        data-fl-edge-hover={hoveredEdge === view.id ? '' : undefined}
        class:fl-edge-highlighted={view.highlighted}
        d={view.arrow}
        style:--fl-link-own={typeColorVar('link', view.typeId)}
      />
    {/each}
  {/if}
  {#if edgeComponent}
    {#each links.edges as view (view.id)}
      {@const EdgeContent = edgeComponent}
      {@const contentEdge = edgeById.get(view.id)}
      {#if contentEdge}
        <g data-fl-edge-content={view.id}>
          <EdgeContent
            edge={contentEdge}
            selected={edgeSelection?.has(view.id) === true}
            hovered={hoveredEdge === view.id}
            {scale}
          />
        </g>
      {/if}
    {/each}
  {/if}
  {#each links.ports as dot (dot.key)}
    <circle
      class="fl-port"
      data-fl-port-side={dot.side}
      data-fl-node={dot.nodeId}
      data-fl-type={dot.nodeTypeId}
      cx={dot.x}
      cy={dot.y}
      r="4"
      style:fill={typeColorVar('port', dot.typeId)}
      vector-effect="non-scaling-stroke"
    />
  {/each}
  {#if lodTier !== 'low'}
    <RerouteDots dots={links.reroutes} />
  {/if}
  {#if links.preview}
    <path
      class="fl-link-preview"
      data-fl-link-preview
      data-fl-link-valid={links.preview.valid}
      d={links.preview.d}
      vector-effect="non-scaling-stroke"
    />
  {/if}
</svg>

<style>
  .fl-edges {
    position: absolute;
    top: 0;
    left: 0;
    width: 100%;
    height: 100%;
    overflow: visible;
    pointer-events: none;
  }
  /* 半径走 r 属性不走 CSS（票 19）：CSS 几何属性含 var() 在 Chromium 首挂不绘
   * （jsdom 亦不解析）——几何属性化是引擎无关的确定性路径。
   * 连线色（票 22）：类型色经 --fl-link-own 内联间接（inline 自定属性→样式表解
   * 析——不高亮类与类型色争 inline 优先级；类型色边悬停/选中高亮仍让位选区色）。 */
  .fl-edges path {
    fill: none;
    stroke: var(--fl-link-own, var(--fl-link, #64748b));
    stroke-width: 3;
  }
  /* 选中邻接边（票 19）：选区色+加粗——选节点的连接指引（特异性压过类型色行） */
  .fl-edges path.fl-edge-highlighted {
    stroke: var(--fl-selection, #2563eb);
    stroke-width: 4;
  }
  /* 边悬停/选中（票 13）：零内建颜色——token 带浅色回退、宿主可覆写；选中后置
   * 压过悬停与邻接高亮（同特异性后行胜），箭头同链跟色。 */
  .fl-edges path[data-fl-edge-hover] {
    stroke: var(--fl-edge-hover, #94a3b8);
  }
  .fl-edges path[data-fl-edge-selected] {
    stroke: var(--fl-edge-selected, #2563eb);
    stroke-width: 4;
  }
  .fl-edges path.fl-arrow[data-fl-edge-hover] {
    fill: var(--fl-edge-hover, #94a3b8);
  }
  .fl-edges path.fl-arrow[data-fl-edge-selected] {
    fill: var(--fl-edge-selected, #2563eb);
  }
  /* to 端箭头（票 35）：实心三角屏恒定 11px（几何面已按镜头 1/scale 补偿）；色走
   * 边的类型色同链（inline 间接同款）——类型色/中性缺省自动跟随；选中邻接随高亮
   * 变选区色。stroke:none 必须在（同特异度的）边高亮行之后——箭头是 fill 件，吃
   * 通配边规则的 3px 世界单位描边会随镜头增减破屏幕恒定（挂载缝静态红线钉死） */
  .fl-edges path.fl-arrow {
    fill: var(--fl-link-own, var(--fl-link, #64748b));
    stroke: none;
  }
  .fl-edges path.fl-edge-highlighted.fl-arrow {
    fill: var(--fl-selection, #2563eb);
  }
  /* 端口点类型色（票 22）：inline style:fill 直接覆写（点无类竞争态——比边简洁，
   * 不需间接层）；未类型化走本规则中性色 */
  .fl-port {
    fill: var(--fl-port, #64748b);
    stroke: var(--fl-canvas-bg, #f6f7f9);
    stroke-width: 1;
  }
  .fl-link-preview {
    stroke: var(--fl-link-valid, #16a34a);
  }
  .fl-link-preview[data-fl-link-valid='false'] {
    stroke: var(--fl-link-invalid, #dc2626);
  }
</style>
