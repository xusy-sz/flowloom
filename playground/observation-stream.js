/** 观察窗验收页（票 17）·假 manifest 流编排（宿主载体）：历史一次性静默应用，
 * 新事件走 `applyExternal(..., { animate: true })`，随后用 `controller.animate`
 * 做镜头飞行（入场与飞行同住 graph 频道——必须等入场 Promise 收口再飞，否则飞行
 * 会顶替入场）。插入/删头后对帧列与网格列各调一次 `stackNodes`（名单序即列序、
 * 不清 reroute），每一调由账本记「快照恰 +1」。 */
const STEP_INTERVAL_MS = 3600;

function flyPlan(ids) {
  return { to: { kind: 'ids', ids }, scale: 1.02, duration: 700 };
}

/** 行数取当前列首左上角（`stackNodes` 的 `top/left` 缺省是名单首节点当前位）。 */
function columnAnchor(controller, scene) {
  const headId = scene.firstFrameId();
  const head = controller.getState().nodes.find((node) => node.id === headId);
  return head === undefined ? {} : { top: head.y, left: head.x };
}

function resolveSize(controller) {
  const size = controller.viewSize.get();
  if (size !== undefined && size.width > 0 && size.height > 0) return size;
  const canvas = document.querySelector('#fl-canvas .fl-canvas');
  return { width: canvas?.clientWidth ?? 0, height: canvas?.clientHeight ?? 0 };
}

class ObservationStream {
  constructor(deps) {
    this.controller = deps.controller;
    this.scene = deps.scene;
    this.probe = deps.probe;
    this.ledger = deps.ledger;
    this.onChange = deps.onChange;
    this.busy = false;
    this.timer = undefined;
    this.lastEntryResult = undefined;
    this.lastFlyResult = undefined;
    this.historyState = '未灌入';
  }

  restackColumn(step, ids, options) {
    const before = this.ledger.snapshot();
    const depth = this.probe.commits();
    const moved = this.controller.stackNodes(ids, options);
    this.ledger.checkStack(step, before, ids, depth);
    return moved;
  }

  restack(step, plan) {
    this.restackColumn(`${step} · 帧列`, plan.frames, { top: plan.top, left: plan.left });
    this.restackColumn(`${step} · 网格列`, plan.grids, { top: plan.top });
  }

  async applyBatch(batch, restackPlan, anchor) {
    const { label, changes, cameraIds } = batch;
    const before = this.ledger.snapshot();
    const entryPromise = this.controller.applyExternal(changes, { animate: true });
    this.ledger.checkExternal(`${label} · applyExternal`, before);
    if (restackPlan !== undefined) this.restack(label, { ...restackPlan, ...anchor });
    const entry = await entryPromise;
    this.lastEntryResult = { label, ...entry };
    let fly;
    if (cameraIds !== undefined && cameraIds.length > 0) {
      fly = await this.controller.animate(flyPlan(cameraIds));
      this.lastFlyResult = { label, ...fly };
    }
    this.onChange?.(label);
    return { label, entry, fly };
  }

  async exclusive(task) {
    if (this.busy) return { skipped: true };
    this.busy = true;
    try {
      return await task();
    } finally {
      this.busy = false;
    }
  }

  bootHistory() {
    const before = this.ledger.snapshot();
    this.controller.applyExternal(this.scene.historyChanges());
    this.ledger.checkExternal('历史灌入 · applyExternal', before);
    this.historyState = '一次性静默应用（无 {animate}）';
    this.onChange?.('历史灌入');
  }

  nextEvent() {
    return this.exclusive(async () => this.applyBatch(this.scene.nextEvent()));
  }

  insertMiddle() {
    return this.exclusive(async () => {
      const anchor = columnAnchor(this.controller, this.scene);
      const batch = this.scene.insertMiddle();
      if (batch === undefined) return { skipped: true };
      const plan = { frames: this.scene.frameIds(), grids: this.scene.gridIds() };
      return this.applyBatch(batch, plan, anchor);
    });
  }

  deleteHead() {
    return this.exclusive(async () => {
      const anchor = columnAnchor(this.controller, this.scene);
      const batch = this.scene.deleteHead();
      if (batch === undefined) return { skipped: '列首不可删' };
      const plan = { frames: this.scene.frameIds(), grids: this.scene.gridIds() };
      return this.applyBatch(batch, plan, anchor);
    });
  }

  fit() {
    const { width, height } = resolveSize(this.controller);
    if (width <= 0 || height <= 0) return false;
    return this.controller.fitView(width, height, 80);
  }

  play() {
    if (this.timer !== undefined) return;
    this.timer = setInterval(() => {
      if (!this.busy) void this.nextEvent();
    }, STEP_INTERVAL_MS);
  }

  pause() {
    if (this.timer === undefined) return;
    clearInterval(this.timer);
    this.timer = undefined;
  }

  isPlaying() {
    return this.timer !== undefined;
  }

  isBusy() {
    return this.busy;
  }

  lastEntry() {
    return this.lastEntryResult;
  }

  lastFly() {
    return this.lastFlyResult;
  }

  history() {
    return this.historyState;
  }
}

export function createObservationStream(deps) {
  return new ObservationStream(deps);
}
