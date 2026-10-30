/** 镜头缓动轨道（票 12，吃 05 §5/§6 与 01 §1.3）：rAF 时钟 → 每帧
 * `controller.setViewport(tweenViewport(...))`——**状态驱动**（视口是唯一真源，
 * 剔除/focus/小地图在飞行途中都读对值；setViewport 零快照不进 undo）。
 *
 * camFrom 在 run 武装时捕获；camTo 由 kernel `entryCameraViewport`/`viewportFocus`
 * 给出（anchor 落点 + 绝对缩放，非 centerViewportOn 直调）。插值走 cam 空间
 * （kernel `tweenViewport`——不是 offset 空间，那个会走出弧线）。
 *
 * 接管检测（05 §5）：每帧写之前比对「上一帧我写入的视口 == 当前 getViewport()」，
 * 不等即视为外部写入（滚轮/拖拽/fitView/navigateTo 全覆盖）→ 停止镜头轨、视口留给
 * 用户值、结果记 `cameraInterrupted:true`；比监听 wheel 更严。首帧同样先比对
 * camFrom——延迟窗口内用户动过镜头也算接管（不抢回）。 */
import type { CanvasViewport } from '../kernel/index';
import { tweenViewport } from '../kernel/index';
import type { CanvasController } from './controller';

export interface CameraTrackSpec {
  from: CanvasViewport;
  to: CanvasViewport;
  /** 相对 run 起点的开始延迟（ms）。 */
  delay: number;
  duration: number;
  easing: (t: number) => number;
}

export interface CameraTrack {
  update(elapsed: number): void;
  /** 轨道终点（相对 run 起点；接管后不代表等待目标）。 */
  readonly end: number;
  /** 是否被外部写入接管（接管后不再写视口）。 */
  readonly interrupted: boolean;
  /** 是否已到终点（写入了精确的 to）。 */
  readonly done: boolean;
}

function sameViewport(a: CanvasViewport, b: CanvasViewport): boolean {
  return a.scale === b.scale && a.offsetX === b.offsetX && a.offsetY === b.offsetY;
}

export function createCameraTrack(
  controller: CanvasController,
  spec: CameraTrackSpec,
): CameraTrack {
  let last: CanvasViewport | undefined;
  let started = false;
  let interrupted = false;
  let done = false;
  return {
    get end() {
      return spec.delay + spec.duration;
    },
    get interrupted() {
      return interrupted;
    },
    get done() {
      return done;
    },
    update(elapsed: number): void {
      if (done || interrupted || elapsed < spec.delay) return;
      const current = controller.getViewport();
      const baseline = started ? last : spec.from;
      if (baseline === undefined || !sameViewport(current, baseline)) {
        interrupted = true; // 外部写入 → 原地收手，视口留用户值
        return;
      }
      started = true;
      const ratio = spec.duration <= 0 ? 1 : Math.min(1, (elapsed - spec.delay) / spec.duration);
      const next =
        ratio >= 1 ? { ...spec.to } : tweenViewport(spec.from, spec.to, spec.easing(ratio));
      controller.setViewport(next);
      last = next;
      done = ratio >= 1;
    },
  };
}
