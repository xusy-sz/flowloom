// minimap 组框投影单测（票 06）：纯投影加性扩展——组框进投影域并落成缩略矩形；
// 无组图零变化（既有 minimap-model.test.ts 原样钉死节点/连线口径）。
import { describe, expect, it } from 'vitest';
import { createNodeRegistry } from '../kernel/registry';
import { addNode, createGraph } from '../kernel/index';
import { minimapModel } from './minimap-model';
import type { CanvasGraphState } from '../kernel/index';

const src = { registry: createNodeRegistry() };
const CANVAS = { width: 200, height: 100 };
const BOX = { width: 168, height: 132 };
const VIEWPORT = { scale: 1, offsetX: 0, offsetY: 0 };

function graphWithGroup(): CanvasGraphState {
  let g = createGraph();
  g = addNode(g, { id: 'a', typeId: 'step', x: 0, y: 0, data: {} });
  return {
    ...g,
    groups: [{ id: 'g1', memberIds: ['a'], x: -100, y: -50, width: 300, height: 200 }],
  };
}

describe('minimapModel 组框（票 06）', () => {
  it('组框进投影域：左缘贴 margin，宽=可用区宽（手算 contain 样例）', () => {
    // 域=union(节点 (0,0)-(160,48), 组 (-100,-50)-(200,150), 相机 (0,0)-(200,100))
    // = (-100,-50)-(200,150)，300×200；可用 152×116 → scale=152/300（宽驱动）
    const model = minimapModel(src, graphWithGroup(), VIEWPORT, { canvas: CANVAS, box: BOX });
    const scale = 152 / 300;
    expect(model.projection.scale).toBeCloseTo(scale, 10);
    const group = model.groups[0]!;
    expect(group.id).toBe('g1');
    // 左缘贴 margin（域左缘=组框左缘）、宽=可用区宽；y=(116−200×scale)/2 居中 + margin
    expect(group.x).toBeCloseTo(8, 10);
    expect(group.y).toBeCloseTo(8 + (116 - 200 * scale) / 2, 10);
    expect(group.width).toBeCloseTo(152, 10);
    expect(group.height).toBeCloseTo(200 * scale, 10);
  });

  it('组框参与域并集：有组时缩略比例小于纯节点+相机（组框不被裁掉）', () => {
    const withGroup = minimapModel(src, graphWithGroup(), VIEWPORT, { canvas: CANVAS, box: BOX });
    const plain = minimapModel(src, createGraph(), VIEWPORT, { canvas: CANVAS, box: BOX });
    expect(withGroup.projection.scale).toBeLessThan(plain.projection.scale);
    const g = withGroup.groups[0]!;
    expect(g.x).toBeGreaterThanOrEqual(8 - 1e-9);
    expect(g.y).toBeGreaterThanOrEqual(8 - 1e-9);
    expect(g.x + g.width).toBeLessThanOrEqual(BOX.width - 8 + 1e-9);
    expect(g.y + g.height).toBeLessThanOrEqual(BOX.height - 8 + 1e-9);
  });

  it('无组图 groups 为空数组（既有模型消费方兼容）', () => {
    let g = createGraph();
    g = addNode(g, { id: 'a', typeId: 'step', x: 0, y: 0, data: {} });
    const model = minimapModel(src, g, VIEWPORT, { canvas: CANVAS, box: BOX });
    expect(model.groups).toEqual([]);
  });
});
