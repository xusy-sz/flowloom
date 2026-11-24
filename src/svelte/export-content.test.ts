// 导出侧 content 档（票 04 §8）：内容组件不可光栅化——导出=标题条+空内容区（诚实
// 呈现）；端口标签行/widget 行不画，标题条不画折叠 chevron；尺寸自动吃 nodeSize
// （显式/defaultSize 同源）。默认档 rich 节点的 chevron/行文本照旧（零变化对照）。
import { describe, expect, it } from 'vitest';
import type { CanvasNode } from '../kernel/index';
import { createNodeRegistry } from '../kernel/registry';
import { createCanvasController } from './controller';

function svgOf(nodes: CanvasNode[]): string {
  const registry = createNodeRegistry([
    {
      typeId: 'shot',
      label: '截图',
      chrome: 'content',
      defaultSize: { width: 320, height: 240 },
      inputs: [{ portId: 'in', label: '入' }],
      outputs: [{ portId: 'out', label: '出' }],
      widgets: [{ name: 'caption', kind: 'text', label: '说明' }],
    },
    {
      typeId: 'gadget',
      label: '参数器',
      inputs: [{ portId: 'in', label: '入' }],
      outputs: [{ portId: 'out', label: '出' }],
      widgets: [{ name: 'tune', kind: 'number', label: '调值' }],
    },
  ]);
  const controller = createCanvasController({
    registry,
    initialGraph: { nodes, edges: [], groups: [], subgraphs: [] },
  });
  return controller.exportSVG();
}

describe('exportSVG content 档（票 04 §8：标题条+空内容区）', () => {
  it('content 节点：标题在、端口/widget 行文本不在、无折叠 chevron；尺寸吃 nodeSize', () => {
    const svg = svgOf([{ id: 's', typeId: 'shot', x: 0, y: 0, data: {} }]);
    expect(svg).toContain('>截图<'); // 标题条保留（节点身份优先）
    expect(svg).not.toContain('>入<'); // 端口标签行不画
    expect(svg).not.toContain('>出<');
    expect(svg).not.toContain('>说明<'); // widget 行不画
    expect(svg).not.toContain('<polyline'); // 无 chevron（rich=默认档 widgets 面）
    expect(svg).toContain('width="320"'); // defaultSize 显式尺寸进盒面
    expect(svg).toContain('height="240"');
  });

  it('default 档 rich 节点零变化：chevron/端口行/widget 行照画', () => {
    const svg = svgOf([{ id: 'g', typeId: 'gadget', x: 0, y: 0, data: {} }]);
    expect(svg).toContain('<polyline');
    expect(svg).toContain('>入<');
    expect(svg).toContain('>调值<');
    expect(svg).toContain('>参数器<');
  });

  it('同图混用两档：content 节点不被默认档行面污染（按型分派）', () => {
    const svg = svgOf([
      { id: 's', typeId: 'shot', x: 0, y: 0, data: {} },
      { id: 'g', typeId: 'gadget', x: 400, y: 0, data: {} },
    ]);
    expect(svg).toContain('>截图<');
    expect(svg).not.toContain('>说明<'); // content 型词表 widgets 不进节点体行面
    expect(svg).toContain('>调值<'); // gadget 的 widget 行在
    expect(svg.match(/<polyline/g)).toHaveLength(1); // 仅 gadget 一处 chevron
  });
});
