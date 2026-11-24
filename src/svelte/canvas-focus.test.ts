// @vitest-environment jsdom
// 画布出口焦点行走（票 03）：画布所属文档内按 DOM 序取可聚焦候选（LiftOverlay
// FOCUSABLE 同词表），跳过画布根子树、aria-hidden/inert 区；focus() 后以
// activeElement 验证生效（天然跳过 display:none/disabled）；本向无候选试对侧，
// 两侧皆无 root.blur()。正 tabindex 不重排、不穿 shadow DOM。
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CanvasController } from './controller';
import { focusOutsideCanvas } from './canvas-focus';
import { canvasGestureActive, pointerGestureActive } from './canvas-gesture';

const active = (): Element | null => document.activeElement;

function button(label: string): HTMLButtonElement {
  const el = document.createElement('button');
  el.type = 'button';
  el.textContent = label;
  el.id = label;
  return el;
}

interface Fixture {
  canvas: HTMLDivElement;
  before: HTMLButtonElement;
  inside: HTMLButtonElement;
  after: HTMLButtonElement;
}

/** DOM 序：before → 画布（含 inside 子树）→ after（hidden/inert 区在 before 与 after 之间
 * 由各用例自挂，确保「有干扰候选时仍选中首个有效者」）。 */
function fixture(): Fixture {
  const before = button('before');
  const host = document.createElement('div');
  const canvas = document.createElement('div');
  canvas.tabIndex = 0;
  canvas.id = 'canvas';
  const inside = button('inside');
  canvas.append(inside);
  host.append(canvas);
  const after = button('after');
  document.body.append(before, host, after);
  return { canvas, before, inside, after };
}

beforeEach(() => {
  document.body.innerHTML = '';
});

afterEach(() => {
  vi.restoreAllMocks();
  document.body.innerHTML = '';
});

describe('焦点行走方向（票 03）', () => {
  it('向前=画布后首个候选；向后=画布前最近候选', () => {
    const f = fixture();
    expect(focusOutsideCanvas(f.canvas, 'forward')).toBe(true);
    expect(active()).toBe(f.after);
    expect(focusOutsideCanvas(f.canvas, 'backward')).toBe(true);
    expect(active()).toBe(f.before);
  });

  it('本向无候选试对侧：向后无前驱→向前；向前无后继→向后', () => {
    const f = fixture();
    f.before.remove();
    expect(focusOutsideCanvas(f.canvas, 'backward')).toBe(true);
    expect(active()).toBe(f.after);
    f.after.remove();
    f.before = button('before-again');
    document.body.prepend(f.before);
    expect(focusOutsideCanvas(f.canvas, 'forward')).toBe(true);
    expect(active()).toBe(f.before);
  });

  it('两侧皆无候选→root.blur()（焦点回 body）', () => {
    const f = fixture();
    f.before.remove();
    f.after.remove();
    f.canvas.focus();
    expect(active()).toBe(f.canvas);
    expect(focusOutsideCanvas(f.canvas, 'forward')).toBe(false);
    expect(active()).toBe(document.body);
  });

  it('跳过画布根及其子树：画布内可聚焦元素不作为出口候选', () => {
    const f = fixture();
    f.before.remove();
    f.after.remove();
    f.canvas.focus();
    expect(focusOutsideCanvas(f.canvas, 'forward')).toBe(false); // inside 不在候选面
    expect(active()).toBe(document.body); // 回 body 而非画布内按钮
  });
});

describe('在途手势判定（票 03——出口 no-op 与 Esc 分层的共判据）', () => {
  /** 三机状态桩（只供手势谓词读 gesture.kind / panning）。 */
  function machine(kind: string): { gesture: { kind: string } } {
    return { gesture: { kind } };
  }
  function fake(
    selection: string,
    link: string,
    reroute: string,
    panning = false,
  ): CanvasController {
    return {
      getSelectionState: () => machine(selection),
      getLinkState: () => machine(link),
      getRerouteState: () => machine(reroute),
      getViewportMachineState: () => ({ panning }),
    } as unknown as CanvasController;
  }

  it('选区框/拖、连线、reroute 任一非 idle 即真；全 idle 假', () => {
    expect(canvasGestureActive(fake('idle', 'idle', 'idle'))).toBe(false);
    expect(canvasGestureActive(fake('box', 'idle', 'idle'))).toBe(true);
    expect(canvasGestureActive(fake('drag', 'idle', 'idle'))).toBe(true);
    expect(canvasGestureActive(fake('idle', 'drag', 'idle'))).toBe(true);
    expect(canvasGestureActive(fake('idle', 'idle', 'drag'))).toBe(true);
  });

  it('pointerGestureActive 另含镜头平移（空白拖动路由让位判据）', () => {
    expect(pointerGestureActive(fake('idle', 'idle', 'idle'))).toBe(false);
    expect(pointerGestureActive(fake('idle', 'idle', 'idle', true))).toBe(true);
    expect(pointerGestureActive(fake('box', 'idle', 'idle'))).toBe(true);
  });
});

describe('候选过滤与验证（票 03）', () => {
  it('aria-hidden="true" 与 inert 子树不参与：穿透到下一个有效候选', () => {
    const f = fixture();
    const hidden = document.createElement('div');
    hidden.setAttribute('aria-hidden', 'true');
    const hiddenButton = button('hidden');
    hidden.append(hiddenButton);
    const inert = document.createElement('div');
    inert.setAttribute('inert', '');
    const inertButton = button('inert');
    inert.append(inertButton);
    document.body.insertBefore(hidden, f.after);
    document.body.insertBefore(inert, f.after);
    expect(focusOutsideCanvas(f.canvas, 'forward')).toBe(true);
    expect(active()).toBe(f.after);
    hiddenButton.focus();
    expect(active()).toBe(hiddenButton); // 对照：隐藏区按钮本身可被程序聚焦（证明是过滤而非失效）
  });

  it('focus() 不生效的候选跳过（display:none 等价面：activeElement 验证）', () => {
    const f = fixture();
    const ghost = button('ghost');
    document.body.insertBefore(ghost, f.after);
    vi.spyOn(ghost, 'focus').mockImplementation(() => {}); // 模拟不可聚焦候选
    expect(focusOutsideCanvas(f.canvas, 'forward')).toBe(true);
    expect(active()).toBe(f.after); // 验证失败后继续到下一候选
  });

  it('正 tabindex 不重排：按 DOM 序非 tabindex 值序', () => {
    const f = fixture();
    const early = button('early');
    early.tabIndex = 5;
    const late = button('late');
    late.tabIndex = 1;
    f.after.remove();
    document.body.append(early, late);
    expect(focusOutsideCanvas(f.canvas, 'forward')).toBe(true);
    expect(active()).toBe(early); // DOM 序首个，非 tabindex=1 的 late
  });

  it('不穿 shadow DOM：shadow 树内按钮不参与文档序', () => {
    const f = fixture();
    const host = document.createElement('div');
    const shadow = host.attachShadow({ mode: 'open' });
    const shadowButton = button('shadow');
    shadow.append(shadowButton);
    document.body.insertBefore(host, f.after);
    expect(focusOutsideCanvas(f.canvas, 'forward')).toBe(true);
    expect(active()).toBe(f.after);
  });

  it('候选词表同 LiftOverlay：链接/输入/select/textarea/contenteditable/tabindex 均在场；tabindex=-1 不在', () => {
    const f = fixture();
    f.before.remove();
    f.after.remove();
    const link = document.createElement('a');
    link.href = '#x';
    link.id = 'link';
    const input = document.createElement('input');
    input.id = 'input';
    const select = document.createElement('select');
    select.id = 'select';
    const textarea = document.createElement('textarea');
    textarea.id = 'textarea';
    const editable = document.createElement('div');
    editable.setAttribute('contenteditable', 'true');
    editable.id = 'editable';
    const zero = document.createElement('span');
    zero.tabIndex = 0;
    zero.id = 'zero';
    const negative = document.createElement('div');
    negative.id = 'negative';
    negative.tabIndex = -1; // 不在词表（Tab 不可达；button 自带可聚焦性，须用普通元素钉）
    document.body.append(link, input, select, textarea, editable, zero, negative);
    const order = ['link', 'input', 'select', 'textarea', 'editable', 'zero'];
    for (const id of order) {
      expect(focusOutsideCanvas(f.canvas, 'forward')).toBe(true);
      expect(active()!.id).toBe(id);
      document.getElementById(id)!.remove(); // 逐个推进：每次首个候选后移除
    }
    expect(focusOutsideCanvas(f.canvas, 'forward')).toBe(false); // 仅剩 tabindex=-1→blur
    expect(active()).toBe(document.body);
  });
});
