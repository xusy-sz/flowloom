// 缩放档纯函数（票 20，吃 19 §2）：闭区间边界、缺省三档、两档（mid=false）、
// 阈值可配/强制低配、异常归一（非有限/负值不抛、mid<=low 关中间档）、scale
// fail-open。零 DOM/零 Svelte/零依赖。
import { describe, expect, it } from 'vitest';
import {
  LOD_DEFAULT_LOW_BELOW_SCALE,
  LOD_DEFAULT_MID_BELOW_SCALE,
  resolveLodThresholds,
  resolveLodTier,
} from './lod';
import type { LodTier } from './lod';

const defaults = resolveLodThresholds();

function tierAt(scale: number, thresholds = defaults): LodTier {
  return resolveLodTier(scale, thresholds);
}

describe('resolveLodThresholds（阈值归一）', () => {
  it('缺省：lowBelowScale=0.3、midBelowScale=0.6', () => {
    expect(LOD_DEFAULT_LOW_BELOW_SCALE).toBe(0.3);
    expect(LOD_DEFAULT_MID_BELOW_SCALE).toBe(0.6);
    expect(defaults).toEqual({ lowBelowScale: 0.3, midBelowScale: 0.6 });
  });

  it('可配：显式阈值原样；midBelowScale=false 保留两档', () => {
    expect(resolveLodThresholds({ lowBelowScale: 0.5, midBelowScale: 0.8 })).toEqual({
      lowBelowScale: 0.5,
      midBelowScale: 0.8,
    });
    expect(resolveLodThresholds({ lowBelowScale: 0.5, midBelowScale: false })).toEqual({
      lowBelowScale: 0.5,
      midBelowScale: false,
    });
  });

  it('异常归一：NaN/Infinity/负阈值回落缺省；mid<=low 关闭中间档（不抛）', () => {
    expect(resolveLodThresholds({ lowBelowScale: NaN })).toEqual(defaults);
    expect(resolveLodThresholds({ midBelowScale: Infinity })).toEqual(defaults);
    expect(resolveLodThresholds({ lowBelowScale: -1, midBelowScale: -2 })).toEqual(defaults);
    expect(resolveLodThresholds({ lowBelowScale: 0.6, midBelowScale: 0.6 })).toEqual({
      lowBelowScale: 0.6,
      midBelowScale: false,
    });
    expect(resolveLodThresholds({ lowBelowScale: 0.7, midBelowScale: 0.5 })).toEqual({
      lowBelowScale: 0.7,
      midBelowScale: false,
    });
    // low 合法（0 不是负数）；mid 缺省 0.6 > 0 保留
    expect(resolveLodThresholds({ lowBelowScale: 0 })).toEqual({
      lowBelowScale: 0,
      midBelowScale: 0.6,
    });
  });
});

describe('resolveLodTier（闭区间三档）', () => {
  it('三档边界：0.61 full / 0.6 mid / 0.31 mid / 0.3 low / 0.29 low', () => {
    expect(tierAt(0.61)).toBe('full');
    expect(tierAt(0.6)).toBe('mid');
    expect(tierAt(0.31)).toBe('mid');
    expect(tierAt(0.3)).toBe('low');
    expect(tierAt(0.29)).toBe('low');
  });

  it('两档（mid=false）：0.31 full / 0.3 low', () => {
    const two = resolveLodThresholds({ midBelowScale: false });
    expect(tierAt(0.31, two)).toBe('full');
    expect(tierAt(0.3, two)).toBe('low');
  });

  it('阈值可配与强制低配：low=0.5/mid=0.8 各自生效；low=4 @ scale 1 → low', () => {
    const custom = resolveLodThresholds({ lowBelowScale: 0.5, midBelowScale: 0.8 });
    expect(tierAt(0.8, custom)).toBe('mid');
    expect(tierAt(0.51, custom)).toBe('mid');
    expect(tierAt(0.5, custom)).toBe('low');
    expect(tierAt(0.9, custom)).toBe('full');
    const forced = resolveLodThresholds({ lowBelowScale: 4 });
    expect(tierAt(1, forced)).toBe('low');
  });

  it('scale fail-open：NaN/Infinity/0/负 → full（不抛）', () => {
    expect(tierAt(NaN)).toBe('full');
    expect(tierAt(Infinity)).toBe('full');
    expect(tierAt(0)).toBe('full');
    expect(tierAt(-0.2)).toBe('full');
  });
});
