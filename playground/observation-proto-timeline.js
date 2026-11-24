/** PROTOTYPE（wayfinder 06，保留为调参台种子）：时间线编译器 + 缓动。
 * 纯函数：给定参数与入场列节点数，算出「边生长 / 节点淡入 / 镜头跟随」的起止。
 * 对应 05 号票的候选形态 C（一条时间线三个 offset，而非三段 await）。 */

export const EASE = {
  linear: (t) => t,
  outCubic: (t) => 1 - (1 - t) ** 3,
  inOut: (t) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2),
  /** 阻尼比约 0.7 的弹簧近似：约 4% 过冲，t=1 基本落位。 */
  spring: (t) => {
    const decay = Math.exp(-6.3 * t);
    return 1 - decay * (Math.cos(6.42 * t) + 0.98 * Math.sin(6.42 * t));
  },
};

export const PRE_ROLL = 320;
export const HOLD = 500;

export function clamp01(t) {
  return t < 0 ? 0 : t > 1 ? 1 : t;
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function lerpViewport(a, b, t) {
  return {
    x: lerp(a.x, b.x, t),
    y: lerp(a.y, b.y, t),
    scale: lerp(a.scale, b.scale, t),
  };
}

/** 参数 → 时间线。nodeCount 是入场列的节点数（stagger 影响最后节点收尾）。 */
export function buildTimeline(p, nodeCount) {
  const edgeStart = PRE_ROLL;
  const edgeEnd = edgeStart + p.edgeDur;
  const nodeStart = edgeStart + p.edgeDur * p.overlap;
  const lastNodeStart = nodeStart + p.stagger * Math.max(0, nodeCount - 1);
  const nodeEnd = lastNodeStart + p.nodeDur;
  const camStart =
    p.camDelay === 'parallel' ? edgeStart : p.camDelay === 'afterEdges' ? edgeEnd : nodeEnd;
  const camEnd = camStart + p.camDur;
  const total = Math.max(edgeEnd, nodeEnd, camEnd) + HOLD;
  return { edgeStart, edgeEnd, nodeStart, lastNodeStart, nodeEnd, camStart, camEnd, total };
}
