<script lang="ts">
  /** 抬升查看的卫星面（票 22，21 §2/§5/§8）：背板 + 细节卡——住 `.fl-canvas` 内、
   * `.fl-world` 之外（屏幕空间定位，不随视口缩放/平移）。卡片=32px 标题条（类别
   * 染色带 + 标题 + 类型 label）+ 内容区（宿主内容组件第二次挂载，`lod:'full'`）。
   * 无端口行/widget 行/chevron/徽章/进度条。
   *
   * 隔离（21 §5）：卡片根与背板走 `satelliteIsolation`（七事件自吞）；Esc/Tab 在
   * 卡片根捕获处理、其余键冒泡到根即截断——画布命令（Delete/undo…）不穿透；
   * 背板 pointerdown/click/wheel 关卡片并吞该次手势（不缩放/不平移）。
   * 焦点（21 §8）：打开（含换节点）焦点进卡片首个可聚焦元素，无则卡片根；Tab/
   * Shift+Tab 在卡内循环；Esc 关卡片（焦点归还真源在 lift-view，关闭即还）。
   * 退场（21 §4）：从当前视觉（含开场中途）淡出——捕获 inline opacity、保留 transform、
   * 内联 transition 后下一帧归零；CSS 类只管手势不命中。卡片 DOM id 走独立随机前缀
   * （`prefix`，不与节点 id 前缀共享命名空间）。
   * 宿主内容组件的可聚焦元素是其自己的责任；shadow DOM 不在焦点收集面。 */
  import type { LiftView } from './lift-view.svelte';
  import { satelliteIsolation } from './satellite';

  let { liftView, prefix }: { liftView: LiftView; prefix: string } = $props();

  const model = $derived(liftView.card);
  let cardEl: HTMLDivElement | undefined = $state();
  let backdropEl: HTMLDivElement | undefined = $state();
  /** 上次聚焦代次（数据更新/几何重算不重聚焦；换节点/重开才进焦点）。 */
  let focusedEpoch = -1;

  const FOCUSABLE = [
    'a[href]',
    'area[href]',
    'button:not([disabled])',
    'input:not([disabled])',
    'select:not([disabled])',
    'textarea:not([disabled])',
    'iframe',
    'object',
    'embed',
    '[contenteditable="true"]',
    '[tabindex]:not([tabindex="-1"])',
  ].join(',');

  function focusables(): HTMLElement[] {
    if (cardEl === undefined) return [];
    return [...cardEl.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
      (el) => el.getAttribute('aria-hidden') !== 'true',
    );
  }

  $effect(() => {
    if (model === undefined) return;
    const epoch = liftView.openEpoch;
    if (epoch === focusedEpoch) return;
    focusedEpoch = epoch;
    const first = focusables()[0];
    (first ?? cardEl)?.focus();
  });

  /** 退场窗口：从当前 inline 视觉淡出（重开/卸载取消待写帧并清 transition）。 */
  $effect(() => {
    if (!liftView.exiting) return;
    const ms = liftView.exitDuration;
    if (ms <= 0) return;
    return beginExitFade([cardEl, backdropEl], ms);
  });

  /** Tab/Shift+Tab 卡内循环（无焦点元素时停在卡片根）。 */
  function cycleFocus(backwards: boolean): void {
    const items = focusables();
    if (items.length === 0) {
      cardEl?.focus();
      return;
    }
    const index = items.indexOf(document.activeElement as HTMLElement);
    const next = backwards
      ? index <= 0
        ? items.length - 1
        : index - 1
      : index === -1 || index >= items.length - 1
        ? 0
        : index + 1;
    items[next]?.focus();
  }

  function onCardKeyDown(e: KeyboardEvent): void {
    if (e.key === 'Escape') {
      e.preventDefault();
      liftView.close();
      return;
    }
    if (e.key === 'Tab') {
      e.preventDefault();
      cycleFocus(e.shiftKey);
      return;
    }
    e.stopPropagation(); // 其余键截断——画布键盘桥不收到（对话框打开期）
  }

  function closeFromBackdrop(e: Event): void {
    e.preventDefault();
    e.stopPropagation();
    liftView.close();
  }

  /** 下一个绘制帧（double rAF；无 rAF 环境回落 setTimeout(0)）——目标值与起点必须
   * 隔一帧，transition 才从当前视觉起跑。返回取消面。 */
  function nextFrame(run: () => void): () => void {
    const raf = globalThis.requestAnimationFrame;
    if (typeof raf !== 'function') {
      const timer = setTimeout(run, 0);
      return () => clearTimeout(timer);
    }
    let second: number | undefined;
    const first = raf(() => {
      second = raf(run);
    });
    return () => {
      globalThis.cancelAnimationFrame?.(first);
      if (second !== undefined) globalThis.cancelAnimationFrame?.(second);
    };
  }

  /** 退场淡出：起点=各元素当前 inline opacity（无则 1）；transform 不动（开场中途
   * =从当前矩阵淡出）。返回取消面（只清 transition——opacity/transform 归驱动）。 */
  function beginExitFade(elements: (HTMLElement | undefined)[], ms: number): () => void {
    const targets = elements.filter((el): el is HTMLElement => el !== undefined);
    for (const el of targets) {
      el.style.transition = `opacity ${ms}ms ease-out`;
      el.style.opacity = el.style.opacity || '1';
    }
    const cancelFrame = nextFrame(() => {
      for (const el of targets) el.style.opacity = '0';
    });
    return () => {
      cancelFrame();
      for (const el of targets) el.style.transition = '';
    };
  }
</script>

<!-- 无卡/关档=零 DOM（组件常在挂载——抬升 prop 关时 DOM 逐字同今天） -->
{#if model !== undefined}
  <!-- 背板（aria-hidden；dim/blur 景深全归宿主 CSS——库不压暗底图） -->
  <div
    class="fl-lift-backdrop"
    class:fl-lift-exiting={liftView.exiting}
    bind:this={backdropEl}
    data-fl-lift-backdrop
    data-fl-satellite
    aria-hidden="true"
    {...satelliteIsolation}
    onpointerdown={closeFromBackdrop}
    onclick={closeFromBackdrop}
    onwheel={closeFromBackdrop}
  ></div>
  <div
    class="fl-lift-card"
    class:fl-lift-exiting={liftView.exiting}
    bind:this={cardEl}
    id={`${prefix}-card`}
    role="dialog"
    aria-modal="true"
    aria-labelledby={`${prefix}-title`}
    tabindex="-1"
    data-fl-lift
    data-fl-lift-node={model.node.id}
    data-fl-lift-type={model.node.typeId}
    data-fl-satellite
    style:left="{model.left}px"
    style:top="{model.top}px"
    style:width="{model.cardWidth}px"
    style:height="{model.cardHeight}px"
    style:--fl-node-cat={model.category}
    {...satelliteIsolation}
    onkeydown={onCardKeyDown}
  >
    <div class="fl-lift-head" data-fl-lift-head>
      <span class="fl-lift-title" id={`${prefix}-title`}>{model.title}</span>
      <span class="fl-lift-type" aria-hidden="true">{model.typeLabel}</span>
    </div>
    <div class="fl-lift-content" data-fl-lift-content>
      {#if model.component !== undefined}
        {#key model.node.id}
          {@const Content = model.component}
          <Content
            id={model.node.id}
            typeId={model.node.typeId}
            data={model.node.data}
            selected={model.selected}
            width={model.width}
            height={model.height}
            lod="full"
            readOnly={model.readOnly}
          />
        {/key}
      {/if}
    </div>
  </div>
{/if}

<style>
  /* 背板：屏幕空间铺满画布（世界层之上、卡片之下）；缺省透明——压暗/模糊/景深
   * 全归宿主 CSS（配方见 docs/usage.md 抬升查看节） */
  .fl-lift-backdrop {
    position: absolute;
    inset: 0;
    z-index: var(--fl-lift-backdrop-z, 19);
    background: transparent;
  }
  /* 细节卡：中性皮（可覆写 token）+ 视口居中矩形（left/top/width/height 内联） */
  .fl-lift-card {
    position: absolute;
    display: flex;
    flex-direction: column;
    box-sizing: border-box;
    overflow: hidden;
    z-index: var(--fl-lift-z, 20);
    border: 1px solid var(--fl-lift-border, var(--fl-panel-border, #e2e8f0));
    border-radius: var(--fl-lift-radius, var(--fl-panel-radius, 6px));
    background: var(--fl-lift-bg, var(--fl-panel-bg, #ffffff));
    color: var(--fl-node-fg, #334155);
    box-shadow: var(--fl-lift-shadow, 0 18px 50px rgb(15 23 42 / 30%));
    font: var(--fl-panel-font-size, 13px) / 1.4 system-ui, sans-serif;
  }
  /* 标题条 32px：类别染色带（NodeHeader 同款 color-mix —— 浅深两套自适应） */
  .fl-lift-head {
    display: flex;
    flex: none;
    align-items: center;
    gap: 8px;
    height: 32px;
    padding: 0 12px;
    overflow: hidden;
    font-weight: 600;
    background: color-mix(
      in srgb,
      var(--fl-node-cat, transparent) var(--fl-node-cat-mix, 40%),
      transparent
    );
  }
  .fl-lift-title {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .fl-lift-type {
    flex: none;
    margin-left: auto;
    font-size: var(--fl-panel-font-size-muted, 11px);
    font-weight: 400;
    color: var(--fl-fg-muted, #64748b);
  }
  /* 内容区：无 padding，宿主内容组件填满（第二次挂载，键控换节点卸旧挂新） */
  .fl-lift-content {
    display: flex;
    flex: 1;
    min-height: 0;
    overflow: hidden;
  }
  .fl-lift-content > :global(*) {
    flex: 1 1 auto;
    min-width: 0;
    min-height: 0;
  }
  /* 退场（缺省 160ms；关档/减动由 lift-view 把时长置 0 直接卸载）：手势不再命中；
   * 目标 opacity 与 transition 由组件从当前视觉内联驱动（CSS 不设 opacity:0——
   * 否则开场帧的 inline opacity 会压过它） */
  .fl-lift-backdrop.fl-lift-exiting,
  .fl-lift-card.fl-lift-exiting {
    pointer-events: none;
  }
</style>
