<script lang="ts">
  /** CanvasNodes=节点渲染内部件（票 21 自 CanvasView 抽出守 400 行红线——CanvasLinks
   * 先例；不出 barrel）。票 22 chrome 统一形：全部节点=标题条+端口标签行+widget 行
   * 三段可选叠加（退化居中单行形收编——观感统一归本票；零端口零控件=仅标题条）。
   * 盒契约（票 18 延续）：DOM 盒=kernel 派生矩形——标题条高/端口行高/widget 行高/
   * 块尾 padding 四常量自 kernel 内联进 style，CSS 不另立第二数值源。类别色=词表
   * def.color 透传注入 --fl-node-cat（kernel 只搬运），标题带 CSS 侧 color-mix 混
   * 节点底色（浅深两套自适应——原型三版对比裁定，见票 22）；未声明=var 缺省透明
   * （中性）。widget 行=事件隔离包裹层（satelliteIsolation 机制复用+标记分名
   * data-fl-widget——控件嵌 fl-world 变换层非卫星浮面板，票 21 裁定）：点控件不改
   * 选区不起拖、控件内键入不触发画布命令键（断冒泡即隔离——监听在画布根）、
   * textarea 滚轮不缩放画布；平移态（空格按住/平移手势中）隔离让位——pointer
   * 事件转发画布起平移（R1 直接输入：平移手势压过控件命中）。
   * 票 26 折叠两态：三段形（有 widgets）节点标题条供 chevron 开关——命令路
   * controller.toggleNodeCollapsed（恰一张快照）；折叠态=标题条形（端口行/widget
   * 块不渲染——DOM 盒=kernel 折叠矩形 32，禁 display:none 藏行），端口点由
   * CanvasLinks 沿折叠高均分锚定（kernel portPositions 单源）。退化形（无
   * widgets）默认不供开关（票内裁定：价值低）；chevron 事件自吞（同 widget 行
   * 机制——不与拖动/标题双击改名冲突，平移态让位同款）。
   * 票 33 增节点状态呈现：nodeStates props 直达（零 kernel 缝零 node.data 写零
   * undo/semanticHash 污染）——双轨透传落节点根（nodeStateTransport action，键
   * 形状守卫）+结构位两件（徽章恒渲染纯结构钩/进度条 vars.progress 键在场才渲
   * 染）——几何不变：两位皆既有盒内 overlay 零高度，nodeSize 不知情。票 50 增
   * aria 面：节点根 role="group"+aria-label=displayNodeTitle 单源+DOM id
   * （aria-activedescendant 引用面）；折叠钮两态文案经 labels 覆写贯入。票 13 增
   * 聚焦/调暗属性钩：focus prop 逐元素自查落节点根 data-fl-focus/data-fl-dim（纯
   * 呈现零内建视觉）。票 04 增富内容档：词表 chrome:'content' 型恒渲染标题条（节点
   * 身份优先——用户裁定），标题条以下内容区交 nodeComponents[typeId] 组件填满；无
   * 端口行/widget 行/折叠钮；未注册组件=空内容区（不回退三段式——内核几何/锚点已
   * 按 content 算）。默认档 DOM 零变化（无 data-fl-chrome 钩）。票 14 增只读姿态：
   * readOnly prop 下折叠 chevron 不渲染（标题条抽 NodeHeader 内件）；供件原样收
   * readOnly（widget 五型 disabled、内容组件加性 prop），DOM/盒契约其余零变化。票 20
   * 增缩放档（19 §3）：实际档位=基准档∪逐节点回全量集；低配根零子树（只去阴影，
   * 视觉全宿主 CSS）、中间档=标题条+内容、全量档逐字如旧；行块抽 NodePortRows/
   * NodeWidgetRows 守 400 行红线。票 17 增低配档宿主内容槽：词表 lowTier:'content'
   * 的内容型低配档仍挂 NodeContent 并传 lod:'low'（无标题条，缩略图铺满全盒）；缺省
   * 'block'/default 型低配档仍零子树（1.34.0 逐字）——纯渲染旁挂。 */
  import type { CanvasController } from './controller';
  import type { CanvasGraphState, CanvasNode, LodTier } from '../kernel/index';
  import {
    displayNodeTitle,
    nodeCategoryColor,
    nodeChrome,
    nodeContentSize,
    nodeLowTier,
    nodeSize,
    nodeWidgets,
    portRowPairs,
    withoutCollapsedMembers,
  } from '../kernel/index';
  import { hasProgressVar, nodeStateTransport, type NodeState } from './node-states';
  import { flNodeTransition, type NodeTransitionParams } from './animation-props';
  import { nodeTransitionParamsOf } from './animation-driver';
  import { focusMark, type FocusSet } from './focus-props';
  import type { LodView } from './lod-view.svelte';
  import NodeContent from './NodeContent.svelte';
  import NodeHeader from './NodeHeader.svelte';
  import NodePortRows from './NodePortRows.svelte';
  import NodeWidgetRows from './NodeWidgetRows.svelte';
  import type { NodeComponent } from './node-components';
  import type { WidgetComponent } from './widgets';

  let {
    controller,
    graph,
    nodes,
    selected,
    panYield = false,
    widgetComponents = {},
    nodeComponents = {},
    nodeStates,
    idPrefix = 'fl-node',
    collapseLabel = '折叠节点',
    expandLabel = '放开节点',
    focus,
    readOnly = false,
    lod,
  }: {
    controller: CanvasController;
    graph: CanvasGraphState;
    /** 实际挂载的节点（票 15 剔除面——`{#each}` 迭代它；缺省/全量=graph.nodes）。
     * graph 仍供 registry 源与 subgraphs（派生尺寸/端口/子图合成）。 */
    nodes: readonly CanvasNode[];
    selected: ReadonlySet<string>;
    /** 平移态让位（票 21 R1 直接输入）：true=widget 行不吞 pointer 事件（画布起平移）。 */
    panYield?: boolean;
    /** 自定义 widget 注册位（kind→组件）——覆盖内建通用件（PropertiesPanel 同形）。 */
    widgetComponents?: Record<string, WidgetComponent>;
    /** 富内容节点组件注册位（typeId→组件，票 04）：content 档内容区填满组件；
     * 未注册=空内容区（不回退三段式）。 */
    nodeComponents?: Record<string, NodeComponent>;
    /** 节点状态袋（票 33）：nodeId→NodeState 双轨透传落节点根；活图更新=替换袋对象。 */
    nodeStates?: Record<string, NodeState>;
    /** 节点 DOM id 前缀（票 50）：`${idPrefix}-${node.id}`——aria-activedescendant 引用面。 */
    idPrefix?: string;
    /** 折叠钮两态 aria-label（票 50 labels 覆写贯入；缺省=票 26 既有中文文案）。 */
    collapseLabel?: string;
    expandLabel?: string;
    /** 聚焦/调暗集（票 13）：逐元素自查落属性；缺省=关闭（无标记）。 */
    focus?: FocusSet | null;
    /** 只读姿态（票 14）：折叠 chevron 不渲染；供件原样收 readOnly prop。 */
    readOnly?: boolean;
    /** 缩放档（票 20，19 §3）：缺省=关（全量档、无 data-fl-lod）；开档后逐节点
     * 基准档 + 覆盖集决定实际档。 */
    lod?: LodView;
  } = $props();

  /** 节点过渡参数（票 12）：驱动在过渡开始那刻给出窗口/退场时长；无驱动层=零参数
   * （DOM 同步、与无动画时逐字相同）。 */
  function transitionParams(nodeId: string): NodeTransitionParams {
    return nodeTransitionParamsOf(controller, nodeId);
  }

  /** 派生尺寸查询源（registry+记录集——与端口合成同源）。 */
  const source = $derived({ registry: controller.registry, subgraphs: graph.subgraphs });

  /** 实际挂载名单（票 10）：剔除面名单再摘折叠组成员——折叠组只留卡片（成员节点
   * 不挂载），图/选区/序列化不动；展开即按剔除/缩放档原样恢复。 */
  const mounted = $derived(withoutCollapsedMembers(nodes, graph.groups));

  /** 节点实际档位（票 20，19 §4）：回全量集内的节点恒 full，其余跟随基准档；
   * LOD 关档恒 full（零覆盖计算）。 */
  function nodeTier(node: CanvasNode): LodTier {
    if (lod?.enabled !== true) return 'full';
    return lod.fullIds.has(node.id) ? 'full' : lod.baseTier;
  }

  /** 节点显示名单源（票 15 kernel displayNodeTitle）。 */
  function nodeLabel(node: (typeof graph.nodes)[number]): string {
    return displayNodeTitle(controller.registry, graph.subgraphs, node);
  }

  /** 回写缝（票 21）：控件提交=setNodeData 恰一张快照（PropertiesPanel 同款零新
   * 裁定——命令式口径红线，不进内核输入契约）。 */
  function commitWidget(nodeId: string, name: string, value: unknown): void {
    controller.setNodeData(nodeId, { [name]: value });
  }
</script>

{#each mounted as node (node.id)}
  {@const size = nodeSize(source, node)}
  {@const chrome = nodeChrome(source, node)}
  {@const contentSize = nodeContentSize(source, node)}
  {@const Content = chrome === 'content' ? nodeComponents[node.typeId] : undefined}
  {@const widgets = nodeWidgets(source, node)}
  {@const portRows = portRowPairs(source, node)}
  {@const category = nodeCategoryColor(source, node)}
  {@const state = nodeStates?.[node.id]}
  {@const tier = nodeTier(node)}
  {@const lowSlot = nodeLowTier(source, node) === 'content' && Content !== undefined}
  {@const showRows = tier === 'full' && chrome === 'default' && node.collapsed !== true}
  <div
    class="fl-node"
    class:fl-node-rich={chrome === 'default' && widgets.length > 0}
    class:fl-node-collapsed={chrome === 'default' && node.collapsed === true}
    class:fl-node-content={chrome === 'content'}
    class:fl-selected={selected.has(node.id)}
    class:fl-node-lod-low={tier === 'low'}
    data-fl-node={node.id}
    data-fl-type={node.typeId}
    data-fl-chrome={chrome === 'content' ? 'content' : undefined}
    data-fl-lod={lod?.enabled === true ? tier : undefined}
    data-fl-focus={focusMark(focus?.nodes, node.id)}
    data-fl-dim={focusMark(focus?.dim?.nodes, node.id)}
    id={`${idPrefix}-${node.id}`}
    role="group"
    aria-label={nodeLabel(node)}
    use:nodeStateTransport={state}
    transition:flNodeTransition={transitionParams(node.id)}
    style:left="{node.x}px"
    style:top="{node.y}px"
    style:width="{size.width}px"
    style:height="{size.height}px"
    style:--fl-node-cat={category}
  >
    {#if tier === 'low'}
      {#if lowSlot}
        <!-- 低配档宿主内容槽（票 17，spec §4.16）：词表 lowTier:'content' 的内容型
             仍挂宿主内容组件并传 lod:'low'——无标题条，组件收节点全盒尺寸；廉价
             缩略图/单色块归宿主。未注册组件=不挂（保持块形零子树）。 -->
        <NodeContent
          {node}
          component={Content}
          selected={selected.has(node.id)}
          width={size.width}
          height={size.height}
          {readOnly}
          lod="low"
        />
      {/if}
    {:else}
      <!-- 标题条（票 26/33 原样；票 14 抽 NodeHeader）：全量/中间档在，低配档
           根零子树（零 DOM 块——宿主 CSS 画块） -->
      <NodeHeader
        nodeId={node.id}
        title={nodeLabel(node)}
        collapsed={node.collapsed === true}
        showCollapse={tier === 'full' && chrome === 'default' && widgets.length > 0 && !readOnly}
        {collapseLabel}
        {expandLabel}
        {panYield}
        onToggle={() => controller.toggleNodeCollapsed(node.id)}
      />
      {#if showRows && portRows.length > 0}
        <!-- 端口标签行（票 22；票 20 抽 NodePortRows）：行心=端口锚点单一几何源 -->
        <NodePortRows rows={portRows} />
      {/if}
      {#if showRows && widgets.length > 0}
        <NodeWidgetRows
          {widgets}
          data={node.data}
          components={widgetComponents}
          {readOnly}
          {panYield}
          onChange={(name, value) => commitWidget(node.id, name, value)}
        />
      {/if}
      {#if chrome === 'content'}
        <!-- 内容区（票 04）：标题条以下整块交宿主内容组件；中间档照挂并传
             `lod:'mid'`，内容型节点在全量档以外不挂行块（19 §3） -->
        <NodeContent
          {node}
          component={Content}
          selected={selected.has(node.id)}
          width={contentSize.width}
          height={contentSize.height}
          {readOnly}
          lod={tier === 'mid' ? 'mid' : 'full'}
        />
      {/if}
      {#if hasProgressVar(state)}
        <!-- 进度条位（票 33）：底缘 overlay——vars.progress 键在场才渲染；中间档
             保留，低配档不挂（19 §3） -->
        <div class="fl-node-progress" data-fl-node-progress aria-hidden="true">
          <div class="fl-node-progress-fill" data-fl-node-progress-fill></div>
        </div>
      {/if}
    {/if}
  </div>
{/each}

<style>
  .fl-node {
    position: absolute;
    display: flex;
    flex-direction: column;
    align-items: stretch;
    justify-content: flex-start;
    padding: 0;
    border: 1px solid var(--fl-node-border, #cbd5e1);
    border-radius: var(--fl-node-radius, 6px);
    background: var(--fl-node-bg, #ffffff);
    color: var(--fl-node-fg, #334155);
    font: var(--fl-node-font-size, 13px)/1.4 system-ui, sans-serif;
    box-shadow: var(--fl-node-shadow, 0 1px 2px rgb(15 23 42 / 8%));
    user-select: none;
    box-sizing: border-box;
  }
  .fl-node.fl-selected {
    border-color: var(--fl-selection, #2563eb);
    box-shadow: 0 0 0 2px color-mix(in srgb, var(--fl-selection, #2563eb) 25%, transparent);
  }
  /* 低配档（票 20，19 §3）：库侧**唯一**视觉动作=去阴影（3000 个模糊阴影是绘制
   * 成本）；其余视觉全归宿主 CSS（[data-fl-lod='low']+--fl-node-cat）。选中态
   * 在 selectionFull:false 时仍可落低配根——本规则在选中规则之后压掉阴影，只留
   * 描边（选中视觉）。 */
  .fl-node.fl-node-lod-low {
    box-shadow: none;
  }
  /* 子图占位（票 10）：虚线边+浅底与普通节点可辨；边界代理同风格弱化。
   * 保留型不供件（合成 def 无 widgets）——恒标题条形。 */
  .fl-node[data-fl-type='fl:subgraph'],
  .fl-node[data-fl-type='fl:subgraph-input'],
  .fl-node[data-fl-type='fl:subgraph-output'] {
    border-style: dashed;
    background: var(--fl-subgraph-bg, rgb(37 99 235 / 4%));
    color: var(--fl-subgraph-fg, #475569);
  }
  /* 三段形标记（票 21）：fl-node-rich=有 widgets 的语义位（测试/查询消费；排版
   * 统一形化后无独立规则）——盒契约：kernel 高=标题条 24+端口行 20×行数+Σ行高+
   * 块尾 8，CSS 不得增减（标题条/折叠钮/徽章样式随 NodeHeader 迁入，行块样式
   * 随 NodePortRows/NodeWidgetRows 迁入）。 */
  /* 进度条结构位（票 28 裁定、票 33 入库；徽章位样式随 NodeHeader 迁入）：
   * fill 消费约定变量键 progress（width 吃 --fl-state-progress——键在场才渲染位，
   * CanvasNodes 模板）；几何不变——既有盒内 overlay 零高度，kernel nodeSize
   * 不知情（盒契约）。 */
  .fl-node-progress {
    position: absolute;
    left: 0;
    right: 0;
    bottom: 0;
    height: 4px;
    overflow: hidden;
    border-radius: 0 0 5px 5px;
    pointer-events: none;
  }
  .fl-node-progress-fill {
    height: 100%;
    width: var(--fl-state-progress, 0);
  }
</style>
