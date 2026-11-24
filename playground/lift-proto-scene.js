/** PROTOTYPE · 假观察窗场景（wayfinder 21）——低配块 + 假截图，不进 dist / 单测。
 * 块只有类别色与编号（低配档不挂内容）；卡片里才显示全量「画面」。 */

const COLORS = { frame: '#60a5fa', crop: '#2dd4bf', grid: '#fbbf24', wide: '#c084fc' };
const LABELS = { frame: '帧', crop: '裁片', grid: '网格', wide: '宽幅' };
const ASPECT = { frame: 16 / 9, crop: 3 / 4, grid: 1, wide: 21 / 9 };
const WIDTH = { frame: 38, crop: 30, grid: 32, wide: 42 };
const TYPES = [
  'frame',
  'crop',
  'frame',
  'grid',
  'frame',
  'wide',
  'crop',
  'frame',
  'grid',
  'frame',
  'wide',
  'crop',
  'frame',
  'crop',
  'grid',
  'frame',
];
const CAPTIONS = [
  '悬停菜单',
  '侧栏折叠',
  '直播列表',
  '选择器',
  '时间轴',
  '结果卡',
  '空回合',
  '搜索框',
  '网格视图',
  '取景框',
  '标注条',
  '展开状态',
  '回放头',
  '裁剪框',
  '缩略图',
  '最新帧',
];

function makeNode(index) {
  const type = TYPES[index];
  const col = index % 4;
  const row = Math.floor(index / 4);
  const width = WIDTH[type];
  return {
    id: `n${index + 1}`,
    num: String(801 + index),
    type,
    typeLabel: LABELS[type],
    title: `${LABELS[type]} ${801 + index} · ${CAPTIONS[index]}`,
    color: COLORS[type],
    aspect: ASPECT[type],
    x: 70 + col * 215 + (row % 2) * 16,
    y: 80 + row * 118 + (col % 2) * 10,
    w: width,
    h: Math.round(width / ASPECT[type]),
  };
}

/** 场景节点（16 个；尺寸就是低配块在屏幕上的大小）。 */
export const NODES = TYPES.map((_, index) => makeNode(index));

function edgePath(a, b) {
  const x1 = a.x + a.w;
  const y1 = a.y + a.h / 2;
  const x2 = b.x;
  const y2 = b.y + b.h / 2;
  const dx = Math.max(24, (x2 - x1) / 2);
  return `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`;
}

function buildEdges() {
  const links = [];
  for (let index = 0; index < NODES.length; index += 1) {
    const col = index % 4;
    const row = Math.floor(index / 4);
    if (col === 3) continue;
    links.push([NODES[index], NODES[index + 1]]);
    if (row < 3 && index % 5 === 0) links.push([NODES[index], NODES[index + 5]]);
  }
  return links;
}

/** 建块与边；返回 id → 块元素（lift 动画量屏幕矩形用）。 */
export function buildScene(nodesEl, edgesEl) {
  const byId = new Map();
  for (const node of NODES) {
    const el = document.createElement('button');
    el.type = 'button';
    el.className = `node node-${node.type}`;
    el.dataset.id = node.id;
    el.title = node.title;
    el.style.left = `${node.x}px`;
    el.style.top = `${node.y}px`;
    el.style.width = `${node.w}px`;
    el.style.height = `${node.h}px`;
    el.style.setProperty('--cat', node.color);
    el.innerHTML = `<span class="node-num">${node.num}</span>`;
    nodesEl.append(el);
    byId.set(node.id, el);
    node.el = el;
  }
  edgesEl.innerHTML = buildEdges()
    .map(([a, b]) => `<path d="${edgePath(a, b)}" />`)
    .join('');
  return byId;
}

/** 卡片里的假「全量画面」：480×270 设计稿，卡片按内容区裁切缩放。 */
export function shotMarkup() {
  return `
    <div class="shot" aria-hidden="true">
      <div class="shot-bar">
        <span class="shot-dot"></span><span class="shot-dot"></span><span class="shot-dot"></span>
        <span class="shot-search">搜索设置…</span><span class="shot-avatar"></span>
      </div>
      <div class="shot-body">
        <div class="shot-side">
          <span class="shot-nav">概览</span>
          <span class="shot-nav">会话</span>
          <span class="shot-nav active">设置</span>
          <span class="shot-nav">导出</span>
          <span class="shot-nav">关于</span>
        </div>
        <div class="shot-main">
          <div class="shot-title">偏好设置</div>
          <div class="shot-row"><span>跟随直播</span><i class="shot-switch on"></i></div>
          <div class="shot-row active"><span>深色模式</span><i class="shot-switch on"></i></div>
          <div class="shot-row"><span>自动聚焦</span><i class="shot-switch"></i></div>
          <div class="shot-row"><span>显示时间戳</span><i class="shot-switch on"></i></div>
        </div>
      </div>
      <svg class="shot-cursor" viewBox="0 0 20 20" aria-hidden="true">
        <path
          d="M4 2 L4 15 L8 11 L11 17 L13 16 L10 10 L15 10 Z"
          fill="#fff"
          stroke="#0f172a"
          stroke-width="1.2"
        />
      </svg>
    </div>`;
}
