// content 档几何（票 04：精确尺寸——内容区整块归宿主）：显式 node.width/height >
// defaultSize > 默认常量；高度下限=标题条高；折叠分支跳过；default 档零变化
// （defaultSize 只作派生下限基础）。自 geometry.test.ts 分出守 400 行红线。
import { describe, expect, it } from 'vitest';
import { createNodeRegistry } from './registry';
import { SUBGRAPH_TYPE_ID } from './subgraph-ports';
import type { CanvasNode } from './types';
import {
  NODE_DEFAULT_HEIGHT,
  NODE_DEFAULT_WIDTH,
  NODE_HEADER_HEIGHT,
  nodeChrome,
  nodeContentSize,
  nodeRect,
  nodeSize,
  nodesBounding,
  type DefSource,
} from './geometry';

function nodeOf(typeId: string, over: Partial<CanvasNode> = {}): CanvasNode {
  return { id: over.id ?? typeId, typeId, x: 0, y: 0, data: {}, ...over };
}

describe('content 档几何（票 04：精确尺寸——内容区整块归宿主）', () => {
  const contentRegistry = createNodeRegistry([
    { typeId: 'preview', label: '预览', chrome: 'content', inputs: [], outputs: [] },
    {
      typeId: 'shot',
      label: '截图',
      chrome: 'content',
      defaultSize: { width: 320, height: 240 },
      inputs: [{ portId: 'in', label: '入' }],
      outputs: [{ portId: 'out', label: '出' }],
      widgets: [{ name: 'mode', kind: 'text' }],
    },
  ]);
  const csource: DefSource = { registry: contentRegistry };

  it('显式 node.width/height 精确生效：跳过 WIDGET_MIN_WIDTH/端口行/widget 块', () => {
    expect(nodeSize(csource, nodeOf('shot', { width: 180, height: 60 }))).toEqual({
      width: 180,
      height: 60,
    });
    // 词表声明 widgets 与双端口也照旧精确（行不派生高、控件不抬宽 240）
    expect(nodeSize(csource, nodeOf('shot'))).toEqual({ width: 320, height: 240 });
  });

  it('defaultSize 兜底：未声明走默认常量（160×48）', () => {
    expect(nodeSize(csource, nodeOf('preview'))).toEqual({
      width: NODE_DEFAULT_WIDTH,
      height: NODE_DEFAULT_HEIGHT,
    });
  });

  it('高度下限=标题条高（h0<24 → 24）；宽度按给定', () => {
    expect(nodeSize(csource, nodeOf('preview', { width: 100, height: 10 }))).toEqual({
      width: 100,
      height: NODE_HEADER_HEIGHT,
    });
    expect(nodeSize(csource, nodeOf('preview', { height: 24 }))).toEqual({
      width: NODE_DEFAULT_WIDTH,
      height: 24,
    });
  });

  it('content 忽略存储 collapsed（无折叠档——几何不收缩）', () => {
    expect(nodeSize(csource, nodeOf('shot', { width: 320, height: 200, collapsed: true }))).toEqual(
      { width: 320, height: 200 },
    );
    expect(nodeSize(csource, nodeOf('preview', { collapsed: true }))).toEqual({
      width: NODE_DEFAULT_WIDTH,
      height: NODE_DEFAULT_HEIGHT,
    });
  });

  it('nodeChrome 判别沿用 effectiveNodeDef：未注册/保留型/未声明=default', () => {
    expect(nodeChrome(csource, nodeOf('shot'))).toBe('content');
    expect(nodeChrome(csource, nodeOf('preview'))).toBe('content');
    expect(nodeChrome(csource, nodeOf('plain'))).toBe('default');
    expect(nodeChrome(csource, nodeOf('not-registered'))).toBe('default');
    const holder = nodeOf(SUBGRAPH_TYPE_ID, { id: 'fl-9' });
    expect(nodeChrome({ registry: contentRegistry, subgraphs: [] }, holder)).toBe('default');
  });

  it('nodeContentSize：宽=nodeSize.width、高=max(0, size.height-24)', () => {
    expect(nodeContentSize(csource, nodeOf('shot', { width: 320, height: 240 }))).toEqual({
      width: 320,
      height: 216,
    });
    expect(nodeContentSize(csource, nodeOf('preview', { width: 100, height: 10 }))).toEqual({
      width: 100,
      height: 0,
    });
  });

  it('default 档零变化：defaultSize 作基础下限（控件仍抬最小宽/公式高）', () => {
    const base = createNodeRegistry([
      {
        typeId: 'base',
        label: '基础',
        defaultSize: { width: 300, height: 90 },
        inputs: [{ portId: 'in', label: '入' }],
        outputs: [],
      },
    ]);
    expect(nodeSize({ registry: base }, nodeOf('base'))).toEqual({ width: 300, height: 90 });
    // 显式 wh 压 defaultSize（显式 > 词表缺省 > 常量）
    expect(nodeSize({ registry: base }, nodeOf('base', { width: 400, height: 120 }))).toEqual({
      width: 400,
      height: 120,
    });
    const widgetBase = createNodeRegistry([
      {
        typeId: 'basew',
        label: '控件基础',
        defaultSize: { width: 300, height: 90 },
        inputs: [],
        outputs: [],
        widgets: [{ name: 'a', kind: 'text' }],
      },
    ]);
    // 宽 base=300>240 原样；高 max(90, 24+32=56)=90
    expect(nodeSize({ registry: widgetBase }, nodeOf('basew'))).toEqual({
      width: 300,
      height: 90,
    });
    const smallWidgetBase = createNodeRegistry([
      {
        typeId: 'small',
        label: '小基础',
        defaultSize: { width: 200, height: 60 },
        inputs: [],
        outputs: [],
        widgets: [{ name: 'a', kind: 'text' }],
      },
    ]);
    // defaultSize 作下限基础：控件仍抬到最小宽 240、公式高 56 压过 60→60 胜出
    expect(nodeSize({ registry: smallWidgetBase }, nodeOf('small'))).toEqual({
      width: 240,
      height: 60,
    });
  });

  it('nodeRect/nodesBounding 吃 content 精确尺寸（组框/适配/命中全跟随）', () => {
    expect(nodeRect(csource, nodeOf('shot', { x: 10, y: 20, width: 300, height: 200 }))).toEqual({
      x: 10,
      y: 20,
      width: 300,
      height: 200,
    });
    const bounds = nodesBounding(csource, [
      nodeOf('preview', { id: 'a', width: 100, height: 50 }),
      nodeOf('shot', { id: 'b', x: 200, y: 100, width: 300, height: 200 }),
    ]);
    expect(bounds).toEqual({ x: 0, y: 0, width: 500, height: 300 });
  });
});
