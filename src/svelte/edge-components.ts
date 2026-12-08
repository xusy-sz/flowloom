/** 自定义边内容槽契约（票 15，spec §4.6/D2）：`CanvasView.edgeComponent` 单槽的
 * props 型（`nodeComponents` 注册位同构先例——组件引用只住渲染层，内核只搬语义
 * data）。单槽而非按 typeId 的边词表：v1 不引入边类型注册表，宿主按
 * `edge.data.kind` 自行分支；后续多类边再升级注册表。
 *
 * 渲染契约：宿主返回 **SVG 内容**（标签/徽章/流动画），库挂在每条边路径与箭头
 * 之后（同一 svg 坐标系）；路径、箭头、命中区与选中/悬停 data 钩子仍由库负责，
 * 槽不接管命中与手势（宿主内容由 svg 根 pointer-events:none 自然穿透）。 */
import type { Component } from 'svelte';
import type { CanvasEdge } from '../kernel/index';

/** 边内容组件 props：edge=原始边记录（data 在其上，缺省 undefined=旧边）；selected/
 * hovered=库边选中/悬停态（与 `data-fl-edge-selected/-hover` 同源）；scale=当前镜头
 * 缩放（宿主可做屏幕恒定徽章/动画尺寸，箭头补偿同款）。 */
export interface EdgeComponentProps {
  edge: CanvasEdge;
  selected: boolean;
  hovered: boolean;
  scale: number;
}

/** 边内容组件型：单槽全边共用（未按 typeId 注册——v1 不作边词表）。 */
export type EdgeComponent = Component<EdgeComponentProps>;
