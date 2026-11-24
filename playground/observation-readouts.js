/** 观察窗验收页（票 17）·页内读数（宿主取证面）：图总数/挂载数、档位计数、
 * 内容组件实例、快照栈深、最近动画结果、抬升 id、只读状态、视口与上次断言。
 * 全部从公共 DOM 属性/controller 查询面/宿主壳读取——不新增库面。 */
import { contentLifecycle } from './observation-content-lifecycle.js';
import { contentCount, mountedNodes, tierCounts } from './observation-gestures.js';

function resultLabel(entry) {
  if (entry === undefined) return '—';
  const flags = [];
  if (entry.instant === true) flags.push('instant');
  if (entry.reason !== undefined) flags.push(entry.reason);
  if (entry.cameraInterrupted === true) flags.push('cameraInterrupted');
  const suffix = flags.length > 0 ? ` · ${flags.join(' ')}` : '';
  return `${entry.completed === false ? 'ended' : 'completed'}${suffix}`;
}

function formatGraph(deps, root) {
  const graph = deps.controller.getState();
  const edges = root.querySelector('.fl-edges')?.getAttribute('data-fl-mounted-edge-count') ?? '—';
  return `图：节点 ${mountedNodes(root)} / ${graph.nodes.length} · 边 ${edges} / ${graph.edges.length}`;
}

function formatTiers(root, state) {
  const tiers = tierCounts(root);
  return (
    `档位：全 ${tiers.full} · 中 ${tiers.mid} · 低 ${tiers.low}（边基准 ${tiers.edges}）` +
    ` · lod ${state.lod ? `开 · selectionFull:false` : '关'} · cull ${state.cull ? '开' : '关'}`
  );
}

function formatContent(root) {
  const base = contentCount(root, '.fl-world [data-obs-content]');
  const card = contentCount(root, '[data-fl-lift-content] [data-obs-content]');
  const life = contentLifecycle();
  return `内容组件：基座 ${base} · 卡片 ${card} · 生命周期 挂 ${life.mounted} / 卸 ${life.unmounted}`;
}

function formatRuntime(deps, root) {
  const { controller, probe, stream, navigator, state } = deps;
  const depth = probe.available ? `${probe.commits()}` : '—（无实现面）';
  const readOnly = controller.isReadOnly();
  const attr = root.getAttribute('data-fl-read-only') ?? '缺';
  const lifted = controller.getLiftedId() ?? '—';
  const viewport = controller.getViewport();
  return (
    `快照栈深（commit 计数）：${depth} · canUndo ${controller.canUndo()}\n` +
    `入场：${stream.lastEntry()?.label ?? '—'} ${resultLabel(stream.lastEntry())}\n` +
    `镜头飞行：流 ${stream.lastFly()?.label ?? '—'} ${resultLabel(stream.lastFly())}` +
    ` / 导航 ${resultLabel(navigator.lastFlight())}\n` +
    `抬升：${lifted} · 只读：${readOnly}（data-fl-read-only=${attr}）` +
    ` · 视口 scale ${viewport.scale.toFixed(2)}\n` +
    `历史：${stream.history()} · 视角根：${state.viewRoot ?? '直播全貌'}`
  );
}

function formatAssertions(log) {
  const summary = log.summary();
  const last = log.last();
  const failed = summary.failed > 0 ? ` · ${summary.failed} 失败` : '';
  const head = `断言：${summary.passed}/${summary.total} 通过${failed}`;
  const tail =
    last === undefined ? '（尚无）' : `${last.pass ? '✓' : '✗'} ${last.step} · ${last.name}`;
  return `${head} · 上次：${tail}`;
}

function assertionLine(entry) {
  const detail = entry.detail ? ` · ${entry.detail}` : '';
  return `${entry.pass ? '✓' : '✗'} ${entry.step} · ${entry.name}${detail}`;
}

function assertionLines(log) {
  return log.items.slice(-7).map(assertionLine).join('\n');
}

export function createReadouts(deps) {
  const readout = document.getElementById('fl-readout');
  const assertions = document.getElementById('fl-assertions');
  const summary = document.getElementById('fl-assert-summary');

  function render() {
    const root = deps.canvas();
    if (root === null) return;
    const lines = [
      formatGraph(deps, root),
      formatTiers(root, deps.state),
      formatContent(root),
      formatRuntime(deps, root),
      formatAssertions(deps.log),
    ];
    if (readout !== null) readout.textContent = lines.join('\n');
    if (assertions !== null) assertions.textContent = assertionLines(deps.log);
    if (summary !== null) summary.textContent = formatAssertions(deps.log);
  }

  return { render };
}
