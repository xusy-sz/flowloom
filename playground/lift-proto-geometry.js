/** PROTOTYPE · 抬升几何（wayfinder 21）——卡片装框、节点屏幕矩形、四种起点。
 * 纯计算，无 DOM 读取；DOM 矩形由调用方量好传入（屏幕空间=画布本地坐标）。 */

export const HEAD_HEIGHT = 32;
const MARGIN = 24;
const MIN_START_SCALE = 0.05;
const START_OPACITY = 0.35;

export function clamp(value, lo, hi) {
  return Math.min(hi, Math.max(lo, value));
}

/** 上限框内按内容区宽高比装卡；返回画布本地坐标（居中）。 */
export function cardGeometry(node, stage, opts) {
  const maxW = Math.min(opts.maxW, stage.width - MARGIN * 2);
  const maxH = Math.min(opts.maxH, stage.height - MARGIN * 2);
  const availH = Math.max(140, maxH - HEAD_HEIGHT);
  const width = Math.round(Math.min(maxW, availH * node.aspect));
  const contentH = Math.round(width / node.aspect);
  const height = contentH + HEAD_HEIGHT;
  const left = Math.round((stage.width - width) / 2);
  const top = Math.round((stage.height - height) / 2);
  return {
    left,
    top,
    width,
    height,
    contentW: width,
    contentH,
    head: HEAD_HEIGHT,
    cx: left + width / 2,
    cy: top + height / 2,
  };
}

/** 块在画布本地坐标里的屏幕矩形（世界层缩放过也算屏上值）。 */
export function screenRect(el, stageEl) {
  const node = el.getBoundingClientRect();
  const stage = stageEl.getBoundingClientRect();
  const left = node.left - stage.left;
  const top = node.top - stage.top;
  return {
    left,
    top,
    width: node.width,
    height: node.height,
    cx: left + node.width / 2,
    cy: top + node.height / 2,
  };
}

function startA(node, card, stage) {
  const cx = clamp(node.cx, MARGIN, stage.width - MARGIN);
  const cy = clamp(node.cy, MARGIN, stage.height - MARGIN);
  const scale = clamp(node.width / card.width, MIN_START_SCALE, 1);
  const dx = cx - card.cx;
  const dy = cy - card.cy;
  return {
    mode: 'card',
    origin: 'center',
    opacity: START_OPACITY,
    transform: `translate(${dx}px, ${dy}px) scale(${scale})`,
    stats: { scale, travel: Math.hypot(dx, dy) },
  };
}

function startB(node, card) {
  const sx = node.width / card.width;
  const sy = node.height / card.height;
  const dx = node.left - card.left;
  const dy = node.top - card.top;
  const travel = Math.hypot(node.cx - card.cx, node.cy - card.cy);
  return {
    mode: 'card',
    origin: '0 0',
    opacity: 1,
    transform: `translate(${dx}px, ${dy}px) scale(${sx}, ${sy})`,
    stats: { scale: sx, sx, sy, travel },
  };
}

function startC(node, card) {
  const sx = node.width / card.contentW;
  const sy = node.height / card.contentH;
  const dx = node.left - card.left;
  const dy = node.top - (card.top + card.head);
  return {
    mode: 'content',
    origin: '0 0',
    opacity: 1,
    transform: `translate(${dx}px, ${dy}px) scale(${sx}, ${sy})`,
    stats: { sx, sy, travel: Math.hypot(dx, dy) },
  };
}

/** 四种变体的起始帧描述（卡片最终位置不变，只算 transform 起点）。 */
export function startDescriptor(variant, node, card, env) {
  if (variant === 'B') return startB(node, card);
  if (variant === 'C') return startC(node, card);
  if (variant === 'D') {
    const scale = env.fromScale ?? 0.94;
    return {
      mode: 'card',
      origin: 'center',
      opacity: 0,
      transform: `scale(${scale})`,
      stats: { scale, travel: 0 },
    };
  }
  return startA(node, card, env.stage);
}
