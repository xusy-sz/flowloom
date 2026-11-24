/** 连线路径串（票 15 自 link-render 抽出守 400 行红线——剔除接线入 link-render
 * 后文件贴线；纯字符串装配，几何输入仍是 kernel 的 waypoints/shape 单源）。
 *
 * 票 52 形状分派：bezier=水平切线贝塞尔（逐段 C）；折线族=waypoints 逐段展开顶点
 * （step/smoothstep 段插 stepCorners 中点拐点）后单条命令流；smoothstep 内顶点
 * quadratic 切角圆角（世界域半径——屏幕恒定由调用方按镜头 1/scale 折算）。箭头
 * 朝向=末段切向向量（edgeArrowDirection 形状感知）。 */
import type { EdgeShape, Point } from '../kernel/index';
import { edgeArrowDirection, linkControlPoints, stepCorners } from '../kernel/index';

/** 端口锚定曲线路径：两端水平切线的三次贝塞尔（节点编辑器连线形制）。 */
export function linkPathD(a: Point, b: Point): string {
  return edgePathD([a, b]);
}

/** 分段路径串（形状分派，票 52）：bezier=既有水平切线贝塞尔（逐段 C）；折线族=
 * waypoints 逐段展开顶点（step/smoothstep 段插 stepCorners 中点拐点）后单条命令流。
 * radius>0 且 smoothstep 时内顶点 quadratic 切角圆角（世界域半径——屏幕恒定由调用
 * 方按镜头 1/scale 折算；钳半腿长防短腿过冲；共线/回折顶点切角退化为直线无害）。 */
export function edgePathD(
  waypoints: readonly Point[],
  shape: EdgeShape = 'bezier',
  radius = 0,
): string {
  if (shape === 'bezier') {
    let d = `M ${waypoints[0]!.x} ${waypoints[0]!.y}`;
    for (let i = 0; i + 1 < waypoints.length; i++) {
      const [c1, c2] = linkControlPoints(waypoints[i]!, waypoints[i + 1]!);
      d += ` C ${c1.x} ${c1.y}, ${c2.x} ${c2.y}, ${waypoints[i + 1]!.x} ${waypoints[i + 1]!.y}`;
    }
    return d;
  }
  const verts = polylineVertices(waypoints, shape);
  return roundedPathD(verts, shape === 'smoothstep' ? radius : 0);
}

/** 折线族全程顶点：waypoints 逐段展开（step 段插中点拐点对）；reroute 顶点原样
 * 保留（固定必经拐点——票 40 裁 4，拖到哪拐点就在哪）。 */
function polylineVertices(waypoints: readonly Point[], shape: EdgeShape): Point[] {
  const verts: Point[] = [waypoints[0]!];
  for (let i = 0; i + 1 < waypoints.length; i++) {
    const a = waypoints[i]!;
    const b = waypoints[i + 1]!;
    if (shape === 'step' || shape === 'smoothstep') {
      const [c1, c2] = stepCorners(a, b);
      verts.push(c1, c2);
    }
    verts.push(b);
  }
  return verts;
}

/** 折线命令流（内顶点 quadratic 切角）：M 首点→逐内顶点 L 切入点+Q 拐点+切出点
 * →末点 L 收；radius=0 纯折线。切角长=min(radius, 半腿长)——短腿自适应防过冲。 */
function roundedPathD(verts: readonly Point[], radius: number): string {
  let d = `M ${verts[0]!.x} ${verts[0]!.y}`;
  for (let i = 1; i < verts.length - 1; i++) {
    const prev = verts[i - 1]!;
    const corner = verts[i]!;
    const next = verts[i + 1]!;
    if (radius <= 0) {
      d += ` L ${corner.x} ${corner.y}`;
      continue;
    }
    const pIn = toward(corner, prev, Math.min(radius, dist(prev, corner) / 2));
    const pOut = toward(corner, next, Math.min(radius, dist(corner, next) / 2));
    d += ` L ${pIn.x} ${pIn.y} Q ${corner.x} ${corner.y}, ${pOut.x} ${pOut.y}`;
  }
  const last = verts[verts.length - 1]!;
  return `${d} L ${last.x} ${last.y}`;
}

function dist(a: Point, b: Point): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

/** 自 from 朝 to 行进 length 的点（切角端点；零段=from 原样）。 */
function toward(from: Point, to: Point, length: number): Point {
  const len = dist(from, to);
  if (len === 0) return { x: from.x, y: from.y };
  return {
    x: from.x + ((to.x - from.x) / len) * length,
    y: from.y + ((to.y - from.y) / len) * length,
  };
}

/** 箭头常量（票 35 owner 原型裁定）：实心三角、屏幕恒定长 11px（配 3px 不缩线宽
 * ≈3.7:1）、高=长×0.55（真浏览器长短边/缩放档对比定形——载体页记档）。 */
const ARROW_LENGTH = 11;
const ARROW_HEIGHT_RATIO = 0.55;

/** smoothstep 圆角半径（屏幕 px——票 52 票内小裁：箭头 11px 同族的 6px，观感
 * 比例经载体页实拍定档）。 */
export const SMOOTHSTEP_RADIUS_PX = 6;

/** to 端实心三角箭头 d 串（票 35；票 52 朝向泛化）：尖在 to 锚、底边朝回。朝向=
 * 末段进锚切向向量（kernel edgeArrowDirection 形状感知——bezier 与既有水平特例
 * 恒同值含退化回落朝右；straight 任意角；step/smoothstep 末腿水平）。scale=镜头
 * 缩放——屏幕恒定=世界长 11/scale 补偿（世界层 CSS 缩放会被同倍放大）；非正数
 * 回落 1。 */
export function arrowPathD(
  waypoints: readonly Point[],
  scale = 1,
  shape: EdgeShape = 'bezier',
): string {
  const to = waypoints[waypoints.length - 1]!;
  const prev = waypoints[waypoints.length - 2] ?? to;
  const u = edgeArrowDirection(prev, to, shape);
  const n = { x: u.y, y: -u.x };
  const s = scale > 0 ? scale : 1;
  const length = ARROW_LENGTH / s;
  const half = length * ARROW_HEIGHT_RATIO;
  const bx = to.x - length * u.x;
  const by = to.y - length * u.y;
  // 底边两角按 (y,x) 升序发射——水平向与票 35 既有串逐字同形（小 y 角在前）
  const c1 = { x: bx + half * n.x, y: by + half * n.y };
  const c2 = { x: bx - half * n.x, y: by - half * n.y };
  const [p, q] = c1.y < c2.y || (c1.y === c2.y && c1.x <= c2.x) ? [c1, c2] : [c2, c1];
  return `M ${to.x} ${to.y} L ${p.x} ${p.y} L ${q.x} ${q.y} Z`;
}
