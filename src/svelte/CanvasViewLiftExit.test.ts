// @vitest-environment jsdom
// 抬升退场从当前视觉淡出（票 22 复核，21 §4）：开场中途 closeLift → 卡片不重排、
// inline transform 保留、opacity 先捕获再驱动到 0（inline transition 含退场时长）；
// 正常工作后退场从 1 淡出；mode:'none' 无退场窗口直接卸载。时间走假 timers（rAF
// 与 performance.now 同被 fake——驱动逐帧可读）。
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushSync } from 'svelte';
import { clickAt, dblClickAt, mountLiftView } from '../../fixtures/lift-view';

const A = { x: 160, y: 102 };

function openA(m: ReturnType<typeof mountLiftView>): void {
  clickAt(m.target, A.x, A.y);
  dblClickAt(m.target, A.x, A.y);
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('退场从当前视觉淡出（21 §4）', () => {
  it('开场中途关闭：末帧保留、捕获 opacity、transition 后归零，窗口后卸载', () => {
    const m = mountLiftView({
      lift: true,
      readOnly: true,
      animation: { lift: { shape: 'grow', duration: 640, easing: 'linear' } },
    });
    try {
      openA(m);
      vi.advanceTimersByTime(150);
      flushSync();
      const card = m.card()!;
      const backdrop = m.backdrop()!;
      const transform = card.style.transform;
      const opacity = card.style.opacity;
      expect(transform).toContain('scale(');
      expect(Number(opacity)).toBeGreaterThan(0.35);
      expect(Number(opacity)).toBeLessThan(1);
      const backdropOpacity = backdrop.style.opacity;
      expect(Number(backdropOpacity)).toBeGreaterThan(0);
      expect(Number(backdropOpacity)).toBeLessThan(1);

      m.controller.closeLift();
      flushSync();
      expect(m.card()).toBe(card); // 退场窗口内仍挂载
      expect(card.style.transform).toBe(transform); // 末帧矩阵不被撤净
      expect(card.style.opacity).toBe(opacity); // 捕获当前视觉（尚未归零）
      expect(backdrop.style.opacity).toBe(backdropOpacity);
      expect(card.style.transition).toContain('160ms');
      expect(backdrop.style.transition).toContain('160ms');

      vi.advanceTimersByTime(50); // double rAF：下一帧写目标值
      expect(card.style.opacity).toBe('0');
      expect(backdrop.style.opacity).toBe('0');
      expect(card.style.transform).toBe(transform);

      vi.advanceTimersByTime(200); // 退场窗口结束
      flushSync();
      expect(m.card()).toBeNull();
      expect(m.backdrop()).toBeNull();
    } finally {
      m.teardown();
    }
  });

  it('开场完成后的正常关闭：从 opacity 1 淡出（transform 已由驱动撤净）', () => {
    const m = mountLiftView({
      lift: true,
      readOnly: true,
      animation: { lift: { duration: 100, easing: 'linear' } },
    });
    try {
      openA(m);
      vi.advanceTimersByTime(200);
      flushSync();
      const card = m.card()!;
      expect(card.style.transform).toBe('');
      expect(card.style.opacity).toBe('');
      m.controller.closeLift();
      flushSync();
      expect(card.style.opacity).toBe('1');
      expect(card.style.transition).toContain('160ms');
      vi.advanceTimersByTime(50);
      expect(card.style.opacity).toBe('0');
      vi.advanceTimersByTime(200);
      flushSync();
      expect(m.card()).toBeNull();
    } finally {
      m.teardown();
    }
  });

  it("mode:'none'：关档无退场——立即卸载且不写退场样式", () => {
    const m = mountLiftView({ lift: true, readOnly: true, animation: { mode: 'none' } });
    try {
      openA(m);
      const card = m.card()!;
      m.controller.closeLift();
      flushSync();
      expect(m.card()).toBeNull();
      expect(m.backdrop()).toBeNull();
      expect(card.style.transition).toBe('');
    } finally {
      m.teardown();
    }
  });
});
