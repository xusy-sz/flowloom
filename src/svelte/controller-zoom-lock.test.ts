// 缩放锁定（票 04）：旁挂交互态——锁定只拦缩放入口（滚轮/捏合/键盘命令/API），
// 保留平移、框选、节点定位；fitView 退化为只居中不缩放；不进图/undo/序列化，
// 翻转值语义通知（组件订阅重渲），同值零通知。
import { describe, expect, it } from 'vitest';
import { addNode, createGraph, screenToGraph } from '../kernel/index';
import { createNodeRegistry } from '../kernel/registry';
import { createCanvasController, type CanvasController } from './controller';

const registry = createNodeRegistry();

/** 两节点基图（显式尺寸——适配中心手算不受词表缺省影响）。 */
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

function makeController(viewport = { scale: 1, offsetX: 0, offsetY: 0 }): CanvasController {
  return createCanvasController({ registry, initialGraph: baseGraph(), initialViewport: viewport });
}

describe('缩放锁定（票 04 setZoomLocked/isZoomLocked）', () => {
  it('缺省 false；翻转值语义：恰一次通知，同值零通知', () => {
    const controller = makeController();
    expect(controller.isZoomLocked()).toBe(false);
    let fired = 0;
    controller.subscribe(() => (fired += 1));
    controller.setZoomLocked(true);
    expect(controller.isZoomLocked()).toBe(true);
    expect(fired).toBe(1);
    controller.setZoomLocked(true);
    expect(fired).toBe(1); // 同值不通知
    controller.setZoomLocked(false);
    expect(controller.isZoomLocked()).toBe(false);
    expect(fired).toBe(2);
  });

  it('锁定拦截滚轮与捏合（ctrl+wheel）：视口同引用、零通知', () => {
    const controller = makeController();
    controller.setZoomLocked(true);
    const before = controller.getViewport();
    let fired = 0;
    controller.subscribe(() => (fired += 1));
    controller.dispatchInput({ type: 'wheel', x: 100, y: 80, deltaY: -240, modifiers: [] });
    controller.dispatchInput({
      type: 'wheel',
      x: 100,
      y: 80,
      deltaY: -240,
      modifiers: ['ctrl'],
    });
    expect(controller.getViewport()).toBe(before);
    expect(fired).toBe(0);
  });

  it('锁定拦截键盘 ± 命令与 setZoom/zoomBy：视口不动（命令仍返回已执行）', () => {
    const controller = makeController();
    controller.setZoomLocked(true);
    const before = controller.getViewport();
    expect(controller.commands.executeCommand('fl:zoom-in')).toBe(true);
    expect(controller.commands.executeCommand('fl:zoom-out')).toBe(true);
    expect(controller.zoomBy(1.2)).toBe(false);
    expect(controller.setZoom(2)).toBe(false);
    expect(controller.getViewport()).toBe(before);
  });

  it('锁定保留平移：空格+拖拽与空格+方向键照走（scale 不变）', () => {
    const controller = makeController();
    controller.setZoomLocked(true);
    controller.dispatchInput({ type: 'key-down', key: ' ', modifiers: [] });
    controller.dispatchInput({ type: 'pointer-down', x: 10, y: 10, button: 0, modifiers: [] });
    controller.dispatchInput({ type: 'pointer-move', x: 40, y: 30, modifiers: [] });
    controller.dispatchInput({ type: 'pointer-up', x: 40, y: 30, modifiers: [] });
    expect(controller.getViewport()).toEqual({ scale: 1, offsetX: -30, offsetY: -20 });
    controller.dispatchInput({ type: 'key-down', key: 'ArrowRight', modifiers: [] });
    expect(controller.getViewport().offsetX).toBe(-80); // 屏幕域 50px 步进
    expect(controller.getViewport().scale).toBe(1);
  });

  it('锁定保留框选与节点定位：box 手势可达、拖节点照移', () => {
    const controller = makeController();
    controller.setZoomLocked(true);
    // 空白起框选（a=0..160×0..48、b=400..560×200..248——(50,300) 为空白）
    controller.dispatchInput({ type: 'pointer-down', x: 50, y: 300, button: 0, modifiers: [] });
    controller.dispatchInput({ type: 'pointer-move', x: 300, y: 400, modifiers: [] });
    expect(controller.getSelectionState().gesture.kind).toBe('box');
    controller.dispatchInput({ type: 'pointer-up', x: 300, y: 400, modifiers: [] });
    // 节点定位：拖 a 中心 (80,24) → (130,64)
    controller.dispatchInput({ type: 'pointer-down', x: 80, y: 24, button: 0, modifiers: [] });
    controller.dispatchInput({ type: 'pointer-move', x: 130, y: 64, modifiers: [] });
    controller.dispatchInput({ type: 'pointer-up', x: 130, y: 64, modifiers: [] });
    const a = controller.getState().nodes.find((n) => n.id === 'a')!;
    expect(a.x).toBe(50);
    expect(a.y).toBe(40);
    expect(controller.getViewport().scale).toBe(1);
  });

  it('锁定中 fitView 只居中不缩放：scale 保持，包围盒中心映到容器中心', () => {
    const controller = makeController({ scale: 2, offsetX: 0, offsetY: 0 });
    controller.setZoomLocked(true);
    let fired = 0;
    controller.subscribe(() => (fired += 1));
    expect(controller.fitView(200, 150)).toBe(true);
    const vp = controller.getViewport();
    expect(vp.scale).toBe(2);
    const center = screenToGraph(vp, { x: 100, y: 75 });
    expect(center.x).toBeCloseTo(280, 10); // bounds x 0..560
    expect(center.y).toBeCloseTo(124, 10); // bounds y 0..248
    expect(fired).toBe(1);
    // 未锁定同图同容器会缩放（锁定确实改变了行为）
    const open = makeController({ scale: 2, offsetX: 0, offsetY: 0 });
    expect(open.fitView(200, 150)).toBe(true);
    expect(open.getViewport().scale).not.toBe(2);
  });

  it('解除锁定后滚轮/命令/API 缩放恢复', () => {
    const controller = makeController();
    controller.setZoomLocked(true);
    controller.dispatchInput({ type: 'wheel', x: 0, y: 0, deltaY: -200, modifiers: [] });
    expect(controller.getViewport().scale).toBe(1);
    controller.setZoomLocked(false);
    expect(controller.zoomBy(1.2)).toBe(true);
    expect(controller.getViewport().scale).toBeCloseTo(1.2, 12);
    controller.dispatchInput({ type: 'wheel', x: 0, y: 0, deltaY: -200, modifiers: [] });
    expect(controller.getViewport().scale).toBeGreaterThan(1.2);
  });

  it('旁挂纪律：不进序列化/undo，且不被 undo 冲掉', () => {
    const controller = makeController();
    const before = controller.toUiFormat();
    controller.setZoomLocked(true);
    expect(controller.canUndo()).toBe(false); // 恒不落快照
    expect(controller.toUiFormat()).toEqual(before); // 序列化零变化
    expect(controller.undo()).toBe(false);
    expect(controller.isZoomLocked()).toBe(true); // 栈操作不碰旁挂态
    // 程序化视口写面恒放行（锁只拦缩放入口，不锁 setViewport）
    controller.setViewport({ scale: 3, offsetX: 7, offsetY: 9 });
    expect(controller.getViewport()).toEqual({ scale: 3, offsetX: 7, offsetY: 9 });
  });
});
