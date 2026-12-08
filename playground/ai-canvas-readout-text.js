/** AI canvas 组合示例（票 20）·读数排版：把 ai-canvas-readout 的结构化读数折成
 * 逐能力中文行（页面 pre 与浏览器断言共用）。格式模块只吃读数对象，不读 DOM。 */

/** 单行拼接（长样本串拆成参数，源码行宽不越线）。 */
function row(...parts) {
  return parts.join('');
}

/** 开/关文案。 */
function onOff(value) {
  return value ? '开' : '关';
}

/** 空值短横。 */
function dash(value) {
  if (value === '' || value === undefined || value === null) return '—';
  return value;
}

/** 最近入场动画读数（无=待演示）。 */
function entryText(last) {
  if (last === undefined || last === null) return '待演示';
  return row(
    'completed=',
    last.completed,
    ' · instant=',
    last.instant === true,
    ' · mode=',
    last.mode,
  );
}

/** 最近吸附读数（无=待演示）。 */
function snapText(last) {
  if (last === undefined || last === null) return '待演示';
  return row(
    '参考线 ',
    last.guides,
    ' 条 · x ',
    last.before,
    '→',
    last.after,
    '（目标 ',
    last.targetX,
    '）',
  );
}

/** 最近只读读数。 */
function readOnlyText(last) {
  if (last === undefined || last === null) return '待演示';
  return row('x ', last.before.x, '→', last.after.x, ' · ', last.moved ? '已移动' : '被拦截');
}

/** 内容/状态/动画/聚焦行。 */
function mediaLines(r) {
  return [
    row(
      '内容组件：',
      onOff(r.content.on),
      ' · text ',
      r.content.text,
      ' / image ',
      r.content.image,
      ' / video ',
      r.content.video,
    ),
    row(
      '节点状态：',
      onOff(r.nodeStates.on),
      ' · ',
      r.nodeStates.marks,
      ' 袋 · 进度条 ',
      r.nodeStates.bars,
      ' · image=',
      dash(r.nodeStates.progress),
    ),
    row('入场动画：', onOff(r.animation.on), ' · 最近 ', entryText(r.animation.last)),
    row(
      '聚焦/调暗：',
      onOff(r.focus.on),
      ' · 标记 ',
      r.focus.marks,
      ' / 调暗 ',
      r.focus.dim,
      ' · 旗标 ',
      r.focus.active ? '亮' : '灭',
    ),
  ];
}

/** 抬升行（单独成行：动画结果/卡片 DOM 都要读）。 */
function liftLine(r) {
  return row(
    '抬升：支持 ',
    onOff(r.lift.support),
    ' · liftedId=',
    dash(r.lift.id),
    ' · 卡片 ',
    r.lift.card,
  );
}

/** 只读/吸附/分组行。 */
function gestureLines(r) {
  return [
    row(
      '只读：',
      onOff(r.readOnly.on),
      ' · 根属性 ',
      r.readOnly.attr ? '有' : '无',
      ' · 探针 ',
      readOnlyText(r.readOnly.last),
    ),
    row('吸附：', onOff(r.snap.on), ' · 参考线 ', r.snap.guides, ' · ', snapText(r.snap.last)),
    row(
      '分组折叠：',
      r.group.collapsed ? '折叠' : '展开',
      ' · 成员标签 ',
      dash(r.group.members),
      ' · 组 ',
      r.group.ids.join(',') || '无',
    ),
  ];
}

/** 边标签/边数据/历史行。 */
function edgeHistoryLines(r) {
  return [
    row(
      '边标签：',
      onOff(r.edges.labelsOn),
      ' · 槽 ',
      r.edges.contents,
      ' · 标签 ',
      r.edges.labels,
      ' · 徽章 ',
      r.edges.badges,
      ' · 带 data 边 ',
      r.edges.dataEdges,
      '/',
      r.edges.totalEdges,
    ),
    row('边数据：', r.edges.dataEdges > 0 ? '有' : '无', ' · 最近 ', r.edges.lastData ?? '待演示'),
    row(
      '历史：',
      r.history.mounted ? '挂载' : '卸载',
      ' · 行 ',
      r.history.rows,
      ' · 当前 ',
      dash(r.history.current),
      ' · undo=',
      r.history.canUndo,
      ' redo=',
      r.history.canRedo,
    ),
  ];
}

/** 小地图/缩放/背景行。 */
function satelliteLines(r) {
  return [
    row(
      '小地图：',
      r.minimap.mode,
      ' · 盒 ',
      r.minimap.mounted ? 1 : 0,
      ' · 位图 ',
      r.minimap.canvas,
      ' · SVG 节点 ',
      r.minimap.svgNodes,
      ' · 统计 ',
      dash(r.minimap.stats),
    ),
    row(
      '缩放控件：',
      r.zoom.mounted ? '挂载' : '卸载',
      ' · ',
      r.zoom.scale.toFixed(2),
      '× · 锁定 ',
      r.zoom.locked ? '是' : '否',
    ),
    row(
      '背景：',
      r.background.mode,
      ' · 层 ',
      r.background.layers,
      ' · variant=',
      dash(r.background.variant),
    ),
  ];
}

/** overlay/2D 边层/图挂载行。 */
function layerLines(r) {
  return [
    row(
      'overlay：',
      onOff(r.overlay.on),
      ' · wrapper ',
      r.overlay.wrappers,
      ' · 内容 ',
      r.overlay.content,
      ' · pointer-events ',
      dash(r.overlay.pointerEvents),
    ),
    row(
      '2D 边层：',
      r.edgeLayer.mode,
      ' · 位图 ',
      r.edgeLayer.canvas,
      ' 盒/',
      r.edgeLayer.canvasEdges,
      ' 条已画 ',
      r.edgeLayer.drawn,
      ' · SVG 轨道 ',
      r.edgeLayer.svgEdges,
    ),
    row(
      '图：',
      r.nodes.total,
      ' 节点 / 挂载 ',
      r.nodes.mounted,
      ' · 选中节点 ',
      r.edgeLayer.selectedNodes,
    ),
  ];
}

/** 卡片式排版：能力行（开启态/关闭态都有一行）。 */
function capabilityLines(r) {
  return [
    ...mediaLines(r),
    liftLine(r),
    ...gestureLines(r),
    ...edgeHistoryLines(r),
    ...satelliteLines(r),
    ...layerLines(r),
  ];
}

/** 可见读数文本（页面 pre 与浏览器断言共用）。 */
export function formatReadout(readout) {
  const lines = capabilityLines(readout);
  return `${lines.join('\n')}\n\n关/开对照：每行开关切到另一态再点探针/按钮即可对照。`;
}
