/** 边生长纯函数面（票 12）：弧长前缀串（含 reroute 分段）与箭头淡入窗口——DOM 改写
 * 归 jsdom/06 原型；这里钉几何与不透明度口径。 */
import { describe, expect, it } from 'vitest';
import { arrowOpacity, edgePrefixPath } from './animation-edge';

describe('edgePrefixPath（端点档前缀）', () => {
  const straight = [
    { x: 0, y: 0 },
    { x: 100, y: 0 },
  ];

  it('straight：0=首点、0.5=中点、1=末点', () => {
    expect(edgePrefixPath(straight, 'straight', 0)).toBe('M 0 0');
    expect(edgePrefixPath(straight, 'straight', 0.5)).toBe('M 0 0 L 50 0');
    expect(edgePrefixPath(straight, 'straight', 1)).toBe('M 0 0 L 100 0');
  });

  it('reroute 分段：前缀按整条弧长推进、跨段续画（不回头）', () => {
    const poly = [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: 100 },
    ];
    expect(edgePrefixPath(poly, 'straight', 0.25)).toBe('M 0 0 L 50 0');
    expect(edgePrefixPath(poly, 'straight', 0.5)).toBe('M 0 0 L 100 0');
    expect(edgePrefixPath(poly, 'straight', 1)).toBe('M 0 0 L 100 0 L 100 100');
  });

  it('bezier：progress 0/1 端点确定，中途是前缀折线', () => {
    const start = edgePrefixPath(straight, 'bezier', 0);
    expect(start).toBe('M 0 0');
    const full = edgePrefixPath(straight, 'bezier', 1);
    expect(full.startsWith('M 0 0 L ')).toBe(true);
    expect(full.endsWith('L 100 0')).toBe(true);
    const half = edgePrefixPath(straight, 'bezier', 0.5);
    expect(half.length).toBeLessThan(full.length);
    expect(half.startsWith('M 0 0')).toBe(true);
  });

  it('step：拐点被前缀跟随（末点落在折线上）', () => {
    const step = [
      { x: 0, y: 0 },
      { x: 100, y: 50 },
    ];
    // 总长 50+50+50=150；0.5 → 75，落在第二腿（竖直）一半
    expect(edgePrefixPath(step, 'step', 0.5)).toBe('M 0 0 L 50 0 L 50 25');
  });
});

describe('arrowOpacity（箭头末段淡入）', () => {
  it('fade=0.12：窗口前 0、窗口内线性、终点 1', () => {
    expect(arrowOpacity(0.5, 0.12)).toBe(0);
    expect(arrowOpacity(0.88, 0.12)).toBe(0);
    expect(arrowOpacity(0.94, 0.12)).toBeCloseTo(0.5, 10);
    expect(arrowOpacity(1, 0.12)).toBe(1);
  });

  it('fade=0：到终点才亮（避免除零）', () => {
    expect(arrowOpacity(0.99, 0)).toBe(0);
    expect(arrowOpacity(1, 0)).toBe(1);
  });
});
