// 低配档宿主内容槽词表解析（票 17，spec §4.16）：lowTier 缺省 'block'（1.34.0
// 零变化）；仅 chrome:'content' 型可声明 'content'（default 型声明按 'block'——
// 槽只属于内容档）；未注册型同缺省。
import { describe, expect, it } from 'vitest';
import { createNodeRegistry } from './registry';
import { nodeLowTier } from './geometry';
import type { CanvasGraphState, CanvasNode } from './types';

function node(typeId: string): CanvasNode {
  return { id: 'a', typeId, x: 0, y: 0, data: {} };
}

function source(): {
  registry: ReturnType<typeof createNodeRegistry>;
  subgraphs: CanvasGraphState['subgraphs'];
} {
  return {
    registry: createNodeRegistry([
      {
        typeId: 'thumb',
        label: '缩略',
        chrome: 'content',
        lowTier: 'content',
        inputs: [],
        outputs: [],
      },
      { typeId: 'still', label: '默认块', chrome: 'content', inputs: [], outputs: [] },
      { typeId: 'plain', label: '普通', lowTier: 'content', inputs: [], outputs: [] },
    ]),
    subgraphs: [],
  };
}

describe('nodeLowTier（票 17 词表口径）', () => {
  it('content 型声明 content → content；未声明/缺省 → block', () => {
    const src = source();
    expect(nodeLowTier(src, node('thumb'))).toBe('content');
    expect(nodeLowTier(src, node('still'))).toBe('block');
  });

  it('default 型声明 content 按 block（槽只对 chrome:content 生效）', () => {
    expect(nodeLowTier(source(), node('plain'))).toBe('block');
  });

  it('未注册型 → block（坏词表安全档）', () => {
    expect(nodeLowTier(source(), node('missing'))).toBe('block');
  });
});
