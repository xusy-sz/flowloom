/** 观察窗验收页（票 17）·假 manifest 的画面素材：全部是**内联 SVG data URI**，
 * 零网络依赖。帧画面与网格视图各一套画法——同一帧号在两处使用同一色相，现场
 * 一眼能把「帧图片节点 → 网格视图节点」对上号。载体资产非库面。 */

const HUES = [196, 262, 330, 152, 28, 214, 288, 4];

/** 帧号 → 色相（确定性循环；同一帧的图片与网格共色）。 */
export function hueOf(index) {
  return HUES[(index - 1) % HUES.length];
}

function envelope(svg) {
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

/** 帧图片：天空/远山/地面 + 一个随时间平移的取景框，压帧号角标。 */
export function frameArt(index) {
  const hue = hueOf(index);
  const x = 60 + ((index * 53) % 260);
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="560" height="340" viewBox="0 0 560 340">` +
    `<defs><linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">` +
    `<stop offset="0" stop-color="hsl(${hue} 72% 78%)"/>` +
    `<stop offset="1" stop-color="hsl(${hue} 52% 94%)"/></linearGradient></defs>` +
    `<rect width="560" height="340" fill="url(#sky)"/>` +
    `<circle cx="${470 - index * 9}" cy="64" r="30" fill="hsl(${hue} 88% 86%)"/>` +
    `<path d="M0 250 L150 118 L280 250 Z" fill="hsl(${hue} 18% 46%)"/>` +
    `<path d="M170 250 L330 92 L500 250 Z" fill="hsl(${hue} 20% 34%)"/>` +
    `<rect y="250" width="560" height="90" fill="hsl(${hue} 24% 20%)"/>` +
    `<rect x="${x}" y="150" width="118" height="86" rx="8" fill="none" ` +
    `stroke="hsl(${hue} 88% 72%)" stroke-width="4"/>` +
    `<rect x="${x + 16}" y="200" width="34" height="36" rx="5" fill="hsl(${hue} 70% 62%)"/>` +
    `<text x="18" y="330" font-family="monospace" font-size="22" fill="#f8fafc">` +
    `FRAME ${String(index).padStart(2, '0')}</text></svg>`;
  return envelope(svg);
}

/** 网格视图：4×3 检测格 + 编号角标（格内明暗按序号错开，避免整片死板）。 */
export function gridArt(index) {
  const hue = hueOf(index);
  const cells = [];
  for (let row = 0; row < 3; row += 1) {
    for (let col = 0; col < 4; col += 1) {
      const level = 26 + ((row * 4 + col + index) % 5) * 11;
      cells.push(
        `<rect x="${14 + col * 132}" y="${14 + row * 78}" width="120" height="66" rx="5" ` +
          `fill="hsl(${hue} 60% ${level + 34}%)"/>`,
      );
    }
  }
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="560" height="260" viewBox="0 0 560 260">` +
    `<rect width="560" height="260" fill="hsl(${hue} 28% 16%)"/>${cells.join('')}` +
    `<rect x="170" y="88" width="200" height="92" rx="6" fill="none" ` +
    `stroke="hsl(${hue} 92% 70%)" stroke-width="4"/>` +
    `<text x="18" y="248" font-family="monospace" font-size="20" fill="hsl(${hue} 70% 88%)">` +
    `GRID ${String(index).padStart(2, '0')}</text></svg>`;
  return envelope(svg);
}

/** 抽帧节点的缩略画面（无数字标签；只是让默认档节点也有可读内容）。 */
export function extractArt() {
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="240" height="120" viewBox="0 0 240 120">` +
    `<rect width="240" height="120" fill="#1e293b"/>` +
    `<g fill="#38bdf8"><rect x="18" y="18" width="42" height="30" rx="4"/>` +
    `<rect x="72" y="18" width="42" height="30" rx="4" opacity=".72"/>` +
    `<rect x="126" y="18" width="42" height="30" rx="4" opacity=".44"/>` +
    `<rect x="180" y="18" width="42" height="30" rx="4" opacity=".26"/></g>` +
    `<text x="18" y="88" font-family="monospace" font-size="15" fill="#94a3b8">` +
    `extract · 25 fps</text></svg>`;
  return envelope(svg);
}
