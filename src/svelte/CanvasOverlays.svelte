<script lang="ts">
  /** 画布卫星覆盖层组合件（集成期自 CanvasView 抽出守 400 行红线——CanvasGroups/
   * CanvasSelectionBox 先例）：抬升卡、空白搜索、标题编辑、右键菜单、悬停 tooltip
   * 五件原样按既有条件挂载，DOM 与层序逐字不变。 */
  import type { CanvasController } from './controller';
  import type { ContextMenuItemsSource } from './context-menu';
  import type { HoverTip } from './hover-tooltip.svelte';
  import type { LiftView } from './lift-view.svelte';
  import type { NodePlacement } from './placement.svelte';
  import type { TitleEdit } from './title-edit.svelte';
  import ContextMenu from './ContextMenu.svelte';
  import LiftOverlay from './LiftOverlay.svelte';
  import NodeSearchBox from './NodeSearchBox.svelte';
  import TitleEditor from './TitleEditor.svelte';
  import Tooltip from './Tooltip.svelte';

  let {
    controller,
    liftView,
    liftPrefix,
    place,
    titleEdit,
    contextMenuItems,
    tooltip,
  }: {
    controller: CanvasController;
    liftView: LiftView;
    liftPrefix: string;
    place: Pick<NodePlacement, 'search' | 'closeSearch'>;
    titleEdit: TitleEdit;
    contextMenuItems: ContextMenuItemsSource | undefined;
    tooltip: HoverTip | undefined;
  } = $props();
</script>

<LiftOverlay {liftView} prefix={liftPrefix} />
{#if place.search !== undefined}
  <NodeSearchBox
    {controller}
    graphPoint={place.search.graph}
    screenPoint={place.search.screen}
    linkOrigin={place.search.linkOrigin}
    onClose={place.closeSearch}
  />
{/if}
{#if titleEdit.open !== undefined}
  <TitleEditor
    {controller}
    nodeId={titleEdit.open.nodeId}
    initial={titleEdit.open.initial}
    screen={titleEdit.open.screen}
    width={titleEdit.open.width}
    onCommit={titleEdit.commit}
    onCancel={titleEdit.cancel}
  />
{/if}
{#if contextMenuItems !== undefined}
  <ContextMenu {controller} items={contextMenuItems} />
{/if}
{#if tooltip !== undefined}
  <Tooltip title={tooltip.title} typeId={tooltip.typeId} x={tooltip.x} y={tooltip.y} />
{/if}
