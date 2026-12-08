// minimap Canvas 位图纯逻辑单测（票 06）：devicePixelRatio 位图尺寸、位图像素上限、
// 底图重画 key、绘制顺序与路径批量化——node 环境直测；DOM 侧挂载与回退由
// MinimapCanvas.test.ts 覆盖。
import { describe, expect, it } from 'vitest';
import {
  MINIMAP_BITMAP_MAX_PIXELS,
  minimapBaseKey,
  minimapBitmapMetrics,
  paintMinimapBitmap,
  type Minimap2DContext,
  type MinimapCanvasColors,
} from './minimap-canvas';
import type { MinimapModel } from './minimap-model';

const COLORS: MinimapCanvasColors = { node: '#111111', edge: '#222222', group: '#333333' };

/** 记录调用序列的假 2D 上下文（只实现绘制面用到的成员）。 */
function fakeContext(): { ctx: Minimap2DContext; calls: string[] } {
  const calls: string[] = [];
  const push = (name: string, args: number[] = []) => calls.push(`${name}(${args.join(',')})`);
  const ctx: Minimap2DContext = {
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    setTransform: (...a: number[]) => push('setTransform', a),
    clearRect: (...a: number[]) => push('clearRect', a),
    scale: (...a: number[]) => push('scale', a),
    beginPath: () => push('beginPath'),
    rect: (...a: number[]) => push('rect', a),
    moveTo: (...a: number[]) => push('moveTo', a),
    lineTo: (...a: number[]) => push('lineTo', a),
    fill: () => push('fill'),
    stroke: () => push('stroke'),
  };
  return { ctx, calls };
}

function demoModel(): MinimapModel {
  return {
    projection: { scale: 0.5, offsetX: 8, offsetY: 8 },
    nodes: [
      { id: 'a', x: 8, y: 8, width: 20, height: 10 },
      { id: 'b', x: 40, y: 8, width: 20, height: 10 },
    ],
    groups: [{ id: 'g', x: 4, y: 4, width: 80, height: 40 }],
    edges: [{ id: 'e', x1: 18, y1: 13, x2: 50, y2: 13 }],
    viewport: { x: 0, y: 0, width: 100, height: 70 },
  };
}

describe('minimapBitmapMetrics（票 06：DPR 与位图上限）', () => {
  it('按 devicePixelRatio 放大位图（CSS 尺寸不变）', () => {
    const m = minimapBitmapMetrics({ width: 200, height: 140 }, 2);
    expect(m).toEqual({
      cssWidth: 200,
      cssHeight: 140,
      width: 400,
      height: 280,
      pixelRatio: 2,
      capped: false,
    });
  });

  it('非法/缺省 DPR 归一到 1（0、NaN、Infinity 不炸）', () => {
    for (const dpr of [undefined, 0, -2, Number.NaN, Number.POSITIVE_INFINITY]) {
      const m = minimapBitmapMetrics({ width: 200, height: 140 }, dpr);
      expect(m.width).toBe(200);
      expect(m.height).toBe(140);
      expect(m.pixelRatio).toBe(1);
    }
  });

  it('位图像素上限：超限按面积比降采样，产物不越上限', () => {
    // CSS 4000×4000、DPR 2 → 期望 64M 像素，超过 8M 上限；ratio=√(8M/16M)=0.7071
    const m = minimapBitmapMetrics({ width: 4000, height: 4000 }, 2);
    expect(m.capped).toBe(true);
    expect(m.pixelRatio).toBeLessThan(2);
    expect(m.width * m.height).toBeLessThanOrEqual(MINIMAP_BITMAP_MAX_PIXELS);
    expect(m.pixelRatio).toBeCloseTo(Math.SQRT1_2, 4);
    expect(m.width).toBe(Math.round(4000 * Math.SQRT1_2));
  });

  it('未超限不降采样（边界内 DPR 原样保留）', () => {
    const m = minimapBitmapMetrics({ width: 1000, height: 1000 }, 2);
    expect(m.capped).toBe(false);
    expect(m.pixelRatio).toBe(2);
    expect(m.width * m.height).toBeLessThanOrEqual(MINIMAP_BITMAP_MAX_PIXELS);
  });
});

describe('minimapBaseKey（票 06：图不变不重画底图）', () => {
  const metrics = minimapBitmapMetrics({ width: 200, height: 140 }, 2);
  const box = { width: 200, height: 140 };

  it('同图同盒同尺寸 → 同 key（底图可复用）', () => {
    const a = minimapBaseKey(demoModel(), box, metrics);
    const b = minimapBaseKey(demoModel(), box, metrics);
    expect(a).toBe(b);
  });

  it('节点位置/组框/盒尺寸/位图尺寸任一变化 → key 变', () => {
    const base = minimapBaseKey(demoModel(), box, metrics);
    const moved = demoModel();
    moved.nodes[0] = { ...moved.nodes[0]!, x: 9 };
    expect(minimapBaseKey(moved, box, metrics)).not.toBe(base);
    const grouped = demoModel();
    grouped.groups[0] = { ...grouped.groups[0]!, width: 81 };
    expect(minimapBaseKey(grouped, box, metrics)).not.toBe(base);
    expect(minimapBaseKey(demoModel(), { width: 201, height: 140 }, metrics)).not.toBe(base);
    const dpr3 = minimapBitmapMetrics({ width: 200, height: 140 }, 3);
    expect(minimapBaseKey(demoModel(), box, dpr3)).not.toBe(base);
  });
});

describe('paintMinimapBitmap（票 06：组/边/节点单张位图）', () => {
  it('清底→按 DPR 缩放→组框/连线/节点各一批路径', () => {
    const { ctx, calls } = fakeContext();
    const metrics = minimapBitmapMetrics({ width: 200, height: 140 }, 2);
    paintMinimapBitmap(ctx, demoModel(), metrics, COLORS);
    expect(calls[0]).toBe('setTransform(1,0,0,1,0,0)');
    expect(calls[1]).toBe('clearRect(0,0,400,280)');
    expect(calls[2]).toBe('scale(2,2)');
    // 组框 1 个（描边）、边 1 条、节点 2 个（填充）——三批路径各一次 fill/stroke
    expect(calls.filter((c) => c.startsWith('rect('))).toHaveLength(3);
    expect(calls.filter((c) => c === 'stroke()')).toHaveLength(2);
    expect(calls.filter((c) => c === 'fill()')).toHaveLength(1);
    expect(calls).toContain('moveTo(18,13)');
    expect(calls).toContain('lineTo(50,13)');
  });

  it('空图只清底不画路径（不炸）', () => {
    const { ctx, calls } = fakeContext();
    const empty: MinimapModel = {
      projection: { scale: 1, offsetX: 0, offsetY: 0 },
      nodes: [],
      groups: [],
      edges: [],
      viewport: { x: 0, y: 0, width: 0, height: 0 },
    };
    paintMinimapBitmap(ctx, empty, minimapBitmapMetrics({ width: 20, height: 14 }, 1), COLORS);
    expect(calls.filter((c) => c === 'beginPath()')).toHaveLength(0);
  });
});
