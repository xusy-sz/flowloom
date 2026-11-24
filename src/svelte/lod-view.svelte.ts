/** 缩放档接线（票 20，吃 19 §2/§4 与 21 §6）：CanvasView 的 LOD 派生面——输入＝
 * `lod` prop、视口缩放、选区与标题编辑目标；输出＝**基准档位**与**逐节点回全量集**。
 * 住独立模块（cull.svelte.ts / placement.svelte.ts 先例：根组件 400 行红线）。
 *
 * 口径：
 * - `lod` 不传/false → 关：基准档恒 full、覆盖集空、DOM 无 `data-fl-lod`（存量零变化）。
 * - 基准档＝`resolveLodTier(viewport.scale, 归一阈值)`（kernel 纯函数）。
 * - 覆盖集（一次算成集合，19 §4 + 21 §6）：
 *   `(selected && selectionFull !== false && id !== liftedId) || titleEdit || fullIds`。
 *   抬升侧车（`controller.getLiftedId?.()`）是 22 的接线缝——本票只按可选方法读取，
 *   方法不存在时 undefined（不新增 lift 方法、不 import lift 模块）。
 * - `fullIds` 只影响保真度，不强制挂载：剔除仍在 cull.svelte.ts 决定成员。
 * - 多画布各自 `lod`/各自解析，无共享模块态。 */

import { SvelteSet } from 'svelte/reactivity';
import { resolveLodThresholds, resolveLodTier, type LodTier } from '../kernel/index';
import type { CanvasController } from './controller';
import type { LodOptions, LodProp } from './lod-props';

/** 抬升侧车读取缝（票 22 接线；20 不新增方法——运行期可选）。
 * 接口名不出公共 barrel：只在控制器存在该方法时读取。 */
interface LiftSidecarHost {
  getLiftedId?: () => string | undefined;
}

/** LOD 接线输入（全走 getter：读在 `$derived` 内即订阅）。 */
export interface LodViewDeps {
  controller: CanvasController;
  lod(): LodProp | undefined;
  /** 当前镜头缩放（`viewport.scale`）。 */
  scale(): number;
  /** 选区（覆盖规则第一路）。 */
  selected(): ReadonlySet<string>;
  /** 标题编辑目标节点 id（覆盖规则第二路）。 */
  titleEditNodeId(): string | undefined;
}

/** LOD 派生输出：节点/边渲染层消费的只读面。 */
export interface LodView {
  /** opt-in 开关（不传/false=false；false 时其余字段无渲染意义）。 */
  readonly enabled: boolean;
  /** 基准档（`scale` 的纯函数；不做逐节点覆盖）。 */
  readonly baseTier: LodTier;
  /** 逐节点回全量集（选中/编辑目标/宿主点名，已扣除抬升节点）。 */
  readonly fullIds: ReadonlySet<string>;
  /** controller 通知回调（CanvasView 订阅内调用）：刷新抬升侧车镜像——22 的
   * `getLiftedId` 变化经通知进入 `$derived`（侧车不是反应式值）。 */
  onNotify(): void;
}

const EMPTY_IDS: ReadonlySet<string> = new Set();
const LOD_OFF: LodModel = { enabled: false, baseTier: 'full', fullIds: EMPTY_IDS };

interface LodModel {
  enabled: boolean;
  baseTier: LodTier;
  fullIds: ReadonlySet<string>;
}

/** 建 LOD 派生面：`$derived` 单点；`lod`/scale/选区/编辑目标/抬升镜像任一变化自
 * 重算。抬升侧车不是反应式值，故经 controller 通知（`onNotify`）刷新镜像。 */
export function createLodView(deps: LodViewDeps): LodView {
  let lifted = $state<string | undefined>(liftedIdOf(deps.controller));
  const model = $derived(resolveLodView(deps, lifted));
  return {
    get enabled() {
      return model.enabled;
    },
    get baseTier() {
      return model.baseTier;
    },
    get fullIds() {
      return model.fullIds;
    },
    onNotify() {
      lifted = liftedIdOf(deps.controller);
    },
  };
}

/** 一趟解析：关档免费（不碰选区/阈值）；开档归一阈值→基准档→覆盖集。 */
function resolveLodView(deps: LodViewDeps, lifted: string | undefined): LodModel {
  const option = deps.lod();
  if (option === undefined || option === false) return LOD_OFF;
  const opts = option === true ? {} : option;
  return {
    enabled: true,
    baseTier: resolveLodTier(deps.scale(), resolveLodThresholds(opts)),
    fullIds: fullOverrideIds(deps, opts, lifted),
  };
}

/** 逐节点回全量集（去重后一次算成集合；抬升节点豁免选中路——21 §6）。 */
function fullOverrideIds(
  deps: LodViewDeps,
  opts: LodOptions,
  lifted: string | undefined,
): ReadonlySet<string> {
  const ids = new SvelteSet(opts.fullIds ?? []);
  const editId = deps.titleEditNodeId();
  if (editId !== undefined) ids.add(editId);
  if (opts.selectionFull === false) return ids;
  for (const id of deps.selected()) {
    if (id !== lifted) ids.add(id);
  }
  return ids;
}

/** 抬升侧车读取（22 接线前方法不存在=undefined——不抛）。 */
function liftedIdOf(controller: CanvasController): string | undefined {
  return (controller as CanvasController & LiftSidecarHost).getLiftedId?.();
}
