<script>
  /** AI canvas 组合示例（票 20）·富内容节点组件（chrome:'content' 型的 nodeComponents
   * 注册位）：一份组件按 data.kind 渲染文本/图片/视频占位三态——图片与视频帧都是
   * 场景内联 SVG data URI，零网络；视频不挂 <video>（占位页不拉流），只画海报+播放
   * 三角。组件只收库给出的内容区 props，尺寸/选中/只读/缩放档均为呈现透传。 */
  let { id, typeId, data, selected, width, height, readOnly, lod } = $props();

  const kind = $derived(
    data.kind === 'image' || data.kind === 'video' || data.kind === 'text' ? data.kind : typeId,
  );
  const title = $derived(typeof data['fl:title'] === 'string' ? data['fl:title'] : id);
  const body = $derived(typeof data.body === 'string' ? data.body : '');
  const caption = $derived(typeof data.caption === 'string' ? data.caption : '');
  const src = $derived(typeof data.src === 'string' ? data.src : '');
  const poster = $derived(typeof data.poster === 'string' ? data.poster : '');
  const duration = $derived(typeof data.duration === 'string' ? data.duration : '');
  const tier = $derived(lod === 'mid' ? 'MID' : lod === 'low' ? 'LOW' : 'FULL');
</script>

<figure
  class="ai-content ai-content-{kind}"
  class:ai-content-selected={selected}
  class:ai-content-low={lod === 'low'}
  data-ai-content={kind}
  data-ai-content-node={id}
  data-ai-content-tier={tier}
  data-ai-content-size={`${Math.round(width)}×${Math.round(height)}`}
  aria-label={title}
>
  {#if kind === 'image'}
    {#if src !== ''}
      <img class="ai-content-media" {src} alt={title} draggable="false" />
    {/if}
    <figcaption class="ai-content-chip">
      <span>{caption}</span>
      <span class="ai-content-tier">{tier}</span>
    </figcaption>
  {:else if kind === 'video'}
    {#if poster !== ''}
      <img class="ai-content-media" src={poster} alt={title} draggable="false" />
    {/if}
    <span class="ai-content-play" aria-hidden="true"></span>
    <figcaption class="ai-content-chip">
      <span>{duration} · {caption}</span>
      <span class="ai-content-tier">{tier}</span>
    </figcaption>
  {:else}
    <div class="ai-content-text">
      <p>{body}</p>
      <div class="ai-content-meta">
        <span>{data.model ?? 'LLM'}</span>
        <span>{data.tokens ?? 0} tok</span>
        {#if readOnly}<span>只读</span>{/if}
      </div>
    </div>
  {/if}
</figure>

<style>
  .ai-content {
    position: relative;
    display: flex;
    width: 100%;
    height: 100%;
    margin: 0;
    overflow: hidden;
    background: #0f172a;
  }
  .ai-content-media {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
    user-select: none;
  }
  .ai-content-chip {
    position: absolute;
    inset: auto 0 0;
    display: flex;
    justify-content: space-between;
    gap: 8px;
    padding: 3px 8px;
    background: linear-gradient(transparent, rgb(2 6 23 / 82%));
    color: #e2e8f0;
    font:
      11px/1.5 ui-monospace,
      monospace;
  }
  .ai-content-tier {
    color: #7dd3fc;
  }
  .ai-content-play {
    position: absolute;
    top: 50%;
    left: 50%;
    width: 0;
    height: 0;
    border-top: 15px solid transparent;
    border-bottom: 15px solid transparent;
    border-left: 24px solid rgb(224 242 254 / 92%);
    transform: translate(-40%, -50%);
    filter: drop-shadow(0 2px 6px rgb(2 6 23 / 60%));
  }
  .ai-content-text {
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    width: 100%;
    padding: 12px 14px;
    color: #e2e8f0;
    background:
      radial-gradient(circle at 100% 0, rgb(124 58 237 / 34%), transparent 62%),
      linear-gradient(160deg, #111827, #1e1b4b);
  }
  .ai-content-text p {
    margin: 0;
    font:
      13px/1.65 system-ui,
      sans-serif;
  }
  .ai-content-meta {
    display: flex;
    justify-content: space-between;
    gap: 8px;
    color: #a5b4fc;
    font:
      10px/1.4 ui-monospace,
      monospace;
  }
  .ai-content-selected {
    outline: 2px solid var(--fl-selection, #2563eb);
    outline-offset: -2px;
  }
  /* 低配档廉价缩略（票 17 宿主姿势）：去饱和 + 去掉字幕条，证明宿主可用低成本
   * 视觉维持可辨识度；几何/挂载仍由库的 lowTier:'content' 槽决定。 */
  .ai-content-low .ai-content-media {
    filter: saturate(0.35) contrast(0.9);
  }
  .ai-content-low .ai-content-chip {
    display: none;
  }
</style>
