/** CanvasView 反应式镜像面（票 15 后外置，守 400 行红线）：controller 的图/视口/
 * 四机态/面包屑/视图尺寸镜像——组件只持 getter，订阅回调直写（视口/导航不入
 * undo 的既有口径不变）。viewSize 走槽订阅（票 45/15：发布/订阅时序无关，订阅即
 * 现值校正）。 */
import type {
  CanvasGraphState,
  CanvasViewport,
  LinkMachineState,
  RerouteMachineState,
  SelectionMachineState,
  ViewportMachineState,
} from '../kernel/index';
import type { Size } from '../kernel/geometry';
import type { CanvasController } from './controller';

export interface CanvasViewState {
  readonly graph: CanvasGraphState;
  readonly viewport: CanvasViewport;
  readonly machine: ViewportMachineState;
  readonly selection: SelectionMachineState;
  readonly link: LinkMachineState;
  readonly reroute: RerouteMachineState;
  readonly breadcrumb: { id: string; name: string }[];
  readonly viewSize: Size | undefined;
  /** 挂载 controller 订阅（$effect 内调用——返回值即退订）。 */
  subscribe(onNotify?: () => void): () => void;
  /** 挂载视图尺寸槽订阅并校正现值。 */
  syncViewSize(): () => void;
}

/** 镜像写面（$state 袋的可变投影——getter 只读给组件）。 */
interface Mirror {
  graph: CanvasGraphState;
  viewport: CanvasViewport;
  machine: ViewportMachineState;
  selection: SelectionMachineState;
  link: LinkMachineState;
  reroute: RerouteMachineState;
  breadcrumb: { id: string; name: string }[];
  viewSize: Size | undefined;
}

function initialMirror(controller: CanvasController): Mirror {
  return {
    graph: controller.getState(),
    viewport: controller.getViewport(),
    machine: controller.getViewportMachineState(),
    selection: controller.getSelectionState(),
    link: controller.getLinkState(),
    reroute: controller.getRerouteState(),
    breadcrumb: controller.getBreadcrumb(),
    viewSize: controller.viewSize.get(),
  };
}

/** 订阅回调单点：整袋逐项重读（同引用字段由 Svelte 反应式自去抖）。 */
function syncMirror(mirror: Mirror, controller: CanvasController, onNotify?: () => void): void {
  mirror.graph = controller.getState();
  mirror.viewport = controller.getViewport();
  mirror.machine = controller.getViewportMachineState();
  mirror.selection = controller.getSelectionState();
  mirror.link = controller.getLinkState();
  mirror.reroute = controller.getRerouteState();
  mirror.breadcrumb = controller.getBreadcrumb();
  onNotify?.();
}

export function createCanvasViewState(controller: CanvasController): CanvasViewState {
  const mirror: Mirror = $state(initialMirror(controller));
  return {
    get graph() {
      return mirror.graph;
    },
    get viewport() {
      return mirror.viewport;
    },
    get machine() {
      return mirror.machine;
    },
    get selection() {
      return mirror.selection;
    },
    get link() {
      return mirror.link;
    },
    get reroute() {
      return mirror.reroute;
    },
    get breadcrumb() {
      return mirror.breadcrumb;
    },
    get viewSize() {
      return mirror.viewSize;
    },
    subscribe(onNotify) {
      return controller.subscribe(() => syncMirror(mirror, controller, onNotify));
    },
    syncViewSize() {
      mirror.viewSize = controller.viewSize.get();
      return controller.viewSize.subscribe(() => (mirror.viewSize = controller.viewSize.get()));
    },
  };
}
