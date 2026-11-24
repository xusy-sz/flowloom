/** 可聚焦词表单源（复核 J）：画布出口的焦点行走与 LiftOverlay 卡内 Tab 循环共用
 * 同一字面与顺序；aria-hidden/inert 过滤各留本地（两处过滤面不同——出口按文档
 * 候选分区过滤，抬升卡只滤自身子树）。 */

/** 可聚焦元素词表（`querySelectorAll` 单选择器）。 */
export const FOCUSABLE_SELECTOR = [
  'a[href]',
  'area[href]',
  'button:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  'iframe',
  'object',
  'embed',
  '[contenteditable="true"]',
  '[tabindex]:not([tabindex="-1"])',
].join(',');
