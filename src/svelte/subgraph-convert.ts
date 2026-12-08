/** 选中集→子图转换的落图收口（集成期自 controller 抽出守 400 行红线——
 * SubgraphCommands 只产 plan，root/nav/快照/通知仍是门面私有面，经本模块一包
 * 注入）：恰一张快照、选区=新占位、零图变（空 plan）零快照。 */
import type {
  CanvasGraphState,
  ConvertToSubgraphPlan,
  SelectionMachineState,
} from '../kernel/index';
import { pruneSubgraphCascades, withContainer } from '../kernel/index';

/** 门面注入面（转换落图的最小缝——全部惰性读取当前值）。 */
export interface SubgraphConvertHost {
  root(): CanvasGraphState;
  setRoot(next: CanvasGraphState): void;
  /** 当前容器路径（转换落在导航镜头）。 */
  path(): readonly string[];
  refreshView(): void;
  setSelection(state: SelectionMachineState): void;
  commit(): void;
  notify(): void;
}

export function convertSelectionToSubgraph(
  plan: ConvertToSubgraphPlan | undefined,
  host: SubgraphConvertHost,
): boolean {
  if (plan === undefined) return false; // 空选区 no-op：零快照零订阅
  const written = withContainer(host.root(), host.path(), plan.container);
  host.setRoot(
    pruneSubgraphCascades({ ...written, subgraphs: [...written.subgraphs, plan.subgraph] }),
  );
  host.refreshView();
  host.setSelection({
    selected: new Set([plan.subgraph.id]),
    edges: new Set(),
    gesture: { kind: 'idle' },
  });
  host.commit();
  host.notify();
  return true;
}
