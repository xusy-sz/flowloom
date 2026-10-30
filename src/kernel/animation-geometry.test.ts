/** 动画内核·镜头与几何（票 12）：tweenViewport/camera 目标/位移向量/边前缀 ——
 * 纯函数面在 node 环境直测；手感归 06 原型。 */
import { describe, expect, it } from 'vitest';
import {
  ANIMATION_DEFAULTS,
  entryCameraViewport,
  entryOffsetVector,
  partialEdgePoints,
  resolveAnimationConfig,
  tweenViewport,
  viewportFocus,
} from './animation';
import { createGraph } from './graph';
import { createNodeRegistry } from './registry';
import type { CanvasViewport } from './types';
import { DEFAULT_VIEWPORT_LIMITS } from './viewport';

const LIMITS = DEFAULT_VIEWPORT_LIMITS;
const VIEW = { width: 1000, height: 800 };

function viewport(scale: number, offsetX: number, offsetY: number): CanvasViewport {
  return { scale, offsetX, offsetY };
}

describe('tweenViewport（cam 空间线性插值——不是 offset 空间）', () => {
  const from = viewport(1, 0, 0);
  const to = viewport(2, 10, 20);

  it('t=0/1 端点精确（含 scale 与两向 offset）', () => {
    expect(tweenViewport(from, to, 0)).toEqual(from);
    expect(tweenViewport(from, to, 1)).toEqual(to);
  });

  it('t=0.5 走 cam 空间：offset = -cam/scale（offset 空间线性会给 5/10）', () => {
    const mid = tweenViewport(from, to, 0.5);
    expect(mid.scale).toBe(1.5);
    expect(mid.offsetX).toBeCloseTo(10 / 1.5, 10); // 6.666…，不是 5
    expect(mid.offsetY).toBeCloseTo(20 / 1.5, 10); // 13.333…，不是 10
  });

  it('单调：scale 与 offset 随 t 单调推进（镜头不回头）', () => {
    const samples = [0, 0.25, 0.5, 0.75, 1].map((t) => tweenViewport(from, to, t));
    for (let i = 1; i < samples.length; i++) {
      expect(samples[i]!.scale).toBeGreaterThan(samples[i - 1]!.scale);
      expect(samples[i]!.offsetX).toBeGreaterThan(samples[i - 1]!.offsetX);
      expect(samples[i]!.offsetY).toBeGreaterThan(samples[i - 1]!.offsetY);
    }
  });
});

describe('entryCameraViewport（anchor 落点 + 绝对缩放 + y 居中）', () => {
  const input = {
    rect: { minX: 0, minY: 0, maxX: 200, maxY: 100 },
    size: VIEW,
    current: viewport(1, 0, 0),
    config: ANIMATION_DEFAULTS,
    limits: LIMITS,
  };

  it('缺省：scale=0.86 绝对档，中心落屏幕 (0.5w, 0.5h)', () => {
    const target = entryCameraViewport(input)!;
    expect(target.scale).toBe(0.86);
    expect(target.offsetX).toBeCloseTo(100 - 500 / 0.86, 10);
    expect(target.offsetY).toBeCloseTo(50 - 400 / 0.86, 10);
  });

  it('anchor 可配：中心落屏幕宽度比例（y 恒居中）', () => {
    const config = resolveAnimationConfig({ camera: { anchor: 0.25 } });
    const target = entryCameraViewport({ ...input, config })!;
    expect(target.offsetX).toBeCloseTo(100 - 250 / 0.86, 10);
    expect(target.offsetY).toBeCloseTo(50 - 400 / 0.86, 10);
  });

  it('zoom 模式吃 viewportLimits 夹取；pan 模式保持当前缩放（纯平移）', () => {
    const zoomIn = resolveAnimationConfig({ camera: { scale: 10 } });
    expect(entryCameraViewport({ ...input, config: zoomIn })!.scale).toBe(LIMITS.maxScale);
    const zoomOut = resolveAnimationConfig({ camera: { scale: 0.01 } });
    expect(entryCameraViewport({ ...input, config: zoomOut })!.scale).toBe(LIMITS.minScale);
    const pan = resolveAnimationConfig({ camera: { mode: 'pan' } });
    const target = entryCameraViewport({
      ...input,
      current: viewport(1.4, 0, 0),
      config: pan,
    })!;
    expect(target.scale).toBe(1.4);
    expect(target.offsetX).toBeCloseTo(100 - 500 / 1.4, 10);
  });

  it("when:'ifNeeded'：目标已完整可见 → undefined；露出画布外 → 照常给目标", () => {
    const config = resolveAnimationConfig({ camera: { when: 'ifNeeded' } });
    const visible = entryCameraViewport({
      ...input,
      config,
      current: viewport(1, -10, -10),
    });
    expect(visible).toBeUndefined();
    const clipped = entryCameraViewport({
      ...input,
      config,
      rect: { minX: -50, minY: 0, maxX: 200, maxY: 100 },
    });
    expect(clipped).toBeDefined();
  });

  it('零尺寸容器 → undefined（无头/首帧不炸）', () => {
    expect(entryCameraViewport({ ...input, size: { width: 0, height: 0 } })).toBeUndefined();
  });
});

describe('viewportFocus（自由飞行目标：点/矩形同一条路）', () => {
  const base = {
    rect: { minX: 100, minY: 50, maxX: 100, maxY: 50 },
    size: VIEW,
    current: viewport(1.5, 0, 0),
    config: ANIMATION_DEFAULTS,
    limits: LIMITS,
  };

  it('points：scale 缺省保持当前（纯平移 Q7）；显式 scale/anchor 覆盖', () => {
    const keep = viewportFocus(base)!;
    expect(keep.scale).toBe(1.5);
    expect(keep.offsetX).toBeCloseTo(100 - 500 / 1.5, 10);
    expect(keep.offsetY).toBeCloseTo(50 - 400 / 1.5, 10);
    const explicit = viewportFocus({ ...base, scale: 2, anchor: 0.2 })!;
    expect(explicit.scale).toBe(2);
    expect(explicit.offsetX).toBeCloseTo(100 - 200 / 2, 10);
  });

  it('rect：包围盒中心定心；零容器 undefined', () => {
    const target = viewportFocus({
      ...base,
      rect: { minX: 0, minY: 0, maxX: 200, maxY: 100 },
      scale: 1,
    })!;
    expect(target.offsetX).toBeCloseTo(100 - 500, 10);
    expect(target.offsetY).toBeCloseTo(50 - 400, 10);
    expect(viewportFocus({ ...base, size: { width: 0, height: 0 } })).toBeUndefined();
  });
});

describe('entryOffsetVector（offset 档出发方向：入边邻居质心 → 节点中心）', () => {
  const registry = createNodeRegistry([
    { typeId: 'step', label: '步骤', inputs: [{ portId: 'in', label: '入' }], outputs: [] },
  ]);
  const source = { registry };

  function graphAt(nodes: { id: string; x: number; y: number }[], edges: [string, string][]) {
    return {
      ...createGraph(),
      nodes: nodes.map((n) => ({ id: n.id, typeId: 'step', x: n.x, y: n.y, data: {} })),
      edges: edges.map(([from, to], i) => ({
        id: `e${i}`,
        from: { nodeId: from, portId: 'out' },
        to: { nodeId: to, portId: 'in' },
      })),
    };
  }

  it('无入边 → (-1,0)；单入边指向邻居一侧；近零向量回落 (-1,0)', () => {
    const lonely = graphAt([{ id: 'a', x: 300, y: 300 }], []);
    expect(entryOffsetVector(lonely.nodes[0]!, lonely, source)).toEqual({ x: -1, y: 0 });
    const left = graphAt(
      [
        { id: 'a', x: 300, y: 300 },
        { id: 'b', x: 0, y: 300 },
      ],
      [['b', 'a']],
    );
    expect(entryOffsetVector(left.nodes[0]!, left, source)).toEqual({ x: -1, y: 0 });
  });

  it('多入边 → 邻居质心方向（单位向量，左下方入边给出左偏下）', () => {
    const graph = graphAt(
      [
        { id: 'a', x: 300, y: 300 },
        { id: 'b', x: 0, y: 300 },
        { id: 'c', x: 0, y: 400 },
      ],
      [
        ['b', 'a'],
        ['c', 'a'],
      ],
    );
    const vector = entryOffsetVector(graph.nodes[0]!, graph, source);
    // 邻居中心 (80,324) 与 (80,424)：质心 (80,374)；节点中心 (380,324)
    const dx = -300;
    const dy = 50;
    const len = Math.hypot(dx, dy);
    expect(vector.x).toBeCloseTo(dx / len, 10);
    expect(vector.y).toBeCloseTo(dy / len, 10);
  });
});

describe('partialEdgePoints（边生长端点档：按弧长前缀）', () => {
  const a = { x: 0, y: 0 };
  const b = { x: 100, y: 0 };
  const shapes = ['bezier', 'straight', 'step', 'smoothstep'] as const;

  function polylineLength(points: readonly { x: number; y: number }[]): number {
    let sum = 0;
    for (let i = 1; i < points.length; i++) {
      sum += Math.hypot(points[i]!.x - points[i - 1]!.x, points[i]!.y - points[i - 1]!.y);
    }
    return sum;
  }

  it('straight：t=0 单点、t=1 全点、t=0.5 落在中点', () => {
    expect(partialEdgePoints(a, b, 'straight', 0)).toEqual([a]);
    expect(partialEdgePoints(a, b, 'straight', 1)).toEqual([a, b]);
    const half = partialEdgePoints(a, b, 'straight', 0.5);
    expect(half).toHaveLength(2);
    expect(half[1]!.x).toBeCloseTo(50, 10);
    expect(half[1]!.y).toBeCloseTo(0, 10);
  });

  it('bezier：t=0 单点、t=1 全点（64 段采样）、前缀弧长随 t 单调', () => {
    expect(partialEdgePoints(a, b, 'bezier', 0)).toHaveLength(1);
    expect(partialEdgePoints(a, b, 'bezier', 1)).toHaveLength(65);
    let previous = 0;
    for (const t of [0.1, 0.3, 0.5, 0.7, 0.9, 1]) {
      const points = partialEdgePoints(a, b, 'bezier', t);
      const length = polylineLength(points);
      expect(length).toBeGreaterThanOrEqual(previous);
      previous = length;
    }
    const halfLength = polylineLength(partialEdgePoints(a, b, 'bezier', 0.5));
    const fullLength = polylineLength(partialEdgePoints(a, b, 'bezier', 1));
    expect(halfLength / fullLength).toBeCloseTo(0.5, 2);
  });

  it('四型形状齐：t=1 全点、t=0 单点、t 递增前缀点数与长度皆不减', () => {
    for (const shape of shapes) {
      expect(partialEdgePoints(a, b, shape, 1).length).toBeGreaterThanOrEqual(2);
      expect(partialEdgePoints(a, b, shape, 0)).toEqual([a]);
      let points = 0;
      let length = 0;
      for (const t of [0.05, 0.2, 0.4, 0.6, 0.8, 0.95, 1]) {
        const partial = partialEdgePoints(a, b, shape, t);
        expect(partial.length).toBeGreaterThanOrEqual(points);
        expect(polylineLength(partial)).toBeGreaterThanOrEqual(length - 1e-9);
        points = partial.length;
        length = polylineLength(partial);
      }
    }
  });

  it('step：t=1 保留拐点（中点拐点对），前缀尾点落在折线上', () => {
    const step = partialEdgePoints({ x: 0, y: 0 }, { x: 100, y: 50 }, 'step', 1);
    expect(step).toEqual([
      { x: 0, y: 0 },
      { x: 50, y: 0 },
      { x: 50, y: 50 },
      { x: 100, y: 50 },
    ]);
    // 半程弧长 = (50 + 25) / 150：尾点在第二腿（竖线 x=50）上
    const half = partialEdgePoints({ x: 0, y: 0 }, { x: 100, y: 50 }, 'step', 0.5);
    const tail = half[half.length - 1]!;
    expect(tail.x).toBeCloseTo(50, 10);
    expect(tail.y).toBeCloseTo(25, 10);
  });
});
