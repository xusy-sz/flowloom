// 2D 基础边层纯逻辑单测（票 18，spec §4.15）：简单/复杂边分类、auto 阈值、DPR 与
// 8M 位图上限回退、路径几何修订缓存、视口裁剪与单趟绘制——node 环境直测；DOM 侧
// 挂载、SVG 轨道撤离与 2D 上下文缺席回退由 CanvasViewEdgeLayer.test.ts 覆盖。
import { describe, expect, it } from 'vitest';
import { addEdge, addNode, createGraph, moveNode } from '../kernel/index';
import type { CanvasEdge, CanvasGraphState, PortSource } from '../kernel/index';
import { createNodeRegistry } from '../kernel/registry';
import {
  EDGE_CANVAS_BITMAP_MAX_PIXELS,
  EDGE_CANVAS_FALLBACK_COLOR,
  EDGE_LAYER_AUTO_THRESHOLD,
  EdgeCanvasPathCache,
  edgeCanvasBitmap,
  isSimpleEdge,
  paintEdgeCanvas,
  planEdgeCanvas,
  resolveEdgeLayerMode,
  visibleCanvasPaths,
  type EdgeCanvasPath,
  type EdgeCanvasPaintContext,
  type EdgeCanvasScene,
} from './edge-layer-canvas';

function registry() {
  return createNodeRegistry([
    {
      typeId: 'step',
      label: '步骤',
      inputs: [{ portId: 'in', label: '入' }],
      outputs: [{ portId: 'out', label: '出', typeId: 'num' }],
    },
  ]);
}

/** a(0,0)/b(300,0)/c(0,300)：e1=a→b、e2=b→c；e3 带中继点。 */
function demoGraph(): CanvasGraphState {
  let graph = createGraph();
  graph = addNode(graph, { id: 'a', typeId: 'step', x: 0, y: 0, data: {} });
  graph = addNode(graph, { id: 'b', typeId: 'step', x: 300, y: 0, data: {} });
  graph = addNode(graph, { id: 'c', typeId: 'step', x: 0, y: 300, data: {} });
  graph = addEdge(graph, {
    id: 'e1',
    from: { nodeId: 'a', portId: 'out' },
    to: { nodeId: 'b', portId: 'in' },
  });
  graph = addEdge(graph, {
    id: 'e2',
    from: { nodeId: 'b', portId: 'out' },
    to: { nodeId: 'c', portId: 'in' },
  });
  return addEdge(graph, {
    id: 'e3',
    from: { nodeId: 'a', portId: 'out' },
    to: { nodeId: 'c', portId: 'in' },
    reroutes: [{ x: 40, y: 260 }],
  });
}

function edgeOf(id: string): CanvasEdge {
  return demoGraph().edges.find((edge) => edge.id === id)!;
}

describe('isSimpleEdge（票 18：canvas 只画基础描边的简单边）', () => {
  it('无中继点/无宿主内容/未选中未悬停的普通边=简单', () => {
    expect(isSimpleEdge(edgeOf('e1'))).toBe(true);
    expect(isSimpleEdge(edgeOf('e1'), { selectedEdges: new Set(), selectedNodes: new Set() })).toBe(
      true,
    );
  });

  it('中继边=复杂（中继点与折线必经点归 SVG）', () => {
    expect(isSimpleEdge(edgeOf('e3'))).toBe(false);
    expect(isSimpleEdge({ ...edgeOf('e1'), reroutes: [] })).toBe(true);
  });

  it('选中边/邻接选中节点的边=复杂（data 钩子与高亮光晕在 SVG）', () => {
    expect(isSimpleEdge(edgeOf('e1'), { selectedEdges: new Set(['e1']) })).toBe(false);
    expect(isSimpleEdge(edgeOf('e1'), { selectedNodes: new Set(['b']) })).toBe(false);
    expect(isSimpleEdge(edgeOf('e1'), { selectedNodes: new Set(['c']) })).toBe(true);
  });

  it('悬停边=复杂（悬停钩子/剪断工具在 SVG）', () => {
    expect(isSimpleEdge(edgeOf('e1'), { hoveredEdgeId: 'e1' })).toBe(false);
    expect(isSimpleEdge(edgeOf('e1'), { hoveredEdgeId: 'e2' })).toBe(true);
  });

  it('动画中边/手势隐藏边=复杂（入场生长要写 SVG d 串）', () => {
    expect(isSimpleEdge(edgeOf('e1'), { animatedEdgeIds: new Set(['e1']) })).toBe(false);
    expect(isSimpleEdge(edgeOf('e1'), { hiddenEdgeIds: new Set(['e1']) })).toBe(false);
  });

  it('宿主边内容槽/跨线桥/聚焦调暗活跃=全量复杂（避免 O(E²) 重算与宿主样式丢失）', () => {
    expect(isSimpleEdge(edgeOf('e1'), { hasEdgeComponent: true })).toBe(false);
    expect(isSimpleEdge(edgeOf('e1'), { edgeJump: true })).toBe(false);
    expect(isSimpleEdge(edgeOf('e1'), { focusActive: true })).toBe(false);
  });
});

describe('resolveEdgeLayerMode（票 18：svg 缺省 / canvas 强制 / auto 阈值）', () => {
  it('缺省与显式 svg 恒走 SVG（1.34.0 行为不变）', () => {
    expect(resolveEdgeLayerMode(undefined, 5000)).toBe('svg');
    expect(resolveEdgeLayerMode('svg', 5000)).toBe('svg');
  });

  it('canvas 强制档：2D 上下文可用才选 canvas，否则回退 SVG', () => {
    expect(resolveEdgeLayerMode('canvas', 3)).toBe('canvas');
    expect(resolveEdgeLayerMode('canvas', 3, false)).toBe('svg');
    expect(resolveEdgeLayerMode('canvas', 0)).toBe('svg'); // 无可画简单边=无需画布
  });

  it('auto：简单边数达到文档阈值才选 canvas，且同样受上下文可用性约束', () => {
    expect(EDGE_LAYER_AUTO_THRESHOLD).toBeGreaterThan(0);
    expect(resolveEdgeLayerMode('auto', EDGE_LAYER_AUTO_THRESHOLD - 1)).toBe('svg');
    expect(resolveEdgeLayerMode('auto', EDGE_LAYER_AUTO_THRESHOLD)).toBe('canvas');
    expect(resolveEdgeLayerMode('auto', EDGE_LAYER_AUTO_THRESHOLD, false)).toBe('svg');
  });
});

describe('edgeCanvasBitmap（票 18：DPR 与 8M 像素上限）', () => {
  it('按 devicePixelRatio 放大位图（CSS 尺寸不变）', () => {
    expect(edgeCanvasBitmap({ width: 1200, height: 800 }, 2)).toEqual({
      ok: true,
      width: 2400,
      height: 1600,
      pixelRatio: 2,
    });
  });

  it('非法 DPR 归一到 1（0、NaN、Infinity 不炸）', () => {
    for (const dpr of [0, -2, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(edgeCanvasBitmap({ width: 1200, height: 800 }, dpr)).toMatchObject({
        width: 1200,
        height: 800,
        pixelRatio: 1,
      });
    }
  });

  it('超 8M 像素位图回退（ok=false——调用方转 SVG）', () => {
    expect(EDGE_CANVAS_BITMAP_MAX_PIXELS).toBe(8_000_000);
    expect(edgeCanvasBitmap({ width: 4000, height: 3000 }, 1).ok).toBe(false);
    expect(edgeCanvasBitmap({ width: 2000, height: 2000 }, 2).ok).toBe(false);
  });

  it('零/非有限 CSS 尺寸不可绘制（ok=false 不炸）', () => {
    expect(edgeCanvasBitmap({ width: 0, height: 800 }, 1).ok).toBe(false);
    expect(edgeCanvasBitmap({ width: Number.NaN, height: 800 }, 1).ok).toBe(false);
  });
});

interface CachedScene {
  source: PortSource;
  graph: CanvasGraphState;
  edgeShape: 'bezier' | 'straight' | undefined;
  scale: number;
}

function cachedScene(graph = demoGraph()): CachedScene {
  return {
    source: { registry: registry(), subgraphs: graph.subgraphs },
    graph,
    edgeShape: undefined,
    scale: 1,
  };
}

describe('EdgeCanvasPathCache（票 18：路径缓存按几何修订）', () => {
  it('同几何重复取用=缓存命中；中继边不入画布路径', () => {
    const cache = new EdgeCanvasPathCache();
    const scene = cachedScene();
    const first = cache.paths(scene);
    expect(first.map((path) => path.id)).toEqual(['e1', 'e2']);
    expect(cache.rebuilds).toBe(1);
    const second = cache.paths(scene);
    expect(second).toBe(first); // 同数组=零重建
    expect(cache.rebuilds).toBe(1);
    expect(cache.hits).toBe(1);
  });

  it('图几何变化重建；形状/镜头缩放变化重建（圆角世界半径随镜头）', () => {
    const cache = new EdgeCanvasPathCache();
    const scene = cachedScene();
    const graph = scene.graph;
    cache.paths(scene);
    cache.paths({ ...scene, graph: moveNode(graph, 'a', 10, 0) });
    expect(cache.rebuilds).toBe(2);
    cache.paths({ ...scene, edgeShape: 'straight' });
    expect(cache.rebuilds).toBe(3);
    cache.paths({ ...scene, scale: 2 });
    expect(cache.rebuilds).toBe(4);
  });

  it('路径带端点包围盒与输出端口类型色（绘制剔除与类型色单源）', () => {
    const cache = new EdgeCanvasPathCache();
    const [e1] = cache.paths(cachedScene());
    expect(e1!.typeId).toBe('num');
    expect(e1!.bbox).toEqual({ minX: 0, minY: 0, maxX: 460, maxY: 48 });
  });
});

describe('visibleCanvasPaths（票 18：只画与剔除矩形相交的边）', () => {
  const paths: EdgeCanvasPath[] = [
    { id: 'a', d: 'M 0 0 L 10 0', bbox: { minX: 0, minY: 0, maxX: 100, maxY: 40 } },
    { id: 'b', d: 'M 500 0 L 600 0', bbox: { minX: 500, minY: 0, maxX: 600, maxY: 40 } },
    { id: 'c', d: 'M 0 0 L 1 1' },
  ];
  it('闭区间相交才保留；无包围盒保守保留', () => {
    const rect = { minX: -10, minY: -10, maxX: 110, maxY: 60 };
    expect(visibleCanvasPaths(paths, rect).map((path) => path.id)).toEqual(['a', 'c']);
  });
});

describe('planEdgeCanvas（票 18：模式解析与回退）', () => {
  const scene = (over: Partial<EdgeCanvasScene> = {}): EdgeCanvasScene => {
    const graph = demoGraph();
    return {
      source: { registry: registry(), subgraphs: graph.subgraphs },
      graph,
      viewport: { scale: 1, offsetX: 0, offsetY: 0 },
      viewSize: { width: 1200, height: 800 },
      layer: 'canvas',
      selectedNodes: new Set(),
      selectedEdges: new Set(),
      hoveredEdgeId: undefined,
      animatedEdgeIds: undefined,
      hiddenEdgeIds: undefined,
      hasEdgeComponent: false,
      edgeJump: false,
      focusActive: false,
      edgeShape: undefined,
      dpr: 1,
      canvasAvailable: true,
      ...over,
    };
  };
  const cache = () => new EdgeCanvasPathCache();

  it('缺省 svg：不建路径、不剥 SVG 轨道', () => {
    const plan = planEdgeCanvas(scene({ layer: undefined }), cache());
    expect(plan.mode).toBe('svg');
    expect(plan.canvasEdgeIds.size).toBe(0);
    expect(plan.paths).toHaveLength(0);
  });

  it('canvas 档：简单边全量入 canvasEdgeIds，几何路径缓存可用', () => {
    const plan = planEdgeCanvas(scene(), cache());
    expect(plan.mode).toBe('canvas');
    expect([...plan.canvasEdgeIds].sort()).toEqual(['e1', 'e2']);
    expect(plan.paths.map((path) => path.id)).toEqual(['e1', 'e2']);
    expect(plan.bitmap).toMatchObject({ ok: true, width: 1200, height: 800 });
    expect(plan.rect).toEqual({ minX: 0, minY: 0, maxX: 1200, maxY: 800 });
    expect(plan.cssSize).toEqual({ width: 1200, height: 800 });
  });

  it('选中边/宿主内容/尺寸未发布/无上下文/超位图上限 → 自动回退 SVG', () => {
    const promoted = planEdgeCanvas(scene({ selectedEdges: new Set(['e1']) }), cache());
    expect(promoted.mode).toBe('canvas');
    expect(promoted.canvasEdgeIds.has('e1')).toBe(false); // 选中边提升 SVG
    expect(planEdgeCanvas(scene({ hasEdgeComponent: true }), cache()).mode).toBe('svg');
    expect(planEdgeCanvas(scene({ viewSize: undefined }), cache()).mode).toBe('svg');
    expect(planEdgeCanvas(scene({ canvasAvailable: false }), cache()).mode).toBe('svg');
    expect(planEdgeCanvas(scene({ viewSize: { width: 4000, height: 3000 } }), cache()).mode).toBe(
      'svg',
    );
  });

  it('auto 档按简单边数阈值选择 canvas', () => {
    const plan = planEdgeCanvas(
      scene({ layer: 'auto', graph: manyEdgesGraph(EDGE_LAYER_AUTO_THRESHOLD) }),
      cache(),
    );
    expect(plan.mode).toBe('canvas');
    const small = planEdgeCanvas(scene({ layer: 'auto' }), cache());
    expect(small.mode).toBe('svg');
  });
});

/** n 条首尾相接的简单边（auto 阈值用例）。 */
function manyEdgesGraph(count: number): CanvasGraphState {
  let graph = createGraph();
  const nodes = Math.ceil(count) + 1;
  for (let i = 0; i < nodes; i += 1) {
    graph = addNode(graph, { id: `n${i}`, typeId: 'step', x: i * 300, y: 0, data: {} });
  }
  for (let i = 0; i < count; i += 1) {
    graph = addEdge(graph, {
      id: `e${i}`,
      from: { nodeId: `n${i}`, portId: 'out' },
      to: { nodeId: `n${i + 1}`, portId: 'in' },
    });
  }
  return graph;
}

describe('paintEdgeCanvas（票 18：清底→变换→按色批量化描边）', () => {
  function fakeContext(): { ctx: EdgeCanvasPaintContext; calls: string[] } {
    const calls: string[] = [];
    const ctx: EdgeCanvasPaintContext = {
      lineWidth: 0,
      strokeStyle: '',
      setTransform: (...args: number[]) => calls.push(`setTransform(${args.join(',')})`),
      clearRect: (...args: number[]) => calls.push(`clearRect(${args.join(',')})`),
      stroke: (path?: unknown) => calls.push(`stroke(${String(path)})`),
    };
    return { ctx, calls };
  }

  const paths: EdgeCanvasPath[] = [
    { id: 'a', d: 'M0 0L1 1', bbox: { minX: 0, minY: 0, maxX: 100, maxY: 40 }, typeId: 'num' },
    { id: 'b', d: 'M9 9L8 8', bbox: { minX: 500, minY: 0, maxX: 600, maxY: 40 } },
  ];

  it('只描可见边、按色分组各一次 stroke（5000 边不逐条提交）', () => {
    const { ctx, calls } = fakeContext();
    const stats = paintEdgeCanvas({
      ctx,
      bitmap: { ok: true, width: 1200, height: 800, pixelRatio: 2 },
      scale: 2,
      viewport: { scale: 2, offsetX: 10, offsetY: 20 },
      rect: { minX: 0, minY: 0, maxX: 100, maxY: 50 },
      paths,
      ids: new Set(['a', 'b']),
      colorOf: (typeId) => (typeId === 'num' ? '#111111' : EDGE_CANVAS_FALLBACK_COLOR),
      pathOf: (d) => d,
    });
    expect(stats).toEqual({ drawn: 1, groups: 1 });
    expect(calls[0]).toBe('setTransform(1,0,0,1,0,0)');
    expect(calls[1]).toBe('clearRect(0,0,1200,800)');
    expect(calls[2]).toBe('setTransform(4,0,0,4,-40,-80)');
    const strokes = calls.filter((call) => call.startsWith('stroke('));
    expect(strokes).toEqual(['stroke(M0 0L1 1)']);
    expect(ctx.lineWidth).toBe(1.5); // 3px 屏幕恒定：3/scale 世界单位
  });

  it('不同颜色分组描边；空可见集只清底', () => {
    const { ctx, calls } = fakeContext();
    paintEdgeCanvas({
      ctx,
      bitmap: { ok: true, width: 100, height: 100, pixelRatio: 1 },
      scale: 1,
      viewport: { scale: 1, offsetX: 0, offsetY: 0 },
      rect: { minX: 0, minY: 0, maxX: 1000, maxY: 1000 },
      paths,
      ids: new Set(['a', 'b']),
      colorOf: (typeId) => (typeId === 'num' ? '#111111' : '#222222'),
      pathOf: (d) => d,
    });
    expect(calls.filter((call) => call.startsWith('stroke('))).toHaveLength(2);
    const empty = fakeContext();
    const stats = paintEdgeCanvas({
      ctx: empty.ctx,
      bitmap: { ok: true, width: 100, height: 100, pixelRatio: 1 },
      scale: 1,
      viewport: { scale: 1, offsetX: 0, offsetY: 0 },
      rect: { minX: 2000, minY: 2000, maxX: 3000, maxY: 3000 },
      paths,
      ids: new Set(['a', 'b']),
      colorOf: () => '#111111',
      pathOf: (d) => d,
    });
    expect(stats).toEqual({ drawn: 0, groups: 0 });
  });
});
