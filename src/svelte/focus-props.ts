/** 聚焦/调暗呈现通道（票 13，吃 07 定稿）：画布级 prop 的值形 + 逐元素查表纯
 * 函数——纯数据与呈现透传，零 kernel 依赖、零内建视觉、零 `--fl-*` 变量。宿主
 * 持真源（线谱等由宿主 sidecar 推导），经 CanvasView `focus` 声明式注入：零快照、
 * 零 undo、零 `node.data` 写、零 semanticHash 污染（nodeStates 先例同款纪律）。
 * 库只回答「我的 id 在不在集合里」——不算集合、不校验 id、不特判空集；选择态与
 * 聚焦独立通道可叠加。属性名是公共契约（宿主 CSS 依赖）：改名=破坏性变更
 * （CHANGELOG + semver major）。 */

/** 聚焦集：画布级 prop 的值——宿主算好的成员名单，库只透传不解释。 */
export interface FocusSet {
  /** 要聚焦的节点 id。空数组=画布根旗标亮、零成员标记（库不特判）。 */
  nodes: readonly string[];
  /** 要聚焦的边 id。 */
  edges?: readonly string[];
  /** 点名调暗袋：与聚焦成员互不影响；不给就没有 data-fl-dim。 */
  dim?: {
    nodes?: readonly string[];
    edges?: readonly string[];
  };
}

/** 成员查表（节点根/边轨道共用）：id 在名单内→空串（属性在场），否则 undefined
 * （属性不渲染）——逐元素自查，不拿 id 找元素；无效 id 自然落空。 */
export function focusMark(ids: readonly string[] | undefined, id: string): '' | undefined {
  return ids?.includes(id) === true ? '' : undefined;
}

/** 画布根激活旗标：prop 在场（非 null/undefined）即亮，空集也亮——要不要「全场
 * 调暗」是宿主的数据决定，库不替它拿主意。 */
export function focusActive(focus: FocusSet | null | undefined): '' | undefined {
  return focus === null || focus === undefined ? undefined : '';
}
