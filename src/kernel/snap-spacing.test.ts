// kernel 吸附求解·等间距（票 09）：同行/同列候选对居中吸附、距离/分段标注、
// 并列裁决（对齐优先）、最小间距保护、行列容差边界、关闭档、多选并集、组框主盒。
// 期望值全部为手算字面量（不复算实现）；候选对=两个已存在矩形夹出的空档。
import { describe, expect, it } from 'vitest';
import { computeSnap } from './snap';
import type { SnapRect } from './snap';
import type { SpacingSnapGuide } from './snap-spacing';

/** 构造吸附矩形（缺省 100×50；尺寸走对象档——守 4 参数红线）。 */
function rect(x: number, y: number, size: { width?: number; height?: number } = {}): SnapRect {
  return { x, y, width: size.width ?? 100, height: size.height ?? 50 };
}

/** 取唯一 spacing 参考线（无则 undefined——断言面直接用值比较）。 */
function spacingOf(guides: readonly { kind: string }[]): SpacingSnapGuide | undefined {
  return guides.find((guide): guide is SpacingSnapGuide => guide.kind === 'spacing');
}

describe('computeSnap 等间距：同行/同列居中（票 09）', () => {
  it('同行两候选夹出空档：移动盒居中吸附，dx=+2、distance=50、两段分段', () => {
    const result = computeSnap({
      moving: [rect(148, 10)],
      candidates: [rect(0, 0), rect(300, 0)],
      scale: 1,
    });
    expect(result.dx).toBe(2);
    expect(result.dy).toBe(0);
    expect(result.guides).toEqual([
      {
        kind: 'spacing',
        axis: 'horizontal',
        distance: 50,
        crossPosition: 25,
        segments: [
          { from: 100, to: 150 },
          { from: 250, to: 300 },
        ],
      },
    ]);
  });

  it('同列两候选：竖直轴 distance/crossPosition/segments 同式（dy=+2）', () => {
    const result = computeSnap({
      moving: [rect(10, 148)],
      candidates: [rect(0, 0), rect(0, 300)],
      scale: 1,
    });
    expect(result.dx).toBe(0);
    expect(result.dy).toBe(2);
    expect(result.guides).toEqual([
      {
        kind: 'spacing',
        axis: 'vertical',
        distance: 100,
        crossPosition: 50,
        segments: [
          { from: 50, to: 150 },
          { from: 200, to: 300 },
        ],
      },
    ]);
  });
});

describe('computeSnap 等间距：裁决与保护（票 09）', () => {
  it('最小间距保护：居中后 gap=5<8 不吸附（对齐照常，dx 走对齐的 -5）', () => {
    // 候选 0..100 / 300..400，移动宽 190、左缘 105：居中 gap=(200-190)/2=5——
    // 小于最小间距 8，spacing 候选被拒；左缘距候选右缘 5 由对齐给出。
    const result = computeSnap({
      moving: [rect(105, 10, { width: 190 })],
      candidates: [rect(0, 0), rect(300, 0)],
      scale: 1,
    });
    expect(result.dx).toBe(-5);
    expect(result.guides.every((guide) => guide.kind === 'alignment')).toBe(true);
  });

  it('对齐与等间距同幅并列时对齐优先（08 行为不漂移）', () => {
    // spacing 候选对 0..100 / 300..400 给 delta=+2；候选 250..350 的左缘距移动
    // 右缘 248 也是 +2——同幅并列，alignment 胜出（position=250）。
    const result = computeSnap({
      moving: [rect(148, 10)],
      candidates: [rect(0, 0), rect(250, 0), rect(300, 0)],
      scale: 1,
    });
    expect(result.dx).toBe(2);
    expect(result.guides).toEqual([{ kind: 'alignment', axis: 'vertical', position: 250 }]);
  });

  it('多个等间距候选同幅并列：取输入序在前的候选对（行心 25 胜 35）', () => {
    // 两对同 x 位置的候选（行心 25 与 35）都在移动行容差内且给出 +2——先入者胜。
    const result = computeSnap({
      moving: [rect(148, 10)],
      candidates: [rect(0, 0), rect(300, 0), rect(0, 10), rect(300, 10)],
      scale: 1,
    });
    const spacing = spacingOf(result.guides);
    expect(spacing?.crossPosition).toBe(25);
    expect(spacing?.distance).toBe(50);
  });

  it('行容差边界：行心距 28 仍识别同行；29 不再是同行', () => {
    const within = computeSnap({
      moving: [rect(150, 28)],
      candidates: [rect(0, 0), rect(300, 0)],
      scale: 1,
    });
    expect(spacingOf(within.guides)?.distance).toBe(50);

    const beyond = computeSnap({
      moving: [rect(150, 29)],
      candidates: [rect(0, 0), rect(300, 0)],
      scale: 1,
    });
    expect(spacingOf(beyond.guides)).toBeUndefined();
  });

  it('列容差边界：列心距 28 仍识别同列；29 不再是同列', () => {
    const within = computeSnap({
      moving: [rect(28, 150)],
      candidates: [rect(0, 0), rect(0, 300)],
      scale: 1,
    });
    expect(spacingOf(within.guides)?.axis).toBe('vertical');

    const beyond = computeSnap({
      moving: [rect(29, 150)],
      candidates: [rect(0, 0), rect(0, 300)],
      scale: 1,
    });
    expect(spacingOf(beyond.guides)).toBeUndefined();
  });
});

describe('computeSnap 等间距：选项、多选与组框（票 09）', () => {
  it('thresholdPx 可配：居中差 6 在缺省 8 内吸附、收到 4 屏幕 px 后不再吸附', () => {
    const within = computeSnap({
      moving: [rect(144, 10)],
      candidates: [rect(0, 0), rect(300, 0)],
      scale: 1,
    });
    expect(within.dx).toBe(6);
    expect(spacingOf(within.guides)?.distance).toBe(50);

    const beyond = computeSnap({
      moving: [rect(144, 10)],
      candidates: [rect(0, 0), rect(300, 0)],
      scale: 1,
      options: { thresholdPx: 4 },
    });
    expect(beyond.dx).toBe(0);
    expect(beyond.guides).toEqual([]);
  });

  it('guides:false 仍等间距吸附但不产标注线', () => {
    const result = computeSnap({
      moving: [rect(148, 10)],
      candidates: [rect(0, 0), rect(300, 0)],
      scale: 1,
      options: { guides: false },
    });
    expect(result.dx).toBe(2);
    expect(result.guides).toEqual([]);
  });

  it('equalSpacing:false 关闭等间距，对齐吸附照旧（dx=8 且无 spacing 线）', () => {
    const centered = computeSnap({
      moving: [rect(148, 10)],
      candidates: [rect(0, 0), rect(300, 0)],
      scale: 1,
      options: { equalSpacing: false },
    });
    expect(centered.dx).toBe(0);
    expect(centered.guides).toEqual([]);

    const aligned = computeSnap({
      moving: [rect(292, 10)],
      candidates: [rect(400, 0)],
      scale: 1,
      options: { equalSpacing: false },
    });
    expect(aligned.dx).toBe(8);
    expect(aligned.guides).toEqual([{ kind: 'alignment', axis: 'vertical', position: 400 }]);
  });

  it('多选按并集包围盒居中：3 个并排矩形整体吸附，distance=100', () => {
    const result = computeSnap({
      moving: [rect(198, 10), rect(398, 10)],
      candidates: [rect(0, 0), rect(600, 0)],
      scale: 1,
    });
    expect(result.dx).toBe(2);
    expect(spacingOf(result.guides)).toMatchObject({
      axis: 'horizontal',
      distance: 100,
      crossPosition: 25,
      segments: [
        { from: 100, to: 200 },
        { from: 500, to: 600 },
      ],
    });
  });

  it('组框是主吸附盒：等间距标注按组框宽度算（distance=150，非内容 170）', () => {
    // 内容 360 宽、组框 400 宽；两者左缘差 20 ⇒ 修正量相同，只有 distance/分段不同。
    const result = computeSnap({
      moving: [rect(268, 10, { width: 160 }), rect(468, 10, { width: 160 })],
      candidates: [rect(0, 0), rect(800, 0)],
      scale: 1,
      groupFrame: { x: 248, y: 10, width: 400, height: 50 },
    });
    expect(spacingOf(result.guides)).toMatchObject({
      distance: 150,
      segments: [
        { from: 100, to: 250 },
        { from: 650, to: 800 },
      ],
    });
  });

  it('组框优先对齐、无锚点时回落内容并集（08 回归兼容）', () => {
    const frameMiss = computeSnap({
      moving: [rect(236, 0, { width: 160 }), rect(436, 0, { width: 160 })],
      candidates: [rect(600, 100)],
      scale: 1,
      groupFrame: { x: 216, y: -20, width: 400, height: 88 },
    });
    expect(frameMiss.dx).toBe(4);
    expect(frameMiss.dy).toBe(0);
    expect(frameMiss.guides).toEqual([{ kind: 'alignment', axis: 'vertical', position: 600 }]);

    const frameHit = computeSnap({
      moving: [rect(236, 0, { width: 160 }), rect(436, 0, { width: 160 })],
      candidates: [rect(618, 100)],
      scale: 1,
      groupFrame: { x: 216, y: -20, width: 400, height: 88 },
    });
    expect(frameHit.dx).toBe(2);
    expect(frameHit.guides).toEqual([{ kind: 'alignment', axis: 'vertical', position: 618 }]);
  });
});
