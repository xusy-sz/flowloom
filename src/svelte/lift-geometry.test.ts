/** 抬升几何与起点（票 22，21 §3/§4/§9A）——纯函数面：装框公式四比例钉子、
 * 上限框/边距/视口夹取、坏值回落、0×0 fail-open、三种 shape 的起点描述与
 * 出视口夹取。零 DOM 读数（graphToScreen + nodeSize + viewSize 纯算术）。 */
import { describe, expect, it } from 'vitest';
import { createNodeRegistry } from '../kernel/registry';
import type { CanvasViewport, CanvasNode } from '../kernel/index';
import {
  LIFT_HEADER_HEIGHT,
  clampLiftStart,
  contentAspect,
  liftCardGeometry,
  liftNodeScreenRect,
  liftStartDescriptor,
} from './lift-geometry';
import { LIFT_DEFAULT_MARGIN, LIFT_DEFAULT_MAX_SIZE, resolveLiftOptions } from './lift-props';

const VIEW = { width: 1280, height: 800 };

function geometryOf(contentW: number, contentH: number, view = VIEW) {
  return liftCardGeometry({ width: contentW, height: contentH }, view, resolveLiftOptions(true));
}

describe('上限框与边距归一（LiftOptions）', () => {
  it('缺省 560×420 含标题条、margin 24；true/{} 同缺省', () => {
    expect(LIFT_DEFAULT_MAX_SIZE).toEqual({ width: 560, height: 420 });
    expect(LIFT_DEFAULT_MARGIN).toBe(24);
    expect(resolveLiftOptions()).toEqual({ maxSize: { width: 560, height: 420 }, margin: 24 });
    expect(resolveLiftOptions(true)).toEqual(resolveLiftOptions());
    expect(resolveLiftOptions({})).toEqual(resolveLiftOptions());
  });

  it('坏 width/height 逐维回落缺省；margin 非有限回落缺省、负值 clamp 0', () => {
    expect(resolveLiftOptions({ maxSize: { width: 0, height: -10 }, margin: 40 })).toEqual({
      maxSize: { width: 560, height: 420 },
      margin: 40,
    });
    expect(resolveLiftOptions({ maxSize: { width: 300, height: 0 } }).maxSize).toEqual({
      width: 300,
      height: 420,
    });
    expect(resolveLiftOptions({ margin: -5 }).margin).toBe(0);
    expect(resolveLiftOptions({ margin: Number.NaN }).margin).toBe(24);
    expect(
      resolveLiftOptions({
        maxSize: { width: Number.POSITIVE_INFINITY, height: Number.NaN },
        margin: Number.POSITIVE_INFINITY,
      }),
    ).toEqual({ maxSize: { width: 560, height: 420 }, margin: 24 });
  });
});

describe('卡片装框（21 §3 公式与四例钉子）', () => {
  it('LIFT_HEADER_HEIGHT = 32', () => {
    expect(LIFT_HEADER_HEIGHT).toBe(32);
  });

  it('16:9 → 卡 560×347 / 内容 560×315（视口居中）', () => {
    const g = geometryOf(320, 180);
    expect(g.card).toEqual({ x: 360, y: 226.5, width: 560, height: 347 });
    expect(g.content).toEqual({ width: 560, height: 315 });
  });

  it('3:4 → 卡 291×420 / 内容 291×388', () => {
    const g = geometryOf(300, 400);
    expect(g.card.width).toBe(291);
    expect(g.card.height).toBe(420);
    expect(g.content).toEqual({ width: 291, height: 388 });
    expect(g.card.x).toBe((VIEW.width - 291) / 2);
    expect(g.card.y).toBe((VIEW.height - 420) / 2);
  });

  it('21:9 → 卡 560×272 / 内容 560×240', () => {
    const g = geometryOf(560, 240);
    expect(g.card.width).toBe(560);
    expect(g.card.height).toBe(272);
    expect(g.content).toEqual({ width: 560, height: 240 });
  });

  it('1:1 → 卡 388×420 / 内容 388×388', () => {
    const g = geometryOf(400, 400);
    expect(g.card.width).toBe(388);
    expect(g.card.height).toBe(420);
    expect(g.content).toEqual({ width: 388, height: 388 });
  });

  it('视口夹取：availW/H = min(上限框, 视口 − 2×margin)', () => {
    const g = geometryOf(320, 180, { width: 400, height: 300 });
    // availW=352、availH=252 → contentH=min(220, 352/16×9=198)
    expect(g.content).toEqual({ width: 352, height: 198 });
    expect(g.card).toEqual({ x: 24, y: 35, width: 352, height: 230 });
  });

  it('自定义上限框按内容比例装小框', () => {
    const opts = resolveLiftOptions({ maxSize: { width: 300, height: 300 } });
    const g = liftCardGeometry({ width: 400, height: 400 }, VIEW, opts);
    expect(g.content).toEqual({ width: 268, height: 268 });
    expect(g.card).toEqual({ x: 506, y: 250, width: 268, height: 300 });
  });

  it('viewSize 0×0 fail-open：不抛，内容压 0、标题条保留 32', () => {
    const g = geometryOf(320, 180, { width: 0, height: 0 });
    expect(g.content).toEqual({ width: 0, height: 0 });
    expect(g.card).toEqual({ x: 0, y: -16, width: 0, height: 32 });
  });

  it('内容区高 0（content 档仅标题条）回落 1:1 比例，不产生 NaN/Infinity', () => {
    expect(contentAspect({ width: 320, height: 0 })).toBe(1);
    const g = geometryOf(320, 0);
    expect(Number.isFinite(g.card.width)).toBe(true);
    expect(g.card.height).toBeLessThanOrEqual(420);
  });
});

describe('节点屏幕矩形（FLIP 起点）', () => {
  const registry = createNodeRegistry([
    {
      typeId: 'shot',
      label: '截图',
      chrome: 'content',
      defaultSize: { width: 320, height: 240 },
      inputs: [],
      outputs: [],
    },
  ]);
  const node: CanvasNode = { id: 'a', typeId: 'shot', x: 5, y: 6, data: {} };
  const viewport: CanvasViewport = { scale: 2, offsetX: 10, offsetY: 20 };

  it('graphToScreen + nodeSize（整块含标题条）', () => {
    const rect = liftNodeScreenRect({ registry, subgraphs: [] }, viewport, node);
    expect(rect).toEqual({ x: -10, y: -28, width: 640, height: 480 });
  });
});

describe('起点描述（flip / grow / center）', () => {
  const to = { x: 100, y: 50, width: 560, height: 347 };
  const from = { x: 10, y: 20, width: 160, height: 48 };

  it('flip：逐边映射 sx/sy、顶左位移、origin 0 0、opacity 1', () => {
    const s = liftStartDescriptor({ shape: 'flip', from, to, viewSize: VIEW, fromScale: 0.94 });
    expect(s.sx).toBeCloseTo(160 / 560, 10);
    expect(s.sy).toBeCloseTo(48 / 347, 10);
    expect(s.dx).toBe(-90);
    expect(s.dy).toBe(-30);
    expect(s.opacity).toBe(1);
    expect(s.origin).toBe('0 0');
  });

  it('grow：等比缩放 clamp [0.05,1]、节点中心位移、opacity 0.35', () => {
    const s = liftStartDescriptor({ shape: 'grow', from, to, viewSize: VIEW, fromScale: 0.94 });
    expect(s.sx).toBeCloseTo(160 / 560, 10);
    expect(s.sy).toBe(s.sx); // 等比
    expect(s.dx).toBe(90 - 380);
    expect(s.dy).toBe(44 - (50 + 347 / 2));
    expect(s.opacity).toBe(0.35);
    expect(s.origin).toBe('center');
    const tiny = liftStartDescriptor({
      shape: 'grow',
      from: { x: 0, y: 0, width: 1, height: 1 },
      to: { x: 0, y: 0, width: 1000, height: 1000 },
      viewSize: VIEW,
      fromScale: 0.94,
    });
    expect(tiny.sx).toBe(0.05);
    expect(tiny.sy).toBe(0.05);
  });

  it('center：fromScale 缩放、无位移、淡入', () => {
    const s = liftStartDescriptor({ shape: 'center', from, to, viewSize: VIEW, fromScale: 0.94 });
    expect(s.sx).toBe(0.94);
    expect(s.sy).toBe(0.94);
    expect(s.dx).toBe(0);
    expect(s.dy).toBe(0);
    expect(s.opacity).toBe(0);
    expect(s.origin).toBe('center');
  });

  it('目标卡 0 尺寸：比例护栏为 1（极小视口不产生 Infinity）', () => {
    const s = liftStartDescriptor({
      shape: 'flip',
      from,
      to: { x: 0, y: 0, width: 0, height: 0 },
      viewSize: VIEW,
      fromScale: 0.94,
    });
    expect(s.sx).toBe(1);
    expect(s.sy).toBe(1);
  });

  it('节点完全出视口：中心夹进视口后算起点；部分可见不夹', () => {
    const outside = { x: -500, y: -500, width: 100, height: 100 };
    const clamped = clampLiftStart(outside, VIEW);
    expect(clamped).toEqual({ x: -50, y: -50, width: 100, height: 100 });
    const s = liftStartDescriptor({
      shape: 'flip',
      from: outside,
      to,
      viewSize: VIEW,
      fromScale: 0.94,
    });
    expect(s.dx).toBe(-50 - 100);
    expect(s.dy).toBe(-50 - 50);
    const partial = { x: -50, y: 100, width: 100, height: 100 };
    expect(clampLiftStart(partial, VIEW)).toEqual(partial);
  });
});
