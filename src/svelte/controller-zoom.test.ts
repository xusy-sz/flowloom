// controller 缩放面（票 04）：setZoom/zoomBy 的绝对/相对形共用 kernel 同一夹取+锚点
// 数学（与滚轮/键盘命令逐字段同源）；锚点缺省=视口中心（viewSize 槽）或屏幕原点
// （无头回退）；视口域不入 undo；贴限/同值/无效入参 no-op 零通知。
import { describe, expect, it } from 'vitest';
import { addNode, createGraph, screenToGraph } from '../kernel/index';
import { createNodeRegistry } from '../kernel/registry';
import { createCanvasController, type CanvasController } from './controller';

const registry = createNodeRegistry();
const VIEWPORT = { scale: 1, offsetX: 100, offsetY: 50 };

/** 两节点基图（显式尺寸——适配/包围盒手算不受词表缺省影响）。 */
function baseGraph() {
  return addNode(
    addNode(createGraph(), {
      id: 'a',
      typeId: 'step',
      x: 0,
      y: 0,
      width: 160,
      height: 48,
      data: {},
    }),
    { id: 'b', typeId: 'step', x: 400, y: 200, width: 160, height: 48, data: {} },
  );
}

function makeController(viewport = VIEWPORT): CanvasController {
  return createCanvasController({ registry, initialGraph: baseGraph(), initialViewport: viewport });
}

/** 滚轮事件形的倍率换算（与 kernel WHEEL_ZOOM_RATE 同式——手算期望的独立来源）。 */
function wheelDeltaFor(factor: number): number {
  return -Math.log(factor) / 0.001;
}

describe('controller 缩放（票 04 setZoom/zoomBy）', () => {
  it('setZoom：绝对倍率绕屏幕锚点，锚下图点缩放前后不动，恰一次通知', () => {
    const controller = makeController();
    const anchor = { x: 321, y: 77 };
    const before = screenToGraph(controller.getViewport(), anchor);
    let fired = 0;
    controller.subscribe(() => (fired += 1));
    expect(controller.setZoom(2, { anchor })).toBe(true);
    expect(controller.getViewport().scale).toBe(2);
    const after = screenToGraph(controller.getViewport(), anchor);
    expect(after.x).toBeCloseTo(before.x, 10);
    expect(after.y).toBeCloseTo(before.y, 10);
    expect(fired).toBe(1);
  });

  it('setZoom 缺省锚=视口中心（viewSize 槽）；槽未发布时回退屏幕原点', () => {
    const centered = makeController();
    centered.viewSize.set({ width: 800, height: 600 });
    const before = screenToGraph(centered.getViewport(), { x: 400, y: 300 });
    expect(centered.setZoom(1.5)).toBe(true);
    const after = screenToGraph(centered.getViewport(), { x: 400, y: 300 });
    expect(after.x).toBeCloseTo(before.x, 10);
    expect(after.y).toBeCloseTo(before.y, 10);
    // 无头回退：原点锚=offset 不动（键盘缩放既有回退语义）
    const origin = makeController();
    expect(origin.setZoom(1.5)).toBe(true);
    expect(origin.getViewport()).toEqual({ scale: 1.5, offsetX: 100, offsetY: 50 });
  });

  it('setZoom 夹取与滚轮同一数学：越界目标两侧视口逐字段相等（上/下限）', () => {
    const anchor = { x: 250, y: 120 };
    const zoomed = makeController();
    expect(zoomed.setZoom(99, { anchor })).toBe(true);
    const wheeled = makeController();
    wheeled.dispatchInput({
      type: 'wheel',
      x: anchor.x,
      y: anchor.y,
      deltaY: wheelDeltaFor(99),
      modifiers: [],
    });
    expect(zoomed.getViewport()).toEqual(wheeled.getViewport());
    expect(zoomed.getViewport().scale).toBe(4);
    // 下限同源：0.001 目标夹到 minScale
    expect(zoomed.setZoom(0.001, { anchor })).toBe(true);
    expect(zoomed.getViewport().scale).toBe(0.1);
  });

  it('构造期 viewportLimits 钉死所有缩放入口（setZoom/zoomBy/滚轮同限）', () => {
    const controller = createCanvasController({
      registry,
      initialGraph: baseGraph(),
      initialViewport: VIEWPORT,
      viewportLimits: { minScale: 0.5, maxScale: 2 },
    });
    expect(controller.setZoom(9)).toBe(true);
    expect(controller.getViewport().scale).toBe(2);
    expect(controller.zoomBy(2)).toBe(false); // 贴上限 no-op
    expect(controller.setZoom(0.1)).toBe(true);
    expect(controller.getViewport().scale).toBe(0.5);
    controller.dispatchInput({ type: 'wheel', x: 0, y: 0, deltaY: -4000, modifiers: [] });
    expect(controller.getViewport().scale).toBe(2);
  });

  it('setZoom 同值/无效入参 no-op：false、同引用、零通知', () => {
    const controller = makeController();
    let fired = 0;
    controller.subscribe(() => (fired += 1));
    const before = controller.getViewport();
    expect(controller.setZoom(1)).toBe(false);
    expect(controller.setZoom(0)).toBe(false);
    expect(controller.setZoom(-2)).toBe(false);
    expect(controller.setZoom(Number.NaN)).toBe(false);
    expect(controller.getViewport()).toBe(before);
    expect(fired).toBe(0);
  });

  it('zoomBy：factor 乘算+中心锚定；与 fl:zoom-in/out 命令逐字段同源（按钮/键位不分叉）', () => {
    const controller = makeController();
    controller.viewSize.set({ width: 800, height: 600 });
    const before = screenToGraph(controller.getViewport(), { x: 400, y: 300 });
    expect(controller.zoomBy(1.2)).toBe(true);
    expect(controller.getViewport().scale).toBeCloseTo(1.2, 12);
    const after = screenToGraph(controller.getViewport(), { x: 400, y: 300 });
    expect(after.x).toBeCloseTo(before.x, 10);
    expect(after.y).toBeCloseTo(before.y, 10);
    const viaMethod = makeController();
    viaMethod.viewSize.set({ width: 800, height: 600 });
    viaMethod.zoomBy(1.2);
    const viaCommand = makeController();
    viaCommand.viewSize.set({ width: 800, height: 600 });
    expect(viaCommand.commands.executeCommand('fl:zoom-in')).toBe(true);
    expect(viaMethod.getViewport()).toEqual(viaCommand.getViewport());
    // 无效/同因子 no-op；视口域不入 undo
    expect(viaMethod.zoomBy(1)).toBe(false);
    expect(viaMethod.zoomBy(0)).toBe(false);
    expect(viaMethod.zoomBy(Number.NaN)).toBe(false);
    expect(viaMethod.canUndo()).toBe(false);
  });
});
