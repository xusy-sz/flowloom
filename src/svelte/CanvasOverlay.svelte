<script lang="ts">
  /** 世界坐标 overlay 挂载位（票 01 建缝；票 19 填宿主 Snippet 槽，spec §4.14）：
   * 今天不渲染任何元素/样式/交互——父层注入的 Svelte 空锚注释不可见、不参与布局。
   * 层序钉死在世界层节点之上、卫星 UI 之下；填充票自理缺省 pointer-events: none
   * 与随平移缩放的变换语义（票 01 不扩 CanvasViewProps）。 */
</script>
