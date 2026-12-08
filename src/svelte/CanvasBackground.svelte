<script lang="ts">
  /** 背景层挂载位（票 01 建缝；票 02 填点阵/网格背景，spec §4.10）：今天不渲染
   * 任何元素/样式/交互——父层注入的 Svelte 空锚注释不可见、不参与布局。层序钉死
   * 在 .fl-world 首子（组框/边/节点之下）；填充票自理 pointer-events: none 与
   * 视口随动，并只在此接 BackgroundOptions（票 01 不扩 CanvasViewProps）。 */
</script>
