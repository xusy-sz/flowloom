/** 观察窗验收页（票 17）·增量布局不变量账本（宿主取证面，非库面）：每批流事件
 * 后记三条——既有节点坐标零变化（除本次点名 `stackNodes` 的列成员）、既有边的
 * reroute 零清空、`applyExternal` 路径快照零增长；列重码那次命令快照恰 +1。
 * 结果既进页内读数，也挂 `window.flObservation.assertions` 供浏览器脚本断言。 */

/** 断言日志（数组引用即窗口句柄；只追加）。 */
export function createAssertionLog() {
  const items = [];
  function record(step, name, pass, detail = '') {
    const entry = { step, name, pass: pass === true, detail, at: Date.now() };
    items.push(entry);
    return entry;
  }
  function last() {
    return items[items.length - 1];
  }
  function summary() {
    const passed = items.filter((entry) => entry.pass).length;
    return { total: items.length, passed, failed: items.length - passed };
  }
  return { items, record, last, summary };
}

function snapshotOf(controller, probe) {
  const graph = controller.getState();
  const coords = new Map(graph.nodes.map((node) => [node.id, `${node.x},${node.y}`]));
  const reroutes = new Map(
    graph.edges.map((edge) => [edge.id, JSON.stringify(edge.reroutes ?? [])]),
  );
  return { coords, reroutes, commits: probe.commits() };
}

function changedCoordinates(before, controller, allowed) {
  const allowedSet = new Set(allowed ?? []);
  const changed = [];
  for (const node of controller.getState().nodes) {
    const old = before.coords.get(node.id);
    if (old === undefined || allowedSet.has(node.id)) continue;
    if (old !== `${node.x},${node.y}`) changed.push(`${node.id}→${node.x},${node.y}`);
  }
  return changed;
}

function lostReroutes(before, controller) {
  const lost = [];
  for (const edge of controller.getState().edges) {
    const old = before.reroutes.get(edge.id);
    if (old === undefined) continue;
    if (old !== JSON.stringify(edge.reroutes ?? [])) lost.push(edge.id);
  }
  return lost;
}

function recordCoordinates(ctx, step, before, allowed) {
  const changed = changedCoordinates(before, ctx.controller, allowed);
  ctx.log.record(step, '既有节点坐标零变化', changed.length === 0, changed.join(' '));
}

function recordReroutes(ctx, step, before) {
  const lost = lostReroutes(before, ctx.controller);
  ctx.log.record(step, 'reroute 零清空', lost.length === 0, lost.join(' '));
}

function recordCommits(ctx, step, actual, expected) {
  const name = `快照${expected === 0 ? '零增长' : ` +${expected}`}`;
  ctx.log.record(step, name, actual === expected, `Δ${actual}`);
}

/** 账本（三记一快照）：`snapshot` 记批次前态；`checkExternal`=零快照三连；
 * `checkStack`=命令快照 +1 且只允许点名成员挪位。 */
export function createInvariantLedger(controller, probe, log) {
  const ctx = { controller, log };
  const snapshot = () => snapshotOf(controller, probe);
  const record = (step, name, pass, detail) => log.record(step, name, pass, detail);
  const checkExternal = (step, before) => {
    recordCoordinates(ctx, step, before, []);
    recordReroutes(ctx, step, before);
    recordCommits(ctx, step, probe.commits() - before.commits, 0);
  };
  const checkStack = (step, before, allowed, depthBefore) => {
    recordCoordinates(ctx, step, before, allowed);
    recordReroutes(ctx, step, before);
    recordCommits(ctx, step, probe.commits() - depthBefore, 1);
  };
  return { snapshot, checkExternal, checkStack, record };
}
