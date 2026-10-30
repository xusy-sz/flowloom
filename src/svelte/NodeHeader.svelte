<script lang="ts">
  /** 节点标题条内部件（票 14 自 CanvasNodes 抽出守 400 行红线）：标题条=折叠
   * chevron（三段形且非只读才供件——折叠写图，只读姿态下不渲染）+显示名+状态
   * 徽章位。事件隔离沿用 canvas 侧统裁（panYield=平移态让位，否则七件自吞——
   * satelliteIsolation 机制复用）。DOM 形与票 26/33 基线逐字一致（类/标记/高度
   * 不变，chevon 仅由 showCollapse 控制在场）。 */
  import { NODE_HEADER_HEIGHT } from '../kernel/index';
  import { satelliteIsolation } from './satellite';

  let {
    nodeId,
    title,
    collapsed,
    showCollapse,
    collapseLabel,
    expandLabel,
    panYield = false,
    onToggle,
  }: {
    nodeId: string;
    title: string;
    collapsed: boolean;
    /** 三段形且非只读（折叠写图——只读下不供件）。 */
    showCollapse: boolean;
    /** 折叠钮两态 aria-label（labels 覆写贯入）。 */
    collapseLabel: string;
    expandLabel: string;
    /** 平移态让位（不吞——转发画布起平移）。 */
    panYield?: boolean;
    onToggle(): void;
  } = $props();

  /** 隔离展开面：平移态让位（不吞），常态全吞。 */
  const isolation = $derived(panYield ? {} : satelliteIsolation);
</script>

<div class="fl-node-header" data-fl-node-header style:height="{NODE_HEADER_HEIGHT}px">
  {#if showCollapse}
    <!-- 折叠开关（票 26）：事件自吞（satelliteIsolation 机制复用——不与拖动/
         双击改名冲突，平移态让位）；票 14 只读下整钮不渲染 -->
    <button
      type="button"
      class="fl-node-collapse"
      data-fl-collapse={nodeId}
      aria-label={collapsed ? expandLabel : collapseLabel}
      aria-expanded={!collapsed}
      {...isolation}
      onclick={onToggle}
    >
      <svg viewBox="0 0 10 10" width="10" height="10" aria-hidden="true">
        <path d="M2 3.5 L5 6.5 L8 3.5" fill="none" stroke="currentColor" stroke-width="1.5" />
      </svg>
    </button>
  {/if}
  <span class="fl-node-title">{title}</span>
  <!-- 状态徽章位（票 33）：纯结构钩——空 span 零内容约定恒渲染（宿主不写 CSS
       即不可见；data-fl-state-* 在场与否不改变渲染面），视觉面全宿主 CSS -->
  <span class="fl-node-badge" data-fl-node-badge aria-hidden="true"></span>
</div>

<style>
  /* 标题条与折叠钮样式（票 26/22 原规则随件迁入；节点根作用域经 :global 祖先
   * 选择器衔接——DOM 类名不变）。盒契约：kernel 高=标题条 24+端口行 20×行数+
   * Σ行高+块尾 8，CSS 不得增减。 */
  .fl-node-header {
    display: flex;
    align-items: center;
    gap: 4px;
    padding: 0 10px;
    flex: none;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    color: var(--fl-node-header-fg, #334155);
    font-weight: 600;
    /* 状态徽章位的 absolute 锚（票 33 结构位） */
    position: relative;
    /* 类别色标题带（票 22 原型三版对比裁定=tint 档；owner 过目返工：比例 token 化
     * 浅 40%/深 30%——深色下降浊去「土」）：词表 def.color 经 --fl-node-cat 注入，
     * 与节点底色 color-mix 混成自适应染色带（浅深两套通吃、任意宿主色下标题字
     * 可读）；未声明=transparent 无染色（中性，ComfyUI 全中性先例）。边框不吃
     * 类别色（照 ComfyUI）。原型对比页 playground/theme.html。
     * 信任面：color 不拼 token 名（无 typeId 的形状守卫必要）——坏值=color-mix
     * 无效→background 回退初始透明，不炸不漏色（宿主数据不设信姿态）。 */
    background: color-mix(
      in srgb,
      var(--fl-node-cat, transparent) var(--fl-node-cat-mix, 40%),
      transparent
    );
  }
  /* 折叠开关（票 26）：标题条内 16px 命中区、图标随标题字色（currentColor——
   * 零裸色值红线）；折叠态箭头右指（展开下指）——纯装饰旋转变换，几何不变 */
  .fl-node-collapse {
    display: flex;
    align-items: center;
    justify-content: center;
    flex: none;
    width: 16px;
    height: 16px;
    padding: 0;
    border: none;
    background: transparent;
    color: inherit;
    cursor: pointer;
  }
  .fl-node-collapse svg {
    transform: rotate(0deg);
  }
  :global(.fl-node.fl-node-collapsed) .fl-node-collapse svg {
    transform: rotate(-90deg);
  }
  /* 标题字面（票 26 独立成 span——标题条复合体 chevron+标题后文本锚点单一）：
   * flex 子项溢出省略需要 min-width:0 收缩 */
  .fl-node-title {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  /* 节点状态结构位（票 28 裁定、票 33 入库）：结构 CSS 入库、视觉面零预置（色/动效
   * 全宿主 CSS——宿主不写即不可见）；几何不变——徽章=纯结构钩（空 span 零内容
   * 约定，宿主 CSS ::after 或直填——absolute 锚需标题条 position:relative）。 */
  .fl-node-badge {
    position: absolute;
    right: 8px;
    top: 50%;
    translate: 0 -50%;
    width: 10px;
    height: 10px;
    border-radius: 50%;
    pointer-events: none;
  }
</style>
