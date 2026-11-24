/** 无障碍声明面载体页（票 50 落地；票 02 加 Tab 遍历开关；票 04 加指针档开关）：
 * 键盘全链（Tab 遍历/nudge/Enter 改名/± 缩放/空格+方向平移）+aria 跟随
 * （activedescendant 读数）+输入域 Tab 不被吞对照（节点 text widget）+labels props
 * 覆写例（英文词表）+`input.keyboard.tabTraversal` 开关（关闭后原生 tab 序穿过画布，
 * 页脚探针=画布外下一站）+`input.pointer.emptyDrag` 开关（pan/box 两档，读数面显示
 * 当前档）。读数面=选中/锚点指向/坐标/undo 栈/视口/两开关态——操作的每一步都有数可对。 */
import { mount, unmount } from 'svelte';
import 'flowloom/tokens.css';
import { createNodeRegistry } from 'flowloom/kernel';
import { CanvasView, createCanvasController } from 'flowloom/svelte';
import { applyStoredTheme, mountThemeToggle } from './theme.js';

applyStoredTheme(); // 票 24 枢纽联动：boot 应用已存主题选择
mountThemeToggle(document.getElementById('fl-theme'));

const registry = createNodeRegistry([
  {
    typeId: 'step',
    label: '步骤',
    inputs: [{ portId: 'in', label: '入' }],
    outputs: [{ portId: 'out', label: '出' }],
    widgets: [{ name: 'note', kind: 'text', label: '备注' }],
  },
]);

/** 演示图：三步骤链（fl:title 自定义名；note widget=输入域 Tab 对照的控件域）。 */
function demoGraph() {
  const rows = [
    ['k1', '点画布聚焦', 60, 80],
    ['k2', 'Tab 到我', 340, 80],
    ['k3', 'Enter 改名', 620, 80],
  ];
  const nodes = rows.map(([id, title, x, y]) => ({
    id,
    typeId: 'step',
    x,
    y,
    data: { 'fl:title': title },
  }));
  const edge = (id, from, to) => ({
    id,
    from: { nodeId: from, portId: 'out' },
    to: { nodeId: to, portId: 'in' },
  });
  return {
    nodes,
    edges: [edge('e1', 'k1', 'k2'), edge('e2', 'k2', 'k3')],
    groups: [],
    subgraphs: [],
  };
}

const app = document.getElementById('app');
let controller, view, offNotify;
/** Tab 遍历开关（票 02）：写 `input.keyboard.tabTraversal`；切换=重挂载（演示页
 * 允许的最小装配，状态重置换读面一致）。 */
let tabTraversal = true;
/** 指针档开关（票 04）：写 `input.pointer.emptyDrag`；切换同样重挂载。 */
let emptyDrag = 'pan';

// labels 覆写例（英文词表）：画布根/折叠钮两态的库产 aria-label 全覆写
const demoLabels = {
  canvas: 'Node canvas',
  collapseNode: 'Collapse node',
  expandNode: 'Expand node',
};

function assemble() {
  controller = createCanvasController({ registry, initialGraph: demoGraph() });
  view = mount(CanvasView, {
    target: app,
    props: {
      controller,
      labels: demoLabels,
      input: { keyboard: { tabTraversal }, pointer: { emptyDrag } },
    },
  });
  offNotify = controller.subscribe(refreshStats);
}

function disassemble() {
  offNotify();
  unmount(view);
}

/* ============ 读数面（键盘每步有数可对） ============ */
/** 开关文案（票 02/04 抽件守复杂度；refreshStats 模板只拼串）。 */
function tabTraversalLabel() {
  return tabTraversal ? '开' : '关';
}

function pointerLabel() {
  return emptyDrag === 'pan' ? 'plain 拖=平移 / Ctrl+拖=框选' : 'plain 拖=框选（1.33.0）';
}

function refreshStats() {
  const canvas = app.querySelector('.fl-canvas');
  const picked = controller.getSelectedNodes();
  const anchor = picked[picked.length - 1]; // 图序末位=锚点（activedescendant 同锚）
  const pointed = canvas?.getAttribute('aria-activedescendant') ?? '';
  const pointedLabel = pointed
    ? (document.getElementById(pointed)?.getAttribute('aria-label') ?? '?')
    : '';
  const v = controller.getViewport();
  document.getElementById('fl-demo-stats').textContent =
    `选中：${picked.map((n) => n.id).join(', ') || '空'}（图序）\n` +
    `activedescendant：${pointed || '（空选区不落）'}${pointed ? ` → 「${pointedLabel}」` : ''}\n` +
    `锚点坐标：${anchor ? `${anchor.id} @ (${anchor.x}, ${anchor.y})` : '—'}\n` +
    `canUndo=${controller.canUndo()} / canRedo=${controller.canRedo()}（nudge/改名每按一快照）\n` +
    `Tab 遍历：${tabTraversalLabel()}（input.keyboard.tabTraversal）\n` +
    `指针：${pointerLabel()}（input.pointer.emptyDrag）\n` +
    `视口：scale ${v.scale.toFixed(2)} · offset (${v.offsetX.toFixed(0)}, ${v.offsetY.toFixed(0)})` +
    '（不入 undo）';
}

/* ============ 演示条接线 ============ */
const tabToggle = document.getElementById('fl-tab-toggle');

function renderTabToggle() {
  tabToggle.textContent = `Tab 遍历：${tabTraversal ? '开' : '关'}`;
  tabToggle.setAttribute('aria-pressed', String(tabTraversal));
}

/** 切开关/复位的公共收场（票 04 抽件）：重挂载走声明式 prop 全链（卸载恢复→新值
 * 写入），随后重取读数与适配。 */
function remount() {
  disassemble();
  assemble();
  refreshStats();
  bootFit(3);
}

/** 切 Tab 遍历开关（票 02）。 */
function setTabTraversal(enabled) {
  if (enabled === tabTraversal) return;
  tabTraversal = enabled;
  renderTabToggle();
  remount();
}

tabToggle.addEventListener('click', () => setTabTraversal(!tabTraversal));
renderTabToggle();

const pointerToggle = document.getElementById('fl-pointer-toggle');

function renderPointerToggle() {
  const label = emptyDrag === 'pan' ? '指针：plain 拖=平移' : '指针：plain 拖=框选';
  pointerToggle.textContent = label;
  pointerToggle.setAttribute('aria-pressed', String(emptyDrag === 'pan'));
}

/** 切指针档（票 04）：pan↔box 重挂载，读数面同步。 */
function setEmptyDrag(mode) {
  if (mode === emptyDrag) return;
  emptyDrag = mode;
  renderPointerToggle();
  remount();
}

pointerToggle.addEventListener('click', () => setEmptyDrag(emptyDrag === 'pan' ? 'box' : 'pan'));
renderPointerToggle();

document.getElementById('fl-reset').addEventListener('click', remount);

// 宿主入口样例（票 03）：库不做库内入口，宿主把焦点送进画布根即可；Esc/Shift+Esc 出口
document.getElementById('fl-enter').addEventListener('click', () => {
  app.querySelector('.fl-canvas')?.focus();
});

// boot 适配：IAB 后台标签首帧前 rect 可为 0×0（layout 未起）——fitView 失败即重试
function bootFit(fallback) {
  if (!view.fitView(60) && fallback > 0) setTimeout(() => bootFit(fallback - 1), 120);
}

// 真浏览器验收驱动面（demo 私有）：读数文本+活 controller+两开关（复位换代后取新代）
window.flDemo = {
  get controller() {
    return controller;
  },
  get tabTraversal() {
    return tabTraversal;
  },
  get emptyDrag() {
    return emptyDrag;
  },
  setTabTraversal,
  setEmptyDrag,
  stats: () => document.getElementById('fl-demo-stats')?.textContent ?? '',
};
assemble();
bootFit(3);
refreshStats();
