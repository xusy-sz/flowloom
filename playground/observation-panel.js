/** 观察窗验收页（票 17）·演示条接线（宿主 UI，非库面）：流步进/自动播放、
 * 插入中间帧/删列首、适配与全貌档、左右跳转、三项探针、cull/lod 开关与读数刷新。
 * 探针与流动作互斥（动画在途时跳过）——读数面的 honest 前提。 */
class ObservationPanel {
  constructor(deps) {
    this.deps = deps;
    this.status = document.getElementById('fl-action');
    this.playButton = document.getElementById('fl-play');
    this.busy = false;
  }

  setStatus(text) {
    if (this.status !== null) this.status.textContent = text;
  }

  async run(label, task) {
    if (this.busy) return undefined;
    if (this.deps.stream.isPlaying()) {
      this.deps.stream.pause();
      this.paintPlay();
    }
    this.busy = true;
    this.setStatus(`${label}…`);
    try {
      const result = await task();
      this.setStatus(`${label} 完成`);
      return result;
    } catch (error) {
      this.setStatus(`${label} 出错：${error instanceof Error ? error.message : String(error)}`);
      console.error(error);
      return undefined;
    } finally {
      this.busy = false;
      this.deps.readouts.render();
    }
  }

  streamRun(label, task) {
    if (this.deps.stream.isBusy()) {
      this.setStatus(`${label}：动画在途，稍后再试`);
      return undefined;
    }
    return this.run(label, task);
  }

  bind(id, handler) {
    document.getElementById(id)?.addEventListener('click', handler);
  }

  paintPlay() {
    if (this.playButton === null) return;
    const playing = this.deps.stream.isPlaying();
    this.playButton.textContent = playing ? '⏸ 暂停' : '▶ 自动';
    this.playButton.setAttribute('aria-pressed', String(playing));
  }

  wireStream() {
    this.bind('fl-play', () => {
      if (this.deps.stream.isPlaying()) this.deps.stream.pause();
      else this.deps.stream.play();
      this.paintPlay();
    });
    this.bind('fl-next', () => void this.streamRun('新事件', () => this.deps.stream.nextEvent()));
    this.bind(
      'fl-insert',
      () => void this.streamRun('插入中间帧', () => this.deps.stream.insertMiddle()),
    );
    this.bind(
      'fl-drop',
      () => void this.streamRun('删除列首', () => this.deps.stream.deleteHead()),
    );
    this.bind('fl-fit', () => this.streamRun('适配', async () => this.deps.stream.fit()));
    this.bind(
      'fl-overview',
      () => void this.streamRun('全貌档', () => this.deps.probes.enterOverview()),
    );
  }

  wireNavigation() {
    this.bind('fl-prev', () => this.deps.navigator.jumpRoot());
    this.bind('fl-next-frame', () => this.deps.navigator.jumpLatest());
    this.bind('fl-breadcrumb-root', () => this.deps.navigator.reset());
    this.bind('fl-close-lift', () => this.deps.controller.closeLift());
  }

  paintToggle(id, on, label) {
    const element = document.getElementById(id);
    if (element === null) return;
    element.textContent = `${label}：${on ? '开' : '关'}`;
    element.setAttribute('aria-pressed', String(on));
  }

  wireToggles() {
    this.bind('fl-cull', () => {
      this.deps.state.cull = !this.deps.state.cull;
      this.paintToggle('fl-cull', this.deps.state.cull, '剔除');
      this.deps.readouts.render();
    });
    this.bind('fl-lod', () => {
      this.deps.state.lod = !this.deps.state.lod;
      this.paintToggle('fl-lod', this.deps.state.lod, '缩放档');
      this.deps.readouts.render();
    });
    this.paintToggle('fl-cull', this.deps.state.cull, '剔除');
    this.paintToggle('fl-lod', this.deps.state.lod, '缩放档');
  }

  wireProbes() {
    this.bind(
      'fl-readonly-probe',
      () => void this.streamRun('只读探针', () => this.deps.probes.readOnlyProbe()),
    );
    this.bind(
      'fl-cull-probe',
      () => void this.streamRun('剔除往返', () => this.deps.probes.cullRoundTrip()),
    );
    this.bind(
      'fl-lift-probe',
      () => void this.streamRun('抬升往返', () => this.deps.probes.liftCycle(3)),
    );
  }

  wire() {
    this.wireStream();
    this.wireNavigation();
    this.wireToggles();
    this.wireProbes();
    this.paintPlay();
    this.setStatus('就绪 · 点画布节点置中并聚焦谱系；双击低配块开细节卡');
  }

  isBusy() {
    return this.busy;
  }
}

export function createPanel(deps) {
  return new ObservationPanel(deps);
}
