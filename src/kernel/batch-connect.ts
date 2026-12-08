/** 多选批量连线内核件（票 16，spec §4.13）：一个手势把选中集连向目标节点/端口。
 * 逐源在自身输出口里找首个兼容口（声明序），每条候选都走既有连接校验单源
 * linkDropAllowed——基础面（output→input）∧锁面（两端）∧词表矩阵∧宿主谓词全过
 * 才建边；不兼容/未知源/重复线跳过并在结果里计数。**不新增基数规则**：目标端口
 * 是否接受多条边由宿主 ConnectionRules 决定（谓词/矩阵两形），内核只逐条照刷。
 *
 * 目标口解析：显式 portId 直用；节点体目标=该节点首个输入口（一条手势一个目标
 * 端口，多源连同一口是批量的常态语义——「目标端口接受几条」正是宿主校验单的
 * 裁量面）。目标缺输入口/目标不存在=零条。
 *
 * 边 id 经注入分配器取（duplicate.ts 同款契约：分配器对传入累积图返回不冲突新
 * id；缺省=link.ts 机内 fle- 序号对图查重跳号）——门面注入全局查重闭包。
 *
 * 纯函数：零 DOM/Svelte，入参图不改；零条 no-op 返回原图引用（门面据此零快照）。
 * 快照粒度不归本层：门面一次创建恰 commit 一张（created>0 才落账）。 */
import type { CanvasEdge, CanvasGraphState, PortRef } from './types';
import type { PortHit } from './hittest';
import type { NodeRegistry } from './registry';
import type { NodeLocks } from './locks';
import type { ConnectionRules, LinkRuleWorld } from './link-rules';
import { linkDropAllowed } from './link-rules';
import { effectiveNodeDef } from './subgraph-ports';
import { addEdge, hasEdgeBetween } from './graph';
import { portRefOf } from './hittest';
import { edgeIdOf, nextEdgeSeq } from './link';

/** 批量连线的校验环境（票 16）：图已作第一参，此处带注册表/锁单/连接校验单
 * （link-rules 的旁边声明三件）+可选边 id 分配器。 */
export interface BatchConnectEnv {
  readonly registry: NodeRegistry;
  readonly locks?: NodeLocks;
  readonly rules?: ConnectionRules;
  /** 新边 id 分配器（对传入累积图查重——门面全局取号闭包；缺省机内 fle- 序号）。 */
  readonly edgeId?: (graph: CanvasGraphState) => string;
}

/** 批量连线目标（票 16）：拖到节点体=缺省首个输入口；拖到端口=显式 portId。
 * side=PortHit 直传（缺省 'input'；output 侧与源输出同侧，逐源校验自然全拒）。 */
export interface BatchConnectTarget {
  readonly nodeId: string;
  readonly portId?: string;
  readonly side?: PortHit['side'];
}

/** 批量连线结果（票 16）：created=成功建边数、skipped=未建边源数；零条时 graph
 * 与入参同引用（调用方据此零快照零通知）。 */
export interface BatchConnectResult {
  readonly graph: CanvasGraphState;
  readonly created: number;
  readonly skipped: number;
}

/** 批量连线（票 16，纯函数）：逐源建边、不兼容跳过、零条同引用 no-op。
 * sourceIds 保序（选择集序）——边 id 与跳过计数稳定可重放；重复 id 各算一次。 */
export function connectSelectionTo(
  graph: CanvasGraphState,
  sourceIds: readonly string[],
  target: BatchConnectTarget,
  env: BatchConnectEnv,
): BatchConnectResult {
  const targetRef = resolveTargetPort(graph, target, env);
  if (targetRef === undefined) return zeroResult(graph, sourceIds.length);
  const world = ruleWorldOf(graph, env);
  const targetHit: PortHit = { ...targetRef, side: target.side ?? 'input' };
  let next = graph;
  let created = 0;
  let skipped = 0;
  let seq = 0;
  for (const sourceId of sourceIds) {
    const from = firstAllowedOutput(graph, sourceId, targetHit, world);
    if (from === undefined || hasEdgeBetween(next, from, portRefOf(targetHit))) {
      skipped += 1;
      continue;
    }
    let id: string;
    if (env.edgeId === undefined) {
      seq = nextEdgeSeq(seq, next);
      id = edgeIdOf(seq);
    } else {
      id = env.edgeId(next);
    }
    const edge: CanvasEdge = { id, from, to: portRefOf(targetHit) };
    next = addEdge(next, edge);
    created += 1;
  }
  return created === 0 ? { graph, created: 0, skipped } : { graph: next, created, skipped };
}

/** 目标端口解析（票 16）：显式 portId 直用；节点体=首个输入口声明；目标节点
 * 缺位/无输入口=undefined（零条）。 */
function resolveTargetPort(
  graph: CanvasGraphState,
  target: BatchConnectTarget,
  env: BatchConnectEnv,
): PortRef | undefined {
  if (target.portId !== undefined) {
    return { nodeId: target.nodeId, portId: target.portId };
  }
  const node = graph.nodes.find((n) => n.id === target.nodeId);
  if (node === undefined) return undefined;
  const def = effectiveNodeDef(env.registry, graph.subgraphs ?? [], node);
  const port = def?.inputs[0];
  return port === undefined ? undefined : { nodeId: node.id, portId: port.portId };
}

/** 源侧兼容输出口（票 16）：声明序首个 linkDropAllowed 放行的输出口；源缺位/
 * 无词表项/全拒=undefined（该源计 skipped）。 */
function firstAllowedOutput(
  graph: CanvasGraphState,
  sourceId: string,
  target: PortHit,
  world: LinkRuleWorld,
): PortRef | undefined {
  const node = graph.nodes.find((n) => n.id === sourceId);
  if (node === undefined) return undefined;
  const def = effectiveNodeDef(world.registry, graph.subgraphs ?? [], node);
  for (const port of def?.outputs ?? []) {
    const origin: PortHit = { nodeId: node.id, portId: port.portId, side: 'output' };
    if (linkDropAllowed(world, origin, target)) return portRefOf(origin);
  }
  return undefined;
}

/** 校验世界（link-rules 消费形——图/注册表/记录集/锁单/校验单同源）。 */
function ruleWorldOf(graph: CanvasGraphState, env: BatchConnectEnv): LinkRuleWorld {
  return {
    graph,
    registry: env.registry,
    subgraphs: graph.subgraphs ?? [],
    locks: env.locks,
    rules: env.rules,
  };
}

/** 零条结果（同图引用——门面零快照依据）。 */
function zeroResult(graph: CanvasGraphState, skipped: number): BatchConnectResult {
  return { graph, created: 0, skipped };
}
