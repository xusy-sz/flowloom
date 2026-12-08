<script>
  /** AI canvas 组合示例（票 20）·CanvasView 载体：把宿主 $state 袋翻译成一张图上的
   * 全部真实公共 props——nodeComponents/nodeStates/focus/readOnly/lift/snap/
   * background/overlay(+interactive)/edgeComponent/edgeLayer。新建能力全部按开关
   * 在「关=1.34.0 缺省」与「开」之间切换；overlay 是世界坐标 Snippet，随平移缩放
   * 变换，缺省 pointer-events:none。 */
  import { CanvasView } from 'flowloom/svelte';
  import AiContent from './ai-canvas-content.svelte';
  import AiEdge from './ai-canvas-edge.svelte';
  import { FOCUS_SET } from './ai-canvas-scene.js';

  let { controller, state } = $props();

  const nodeComponents = {
    prompt: AiContent,
    image: AiContent,
    video: AiContent,
    thumb: AiContent,
  };

  /** 状态袋（nodeStates）：进度值走宿主 $state，推进按钮改它即活图更新（零 undo）。 */
  function buildStates(progress) {
    return {
      image: { data: { status: 'running' }, vars: { progress: `${progress}%` } },
      video: { data: { status: 'queued' }, vars: { progress: '18%' } },
      router: { data: { status: 'done' } },
      review: { data: { status: 'todo' } },
    };
  }

  const contentSlot = $derived(state.content ? nodeComponents : undefined);
  const edgeSlot = $derived(state.edgeLabels ? AiEdge : undefined);
  const nodeStates = $derived(state.nodeStates ? buildStates(state.progress) : undefined);
  const focus = $derived(state.focus ? FOCUS_SET : null);
  const background = $derived(
    state.background === 'off' ? undefined : { variant: state.background, gap: 24 },
  );
  /** 强制低配档（票 17 验收）：阈值设到视口上限之上=常驻 low；关=1.34.0 缺省档位。
   * 低配档下普通内容节点只剩占位块，`lowTier:'content'` 的 thumb 仍挂内容槽收
   * lod:'low'（宿主画廉价缩略图）。 */
  const lod = $derived(state.lowLod ? { lowBelowScale: 2, midBelowScale: false } : undefined);
</script>

{#snippet worldOverlay()}
  <div class="ai-world-overlay" data-ai-overlay>
    <span class="ai-world-dot"></span>
    world overlay · 随平移缩放 · 默认不吃指针
  </div>
{/snippet}

<div class="ai-stage">
  <CanvasView
    {controller}
    nodeComponents={contentSlot}
    edgeComponent={edgeSlot}
    {nodeStates}
    {focus}
    readOnly={state.readOnly}
    lift={state.lift}
    snap={state.snap}
    {background}
    overlay={state.overlay ? worldOverlay : undefined}
    overlayInteractive={state.overlayInteractive}
    edgeLayer={state.edgeLayer}
    edgeTools={state.edgeTools}
    edgeHidden={state.edgeHidden}
    {lod}
  />
</div>

<style>
  .ai-stage {
    position: absolute;
    inset: 0;
  }
  .ai-world-overlay {
    position: absolute;
    left: 880px;
    top: 600px;
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 4px 10px;
    border: 1px dashed var(--fl-guide, #f59e0b);
    border-radius: 999px;
    background: color-mix(in srgb, var(--fl-panel-bg, #ffffff) 88%, transparent);
    color: var(--fl-guide-label-fg, #92400e);
    font:
      11px/1.4 system-ui,
      sans-serif;
    white-space: nowrap;
  }
  .ai-world-dot {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: var(--fl-guide, #f59e0b);
    box-shadow: 0 0 0 3px color-mix(in srgb, var(--fl-guide, #f59e0b) 24%, transparent);
  }
</style>
