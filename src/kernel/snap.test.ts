// kernel 吸附求解（票 08）：阈值边界（屏幕 px→图单位）/最近与稳定并列/边 vs 中心/
// 多矩形并集/空候选/候选自排除/参考线开关——computeSnap 纯函数表驱动。
// 期望值全部为手算字面量（不复算实现），票 09 的等间距只钉「本票不生成」边界。
import { describe, expect, it } from 'vitest';
import { computeSnap, resolveSnapOptions } from './snap';
import type { SnapRect } from './snap';

/** 构造吸附矩形（缺省 100×50；自定义尺寸走对象档——守 4 参数红线）。 */
function rect(x: number, y: number, size: { width?: number; height?: number } = {}): SnapRect {
  return { x, y, width: size.width ?? 100, height: size.height ?? 50 };
}

/** 带 id 的矩形（候选自排除测试用——无 id 避免误排除）。 */
function withId(id: string, x: number, y: number): SnapRect {
  return { id, x, y, width: 100, height: 50 };
}

describe('computeSnap：阈值与缩放折算（票 08）', () => {
  it('缺省阈值 8 屏幕 px：图距 8 恰吸附（闭区间），9 不吸附', () => {
    const exact = computeSnap({
      moving: [rect(0, 0)],
      candidates: [rect(108, 300)],
      scale: 1,
    });
    expect(exact.dx).toBe(8);
    expect(exact.dy).toBe(0);
    expect(exact.guides).toEqual([{ kind: 'alignment', axis: 'vertical', position: 108 }]);

    const over = computeSnap({
      moving: [rect(0, 0)],
      candidates: [rect(109, 300)],
      scale: 1,
    });
    expect(over).toEqual({ dx: 0, dy: 0, guides: [] });
  });

  it('阈值是屏幕 px：scale=2 时图距 4 吸附、5 不吸附', () => {
    const within = computeSnap({
      moving: [rect(0, 0)],
      candidates: [rect(104, 300)],
      scale: 2,
    });
    expect(within.dx).toBe(4);

    const beyond = computeSnap({
      moving: [rect(0, 0)],
      candidates: [rect(105, 300)],
      scale: 2,
    });
    expect(beyond.dx).toBe(0);
    expect(beyond.guides).toEqual([]);
  });

  it('thresholdPx=0 只认精确对齐（delta 0 仍出参考线）', () => {
    const exact = computeSnap({
      moving: [rect(0, 0)],
      candidates: [rect(100, 300)],
      scale: 1,
      options: { thresholdPx: 0 },
    });
    expect(exact.dx).toBe(0);
    expect(exact.guides).toEqual([{ kind: 'alignment', axis: 'vertical', position: 100 }]);

    const off = computeSnap({
      moving: [rect(0, 0)],
      candidates: [rect(101, 300)],
      scale: 1,
      options: { thresholdPx: 0 },
    });
    expect(off.guides).toEqual([]);
  });
});

describe('computeSnap：最近与确定性并列（票 08）', () => {
  it('两候选都在阈值内取最近（4 胜 6）', () => {
    const result = computeSnap({
      moving: [rect(0, 0)],
      candidates: [rect(104, 300), rect(94, 600)],
      scale: 1,
    });
    expect(result.dx).toBe(4);
    expect(result.guides).toEqual([{ kind: 'alignment', axis: 'vertical', position: 104 }]);
  });

  it('并列取候选输入序在前者（稳定顺序，与坐标方向无关）', () => {
    const rightFirst = computeSnap({
      moving: [rect(0, 0)],
      candidates: [rect(104, 300), rect(96, 600)],
      scale: 1,
    });
    expect(rightFirst.dx).toBe(4);
    expect(rightFirst.guides).toEqual([{ kind: 'alignment', axis: 'vertical', position: 104 }]);

    const leftFirst = computeSnap({
      moving: [rect(0, 0)],
      candidates: [rect(96, 600), rect(104, 300)],
      scale: 1,
    });
    expect(leftFirst.dx).toBe(-4);
    expect(leftFirst.guides).toEqual([{ kind: 'alignment', axis: 'vertical', position: 96 }]);
  });
});

describe('computeSnap：边与中心（票 08）', () => {
  it("缺省 'edges+centers' 认中心：候选中心偏 3 吸附到中心", () => {
    const result = computeSnap({
      moving: [rect(0, 0)],
      candidates: [rect(-35, 300, { width: 176 })],
      scale: 1,
    });
    expect(result.dx).toBe(3);
    expect(result.guides).toEqual([{ kind: 'alignment', axis: 'vertical', position: 53 }]);
  });

  it("align:'edges' 不认中心：同一候选无吸附，仅边对齐仍生效", () => {
    const centerOnly = computeSnap({
      moving: [rect(0, 0)],
      candidates: [rect(-35, 300, { width: 176 })],
      scale: 1,
      options: { align: 'edges' },
    });
    expect(centerOnly).toEqual({ dx: 0, dy: 0, guides: [] });

    const edge = computeSnap({
      moving: [rect(0, 0)],
      candidates: [rect(108, 300)],
      scale: 1,
      options: { align: 'edges' },
    });
    expect(edge.dx).toBe(8);
    expect(edge.guides).toEqual([{ kind: 'alignment', axis: 'vertical', position: 108 }]);
  });

  it('水平轴同式：候选顶边对齐移动矩形底边（dy=8、horizontal 参考线）', () => {
    const result = computeSnap({
      moving: [rect(0, 0)],
      candidates: [rect(300, 58)],
      scale: 1,
    });
    expect(result.dy).toBe(8);
    expect(result.dx).toBe(0);
    expect(result.guides).toEqual([{ kind: 'alignment', axis: 'horizontal', position: 58 }]);
  });
});

describe('computeSnap：移动矩形集与候选集（票 08）', () => {
  it('多矩形取并集包围盒：中心吸附仅在并集中心成立', () => {
    const moving = [rect(0, 0), rect(200, 100)];
    const result = computeSnap({
      moving,
      candidates: [rect(105, 300)],
      scale: 1,
    });
    expect(result.dx).toBe(5);
    expect(result.guides).toEqual([{ kind: 'alignment', axis: 'vertical', position: 155 }]);
  });

  it('multiSelect=false 时多矩形拖动不吸附（单矩形仍吸附）', () => {
    const moving = [rect(0, 0), rect(200, 100)];
    const result = computeSnap({
      moving,
      candidates: [rect(105, 300)],
      scale: 1,
      options: { multiSelect: false },
    });
    expect(result).toEqual({ dx: 0, dy: 0, guides: [] });

    const single = computeSnap({
      moving: [rect(0, 0)],
      candidates: [rect(104, 300)],
      scale: 1,
      options: { multiSelect: false },
    });
    expect(single.dx).toBe(4);
  });

  it('空候选/空移动集=零结果（内核不做全图扫描）', () => {
    expect(computeSnap({ moving: [rect(0, 0)], candidates: [], scale: 1 })).toEqual({
      dx: 0,
      dy: 0,
      guides: [],
    });
    expect(computeSnap({ moving: [], candidates: [rect(104, 300)], scale: 1 })).toEqual({
      dx: 0,
      dy: 0,
      guides: [],
    });
    expect(computeSnap({ moving: [rect(0, 0)], candidates: [rect(104, 300)], scale: 0 })).toEqual({
      dx: 0,
      dy: 0,
      guides: [],
    });
  });

  it('候选与移动矩形同 id 时跳过（渲染层已剔除，内核再兜一层）', () => {
    const result = computeSnap({
      moving: [withId('a', 0, 0)],
      candidates: [withId('a', 104, 300), withId('b', 600, 600)],
      scale: 1,
    });
    expect(result).toEqual({ dx: 0, dy: 0, guides: [] });
  });
});

describe('computeSnap：选项与票 09 扩展位（票 08）', () => {
  it('guides=false 仍吸附但不产参考线', () => {
    const result = computeSnap({
      moving: [rect(0, 0)],
      candidates: [rect(108, 300)],
      scale: 1,
      options: { guides: false },
    });
    expect(result.dx).toBe(8);
    expect(result.guides).toEqual([]);
  });

  it('本票不生成 spacing 参考线（等间距形状留给票 09）', () => {
    const result = computeSnap({
      moving: [rect(0, 0), rect(200, 0)],
      candidates: [rect(500, 300), rect(700, 300)],
      scale: 1,
      options: { equalSpacing: true },
    });
    expect(result.guides.every((guide) => guide.kind === 'alignment')).toBe(true);
  });

  it('resolveSnapOptions：关档 undefined；缺省全开 8/edges+centers；无效阈值回落', () => {
    expect(resolveSnapOptions(undefined)).toBeUndefined();
    expect(resolveSnapOptions(false)).toBeUndefined();
    expect(resolveSnapOptions(true)).toEqual({
      thresholdPx: 8,
      align: 'edges+centers',
      equalSpacing: true,
      multiSelect: true,
      resize: true,
      guides: true,
    });
    expect(resolveSnapOptions({ thresholdPx: -3, align: 'edges', guides: false })).toEqual({
      thresholdPx: 8,
      align: 'edges',
      equalSpacing: true,
      multiSelect: true,
      resize: true,
      guides: false,
    });
  });
});
