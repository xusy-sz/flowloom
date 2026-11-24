/** 动画配置面（票 12，05 §2 + 21 §4 扩展）：可序列化配置的类型、版本化缺省与归一
 * （缺省合并 / 枚举守卫 / 数值 clamp）——纯数据，零 DOM / 零依赖。`'system'` 减动
 * 探针不在此（run 开始时由渲染层惰性读 matchMedia——01 §3）。
 *
 * `version 1 | 2` 皆收：v2 是 21 号票的加性扩展（`lift` 组），归一结果恒 v2 且
 * `lift` 填满缺省；坏字面量回落缺省（词表宿主数据不设信先例）。 */
export type EaseName = 'linear' | 'outCubic' | 'inOutCubic' | 'spring';
export type AnimationMode = 'full' | 'none' | 'system';
export type EdgeReveal = 'endpoint' | 'dash';
export type NodeEntryStyle = 'opacity' | 'offset';
export type CameraDelay = 'parallel' | 'afterEdges' | 'afterNodes';
export type CameraWhen = 'always' | 'ifNeeded';
export type LiftShape = 'flip' | 'grow' | 'center';

/** 缓动词表值域（枚举守卫用）。 */
const EASE_NAMES: readonly EaseName[] = ['linear', 'outCubic', 'inOutCubic', 'spring'];
const MODES: readonly AnimationMode[] = ['full', 'none', 'system'];
const REVEALS: readonly EdgeReveal[] = ['endpoint', 'dash'];
const ENTRY_STYLES: readonly NodeEntryStyle[] = ['opacity', 'offset'];
const CAMERA_DELAYS: readonly CameraDelay[] = ['parallel', 'afterEdges', 'afterNodes'];
const CAMERA_WHENS: readonly CameraWhen[] = ['always', 'ifNeeded'];
const CAMERA_MODES: readonly ('pan' | 'zoom')[] = ['pan', 'zoom'];
const LIFT_SHAPES: readonly LiftShape[] = ['flip', 'grow', 'center'];

/** lift 组（21 §4）：细节卡的开场/退场节奏——效果实装归渲染层（票 22），
 * kernel 只出配置面。 */
export interface LiftAnimationConfig {
  /** 缺省 'flip'（整卡真 FLIP）。 */
  shape?: LiftShape;
  /** 缺省 640（=原型 320ms @ 0.5× 的墙钟节奏）。 */
  duration?: number;
  /** 缺省 'spring'（06 原型约 4% 过冲）。 */
  easing?: EaseName;
  /** 退场淡出（ms），缺省 160；不计入开场 Promise。 */
  exitDuration?: number;
  /** 'center' 档起始缩放，缺省 0.94；其它档不生效。 */
  fromScale?: number;
}

/** 动画配置（声明式面，可序列化；05 §2 + 21 §4 加性 lift 组）。 */
export interface AnimationConfig {
  version?: 1 | 2;
  /** 缺省 'full'；'none' = 宿主总开关，'system' = 跟系统减动。零变化不靠这里——
   *  不传 `{ animate }` 就没有 run（§3/§9）。 */
  mode?: AnimationMode;
  /** 入场预备拍（ms），缺省 320（06 时间线的 edgeStart）。 */
  entryDelay?: number;
  edge?: {
    duration?: number;
    reveal?: EdgeReveal;
    easing?: EaseName;
    /** 箭头在边轨道末段的淡入窗口（视觉进度比例），缺省 0.12。 */
    arrowFade?: number;
  };
  node?: {
    duration?: number;
    style?: NodeEntryStyle;
    /** offset 档的起始位移量（px），缺省 14；opacity 档不生效。 */
    offset?: number;
    easing?: EaseName;
    /** 相对 edge.duration 的比例，缺省 0.35（口径见 05 §4）。 */
    overlap?: number;
    /** 同批新增节点逐个延迟（ms），缺省 0。 */
    stagger?: number;
    /** 退场淡出时长（ms），缺省 = duration；**不计入入场 Promise**。 */
    exitDuration?: number;
  };
  camera?: {
    enabled?: boolean;
    when?: CameraWhen;
    mode?: 'pan' | 'zoom';
    /** **绝对**目标缩放（不是倍数），缺省 0.86。 */
    scale?: number;
    /** 目标中心落在屏幕宽度的比例，缺省 0.5；y 恒居中。 */
    anchor?: number;
    duration?: number;
    easing?: EaseName;
    delay?: CameraDelay;
    /** animate 飞行的缺省时长（ms），缺省 460。 */
    focusDuration?: number;
  };
  lift?: LiftAnimationConfig;
}

/** 归一后的 lift 组（段内全必填）。 */
export interface ResolvedLiftAnimationConfig {
  shape: LiftShape;
  duration: number;
  easing: EaseName;
  exitDuration: number;
  fromScale: number;
}

/** 归一后的配置：四段嵌套皆必填、段内字段全必填（resolve 缺省填满）。 */
export interface ResolvedAnimationConfig {
  version: 2;
  mode: AnimationMode;
  entryDelay: number;
  edge: { duration: number; reveal: EdgeReveal; easing: EaseName; arrowFade: number };
  node: {
    duration: number;
    style: NodeEntryStyle;
    offset: number;
    easing: EaseName;
    overlap: number;
    stagger: number;
    exitDuration: number;
  };
  camera: {
    enabled: boolean;
    when: CameraWhen;
    mode: 'pan' | 'zoom';
    scale: number;
    anchor: number;
    duration: number;
    easing: EaseName;
    delay: CameraDelay;
    focusDuration: number;
  };
  lift: ResolvedLiftAnimationConfig;
}

export const ANIMATION_CONFIG_VERSION = 2;

/** 缺省 == 06 定稿 params（逐字）+ 21 lift 缺省。 */
export const ANIMATION_DEFAULTS: ResolvedAnimationConfig = {
  version: 2,
  mode: 'full',
  entryDelay: 320,
  edge: { duration: 600, reveal: 'endpoint', easing: 'outCubic', arrowFade: 0.12 },
  node: {
    duration: 340,
    style: 'opacity',
    offset: 14,
    easing: 'linear',
    overlap: 0.35,
    stagger: 0,
    exitDuration: 340,
  },
  camera: {
    enabled: true,
    when: 'always',
    mode: 'zoom',
    scale: 0.86,
    anchor: 0.5,
    duration: 1000,
    easing: 'outCubic',
    delay: 'parallel',
    focusDuration: 460,
  },
  lift: { shape: 'flip', duration: 640, easing: 'spring', exitDuration: 160, fromScale: 0.94 },
};

/** 有限负值归零（NaN/Infinity/非数回落缺省——坏值不设信）。 */
function nonNegative(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? Math.max(0, value) : fallback;
}

/** 比例 clamp [0,1]（坏值回落缺省）。 */
function ratio(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.min(1, Math.max(0, value))
    : fallback;
}

/** 枚举守卫（坏字面量/缺位回落缺省）。 */
function pick<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return typeof value === 'string' && (allowed as readonly string[]).includes(value)
    ? (value as T)
    : fallback;
}

function bool(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

function resolveEdge(config: AnimationConfig['edge']): ResolvedAnimationConfig['edge'] {
  const d = ANIMATION_DEFAULTS.edge;
  return {
    duration: nonNegative(config?.duration, d.duration),
    reveal: pick(config?.reveal, REVEALS, d.reveal),
    easing: pick(config?.easing, EASE_NAMES, d.easing),
    arrowFade: ratio(config?.arrowFade, d.arrowFade),
  };
}

function resolveNode(config: AnimationConfig['node']): ResolvedAnimationConfig['node'] {
  const d = ANIMATION_DEFAULTS.node;
  const duration = nonNegative(config?.duration, d.duration);
  return {
    duration,
    style: pick(config?.style, ENTRY_STYLES, d.style),
    offset: nonNegative(config?.offset, d.offset),
    easing: pick(config?.easing, EASE_NAMES, d.easing),
    overlap: ratio(config?.overlap, d.overlap),
    stagger: nonNegative(config?.stagger, d.stagger),
    exitDuration: nonNegative(config?.exitDuration, duration), // 缺省跟随 duration
  };
}

function resolveCamera(config: AnimationConfig['camera']): ResolvedAnimationConfig['camera'] {
  const d = ANIMATION_DEFAULTS.camera;
  return {
    enabled: bool(config?.enabled, d.enabled),
    when: pick(config?.when, CAMERA_WHENS, d.when),
    mode: pick(config?.mode, CAMERA_MODES, d.mode),
    scale: nonNegative(config?.scale, d.scale),
    anchor: ratio(config?.anchor, d.anchor),
    duration: nonNegative(config?.duration, d.duration),
    easing: pick(config?.easing, EASE_NAMES, d.easing),
    delay: pick(config?.delay, CAMERA_DELAYS, d.delay),
    focusDuration: nonNegative(config?.focusDuration, d.focusDuration),
  };
}

/** lift 组归一（duration/exit 负数 clamp 0；fromScale 夹 [0.05,1]）。 */
function resolveLift(config: LiftAnimationConfig | undefined): ResolvedLiftAnimationConfig {
  const d = ANIMATION_DEFAULTS.lift;
  const fromScale = config?.fromScale;
  return {
    shape: pick(config?.shape, LIFT_SHAPES, d.shape),
    duration: nonNegative(config?.duration, d.duration),
    easing: pick(config?.easing, EASE_NAMES, d.easing),
    exitDuration: nonNegative(config?.exitDuration, d.exitDuration),
    fromScale:
      typeof fromScale === 'number' && Number.isFinite(fromScale)
        ? Math.min(1, Math.max(0.05, fromScale))
        : d.fromScale,
  };
}

/** 缺省合并 + 枚举守卫 + 数值 clamp。不读 matchMedia；`version` 旧值照收（v2 是
 * 加性扩展），归一结果恒 v2。 */
export function resolveAnimationConfig(config?: AnimationConfig): ResolvedAnimationConfig {
  return {
    version: ANIMATION_CONFIG_VERSION,
    mode: pick(config?.mode, MODES, ANIMATION_DEFAULTS.mode),
    entryDelay: nonNegative(config?.entryDelay, ANIMATION_DEFAULTS.entryDelay),
    edge: resolveEdge(config?.edge),
    node: resolveNode(config?.node),
    camera: resolveCamera(config?.camera),
    lift: resolveLift(config?.lift),
  };
}
