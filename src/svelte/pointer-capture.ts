/** 指针捕获容错（复核 I）：平移/选区/连线/reroute 起拖捕获后，拖出画布仍持续收
 * 事件；jsdom 无实现、指针已失效等环境一律静默跳过（捕获失败不影响主路）。 */

/** 起拖捕获（pointerId 缺省=无指针语义，跳过）。 */
export function capturePointer(root: HTMLElement | undefined, pointerId: number | undefined): void {
  try {
    if (pointerId !== undefined) root?.setPointerCapture(pointerId);
  } catch {
    /* 指针已失效或环境无指针捕获（jsdom） */
  }
}

/** 松手释放：仅在确持有捕获时释放（hasPointerCapture 缺失的环境静默跳过）。 */
export function releasePointer(root: HTMLElement | undefined, pointerId: number | undefined): void {
  try {
    if (pointerId !== undefined && root?.hasPointerCapture(pointerId)) {
      root.releasePointerCapture(pointerId);
    }
  } catch {
    /* 同上 */
  }
}
