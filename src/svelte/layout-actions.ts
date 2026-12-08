/** 排布与分组命令面（票 13 排布；票 21 分组并入——controller 400 行红线）：kernel
 * layout.ts/group.ts 纯函数的门面接线（快照/订阅/选区收口）。自 controller 抽出
 * （dispatch-loop/subgraph-navigation 先例）。命令口径同剪贴板（命令式动作不进
 * 内核输入契约）：no-op 同引用零快照零订阅；排布只动 x/y+域内边中继点清空（票 23）
 * ⇒ 选区不丢（mutate 只修剪死 id，排布不增删节点）；undo 一次全回（位移+清点同
 * 快照，id 恒活）。 */
import type {
  AlignAxis,
  AutoLayoutOptions,
  Bounds,
  CanvasGraphState,
  DefSource,
  DistributeAxis,
  NodeLocks,
  StackNodesOptions,
} from '../kernel/index';
import {
  alignNodes,
  autoLayoutNodes,
  collapseGroupLayout,
  distributeNodes,
  fitSelectedGroupsToContents,
  resizeGroupToBounds,
  stackNodes,
  toggleGroup,
} from '../kernel/index';

export interface LayoutHost {
  /** 当前容器视图（命令域镜头——票 10 导航面）。 */
  view(): CanvasGraphState;
  /** 派生尺寸查询源（票 21：命令吃 widget 长高后的节点几何）。 */
  source(): DefSource;
  /** 结构锁单解析形（票 11 折叠让位不推锁定外部节点；票 12 组框缩放成员结算尊重
   * 锁定——锁定节点不移入/移出）。 */
  locks(): NodeLocks | undefined;
  /** 当前选区（对齐/分布/选区排布/分组的域）。 */
  selected(): ReadonlySet<string>;
  /** 组 id 取号（对活图查重跳号——门面计数器单点，ids.ts）。 */
  nextGroupId(graph: CanvasGraphState): string;
  /** 命令式变更收口（容器写回+恰一张快照+通知+选区修剪）。 */
  mutate(next: CanvasGraphState): void;
}

export class LayoutCommands {
  constructor(private readonly host: LayoutHost) {}

  /** 六轴对齐（选区包围盒基准）。 */
  align(axis: AlignAxis): boolean {
    return this.commit(
      alignNodes(this.host.source(), this.host.view(), this.host.selected(), axis),
    );
  }

  /** 等间隙分布（水平/垂直，首末不动）。 */
  distribute(axis: DistributeAxis): boolean {
    return this.commit(
      distributeNodes(this.host.source(), this.host.view(), this.host.selected(), axis),
    );
  }

  /** 整图自动排布（当前容器全部节点）：默认 L→R（票 23 owner 裁定——ComfyUI 流
   * 向）；{direction:'tb'} 显式回票 13 原纵向语义。 */
  autoLayout(options?: AutoLayoutOptions): boolean {
    return this.commit(autoLayoutNodes(this.host.source(), this.host.view(), undefined, options));
  }

  /** 选区自动排布（分组域=点组框选全体成员后走此路，不设第三方法——票内裁定）；
   * 方向语义同 autoLayout。 */
  autoLayoutSelection(options?: AutoLayoutOptions): boolean {
    return this.commit(
      autoLayoutNodes(this.host.source(), this.host.view(), this.host.selected(), options),
    );
  }

  /** 既有节点局部重码一列（票 16）：名单序即列序、只动名单内、不清 reroute；
   * 命令式收口同 align/distribute（no-op 同引用、零快照返回 false）。 */
  stack(ids: readonly string[], options?: StackNodesOptions): boolean {
    return this.commit(stackNodes(this.host.source(), this.host.view(), ids, options));
  }

  /** Ctrl+G 分岔（选中集 ⊆ 某组=解组；否则非空成组偷员）；空选区 false 零快照。 */
  toggleGroup(): boolean {
    const next = toggleGroup(
      this.host.source(),
      this.host.view(),
      (g) => this.host.nextGroupId(g),
      this.host.selected(),
    );
    if (next === undefined) return false;
    this.host.mutate(next);
    return true;
  }

  /** 涉及组重适配（FitGroupToContents 选集版）；返回适配组数（0=零快照）。 */
  fitGroups(): number {
    const { graph, changed } = fitSelectedGroupsToContents(
      this.host.source(),
      this.host.view(),
      this.host.selected(),
    );
    if (changed > 0) this.host.mutate(graph);
    return changed;
  }

  /** 分组折叠/展开 toggle（票 10，折叠钮/双击组头两入口共用；票 11 并入让位）：
   * 图效果 = collapseGroupLayout 纯函数——折叠按 28px 行/列带推动同排右侧/同列下方
   * 后继（锁定不推、碰撞放弃该轴），展开从压缩相位反解并保留手动位置；折叠态与让位
   * 记录同一次 mutate ⇒ 恰一张快照（undo 回相位+原位）。未知组同引用=零快照 false。
   * 只读姿态由门面拦截（命令式方法不进内核输入契约）。 */
  toggleGroupCollapsed(groupId: string): boolean {
    return this.commit(
      collapseGroupLayout(this.host.view(), groupId, {
        source: this.host.source(),
        locks: this.host.locks(),
      }).graph,
    );
  }

  /** 组框缩放与成员归属结算（票 12）：框几何+成员籍一次同值提交（恰一张快照），
   * 锁定/他组/容器域规则归内核；折叠组/未知组/无变化同引用=零快照 false。 */
  resizeGroup(groupId: string, bounds: Bounds): boolean {
    return this.commit(
      resizeGroupToBounds(this.host.source(), this.host.view(), {
        groupId,
        bounds,
        locks: this.host.locks?.(),
      }),
    );
  }

  /** no-op 同引用契约：零快照零订阅返回 false。 */
  private commit(next: CanvasGraphState): boolean {
    if (next === this.host.view()) return false;
    this.host.mutate(next);
    return true;
  }
}
