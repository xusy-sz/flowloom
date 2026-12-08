<script>
  /** AI canvas 组合示例（票 20）·自定义边内容单槽（CanvasView.edgeComponent）：按
   * edge.data.kind 画标签/徽章，路径/箭头/命中仍归库。槽只收 {edge,selected,hovered,
   * scale}——标签位置由宿主 runtime 的 controller/registry 现算端口锚点中点（图变
   * 化经订阅刷新），1/scale 反缩放保持屏幕字号恒定；pointer-events:none 全程穿透。 */
  import { portPositions } from 'flowloom/kernel';
  import { getAiCanvasRuntime } from './ai-canvas-runtime.js';

  let { edge, selected, hovered, scale } = $props();

  /** 订阅触发器：节点移动不改 edge 引用，需 controller 通知才重算锚点。 */
  let revision = $state(0);
  $effect(() => {
    const runtime = getAiCanvasRuntime();
    if (runtime === undefined) return;
    return runtime.controller.subscribe(() => (revision += 1));
  });

  const data = $derived(edge.data ?? {});
  const label = $derived(typeof data.label === 'string' ? data.label : '');
  const badge = $derived(typeof data.badge === 'string' ? data.badge : '');
  const kind = $derived(typeof data.kind === 'string' ? data.kind : '');
  const anchor = $derived(anchorWith(edge, revision));
  const inverse = $derived(scale > 0 ? 1 / scale : 1);
  const labelWidth = $derived(textWidth(label));
  const badgeWidth = $derived(badge === '' ? 0 : textWidth(badge) + 6);
  const totalWidth = $derived(labelWidth + badgeWidth + (badge === '' ? 0 : 8));

  /** 端口锚点中点（世界坐标；内容档端口沿内容区均分，与连线几何同源）。 */
  function anchorWith(current, version) {
    if (version < 0) return undefined;
    const runtime = getAiCanvasRuntime();
    if (runtime === undefined) return undefined;
    const graph = runtime.controller.getState();
    const from = graph.nodes.find((node) => node.id === current.from.nodeId);
    const to = graph.nodes.find((node) => node.id === current.to.nodeId);
    if (from === undefined || to === undefined) return undefined;
    const source = { registry: runtime.registry, subgraphs: graph.subgraphs };
    const start = portPositions(source, from).find((p) => p.portId === current.from.portId);
    const end = portPositions(source, to).find((p) => p.portId === current.to.portId);
    if (start === undefined || end === undefined) return undefined;
    return { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 };
  }

  /** 估算标签底宽（11px 等宽近似；不依赖 DOM 测量，缩放档也能稳出徽章）。 */
  function textWidth(text) {
    return text === '' ? 0 : [...text].length * 11 + 14;
  }
</script>

{#if anchor !== undefined && totalWidth > 0}
  <g
    data-ai-edge-label={edge.id}
    data-ai-edge-kind={kind === '' ? undefined : kind}
    class:ai-edge-selected={selected}
    class:ai-edge-hovered={hovered}
    transform="translate({anchor.x} {anchor.y}) scale({inverse})"
    pointer-events="none"
  >
    <rect
      class="ai-edge-pill"
      x={-totalWidth / 2}
      y="-9"
      width={totalWidth}
      height="18"
      rx="9"
    />
    {#if label !== ''}
      <text class="ai-edge-text" x={-totalWidth / 2 + labelWidth / 2} y="4" text-anchor="middle">
        {label}
      </text>
    {/if}
    {#if badge !== ''}
      <rect
        class="ai-edge-badge"
        x={totalWidth / 2 - badgeWidth}
        y="-7"
        width={badgeWidth}
        height="14"
        rx="7"
      />
      <text
        class="ai-edge-badge-text"
        data-ai-edge-badge={edge.id}
        x={totalWidth / 2 - badgeWidth / 2}
        y="4"
        text-anchor="middle"
      >
        {badge}
      </text>
    {/if}
  </g>
{/if}

<style>
  .ai-edge-pill {
    fill: var(--fl-panel-bg, #ffffff);
    stroke: var(--fl-panel-border, #cbd5e1);
    stroke-width: 1;
    opacity: 0.94;
  }
  .ai-edge-selected .ai-edge-pill {
    stroke: var(--fl-selection, #2563eb);
    stroke-width: 2;
  }
  .ai-edge-hovered .ai-edge-pill {
    stroke: var(--fl-edge-hover, #60a5fa);
  }
  .ai-edge-text {
    fill: var(--fl-fg, #334155);
    font:
      600 11px/1 system-ui,
      sans-serif;
  }
  .ai-edge-badge {
    fill: var(--fl-selection, #2563eb);
  }
  .ai-edge-badge-text {
    fill: #ffffff;
    font:
      700 9px/1 system-ui,
      sans-serif;
  }
</style>
