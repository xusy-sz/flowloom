/** 背景自适应格距纯函数（票 02，spec §4.10）：屏幕间距恒在 [gap, 2×gap)，
 * 世界格距按 2 的幂步进——缩小不糊成实心、放大不稀成孤点。 */
import { describe, expect, it } from 'vitest';
import { backgroundGridMetrics } from './background-props';

describe('背景自适应格距（票 02）', () => {
  it('scale=1 / 缺省 gap=24：世界格距与屏幕格距同值，无步进', () => {
    expect(backgroundGridMetrics(1)).toEqual({ step: 1, worldGap: 24, screenGap: 24 });
  });

  it('已知档位：世界格距按 2 的幂步进，屏幕格距取手算值', () => {
    // 手算：scale×step 把屏幕格距夹回 [24,48)；step 只能取 2^k。
    expect(backgroundGridMetrics(0.5)).toEqual({ step: 2, worldGap: 48, screenGap: 24 });
    expect(backgroundGridMetrics(0.25)).toEqual({ step: 4, worldGap: 96, screenGap: 24 });
    expect(backgroundGridMetrics(0.75)).toEqual({ step: 2, worldGap: 48, screenGap: 36 });
    expect(backgroundGridMetrics(1.5)).toEqual({ step: 1, worldGap: 24, screenGap: 36 });
    expect(backgroundGridMetrics(2)).toEqual({ step: 0.5, worldGap: 12, screenGap: 24 });
    expect(backgroundGridMetrics(3)).toEqual({ step: 0.5, worldGap: 12, screenGap: 36 });
  });

  it('全缩放区间不变量：屏幕格距 ∈ [gap, 2×gap) 且 step 是 2 的整数次幂', () => {
    const scales = [0.05, 0.1, 0.15, 0.2, 0.3, 0.4, 0.5, 0.66, 0.75, 0.9, 1, 1.1, 1.5, 2, 3, 4];
    for (const gap of [12, 24, 40]) {
      for (const scale of scales) {
        const m = backgroundGridMetrics(scale, gap);
        expect(m.screenGap).toBeGreaterThanOrEqual(gap - 1e-9);
        expect(m.screenGap).toBeLessThan(gap * 2);
        expect(m.worldGap).toBe(gap * m.step);
        expect(Math.log2(m.step)).toBe(Math.round(Math.log2(m.step)));
      }
    }
  });

  it('退化输入：scale<=0 / NaN / Infinity 回落到 1；gap 非正回落到 24', () => {
    expect(backgroundGridMetrics(0)).toEqual({ step: 1, worldGap: 24, screenGap: 24 });
    expect(backgroundGridMetrics(-2)).toEqual({ step: 1, worldGap: 24, screenGap: 24 });
    expect(backgroundGridMetrics(Number.NaN)).toEqual({ step: 1, worldGap: 24, screenGap: 24 });
    expect(backgroundGridMetrics(Number.POSITIVE_INFINITY)).toEqual({
      step: 1,
      worldGap: 24,
      screenGap: 24,
    });
    expect(backgroundGridMetrics(1, 0)).toEqual({ step: 1, worldGap: 24, screenGap: 24 });
    expect(backgroundGridMetrics(1, Number.NaN)).toEqual({
      step: 1,
      worldGap: 24,
      screenGap: 24,
    });
  });
});
