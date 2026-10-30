/** 节点过渡配置的纯函数面（票 12）：in/out 两腿时长、窗口延迟、opacity/offset 关键帧
 * 与零时长同步档——不做 DOM 断言（视觉/时序归 jsdom 与 06 原型）。 */
import { describe, expect, it } from 'vitest';
import {
  NODE_TRANSITION_NONE,
  flNodeTransition,
  type NodeTransitionParams,
} from './animation-props';

const element = {} as Element;

function params(overrides: Partial<NodeTransitionParams['in']> = {}): NodeTransitionParams {
  return {
    in: { duration: 340, delay: 120, easing: (t) => t, offsetX: 0, offsetY: 0, ...overrides },
    out: { duration: 500 },
  };
}

/** 取配置后按腿求值：零时长档直接给配置对象；非零档返回延迟配置函数（Svelte
 * transition: 的 direction 恒 'both'——运行期按真实腿分派）。 */
function leg(value: NodeTransitionParams, direction: 'in' | 'out') {
  const result = flNodeTransition(element, value) as unknown;
  if (typeof result === 'function') {
    return (
      result as (options: { direction: 'in' | 'out' }) => {
        duration?: number;
        delay?: number;
        css?: (t: number) => string;
      }
    )({ direction });
  }
  return result as { duration?: number; delay?: number; css?: (t: number) => string };
}

describe('flNodeTransition（in/out 分腿）', () => {
  it('进场：node.duration + 窗口延迟 + linear 缓动；opacity 0→1', () => {
    const config = leg(params(), 'in');
    expect(config.duration).toBe(340);
    expect(config.delay).toBe(120);
    expect(config.css!(0)).toBe('opacity: 0');
    expect(config.css!(1)).toBe('opacity: 1');
  });

  it('offset 档：transform 从起点位移收回 0（与 opacity 同帧）', () => {
    const config = leg(params({ offsetX: 14, offsetY: -7 }), 'in');
    expect(config.css!(0)).toBe('opacity: 0; transform: translate(14px, -7px)');
    expect(config.css!(1)).toBe('opacity: 1; transform: translate(0px, 0px)');
  });

  it('负延迟夹 0；duration 0 → 同步收尾档（无 css）', () => {
    expect(leg(params({ delay: -300 }), 'in').delay).toBe(0);
    const zero = leg(params({ duration: 0 }), 'in');
    expect(zero).toEqual({ duration: 0 });
    expect(zero.css).toBeUndefined();
  });

  it('退场：exitDuration 独立；opacity 1→0（out 从 t=1 走向 0）', () => {
    const config = leg(params(), 'out');
    expect(config.duration).toBe(500);
    expect(config.css!(1)).toBe('opacity: 1');
    expect(config.css!(0)).toBe('opacity: 0');
    expect(leg({ ...params(), out: { duration: 0 } }, 'out')).toEqual({ duration: 0 });
  });

  it('缺省零参数：两腿 0ms；直接给同步配置（不走延迟函数——票 15 剔除首帧收窄安全）', () => {
    expect(leg(NODE_TRANSITION_NONE, 'in')).toEqual({ duration: 0 });
    expect(leg(NODE_TRANSITION_NONE, 'out')).toEqual({ duration: 0 });
    expect(typeof flNodeTransition(element, NODE_TRANSITION_NONE)).toBe('object');
  });
});
