/** 深比较（data 幂等判定——票 04 自 external.ts 分出守 400 行红线）：对象键序无关
 * 递归、数组保序。external-diff 对账与既有节点写入裁决共用单源。 */

export function dataEquals(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  if (Array.isArray(a) || Array.isArray(b)) return arrayEquals(a, b);
  return recordEquals(a as Record<string, unknown>, b as Record<string, unknown>);
}

function arrayEquals(a: unknown, b: unknown): boolean {
  if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
  return a.every((item, i) => dataEquals(item, b[i]));
}

function recordEquals(a: Record<string, unknown>, b: Record<string, unknown>): boolean {
  const keys = Object.keys(a);
  if (keys.length !== Object.keys(b).length) return false;
  return keys.every((key) => key in b && dataEquals(a[key], b[key]));
}
