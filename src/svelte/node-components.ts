/** 富内容节点组件契约（票 04）：渲染层注册位 `CanvasView.nodeComponents` 的
 * typeId→组件映射值型（`widgetComponents` 同构先例）。组件引用只住渲染层——内核
 * 只吃词表 `chrome:'content'`/`defaultSize` 纯数据；节点尺寸/端口锚点由内核
 * `nodeSize`/`portPositions` 单源算好，组件拿到的是**内容区**标称尺寸（标题条已
 * 扣，1px 边框含在节点盒内——组件根用 100% 填满）。 */
import type { Component } from 'svelte';

/** 内容组件 props：节点身份+语义载荷+选区+内容区尺寸。不传 controller/nodeStates
 * ——写入口与状态袋由宿主闭包/上下文自取。readOnly（票 14 加性）：只读姿态下
 * 库透传此位，宿主内容组件自行呈现只读脸（库不替组件决定视觉）。 */
export interface NodeContentProps<TData = Record<string, unknown>> {
  id: string;
  typeId: string;
  data: TData;
  selected: boolean;
  /** 内容区宽（图坐标）= nodeSize.width。 */
  width: number;
  /** 内容区高（图坐标）= max(0, nodeSize.height - NODE_HEADER_HEIGHT)。 */
  height: number;
  /** 只读姿态（票 14 加性 prop；缺省 false）。 */
  readOnly?: boolean;
  /** 当前缩放档（票 20，19 §3/§7；票 17 增 `'low'`）：中间档挂组件传 `'mid'`
   * （缩略/降载由宿主自决），低配档宿主内容槽传 `'low'`（廉价缩略图/单色块，
   * 成本归宿主），其余传 `'full'`。宿主可用它切低清图/占位；缺省 `'full'`
   * （存量组件零变化）。 */
  lod?: 'full' | 'mid' | 'low';
}

/** 富内容节点组件型：typeId 级一型一档（同图可混用 default/content 型）。 */
export type NodeComponent = Component<NodeContentProps>;
