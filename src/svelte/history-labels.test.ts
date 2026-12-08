import { describe, expect, it } from 'vitest';
import type { ChangeDescriptor } from '../kernel/index';
import {
  DEFAULT_HISTORY_TIMELINE_LABELS,
  formatHistoryChange,
  resolveHistoryTimelineLabels,
} from './history-labels';

/** 时间线缺省文案（票 05）：每种 descriptor 一份中文可读文案；labels 覆写面合并。 */
describe('历史时间线缺省文案', () => {
  const cases: readonly (readonly [ChangeDescriptor, string])[] = [
    [{ kind: 'add-nodes', count: 2, typeIds: ['step'] }, '新增 2 个节点'],
    [{ kind: 'remove-nodes', count: 1, typeIds: ['step'] }, '删除 1 个节点'],
    [{ kind: 'move', count: 3 }, '移动 3 项'],
    [{ kind: 'resize', count: 1 }, '调整 1 项尺寸'],
    [{ kind: 'connect', count: 2 }, '连接 2 条边'],
    [{ kind: 'disconnect', count: 1 }, '断开 1 条边'],
    [{ kind: 'rename', count: 1 }, '重命名 1 项'],
    [{ kind: 'group', count: 1, groupIds: ['g1'] }, '调整 1 个分组'],
    [{ kind: 'collapse', count: 1, expanded: false }, '折叠 1 个节点'],
    [{ kind: 'collapse', count: 1, expanded: true }, '展开 1 个节点'],
    [{ kind: 'data', count: 2 }, '修改 2 项数据'],
    [{ kind: 'data', count: 0 }, '初始版本'],
    [{ kind: 'mixed' }, '多项修改'],
  ];
  for (const [descriptor, text] of cases) {
    const label = descriptor.kind === 'data' ? `data/${String(descriptor.count)}` : descriptor.kind;
    it(`${label}: ${text}`, () => {
      expect(formatHistoryChange(descriptor)).toBe(text);
    });
  }

  it('resolve：缺省中文；只覆盖传入键', () => {
    expect(resolveHistoryTimelineLabels(undefined)).toEqual(DEFAULT_HISTORY_TIMELINE_LABELS);
    const resolved = resolveHistoryTimelineLabels({ list: 'History', undo: 'Undo' });
    expect(resolved.list).toBe('History');
    expect(resolved.undo).toBe('Undo');
    expect(resolved.redo).toBe(DEFAULT_HISTORY_TIMELINE_LABELS.redo);
    expect(resolved.change).toBe(DEFAULT_HISTORY_TIMELINE_LABELS.change);
  });
});
