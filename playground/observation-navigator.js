/** 观察窗验收页（票 17）·宿主导航（非库面）：点节点=置中放大 + 更新结果预览 +
 * 谱系聚焦；双击/Enter 交给库的内建抬升（本文件只取消待办点击导航，避免第一下
 * 点击把全貌档缩进全量档）；左右钮跳列首/最新帧；右键「从这里开始看」切换宿主
 * 视角根并写面包屑。谱系链由假 manifest 的父表推导（G1：树归宿主）。 */
import { displayNodeTitle, hitTestNode } from 'flowloom/kernel';
import { UPDATE_ID } from './observation-scene.js';

const CLICK_NAV_DELAY_MS = 260;

function pointIn(event) {
  const rect = event.currentTarget.getBoundingClientRect();
  return { x: event.clientX - rect.left, y: event.clientY - rect.top };
}

function typeLabel(controller, node) {
  return controller.registry.lookup(node.typeId)?.label ?? node.typeId;
}

class ObservationNavigator {
  constructor(deps) {
    this.controller = deps.controller;
    this.scene = deps.scene;
    this.state = deps.state;
    this.crumb = deps.crumb;
    this.previewImage = deps.previewImage;
    this.previewMeta = deps.previewMeta;
    this.root = undefined;
    this.timer = undefined;
    this.lastFlightResult = undefined;
    this.suspended = false;
  }

  titleOf(id) {
    const graph = this.controller.getState();
    const node = graph.nodes.find((candidate) => candidate.id === id);
    return node === undefined
      ? this.scene.titleOf(id)
      : displayNodeTitle(this.controller.registry, graph.subgraphs, node);
  }

  setPreview(id) {
    const node = this.controller.getState().nodes.find((candidate) => candidate.id === id);
    if (node === undefined) return;
    if (this.previewImage !== null && this.previewImage !== undefined) {
      const thumb = node.data.thumb;
      this.previewImage.hidden = typeof thumb !== 'string';
      this.previewImage.src = typeof thumb === 'string' ? thumb : '';
    }
    if (this.previewMeta !== null && this.previewMeta !== undefined) {
      const summary = typeof node.data.summary === 'string' ? ` · ${node.data.summary}` : '';
      const type = typeLabel(this.controller, node);
      this.previewMeta.textContent = `${this.titleOf(id)} · ${type}${summary}`;
    }
  }

  writeCrumb(chain) {
    if (this.crumb === null || this.crumb === undefined) return;
    const rootLabel =
      this.state.viewRoot === null
        ? '直播全貌'
        : `直播全貌 › 从这里开始看：${this.titleOf(this.state.viewRoot)}`;
    const trail = chain.map((id) => this.titleOf(id)).join(' › ');
    this.crumb.textContent = trail === '' ? rootLabel : `${rootLabel} › ${trail}`;
  }

  setFocus(id) {
    const chain = this.scene.lineageOf(id);
    this.state.focus = { nodes: chain, edges: this.scene.edgesInLineage(chain) };
    this.writeCrumb(chain);
    this.setPreview(id);
    return chain;
  }

  async flyTo(ids, scale) {
    if (ids.length === 0) return undefined;
    this.lastFlightResult = await this.controller.animate({
      to: { kind: 'ids', ids },
      scale,
      duration: 560,
    });
    return this.lastFlightResult;
  }

  cancelPending() {
    if (this.timer === undefined) return;
    clearTimeout(this.timer);
    this.timer = undefined;
  }

  nodeAt(event) {
    const graph = this.controller.getState();
    const source = { registry: this.controller.registry, subgraphs: graph.subgraphs };
    return hitTestNode(this.controller.getViewport(), source, graph.nodes, pointIn(event));
  }

  onClick(event) {
    if (this.suspended || event.target.closest('[data-fl-satellite]') !== null) return;
    if (event.detail > 1) {
      this.cancelPending();
      return;
    }
    const node = this.nodeAt(event);
    if (node === undefined) return;
    this.cancelPending();
    this.timer = setTimeout(() => {
      this.timer = undefined;
      this.setFocus(node.id);
      void this.flyTo([node.id], 1.1);
    }, CLICK_NAV_DELAY_MS);
  }

  onDblClick(event) {
    if (this.suspended || event.target.closest('[data-fl-satellite]') !== null) return;
    this.cancelPending();
    const node = this.nodeAt(event);
    if (node !== undefined) this.setFocus(node.id);
  }

  startFrom(id) {
    this.state.viewRoot = id;
    this.setFocus(id);
    void this.flyTo([id], 1.05);
  }

  jumpRoot() {
    const chain = this.state.focus?.nodes ?? [];
    const frame =
      chain.find((id) => this.scene.typeOf(id) === 'frame') ?? this.scene.firstFrameId();
    if (frame === undefined) return;
    this.setFocus(frame);
    void this.flyTo([frame], 1.05);
  }

  jumpLatest() {
    const frame = this.scene.lastFrameId();
    if (frame === undefined) return;
    this.setFocus(frame);
    void this.flyTo([frame], 1.05);
  }

  reset() {
    this.state.viewRoot = null;
    this.state.focus = null;
    this.writeCrumb([]);
  }

  attach(canvasRoot) {
    this.root = canvasRoot;
    canvasRoot.addEventListener('click', (event) => this.onClick(event));
    canvasRoot.addEventListener('dblclick', (event) => this.onDblClick(event));
  }

  async suspend(task) {
    this.suspended = true;
    this.cancelPending();
    try {
      return await task();
    } finally {
      this.suspended = false;
    }
  }

  lastFlight() {
    return this.lastFlightResult;
  }

  previewUpdate() {
    this.setPreview(UPDATE_ID);
  }
}

export function createObservationNavigator(deps) {
  return new ObservationNavigator(deps);
}
