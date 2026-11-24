/** 观察窗验收页（票 17）·假 manifest 场景：视频输入 → 抽帧 → 帧图片列 → 每帧
 * 向右长网格视图 → 更新结果节点。真源在宿主侧（本文件即 sidecar），画布只是它的
 * 渲染；`applyExternal` 的变更单由这里铸造，父表供谱系聚焦/面包屑推导。载体资产
 * 非库面——词表/数据/边全是演示语义。 */
import { createNodeRegistry } from 'flowloom/kernel';
import { extractArt, frameArt, gridArt } from './observation-art.js';

/** 帧列左缘（列边界由宿主钉死——首帧用 `x` 覆写，后续帧沿 `below` 继承左缘）。 */
export const COLUMN_X = 900;
/** 更新结果节点 id（每批流事件只改它的 data，不动几何）。 */
export const UPDATE_ID = 'update';

const NODE_TYPES = [
  {
    typeId: 'video',
    label: '视频输入',
    color: '#0f766e',
    inputs: [],
    outputs: [{ portId: 'out', label: '帧流', typeId: 'frame' }],
  },
  {
    typeId: 'extract',
    label: '抽帧',
    color: '#7c3aed',
    inputs: [{ portId: 'in', label: '帧流', typeId: 'frame' }],
    outputs: [{ portId: 'out', label: '帧', typeId: 'frame' }],
  },
  {
    typeId: 'frame',
    label: '帧画面',
    chrome: 'content',
    defaultSize: { width: 300, height: 180 },
    color: '#0891b2',
    inputs: [{ portId: 'in', label: '帧', typeId: 'frame' }],
    outputs: [{ portId: 'out', label: '帧', typeId: 'frame' }],
  },
  {
    typeId: 'grid',
    label: '网格视图',
    chrome: 'content',
    defaultSize: { width: 240, height: 180 },
    color: '#db2777',
    inputs: [{ portId: 'in', label: '帧', typeId: 'frame' }],
    outputs: [{ portId: 'out', label: '结果', typeId: 'result' }],
  },
  {
    typeId: 'update',
    label: '更新结果',
    color: '#15803d',
    inputs: [{ portId: 'in', label: '结果', typeId: 'result' }],
    outputs: [],
  },
];

export function createObservationRegistry() {
  return createNodeRegistry(NODE_TYPES);
}

function pad(index) {
  return String(index).padStart(2, '0');
}

function frameData(index, inserted) {
  return {
    'fl:title': inserted ? `帧 ${pad(index)} · 插入` : `帧 ${pad(index)}`,
    thumb: frameArt(index),
    frameIndex: index,
    inserted: inserted === true,
  };
}

function gridData(index, inserted) {
  return {
    'fl:title': inserted ? `网格 ${pad(index)} · 插入` : `网格 ${pad(index)}`,
    thumb: gridArt(index),
    frameIndex: index,
    accent: `hsl(${100 + index * 37} 62% 56%)`,
    inserted: inserted === true,
  };
}

function updateData(index) {
  return {
    'fl:title': '更新结果',
    thumb: gridArt(index),
    summary: `第 ${pad(index)} 帧 · 网格已更新`,
    frameIndex: index,
  };
}

function refOf([nodeId, portId]) {
  return { nodeId, portId };
}

function edge(id, from, to) {
  return { id, from: refOf(from), to: refOf(to) };
}

/** 场景骨架（初图 + 历史变更单 + 流事件铸造）：一个有状态的假 manifest 流。 */
class ObservationScene {
  constructor() {
    this.frames = [];
    this.nodes = new Map();
    this.edges = new Map();
    this.parentOf = new Map();
    this.seq = 0;
    this.inserted = 0;
    const video = {
      id: 'video',
      typeId: 'video',
      x: 0,
      y: 0,
      data: { 'fl:title': '视频输入', fps: 25 },
    };
    const extract = {
      id: 'extract',
      typeId: 'extract',
      x: 380,
      y: 40,
      data: { 'fl:title': '抽帧', thumb: extractArt() },
    };
    const seedEdge = {
      ...edge('e-video-extract', ['video', 'out'], ['extract', 'in']),
      // 宿主既有中继点：每次流事件后断言它零清空（布局原语不清 reroute）。
      reroutes: [{ x: 300, y: 130 }],
    };
    this.initialGraph = { nodes: [video, extract], edges: [seedEdge], groups: [], subgraphs: [] };
    this.nodes.set('video', video);
    this.nodes.set('extract', extract);
    this.parentOf.set('extract', 'video');
    this.edges.set(seedEdge.id, seedEdge);
  }

  registerFrame(entry, at) {
    const target = at === undefined ? this.frames.length : at;
    this.frames.splice(target, 0, entry);
    this.nodes.set(entry.id, { typeId: 'frame', data: frameData(entry.index, entry.inserted) });
    this.nodes.set(entry.gridId, {
      typeId: 'grid',
      data: gridData(entry.index, entry.inserted),
    });
    this.parentOf.set(entry.id, 'extract');
    this.parentOf.set(entry.gridId, entry.id);
  }

  frameChange(entry, placement) {
    return {
      id: entry.id,
      typeId: 'frame',
      data: frameData(entry.index, entry.inserted),
      ...placement,
    };
  }

  gridChange(entry) {
    return {
      id: entry.gridId,
      typeId: 'grid',
      near: entry.id,
      data: gridData(entry.index, entry.inserted),
    };
  }

  frameEdges(entry) {
    return [
      edge(`e-extract-${entry.id}`, ['extract', 'out'], [entry.id, 'in']),
      edge(`e-${entry.id}-${entry.gridId}`, [entry.id, 'out'], [entry.gridId, 'in']),
      edge(`e-${entry.gridId}-${UPDATE_ID}`, [entry.gridId, 'out'], [UPDATE_ID, 'in']),
    ];
  }

  /** 历史 3 帧：第一帧 pin 列左缘，其余沿 `below` 继承（不手算 y）。 */
  historyChanges() {
    this.seq = 3;
    const upsertNodes = [];
    const upsertEdges = [];
    for (let index = 1; index <= 3; index += 1) {
      const previous = this.frames[this.frames.length - 1];
      const entry = { id: `f${index}`, gridId: `g${index}`, index };
      this.registerFrame(entry);
      const placement =
        previous === undefined ? { x: COLUMN_X, below: 'extract' } : { below: previous.id };
      upsertNodes.push(this.frameChange(entry, placement), this.gridChange(entry));
      upsertEdges.push(...this.frameEdges(entry));
    }
    this.nodes.set(UPDATE_ID, { typeId: 'update', data: updateData(3) });
    upsertNodes.push({ id: UPDATE_ID, typeId: 'update', near: 'g3', data: updateData(3) });
    return { nodes: { upsert: upsertNodes }, edges: { upsert: upsertEdges } };
  }

  nextEvent() {
    this.seq += 1;
    const entry = { id: `f${this.seq}`, gridId: `g${this.seq}`, index: this.seq };
    this.registerFrame(entry);
    this.nodes.set(UPDATE_ID, { typeId: 'update', data: updateData(this.seq) });
    const previous = this.frames[this.frames.length - 2];
    const changes = {
      nodes: {
        upsert: [
          this.frameChange(entry, { below: previous.id }),
          this.gridChange(entry),
          { id: UPDATE_ID, data: updateData(this.seq) },
        ],
      },
      edges: { upsert: this.frameEdges(entry) },
    };
    return {
      changes,
      newIds: [entry.id, entry.gridId],
      cameraIds: [entry.id, entry.gridId],
      label: `新事件 · 帧 ${pad(this.seq)}`,
    };
  }

  insertMiddle() {
    const head = this.frames[0];
    if (head === undefined) return undefined;
    this.seq += 1;
    this.inserted += 1;
    const entry = {
      id: `f${head.index}i${this.inserted}`,
      gridId: `g${head.index}i${this.inserted}`,
      index: this.seq,
      inserted: true,
    };
    this.registerFrame(entry, 1);
    this.nodes.set(UPDATE_ID, { typeId: 'update', data: updateData(this.seq) });
    const changes = {
      nodes: {
        upsert: [
          this.frameChange(entry, { below: head.id, x: COLUMN_X }),
          this.gridChange(entry),
          { id: UPDATE_ID, data: updateData(this.seq) },
        ],
      },
      edges: { upsert: this.frameEdges(entry) },
    };
    return {
      changes,
      newIds: [entry.id, entry.gridId],
      cameraIds: [entry.id, entry.gridId],
      label: '插入中间帧',
    };
  }

  dropNode(id) {
    this.nodes.delete(id);
    this.parentOf.delete(id);
    for (const [edgeId, value] of this.edges) {
      if (value.from.nodeId === id || value.to.nodeId === id) this.edges.delete(edgeId);
    }
  }

  deleteHead() {
    if (this.frames.length <= 1) return undefined;
    const head = this.frames.shift();
    this.dropNode(head.id);
    this.dropNode(head.gridId);
    const latest = this.frames[this.frames.length - 1];
    this.nodes.set(UPDATE_ID, { typeId: 'update', data: updateData(latest.index) });
    const changes = {
      nodes: {
        remove: [head.id, head.gridId],
        upsert: [{ id: UPDATE_ID, data: updateData(latest.index) }],
      },
    };
    return {
      changes,
      removedIds: [head.id, head.gridId],
      cameraIds: [latest.id],
      label: `删除列首 · ${head.id}`,
    };
  }

  lineageOf(id) {
    const chain = [];
    let current = id;
    while (current !== undefined && this.nodes.has(current)) {
      chain.unshift(current);
      current = this.parentOf.get(current);
    }
    return chain;
  }

  edgesInLineage(ids) {
    const members = new Set(ids);
    return [...this.edges.values()]
      .filter((value) => members.has(value.from.nodeId) && members.has(value.to.nodeId))
      .map((value) => value.id);
  }

  frameIds() {
    return this.frames.map((frame) => frame.id);
  }

  gridIds() {
    return this.frames.map((frame) => frame.gridId);
  }

  firstFrameId() {
    return this.frames[0]?.id;
  }

  lastFrameId() {
    return this.frames[this.frames.length - 1]?.id;
  }

  frameIndex(id) {
    return this.frames.find((frame) => frame.id === id)?.index;
  }

  titleOf(id) {
    return this.nodes.get(id)?.data['fl:title'] ?? id;
  }

  typeOf(id) {
    return this.nodes.get(id)?.typeId;
  }

  dataOf(id) {
    return this.nodes.get(id)?.data;
  }

  edgeIdsOf(id) {
    return [...this.edges.values()]
      .filter((value) => value.from.nodeId === id || value.to.nodeId === id)
      .map((value) => value.id);
  }

  edgeCount() {
    return this.edges.size;
  }
}

export function createObservationScene() {
  return new ObservationScene();
}
