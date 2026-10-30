/** 节点进场/退场过渡（票 12，吃 05 §5 与 01 §1.1）：库内**唯一**的 `transition:`
 * 函数——指令在 keyed `{#each}` 上无条件挂（模板不能条件挂指令），参数 thunk 在
 * 过渡开始那一刻求值并缓存（01 §1.1：改配置只影响下一次）。
 *
 * 分工：本模块只把参数翻译成 Svelte 过渡配置（纯函数、零状态）；「本节点在不在
 * 当前 run / 窗口起点/退场名单」全由驱动在 params 里算好（驱动持有 run 状态）。
 * - 进场：opacity 0→1；`style:'offset'` 时叠加起点位移（`transform` 从偏移到 0，
 *   节点用 left/top 定位，transform 空着——01 §2.2）。
 * - 退场：仅 `run.removedNodes` 的节点拿到非零 `exitDuration`；其余恒 0（源码级
 *   同步收尾，DOM 与今天逐字相同）。退场**不计入**入场 Promise（05 §5/Q4）。
 * - `duration: 0` 在 Svelte 源码里同步收尾且发生在 `element.animate` 之前
 *   （transitions.js `if (!options?.duration && !options?.delay)`），jsdom 安全。
 * - 不加 `|global`（01 §1.2：首屏/历史态天然瞬现，G9）。 */
import type { TransitionConfig } from 'svelte/transition';

/** 单节点过渡参数（驱动在 thunk 求值点产出；`easing` 已是函数——缓动词表在 kernel）。 */
export interface NodeTransitionParams {
  in: {
    duration: number;
    /** 相对「现在」的延迟（窗口起点 − now；负值由过渡函数夹 0）。 */
    delay: number;
    easing: (t: number) => number;
    /** 起点位移（px；0=纯淡入）。 */
    offsetX: number;
    offsetY: number;
  };
  out: { duration: number };
}

/** 零参数（不在 run 里 / 无驱动层）：两腿皆 0ms——同步收尾，DOM 零变化。 */
export const NODE_TRANSITION_NONE: NodeTransitionParams = {
  in: { duration: 0, delay: 0, easing: (t) => t, offsetX: 0, offsetY: 0 },
  out: { duration: 0 },
};

function inConfig(params: NodeTransitionParams): TransitionConfig {
  const { duration, delay, easing, offsetX, offsetY } = params.in;
  if (duration <= 0) return { duration: 0 };
  const css = (t: number): string =>
    offsetX === 0 && offsetY === 0
      ? `opacity: ${t}`
      : `opacity: ${t}; transform: translate(${offsetX * (1 - t)}px, ${offsetY * (1 - t)}px)`;
  return { duration, delay: Math.max(0, delay), easing, css };
}

function outConfig(params: NodeTransitionParams): TransitionConfig {
  const duration = Math.max(0, params.out.duration);
  if (duration <= 0) return { duration: 0 };
  return { duration, css: (t) => `opacity: ${t}` };
}

/** 库内节点过渡（指令函数恒为同一引用——稳定；延迟配置函数按腿选时长）。
 * `transition:`（双向）在函数处拿到的 direction 恒为 `'both'`（两条腿共用一份
 * 配置）；in/out 时长可不同，故返回 Svelte 支持的**延迟配置函数**——源码在每条
 * 腿开演时以真实 direction 调用（crossfade 同款机制，transitions.js 的
 * `is_function(options)` 分支），进场吃 node.duration、退场吃 node.exitDuration。 */
export function flNodeTransition(
  _element: Element,
  params: NodeTransitionParams,
): TransitionConfig {
  // 两腿皆 0ms（无 run／剔除卸载/重挂）：直接给同步配置——Svelte 源码在 duration=0
  // 时同帧收尾；不走「延迟配置函数」分支（该分支把 animate 排进 microtask，同一
  // each 块在初始挂载批次未收尾前再收窄会撞上 its outrogroups 空窗——票 15 剔除
  // 首帧收窄实测）。两腿同值 0 时返回单份配置与按 direction 分派逐字等价。
  if (params.in.duration <= 0 && params.out.duration <= 0) return { duration: 0 };
  // 返回延迟配置函数（Svelte 源生：animations 的 is_function(options) 分支），但公开
  // 类型面只声明 TransitionConfig（Svelte 类型未收编该形）——运行期按真实 direction 选腿。
  const deferred = (options: { direction: 'in' | 'out' }): TransitionConfig =>
    options.direction === 'out' ? outConfig(params) : inConfig(params);
  return deferred as unknown as TransitionConfig;
}
