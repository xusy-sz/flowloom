/** 拖拽吸附求解（票 08，spec §4.2）：移动矩形集 vs 候选矩形集，屏幕阈值折图单位，
 * 边/中心锚点最近对齐；输出图位移 dx/dy 与参考线。纯函数零 DOM/零 Svelte。
 *
 * 契约：
 * - `SnapGuide` 是判别联合：`alignment`（vertical/horizontal + 图坐标 position）；
 *   `spacing`（distance + crossPosition + segments）**票 09** 起由同行/同列候选对
 *   居中生成（移动盒与两侧候选的间隙相等才吸附）。
 * - 等间距候选对=两候选在主轴上有正空档、交叉轴中心距 ≤ 容差（图单位），移动盒
 *   居中后的间隙 ≥ 最小间距才生效；对齐与等间距同幅并列时对齐优先（08 行为不漂移）。
 * - `SnapInput.groupFrame`（票 09）是整组拖动的主吸附盒（组框=成员包围盒+padding）；
 *   组框轴无锚点时回落成员内容并集（08 组拖动行为作为回归兜底）。
 * - `SnapOptions.resize` 是**票 12** 组框缩放的扩展位（那里复用本函数、align 取
 *   'edges'，不对中心）；本票不消费。
 * - 候选集由渲染层先按视口剔除并排除移动节点（内核不做空间索引/全图扫描）；内核
 *   仍按 moving.id 兜底跳过同 id 候选——重复喂入也不会吸附到自身。
 * - 确定性：|delta| 最小者胜；并列取候选输入序在前、锚点序在前（min→center→max），
 *   不依赖对象键序或浮点噪声。
 */
import type { Rect } from './geometry';
import { bestSpacing } from './snap-spacing';
import type { SpacingPick, SpacingSnapGuide } from './snap-spacing';

/** 对齐面：边+中心（缺省）或只认边（票 12 组框缩放复用面）。 */
export type SnapAlign = 'edges+centers' | 'edges';

/** 吸附选项（宿主经 `CanvasView.snap` 的对象档传入；全可省略）。 */
export interface SnapOptions {
  /** 屏幕像素阈值，缺省 8；非有限/负数回落缺省。 */
  thresholdPx?: number;
  /** 吸附锚点面，缺省 'edges+centers'。 */
  align?: SnapAlign;
  /** 等间距吸附开关（**票 09** 消费）：缺省 true；false=只做对齐，回到票 08 行为。 */
  equalSpacing?: boolean;
  /** 多矩形（多选/整组）拖动按并集包围盒吸附；false=多矩形不吸附。 */
  multiSelect?: boolean;
  /** 组框缩放吸附开关（**票 12** 消费；本票不消费）。 */
  resize?: boolean;
  /** 参考线显示开关：false 仍吸附但不产 `SnapGuide`。 */
  guides?: boolean;
}

/** 归一后的吸附选项（全字段必填——求解只读此形）。 */
export interface ResolvedSnapOptions {
  thresholdPx: number;
  align: SnapAlign;
  equalSpacing: boolean;
  multiSelect: boolean;
  resize: boolean;
  guides: boolean;
}

/** 缺省屏幕阈值（px）。 */
export const SNAP_DEFAULT_THRESHOLD_PX = 8;

/** 对齐轴：vertical=竖参考线（x 对齐），horizontal=横参考线（y 对齐）。 */
export type SnapAxis = 'vertical' | 'horizontal';

/** 吸附矩形（图坐标；id 用于内核兜底跳过移动自身）。 */
export interface SnapRect extends Rect {
  id?: string;
}

/** 对齐参考线：世界坐标 position 处一条竖/横线（渲染层画满可视范围）。 */
export interface AlignmentSnapGuide {
  kind: 'alignment';
  axis: SnapAxis;
  position: number;
}

/** 参考线判别联合（渲染层按 kind 分派；spacing 实体与求解住 snap-spacing.ts）。 */
export type SnapGuide = AlignmentSnapGuide | SpacingSnapGuide;

/** 组框吸附代理（票 09）：整组拖动按组框（成员包围盒+padding）吸附；memberIds 供
 * 选区侧判定「移动集是否整组覆盖」（部分成员拖动不用组框）。 */
export interface SnapGroupFrame extends Rect {
  id: string;
  memberIds: readonly string[];
}

/** 吸附场（选区机 world 注入形）：渲染层剔除/排除后的候选矩形 + 归一选项 + 组框表。
 * 组框表只供移动侧识别整组拖动（不是候选——候选仍只认节点矩形）。 */
export interface SnapArena {
  options: ResolvedSnapOptions;
  candidates: readonly SnapRect[];
  groups?: readonly SnapGroupFrame[];
}

/** 求解输入：moving=移动矩形集（多选/整组内容并集），scale=视口缩放；groupFrame=
 * 整组拖动的主吸附盒（票 09，缺省用 moving 并集——多选/单节点路径零变化）。 */
export interface SnapInput {
  moving: readonly SnapRect[];
  candidates: readonly SnapRect[];
  scale: number;
  options?: SnapOptions;
  groupFrame?: Rect;
}

/** 求解结果：图位移（已含吸附修正）+ 参考线。 */
export interface SnapResult {
  dx: number;
  dy: number;
  guides: readonly SnapGuide[];
}

const NO_GUIDES: readonly SnapGuide[] = [];
const NO_SNAP: SnapResult = { dx: 0, dy: 0, guides: NO_GUIDES };

/** 选项归一：undefined/false=关（undefined）；true=全套缺省；对象档逐键取缺省。 */
export function resolveSnapOptions(snap?: boolean | SnapOptions): ResolvedSnapOptions | undefined {
  if (snap === undefined || snap === false) return undefined;
  const options = snap === true ? {} : snap;
  return {
    thresholdPx: thresholdOf(options.thresholdPx),
    align: options.align === 'edges' ? 'edges' : 'edges+centers',
    equalSpacing: options.equalSpacing !== false,
    multiSelect: options.multiSelect !== false,
    resize: options.resize !== false,
    guides: options.guides !== false,
  };
}

/** 阈值解析：非有限/负数回落缺省（0 合法——只认精确对齐）。 */
function thresholdOf(raw: number | undefined): number {
  return raw !== undefined && Number.isFinite(raw) && raw >= 0 ? raw : SNAP_DEFAULT_THRESHOLD_PX;
}

/** 吸附求解：两轴独立取胜出候选（对齐/等间距同轴竞争）；无候选/关档/非法缩放=
 * 零结果。整组拖动以 groupFrame 为主盒，内容并集只作对齐回落（票 09）。 */
export function computeSnap(input: SnapInput): SnapResult {
  const options = resolveSnapOptions(input.options ?? true);
  if (!solvable(input, options)) return NO_SNAP;
  if (!multiAllowed(input.moving, options)) return NO_SNAP;
  const candidates = withoutMoving(input.moving, input.candidates);
  const content = unionRect(input.moving);
  const primary = input.groupFrame ?? content;
  const fallback = input.groupFrame === undefined ? undefined : content;
  const threshold = options.thresholdPx / input.scale;
  const vertical = axisPick({
    primary,
    fallback,
    candidates,
    axis: 'vertical',
    align: options.align,
    threshold,
  });
  const horizontal = axisPick({
    primary,
    fallback,
    candidates,
    axis: 'horizontal',
    align: options.align,
    threshold,
  });
  const spacingX = options.equalSpacing
    ? bestSpacing({ box: primary, candidates, axis: 'horizontal', threshold })
    : undefined;
  const spacingY = options.equalSpacing
    ? bestSpacing({ box: primary, candidates, axis: 'vertical', threshold })
    : undefined;
  const xPick = preferAlignment(vertical, spacingX);
  const yPick = preferAlignment(horizontal, spacingY);
  return { dx: deltaOf(xPick), dy: deltaOf(yPick), guides: guidesFor(options, xPick, yPick) };
}

/** 可求解判定：关档/空移动集/非法缩放任一即零结果（类型谓词供 options 收窄）。 */
function solvable(
  input: SnapInput,
  options: ResolvedSnapOptions | undefined,
): options is ResolvedSnapOptions {
  return options !== undefined && input.moving.length > 0 && input.scale > 0;
}

/** 多矩形门：multiSelect=false 时多矩形拖动不吸附（单矩形照常）。 */
function multiAllowed(moving: readonly SnapRect[], options: ResolvedSnapOptions): boolean {
  return moving.length <= 1 || options.multiSelect;
}

/** 胜出轴位移（未胜出轴 0）。 */
function deltaOf(pick: AxisPick | undefined): number {
  return pick === undefined ? 0 : pick.delta;
}

/** 参考线输出门：guides=false 仍吸附但不产线。 */
function guidesFor(
  options: ResolvedSnapOptions,
  xPick: AxisPick | undefined,
  yPick: AxisPick | undefined,
): readonly SnapGuide[] {
  if (!options.guides) return NO_GUIDES;
  const guides: SnapGuide[] = [];
  if (xPick !== undefined) guides.push(guideOf(xPick, 'vertical'));
  if (yPick !== undefined) guides.push(guideOf(yPick, 'horizontal'));
  return guides;
}

/** 胜出轴→参考线：对齐轴位由主/交叉轴给定；等间距自带完整标注（axis 是间距方向）。 */
function guideOf(pick: AxisPick, axis: SnapAxis): SnapGuide {
  return pick.kind === 'alignment'
    ? { kind: 'alignment', axis, position: pick.position }
    : pick.guide;
}

/** 同轴对齐 vs 等间距：等间距严格更近才胜（同幅并列对齐优先——08 行为不漂移）。 */
function preferAlignment(
  alignment: AlignmentPick | undefined,
  spacing: SpacingPick | undefined,
): AxisPick | undefined {
  if (spacing === undefined) return alignment;
  if (alignment === undefined) return spacing;
  return Math.abs(spacing.delta) < Math.abs(alignment.delta) ? spacing : alignment;
}

/** 候选兜底过滤：跳过与移动矩形同 id 的候选（渲染层已剔除，重复喂入也不吸附自身）。 */
function withoutMoving(
  moving: readonly SnapRect[],
  candidates: readonly SnapRect[],
): readonly SnapRect[] {
  const movingIds = new Set<string>();
  for (const rect of moving) if (rect.id !== undefined) movingIds.add(rect.id);
  return candidates.filter(
    (candidate) => candidate.id === undefined || !movingIds.has(candidate.id),
  );
}

/** 单轴对齐求解参数（一包传递——守 4 参数红线）。 */
interface AxisProbe {
  candidates: readonly SnapRect[];
  axis: SnapAxis;
  align: SnapAlign;
  threshold: number;
}

/** 对齐求解的盒对：primary=组框/内容并集；fallback=仅在组框无锚点时的内容并集。 */
interface AxisQuery extends AxisProbe {
  primary: Rect;
  fallback?: Rect;
}

/** 单轴对齐胜出者：delta=移动锚点到候选锚点的修正量，position=候选锚点图坐标。 */
interface AlignmentPick {
  kind: 'alignment';
  delta: number;
  position: number;
}

/** 单轴胜出者：对齐或等间距（判别联合供 `guideOf` 收窄）。 */
type AxisPick = AlignmentPick | SpacingPick;

/** 单轴对齐：组框主盒优先，无锚点时回落内容并集（票 09 组拖动 08 兼容兜底）。 */
function axisPick(query: AxisQuery): AlignmentPick | undefined {
  const primary = bestAxis(query, query.primary);
  if (primary !== undefined || query.fallback === undefined) return primary;
  return bestAxis(query, query.fallback);
}

/** 单轴最近锚点：闭区间阈值；严格小于才替换=并列保留先遇到者（稳定顺序）。 */
function bestAxis(query: AxisProbe, box: Rect): AlignmentPick | undefined {
  let best: AlignmentPick | undefined;
  let bestAbs = Infinity;
  for (const candidate of query.candidates) {
    for (const target of anchorsOf(candidate, query.axis, query.align)) {
      for (const source of anchorsOf(box, query.axis, query.align)) {
        const delta = target - source;
        const abs = Math.abs(delta);
        if (abs <= query.threshold && abs < bestAbs) {
          best = { kind: 'alignment', delta, position: target };
          bestAbs = abs;
        }
      }
    }
  }
  return best;
}

/** 轴锚点：min→center→max；'edges' 去掉中心。 */
function anchorsOf(rect: Rect, axis: SnapAxis, align: SnapAlign): number[] {
  const start = axis === 'vertical' ? rect.x : rect.y;
  const end = start + (axis === 'vertical' ? rect.width : rect.height);
  return align === 'edges' ? [start, end] : [start, start + (end - start) / 2, end];
}

/** 移动矩形集并集包围盒（多选/整组按整体吸附；单矩形原样）。 */
function unionRect(rects: readonly SnapRect[]): Rect {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const rect of rects) {
    minX = Math.min(minX, rect.x);
    minY = Math.min(minY, rect.y);
    maxX = Math.max(maxX, rect.x + rect.width);
    maxY = Math.max(maxY, rect.y + rect.height);
  }
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}
