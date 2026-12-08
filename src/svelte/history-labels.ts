/** 历史时间线文案（票 05，labels props 先例=票 50 CanvasLabels）：缺省中文+整函数
 * 覆写面。行文案由 descriptor 现算（读取时 diff 的产物），组件不做类型分派；
 * 宿主传 `labels.change` 即可整体换语（英文/自定义词汇）。 */
import type { ChangeDescriptor, ChangeKind } from '../kernel/index';

export interface HistoryTimelineLabels {
  /** 列表 aria-label（缺省「历史记录」）。 */
  list?: string;
  /** 撤销按钮文案/aria-label（缺省「撤销」）。 */
  undo?: string;
  /** 重做按钮文案/aria-label（缺省「重做」）。 */
  redo?: string;
  /** 变更行文案解析（缺省中文 formatter——覆盖即整函数替换）。 */
  change?: (descriptor: ChangeDescriptor) => string;
}

/** 逐类别文案表（键=kind；值收窄到该 kind 的 descriptor 形）。 */
type ChangeFormatters = {
  [K in ChangeKind]: (descriptor: Extract<ChangeDescriptor, { kind: K }>) => string;
};

const FORMATTERS: ChangeFormatters = {
  'add-nodes': (descriptor) => `新增 ${descriptor.count} 个节点`,
  'remove-nodes': (descriptor) => `删除 ${descriptor.count} 个节点`,
  move: (descriptor) => `移动 ${descriptor.count} 项`,
  resize: (descriptor) => `调整 ${descriptor.count} 项尺寸`,
  connect: (descriptor) => `连接 ${descriptor.count} 条边`,
  disconnect: (descriptor) => `断开 ${descriptor.count} 条边`,
  rename: (descriptor) => `重命名 ${descriptor.count} 项`,
  group: (descriptor) => `调整 ${descriptor.count} 个分组`,
  collapse: (descriptor) => `${descriptor.expanded ? '展开' : '折叠'} ${descriptor.count} 个节点`,
  data: (descriptor) => (descriptor.count === 0 ? '初始版本' : `修改 ${descriptor.count} 项数据`),
  mixed: () => '多项修改',
};

/** 缺省词表（中文现状；零覆写逐值等价组件内建文案）。 */
export const DEFAULT_HISTORY_TIMELINE_LABELS: Readonly<Required<HistoryTimelineLabels>> = {
  list: '历史记录',
  undo: '撤销',
  redo: '重做',
  change: formatHistoryChange,
};

/** 解析合并（浅合并+缺省填充——未传键走中文缺省）。 */
export function resolveHistoryTimelineLabels(
  labels: HistoryTimelineLabels | undefined,
): Required<HistoryTimelineLabels> {
  return { ...DEFAULT_HISTORY_TIMELINE_LABELS, ...labels };
}

/** 缺省中文行文案：表键与实参同 kind（判别联合安全投影——收窄交由表项签名）。 */
export function formatHistoryChange(descriptor: ChangeDescriptor): string {
  const format = FORMATTERS[descriptor.kind] as (value: ChangeDescriptor) => string;
  return format(descriptor);
}
