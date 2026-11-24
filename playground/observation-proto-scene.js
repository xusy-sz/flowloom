/** PROTOTYPE（wayfinder 06，保留为调参台种子）：观察窗动画手感原型的假数据与世界几何。
 * 只服务手感验证，不引用库源码、不进 dist、不进单测。 */
export const NODE_W = 210;
export const NODE_H = 92;
export const PITCH_X = 360;
export const PITCH_Y = 124;
export const CX = 90;
export const CY = 280;
export const WORLD_W = 3800;
export const WORLD_H = 760;

const COLUMNS = [
  ['源帧 0:00', '源帧 0:04'],
  ['主体 · 手', '标注 · 框 12', '主体 · 桌面'],
  ['结果 · 拿起', '结果 · 放下'],
  ['结果 · 递出', '标注 · 框 31', '结果 · 等待', '标注 · 框 32'],
  ['结果 · 交接', '主体 · 人 A'],
  ['结果 · 松手', '标注 · 框 44', '结果 · 完成'],
  ['结果 · 归档', '主体 · 人 B', '标注 · 框 51'],
  ['结果 · 回放', '标注 · 框 57'],
  ['结果 · 导出', '标注 · 框 63'],
  ['结果 · 复核', '主体 · 人 C', '标注 · 框 70'],
];

function kindOf(label) {
  if (label.startsWith('标注')) return 'box';
  if (label.startsWith('结果')) return 'result';
  return 'frame';
}

function bezier(p, t) {
  const u = 1 - t;
  return u * u * u * p[0] + 3 * u * u * t * p[1] + 3 * u * t * t * p[2] + t * t * t * p[3];
}

/** 三次贝塞尔上等参数采样（后续按弧长重采，避免速度忽快忽慢）。 */
function rawSamples(from, to, count) {
  const x1 = from.x + NODE_W;
  const y1 = from.y + NODE_H / 2;
  const x2 = to.x - 2;
  const y2 = to.y + NODE_H / 2;
  const mx = (x1 + x2) / 2;
  const xs = [x1, mx, mx, x2];
  const ys = [y1, y1, y2, y2];
  const pts = [];
  for (let i = 0; i <= count; i += 1) {
    const t = i / count;
    pts.push([bezier(xs, t), bezier(ys, t)]);
  }
  return pts;
}

/** 按弧长把采样点重采成 count 个等距点，并返回总长（端点插值按距离推进）。 */
function resample(raw, count) {
  const cum = [0];
  for (let i = 1; i < raw.length; i += 1) {
    const dx = raw[i][0] - raw[i - 1][0];
    const dy = raw[i][1] - raw[i - 1][1];
    cum.push(cum[i - 1] + Math.hypot(dx, dy));
  }
  const len = cum[cum.length - 1];
  const pts = [];
  let j = 1;
  for (let k = 0; k < count; k += 1) {
    const target = (len * k) / (count - 1);
    while (j < cum.length - 1 && cum[j] < target) j += 1;
    const seg = cum[j] - cum[j - 1] || 1;
    const f = (target - cum[j - 1]) / seg;
    const ax = raw[j - 1][0] + (raw[j][0] - raw[j - 1][0]) * f;
    const ay = raw[j - 1][1] + (raw[j][1] - raw[j - 1][1]) * f;
    pts.push([ax, ay]);
  }
  return { pts, len };
}

function fmt(n) {
  return Math.round(n * 10) / 10;
}

/** 折线 d 串；upto<1 时只到该比例（端点插值的可见段）。 */
export function polyD(pts, upto = 1) {
  const end = Math.max(2, Math.ceil(pts.length * upto));
  let d = `M${fmt(pts[0][0])},${fmt(pts[0][1])}`;
  for (let i = 1; i < end; i += 1) d += `L${fmt(pts[i][0])},${fmt(pts[i][1])}`;
  return d;
}

function buildEdges(nodes) {
  const edges = [];
  for (let col = 1; col < COLUMNS.length; col += 1) {
    const prev = nodes.filter((n) => n.col === col - 1);
    const cur = nodes.filter((n) => n.col === col);
    cur.forEach((to, i) => {
      const from = prev[i % prev.length];
      const { pts } = resample(rawSamples(from, to, 160), 96);
      const last = pts[pts.length - 1];
      const head =
        `M${fmt(last[0])},${fmt(last[1])} L${fmt(last[0] - 9)},${fmt(last[1] - 5)} ` +
        `L${fmt(last[0] - 9)},${fmt(last[1] + 5)} Z`;
      edges.push({
        id: `e${col}-${i}`,
        from: from.id,
        to: to.id,
        col,
        pts,
        d: polyD(pts),
        head,
      });
    });
  }
  return edges;
}

/** 场景：10 列假事件，逐列扇出；叶节点各有入边。 */
export function buildScene() {
  const nodes = [];
  const byId = new Map();
  COLUMNS.forEach((labels, col) => {
    const span = (labels.length - 1) * PITCH_Y + NODE_H;
    labels.forEach((label, row) => {
      const node = {
        id: `n${col}-${row}`,
        col,
        row,
        label,
        kind: kindOf(label),
        x: CX + col * PITCH_X,
        y: CY - span / 2 + row * PITCH_Y,
      };
      nodes.push(node);
      byId.set(node.id, node);
    });
  });
  return { nodes, byId, edges: buildEdges(nodes), cols: COLUMNS.length };
}

/** 列内节点数（时间线算最后进场时刻用）。 */
export function columnSize(scene, col) {
  return scene.nodes.filter((n) => n.col === col).length;
}

/** 入列边数（读数用）。 */
export function columnEdges(scene, col) {
  return scene.edges.filter((e) => e.col === col).length;
}
