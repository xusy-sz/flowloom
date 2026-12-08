/** AI canvas 组合示例（票 20）·场景数据：一张图里拼齐富内容节点（文本/图片/视频
 * 占位）、默认三段形节点、分组（含折叠成员）、带 data 的边与无 data 边。素材全部
 * 走内联 SVG data URI，零网络请求；词表/图/焦点集都是载体页宿主数据，不进库源码。
 * 分组框按 nodesBounding+GROUP_PADDING 现算（与内核成组同一几何源）。 */
import { createNodeRegistry, nodesBounding, GROUP_PADDING } from 'flowloom/kernel';

/** SVG→data URI（零网络占位素材的唯一构造点）。 */
function svgDataUri(svg) {
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

/** 内联分镜占位图（票 20 验收页本地素材；内容区 object-fit:cover）。 */
export const IMAGE_SRC = svgDataUri(
  '<svg xmlns="http://www.w3.org/2000/svg" width="640" height="440" viewBox="0 0 640 440">' +
    '<defs><linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">' +
    '<stop offset="0" stop-color="#0f172a"/><stop offset="1" stop-color="#1e3a8a"/>' +
    '</linearGradient></defs><rect width="640" height="440" fill="url(#sky)"/>' +
    '<circle cx="500" cy="96" r="52" fill="#38bdf8" opacity="0.85"/>' +
    '<path d="M0 360 L150 190 L280 360 Z" fill="#334155"/>' +
    '<path d="M200 360 L370 140 L560 360 Z" fill="#475569"/>' +
    '<path d="M420 360 L530 240 L650 360 Z" fill="#1e293b"/>' +
    '<rect y="360" width="640" height="80" fill="#020617"/>' +
    '<text x="32" y="410" fill="#7dd3fc" font-family="monospace" font-size="20">' +
    'mecha fox · neon rain</text></svg>',
);

/** 内联视频占位帧（播放三角由内容组件 CSS 叠画，素材本身仍是静态 SVG）。 */
export const VIDEO_SRC = svgDataUri(
  '<svg xmlns="http://www.w3.org/2000/svg" width="640" height="400" viewBox="0 0 640 400">' +
    '<defs><linearGradient id="v" x1="0" y1="0" x2="1" y2="1">' +
    '<stop offset="0" stop-color="#172554"/><stop offset="1" stop-color="#4c1d95"/>' +
    '</linearGradient></defs><rect width="640" height="400" fill="url(#v)"/>' +
    '<circle cx="320" cy="200" r="76" fill="#0f172a" opacity="0.72"/>' +
    '<path d="M296 158 L376 200 L296 242 Z" fill="#e0f2fe"/>' +
    '<rect x="24" y="344" width="592" height="32" rx="16" fill="#020617" opacity="0.55"/>' +
    '<text x="44" y="366" fill="#bae6fd" font-family="monospace" font-size="16">' +
    'video placeholder · 00:06</text></svg>',
);

/** 低配内容档词表项（票 17）：`lowTier:'content'` 在低配档仍挂内容槽收 lod:'low'。 */
function lowTierDef() {
  return {
    typeId: 'thumb',
    label: '低配缩略',
    chrome: 'content',
    lowTier: 'content',
    color: '#0f766e',
    defaultSize: { width: 240, height: 150 },
    inputs: [{ portId: 'image', label: '图', typeId: 'image' }],
    outputs: [],
  };
}

/** 三型富内容词表（chrome:'content'=标题条以下交宿主内容组件）+ 低配内容档。 */
function contentDefs() {
  return [
    {
      typeId: 'prompt',
      label: '提示词',
      chrome: 'content',
      color: '#7c3aed',
      defaultSize: { width: 280, height: 180 },
      inputs: [],
      outputs: [{ portId: 'out', label: '文本', typeId: 'text' }],
    },
    {
      typeId: 'image',
      label: '图片分镜',
      chrome: 'content',
      color: '#0ea5e9',
      defaultSize: { width: 320, height: 220 },
      inputs: [{ portId: 'prompt', label: '提示', typeId: 'text' }],
      outputs: [{ portId: 'out', label: '图', typeId: 'image' }],
    },
    {
      typeId: 'video',
      label: '视频占位',
      chrome: 'content',
      color: '#db2777',
      defaultSize: { width: 340, height: 220 },
      inputs: [{ portId: 'image', label: '帧', typeId: 'image' }],
      outputs: [{ portId: 'out', label: '片', typeId: 'video' }],
    },
    lowTierDef(),
  ];
}

/** 三型默认三段形词表（路由带 widget，供折叠/状态/端口行演示）。 */
function defaultDefs() {
  return [
    {
      typeId: 'router',
      label: '合成路由',
      color: '#2563eb',
      defaultSize: { width: 240, height: 140 },
      inputs: [
        { portId: 'text', label: '文本', typeId: 'text' },
        { portId: 'image', label: '图', typeId: 'image' },
        { portId: 'video', label: '视频', typeId: 'video' },
      ],
      outputs: [
        { portId: 'out', label: '发布', typeId: 'publish' },
        { portId: 'review', label: '复核', typeId: 'review' },
      ],
      widgets: [{ name: 'temperature', kind: 'number', label: '温度' }],
    },
    {
      typeId: 'log',
      label: '发布记录',
      color: '#475569',
      defaultSize: { width: 200, height: 96 },
      inputs: [{ portId: 'in', label: '入', typeId: 'publish' }],
      outputs: [],
    },
    {
      typeId: 'review',
      label: '人工复核',
      color: '#ca8a04',
      defaultSize: { width: 200, height: 96 },
      inputs: [{ portId: 'in', label: '入', typeId: 'review' }],
      outputs: [],
    },
  ];
}

/** 词表：三型富内容 + 三型默认三段形（宿主数据；端口 typeId 只是演示标签）。 */
function registryDefs() {
  return [...contentDefs(), ...defaultDefs()];
}

/** 文本提示词节点（富内容三态之一）。 */
function promptNode() {
  return {
    id: 'prompt',
    typeId: 'prompt',
    x: 80,
    y: 260,
    data: {
      'fl:title': '提示词',
      kind: 'text',
      body: '一只在霓虹雨夜奔跑的机械狐狸，电影级分镜，冷暖对比。',
      model: 'LLM · 本地',
      tokens: 128,
    },
  };
}

/** 低配内容档节点（低配档仍出缩略图——与其它内容节点的占位块对照）。 */
function thumbNode() {
  return {
    id: 'thumb',
    typeId: 'thumb',
    x: 900,
    y: 640,
    data: {
      'fl:title': '低配缩略',
      kind: 'image',
      src: IMAGE_SRC,
      caption: 'lowTier:content · lod:low',
    },
  };
}

/** 三个富内容节点（坐标=图坐标左上角；content 档尺寸由词表 defaultSize 决定）。 */
function contentNodes() {
  return [
    promptNode(),
    {
      id: 'image',
      typeId: 'image',
      x: 460,
      y: 80,
      data: {
        'fl:title': '分镜 · 关键帧',
        kind: 'image',
        src: IMAGE_SRC,
        caption: '1024×768 · seed 42',
      },
    },
    {
      id: 'video',
      typeId: 'video',
      x: 460,
      y: 420,
      data: {
        'fl:title': '视频占位',
        kind: 'video',
        poster: VIDEO_SRC,
        duration: '00:06',
        caption: '24fps · 预览',
      },
    },
    thumbNode(),
  ];
}

/** 三个默认三段形节点（路由/发布/复核——组外骨架）。 */
function defaultNodes() {
  return [
    {
      id: 'router',
      typeId: 'router',
      x: 900,
      y: 240,
      data: { 'fl:title': '合成路由', temperature: 0.7 },
    },
    {
      id: 'log',
      typeId: 'log',
      x: 1220,
      y: 140,
      data: { 'fl:title': '发布记录' },
    },
    {
      id: 'review',
      typeId: 'review',
      x: 1220,
      y: 460,
      data: { 'fl:title': '人工复核' },
    },
  ];
}

/** 初始节点全集。 */
function initialNodes() {
  return [...contentNodes(), ...defaultNodes()];
}

/** 边助手：'node:port' 紧凑串 → PortRef。 */
function portRef(text) {
  const [nodeId, portId] = text.split(':');
  return { nodeId, portId };
}

/** 带 data 的边（边 data 进语义半边；宿主按 kind 分支画标签/徽章）。 */
function edgeOf(id, from, to, data) {
  const edge = { id, from: portRef(from), to: portRef(to) };
  if (data !== undefined) edge.data = data;
  return edge;
}

/** 边：4 条带 data、2 条无 data（无 data 边是缺省 1.34.0 的对照面）。 */
function initialEdges() {
  return [
    edgeOf('e-prompt-image', 'prompt:out', 'image:prompt'),
    edgeOf('e-image-router', 'image:out', 'router:image', {
      kind: 'ai',
      label: '分镜',
      badge: 'AI',
    }),
    edgeOf('e-video-router', 'video:out', 'router:video', {
      kind: 'ai',
      label: '视频',
      badge: 'AI',
    }),
    edgeOf('e-prompt-router', 'prompt:out', 'router:text', {
      kind: 'text',
      label: '提示词',
    }),
    edgeOf('e-router-log', 'router:out', 'log:in', {
      kind: 'flow',
      label: '发布',
      badge: '✓',
    }),
    edgeOf('e-router-review', 'router:review', 'review:in'),
  ];
}

/** 分组框（图坐标）=成员包围盒+GROUP_PADDING——与内核成组同一几何源。 */
function groupOf(registry, nodes, id, memberIds) {
  const members = nodes.filter((node) => memberIds.includes(node.id));
  const box = nodesBounding({ registry, subgraphs: [] }, members);
  return {
    id,
    memberIds,
    x: box.x - GROUP_PADDING,
    y: box.y - GROUP_PADDING,
    width: box.width + 2 * GROUP_PADDING,
    height: box.height + 2 * GROUP_PADDING,
  };
}

/** 图：图片/视频归「生成结果」组（可折叠），提示词/路由/发布留在组外。 */
function buildGraph(registry) {
  const nodes = initialNodes();
  return {
    nodes,
    edges: initialEdges(),
    groups: [groupOf(registry, nodes, 'g-gen', ['image', 'video'])],
    subgraphs: [],
  };
}

/** 焦点/调暗谱系（宿主算好名单，库只透传）：高亮生成链、点名调暗复核。 */
export const FOCUS_SET = {
  nodes: ['prompt', 'image', 'video', 'router'],
  edges: ['e-prompt-image', 'e-image-router', 'e-video-router', 'e-prompt-router'],
  dim: { nodes: ['review'], edges: ['e-router-log'] },
};

/** 建场景（registry+初始图；demo 与内容组件共用同一份图片数据）。 */
export function createScene() {
  const registry = createNodeRegistry(registryDefs());
  return { registry, graph: buildGraph(registry) };
}
