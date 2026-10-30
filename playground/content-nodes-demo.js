/** 富内容节点载体页（票 04 §7）：content 档节点混图演示——图片预览节点（固定
 * 尺寸 defaultSize、标题条+图）与网格视图节点（尺寸经 applyExternal 切换）。
 * 注册位 CanvasView.nodeComponents（typeId→组件）贯入；组件只拿内容区 props
 * （id/typeId/data/selected/宽高），读写权限归宿主。读数面钉三件事：尺寸权威
 * （nodeSize 精确档）、内容区=高-24、外部写尺寸恒零快照（undo 栈不涨）。 */
import { mount } from 'svelte';
import 'flowloom/tokens.css';
import { createNodeRegistry, nodeContentSize, nodeSize } from 'flowloom/kernel';
import { CanvasView, createCanvasController } from 'flowloom/svelte';
import ContentGrid from './content-grid.svelte';
import ContentImage from './content-image.svelte';
import { applyStoredTheme, mountThemeToggle } from './theme.js';

applyStoredTheme(); // 票 24 枢纽联动：boot 应用已存主题选择（tokens.css 属性段随动）
mountThemeToggle(document.getElementById('fl-theme'));

/** 内联山景占位图（data URI 零网络依赖；内容区 object-fit:cover 裁切）。 */
const IMAGE_SRC = `data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" width="640" height="440" viewBox="0 0 640 440">' +
    '<defs><linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">' +
    '<stop offset="0" stop-color="#93c5fd"/><stop offset="1" stop-color="#e0f2fe"/>' +
    '</linearGradient></defs><rect width="640" height="440" fill="url(#sky)"/>' +
    '<circle cx="500" cy="90" r="46" fill="#fde68a"/>' +
    '<path d="M0 380 L170 190 L300 380 Z" fill="#475569"/>' +
    '<path d="M220 380 L400 150 L580 380 Z" fill="#64748b"/>' +
    '<path d="M420 380 L540 250 L660 380 Z" fill="#334155"/>' +
    '<rect y="380" width="640" height="60" fill="#1e293b"/></svg>',
)}`;

const registry = createNodeRegistry([
  {
    typeId: 'image',
    label: '图片预览',
    chrome: 'content',
    defaultSize: { width: 320, height: 220 },
    inputs: [{ portId: 'in', label: '入' }],
    outputs: [{ portId: 'out', label: '出' }],
  },
  {
    typeId: 'grid',
    label: '网格视图',
    chrome: 'content',
    defaultSize: { width: 260, height: 180 },
    inputs: [{ portId: 'in', label: '入' }],
    outputs: [{ portId: 'out', label: '出' }],
  },
]);

/** 演示图：图片节点走 defaultSize 固定尺寸；网格节点起手同词表缺省，尺寸后经
 * applyExternal 写（同图两档混用由词表型各自决定——内容档无第二套图模型）。 */
function demoGraph() {
  return {
    nodes: [
      { id: 'img', typeId: 'image', x: 80, y: 120, data: { src: IMAGE_SRC, alt: '山景' } },
      { id: 'grid', typeId: 'grid', x: 500, y: 120, data: { accent: '#2563eb' } },
    ],
    edges: [
      {
        id: 'e1',
        from: { nodeId: 'img', portId: 'out' },
        to: { nodeId: 'grid', portId: 'in' },
      },
    ],
    groups: [],
    subgraphs: [],
  };
}

const controller = createCanvasController({ registry, initialGraph: demoGraph() });

/** 注册位：typeId→内容组件（组件引用只住渲染层；不进图数据/序列化/kernel）。 */
const nodeComponents = { image: ContentImage, grid: ContentGrid };

const view = mount(CanvasView, {
  target: document.getElementById('app'),
  props: { controller, nodeComponents },
});
setTimeout(() => view.fitView(80), 50); // rAF 后台标签停摆——定时器兜底（票 24 惯例）

/** 网格视图尺寸档：applyExternal 写 CanvasNode.width/height（content 档专属门）。 */
const GRID_SIZES = [
  { width: 340, height: 240 },
  { width: 420, height: 150 },
  { width: 260, height: 180 },
];
let sizeIndex = 0;
document.getElementById('fl-resize').addEventListener('click', () => {
  const size = GRID_SIZES[sizeIndex % GRID_SIZES.length];
  sizeIndex += 1;
  controller.applyExternal({ nodes: { upsert: [{ id: 'grid', ...size }] } });
  refreshStats(); // applyExternal 恒零快照——undo 栈读数不涨（票 04 §6）
});

document.getElementById('fl-fit').addEventListener('click', () => view.fitView(80));
document.getElementById('fl-undo').addEventListener('click', () => controller.undo());
document.getElementById('fl-redo').addEventListener('click', () => controller.redo());

/** 读数面：nodeSize 精确档 + 内容区=高-24 + 外部写尺寸零快照取证。 */
function refreshStats() {
  const graph = controller.getState();
  const source = { registry, subgraphs: graph.subgraphs };
  const line = (id) => {
    const node = graph.nodes.find((n) => n.id === id);
    if (node === undefined) return `${id}: —`;
    const size = nodeSize(source, node);
    const content = nodeContentSize(source, node);
    return `${id} ${size.width}×${size.height}（内容区 ${content.width}×${content.height}）`;
  };
  document.getElementById('fl-demo-stats').textContent =
    `${line('img')}\n${line('grid')}\n` +
    `undo 栈：${controller.canUndo() ? '非空' : '空'}（applyExternal 不占历史格）`;
}

controller.subscribe(refreshStats);
refreshStats();
