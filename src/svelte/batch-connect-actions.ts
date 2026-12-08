/** 多选批量连线命令面（票 16，spec §4.13）：门面 connectSelectionTo 的实现体。
 * 选区即源集（选择集序喂内核，边 id/跳过计数稳定），目标=节点体或指定端口；
 * 内核 connectSelectionTo 逐条走既有连接校验（锁单/矩阵/谓词同源），created>0
 * 才经宿主 mutate 收口——**恰一张快照**、一次通知；created===0 同引用 no-op 零
 * 快照零通知（空快照噪声封死）。只读姿态在门口拦截（返回零结果零快照）：这是
 * 用户命令路；纯内核 connectSelectionTo 是程序化面，恒不受只读管辖。
 * 边 id 走门面全局查重取号（ids.ts——跨容器唯一，批内累积图续查重）。
 * 本模块不进 barrel：渲染层连接柄经 controller 公共方法调用。 */
import type {
  BatchConnectResult,
  BatchConnectTarget,
  CanvasGraphState,
  ConnectionRules,
  NodeLocks,
  NodeRegistry,
} from '../kernel/index';
import { connectSelectionTo } from '../kernel/index';

/** 命令宿主（Controller 装配面最小缝——图/选区/校验单/收口）。 */
export interface BatchConnectHost {
  readonly registry: NodeRegistry;
  /** 当前容器视图（批量连线的图域）。 */
  view(): CanvasGraphState;
  /** 当前节点选区（源集——选择集序保序）。 */
  selected(): ReadonlySet<string>;
  /** 结构面锁单（既有连接校验同源）。 */
  locks(): NodeLocks | undefined;
  /** 连接校验单（既有连接校验同源——目标口基数由宿主裁量）。 */
  rules(): ConnectionRules | undefined;
  /** 只读姿态（命令路拦截；程序化内核面不归本判定）。 */
  readOnly(): boolean;
  /** 新边 id（全局查重取号；graph=批内累积图）。 */
  allocEdge(graph: CanvasGraphState): string;
  /** 命令式变更收口（恰一张快照+通知）。 */
  mutate(next: CanvasGraphState): void;
}

/** 批量连线命令：只读=零结果；零条=同引用 no-op；成功=一次 mutate 一张快照。 */
export function runBatchConnect(
  host: BatchConnectHost,
  target: BatchConnectTarget,
): BatchConnectResult {
  const graph = host.view();
  if (host.readOnly()) return { graph, created: 0, skipped: 0 };
  const result = connectSelectionTo(graph, [...host.selected()], target, {
    registry: host.registry,
    locks: host.locks(),
    rules: host.rules(),
    edgeId: (next) => host.allocEdge(next),
  });
  if (result.created === 0) return result; // 同引用 no-op：零快照零通知
  host.mutate(result.graph); // 恰一张快照
  return { ...result, graph: host.view() }; // 回调/返回读面=已落账容器视图
}
