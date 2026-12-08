/** 子图导航命令面（集成期自 controller 抽出守 400 行红线——HistoryCommands/
 * NodeEdgeCommands/ViewportCommands 先例，票 01 协作件纪律）：导航四方法+路径/
 * 面包屑查询的委托壳。导航本身零快照（视口/路径域不入 undo），成功一次恰一次
 * 订阅通知；失败（失活/根上/死栈）零变化零通知。 */
import type { CanvasGraphState, SelectionMachineState } from '../kernel/index';
import { pruneSelection } from '../kernel/index';
import { breadcrumbOf, type FitSize, type SubgraphNavigation } from './subgraph-navigation';

/** 导航收口注入面（controller 闭包——本模块不持状态）。 */
export interface NavigationCommandsHost {
  /** 导航状态副手（路径/回溯栈/视口 LRU——SubgraphNavigation 单实例）。 */
  nav(): SubgraphNavigation;
  /** 根态（面包屑名/路径验活域）。 */
  root(): CanvasGraphState;
  /** 当前容器视图（导航后选区修剪的判据域）。 */
  view(): CanvasGraphState;
  /** 视图缓存重取（路径已钳制）。 */
  refreshView(): void;
  /** 选区机态读面。 */
  selection(): SelectionMachineState;
  /** 选区机态写面（跨容器修剪落回）。 */
  setSelection(state: SelectionMachineState): void;
  notify(): void;
}

/** 门面实现侧装配缝（controller 一行 new——构造行数守 40 红线）。 */
export interface NavigationInternals {
  readonly nav: SubgraphNavigation;
  readonly root: CanvasGraphState;
  readonly graph: CanvasGraphState;
  readonly loop: { selectionState: SelectionMachineState };
  refreshView(): void;
  notify(): void;
}

export function navigationHostOf(impl: NavigationInternals): NavigationCommandsHost {
  return {
    nav: () => impl.nav,
    root: () => impl.root,
    view: () => impl.graph,
    refreshView: () => impl.refreshView(),
    selection: () => impl.loop.selectionState,
    setSelection: (state) => (impl.loop.selectionState = state),
    notify: () => impl.notify(),
  };
}

export class NavigationCommands {
  constructor(private readonly host: NavigationCommandsHost) {}

  enter(id: string, fitSize?: FitSize): boolean {
    return this.settle(() => this.host.nav().enter(id, fitSize));
  }

  exit(fitSize?: FitSize): boolean {
    return this.settle(() => this.host.nav().exit(fitSize));
  }

  navigateTo(path: readonly string[], fitSize?: FitSize): boolean {
    return this.settle(() => this.host.nav().navigateTo(path, fitSize));
  }

  back(): boolean {
    return this.settle(() => this.host.nav().back());
  }

  /** 当前导航路径（自根子图 id 链——面包屑/测试消费）。 */
  path(): readonly string[] {
    return this.host.nav().current;
  }

  /** 面包屑数据：[根]+路径各段 {id,name}（根段 id=''/name=''）。 */
  breadcrumb(): { id: string; name: string }[] {
    return breadcrumbOf(this.host.root(), this.host.nav().current);
  }

  /** 导航后收口：视图重取+选区跨容器修剪+一次订阅通知（导航本身零快照）。 */
  private settle(attempt: () => boolean): boolean {
    if (!attempt()) return false;
    this.host.refreshView();
    this.host.setSelection(pruneSelection(this.host.selection(), this.host.view()));
    this.host.notify();
    return true;
  }
}
