Status: resolved
Type: research
Blocked by: （无）

# Svelte 5 动画原语与回调序列

## Question

flowloom 要在渲染层内部给节点/边加进场、退场、边生长与镜头缓动，且动画必须可序列化（前一步到位再进下一步），宿主可整体关闭（历史瞬现），库零运行时依赖（唯一 peer 是 `svelte ^5`，现状 5.57）。调查并以一手来源核实：

1. 键控 `{#each}` 内的 `transition:` / `out:` / `animate:`：库组件能否按宿主配置动态启用与传参（自定义 transition 函数 + 动态 options）；外部整包替换数组（`applyExternal` 后 `graph = controller.getState()`）时，退场节点是否仍有可靠的 out 动画与时长回调；keyed `{#each}` 下删除项与新增项的判定时序。
2. WAAPI（`Element.animate`）：在 Svelte action/effect 中驱动节点 wrapper 与 SVG path（`stroke-dasharray` 生长）的可行性；`finished` Promise、`cancel()`、`pause()`；与 world 层 `transform: translate/scale` 共存时的合成与性能注意点。
3. `prefers-reduced-motion` 在库内的标准处理姿势（Svelte 有无内建；是否只该由宿主决定）。
4. 既有画布库（React Flow / xyflow、Svelte Flow、LiteGraph.js）如何做节点进场/退场、边绘制动画、镜头飞行；它们的 API 是声明式还是命令式，是否返回可 await 的序列。
5. 结论面：给 05 号票（动画钩子 API）的候选形态与推荐——声明式配置、命令式 `animate(plan): Promise`、或两者；以及「边生长 → 节点淡入 → 镜头跟随」的编排最小面。

产出写进本票 `## Answer`，逐条带来源链接/源码位置；不要改 `map.md`（主会话统一回填），不要改库源码。

## Answer

核对基线：Svelte 源码逐文件取自 tag [`svelte@5.57.0`](https://github.com/sveltejs/svelte/tree/svelte@5.57.0/packages/svelte/src)（与本仓钉的 `svelte 5.57.0` 同版）；xyflow 取 commit [`c4fdcb1`](https://github.com/xyflow/xyflow/tree/c4fdcb1150e247b715545fc1b045a213daed37ce)（2026-10-28）；LiteGraph 取维护版 [Comfy-Org/litegraph.js](https://github.com/Comfy-Org/litegraph.js) master 与旧版 [jagenjo/litegraph.js](https://github.com/jagenjo/litegraph.js) 对照。
标注：`【文档】`官方文档 · `【源码】`源码可证 · `【推断】`我基于源码/规范的推断 · `【未核实】`未能从一手来源核实。

### 1. 键控 `{#each}` 里的 `transition:` / `out:` / `animate:`

**1.1 动态启用与传参：能，但「指令」本身不能条件挂载。**
- 参数是 thunk，**过渡开始（in/out）那一刻才求值**：编译器把指令表达式包成 `b.thunk(...)`（[TransitionDirective.js](https://github.com/sveltejs/svelte/blob/svelte@5.57.0/packages/svelte/src/compiler/phases/3-transform/client/visitors/TransitionDirective.js)），运行期 `get_options()` 才调用它（[transitions.js#L220-L229](https://github.com/sveltejs/svelte/blob/svelte@5.57.0/packages/svelte/src/internal/client/dom/elements/transitions.js#L220-L229)）。→ 每次进场/退场都读最新宿主配置。
- 过渡进行中参数**被缓存**（`current_options ??= …`，同上），反向播放沿用旧参数（有意为之，防跳变）；参数读取走 `without_reactive_context`，不建响应依赖 → 改配置不会重启当前动画，只影响下一次。`【源码】`
- 模板里没有「条件指令」：指令名编译期就定死为一个 `$.transition` 调用；若把名字绑到一个运行期为 `undefined` 的标识符（`transition:maybe`，`maybe = cond ? fade : undefined`），运行期会直接当函数调用（`get_fn()(element, …)` 无守卫，[transitions.js#L225](https://github.com/sveltejs/svelte/blob/svelte@5.57.0/packages/svelte/src/internal/client/dom/elements/transitions.js#L225)）。`【推断】`
- 库的正确姿势：**只挂一个稳定的库内 transition 函数**，函数内按 `params`/`options.direction` 分支；关闭档返回 `duration: 0`，源码在这条路上**同步**收尾，且发生在 `element.animate` 之前：
  `if (!options?.duration && !options?.delay) { on_begin(); on_finish(); return; }`（[transitions.js#L370-L380](https://github.com/sveltejs/svelte/blob/svelte@5.57.0/packages/svelte/src/internal/client/dom/elements/transitions.js#L370-L380)）。
- 推论：`duration: 0` = 立即移除 + 仍派发 `introstart/introend` 或 `outrostart/outroend`；**在无 WAAPI 的 jsdom 里也安全**（不会走到 `element.animate`）。`【源码】`
- `transition:`（双向、可反向）vs `in:`+`out:`（各自单向、不可反向）：官方文档明确 in/out「not bidirectional」，out 被中止则重头再来（[in-and-out](https://svelte.dev/docs/svelte/in-and-out)）。流式增删场景建议 `transition:`。`【文档】`

**1.2 删除项/新增项的判定时序（源码级）。**
- 删除项：`pause_effect` 收集该 effect 子树上的 transition，逐个 `transition.out(check)`，**全部完成后**才 `destroy_effect`（真正摘 DOM）（[effects.js#L616-L637](https://github.com/sveltejs/svelte/blob/svelte@5.57.0/packages/svelte/src/internal/client/reactivity/effects.js#L616-L637)）。out 期间元素 `inert = true`（[transitions.js#L275](https://github.com/sveltejs/svelte/blob/svelte@5.57.0/packages/svelte/src/internal/client/dom/elements/transitions.js#L275)）。
- keyed each 的一次更新顺序：按 key 复用 effect、找出待销毁项 → **仅 `animate:` 指令启用时**：先对全部项 `measure()`、再对删除项 `measure()+fix()` → `pause_effects`（out 开演）→ **microtask** 里对存活项 `apply()`（FLIP）([each.js#L466-L479](https://github.com/sveltejs/svelte/blob/svelte@5.57.0/packages/svelte/src/internal/client/dom/blocks/each.js#L466-L479)、[#L610-L657](https://github.com/sveltejs/svelte/blob/svelte@5.57.0/packages/svelte/src/internal/client/dom/blocks/each.js#L610-L657)）。
- 新关键帧本身在 `queue_micro_task` 里落地（[transitions.js#L393](https://github.com/sveltejs/svelte/blob/svelte@5.57.0/packages/svelte/src/internal/client/dom/elements/transitions.js#L393)）→ `await tick()` 后不要假定动画已建；用 `introend/outroend` 或 rAF 对齐。`【源码】`
- 首挂不播 intro：局部 intro 只在所属 block 已跑过（`REACTION_RAN`）时启动，否则只在 `|global` 时启动（[transitions.js#L304-L318](https://github.com/sveltejs/svelte/blob/svelte@5.57.0/packages/svelte/src/internal/client/dom/elements/transitions.js#L304-L318)）。→ **首屏/历史态天然瞬现；但别给节点加 `|global`**，否则首屏全播（与 G9 冲突）。`【源码】`
- 整块（CanvasView/外层 `{#if}`）被销毁时，局部 transition 不播：`pause_children` 只对根层传 `local=true`，后代传 `false`（[effects.js#L644-L676](https://github.com/sveltejs/svelte/blob/svelte@5.57.0/packages/svelte/src/internal/client/reactivity/effects.js#L644-L676)）。`【源码】`+[文档](https://svelte.dev/docs/svelte/transition)（local 定义）。
- 时长回调：**无内建 promise**；只有元素上的 `introstart/introend/outrostart/outroend` 事件，且是 `new CustomEvent(type)`（不冒泡，只能挂元素本身）（[transitions.js#L17-L21](https://github.com/sveltejs/svelte/blob/svelte@5.57.0/packages/svelte/src/internal/client/dom/elements/transitions.js#L17-L21)、[#L255-L288](https://github.com/sveltejs/svelte/blob/svelte@5.57.0/packages/svelte/src/internal/client/dom/elements/transitions.js#L255-L288)）。库可自建 action 听 `outroend`，或按自己返回的 duration 计时兜底。`【源码】`

**1.3 外部整包替换（`applyExternalGraph` → `graph = controller.getState()`）：可靠。**
- 本仓 `applyExternalGraph` 先把整图 **diff 成 change set**（「同值客不入单」，未变项零扰动），再走 `mutate` 换新图对象并 `notify()`（`src/kernel/external-diff.ts:1-8,47`、`src/svelte/controller.ts:345-350`）。`【本仓】`
- 订阅回调重新赋值 `graph`（`src/svelte/CanvasView.svelte:122-133`），`{#each graph.nodes as node (node.id)}`（`src/svelte/CanvasNodes.svelte:89`）按 id 对账 → 删除项走 1.2 的 out 流程。**key 是 id，不是对象引用**，所以整包替换不影响识别。`【本仓】`
- 同一次更新里「删掉又加回同一个 id」= keyed reconcile 直接复用 effect，**不触发退场/进场**。`【推断，基于 each.js reconcile 结构】`
- 淡出途中同 id 重新出现：`resume_effect` → `transition.in()` 从当前 t **反向**播；该 key 在 effect 真正销毁前仍留在 each 的 `items` 里（`items.delete` 在 branch teardown，[each.js#L691-L701](https://github.com/sveltejs/svelte/blob/svelte@5.57.0/packages/svelte/src/internal/client/dom/blocks/each.js#L691-L701)）→ **不会出现同一 id 两个 DOM 节点**，也不会重新播一遍进场。`【源码】`
- 注意外部门语义「册上没有=删除」：残缺全量会触发批量退场，所以关闭档（duration 0）必须真的同步。`【本仓】`

**1.4 `animate:` 指令：不适合画布节点。**
- 要求 keyed each + 直接子元素；**只在重排时**播，增删不播（[animate 文档](https://svelte.dev/docs/svelte/animate)）。`【文档】`
- 源码：启用后每次更新对**所有**项做 `getBoundingClientRect()`（[each.js#L466-L479](https://github.com/sveltejs/svelte/blob/svelte@5.57.0/packages/svelte/src/internal/client/dom/blocks/each.js#L466-L479)）；`fix()` 发现元素上有任何动画就直接跳过（[transitions.js#L131-L136](https://github.com/sveltejs/svelte/blob/svelte@5.57.0/packages/svelte/src/internal/client/dom/elements/transitions.js#L131-L136)）。`【源码】`
- 本仓节点是绝对定位 + 坐标来自数据：数组顺序变但 `left/top` 不变 → rect 不变 → 不产生动画，白付 O(n) 布局读。**结论：不进 API。**`【推断】`

### 2. WAAPI（`Element.animate`）

**2.1 能力面。**
- `Element.animate(keyframes, options)` 返回 `Animation`；`finished` 正常结束 resolve；`cancel()` 使 `finished` 以 **AbortError** reject、`playState → "idle"`、`currentTime → null`；`pause()/play()/playbackRate/currentTime` 均可控（[Element.animate](https://developer.mozilla.org/en-US/docs/Web/API/Element/animate)、[Animation.cancel](https://developer.mozilla.org/en-US/docs/Web/API/Animation/cancel)、[Web Animations §4.4.11/§4.4.14](https://www.w3.org/TR/web-animations-1/#the-current-finished-promise)）。`【文档+规范】`
- 关键帧属性名 camelCase（`strokeDashoffset`），支持 `offset/easing/composite`（[Keyframe Formats](https://developer.mozilla.org/en-US/docs/Web/API/Web_Animations_API/Keyframe_Formats)）。`【文档】`
- **Svelte 的 transition 本身就是 WAAPI**：`css` 被拆成关键帧后 `element.animate(keyframes, {duration, fill:'forwards'})`（[transitions.js#L393-L484](https://github.com/sveltejs/svelte/blob/svelte@5.57.0/packages/svelte/src/internal/client/dom/elements/transitions.js#L393-L484)）。→ **绝对不要用 `el.getAnimations()` 去 cancel Svelte 的动画**：Svelte 靠 `onfinish` 收尾/删 DOM，外部 cancel 不触发 onfinish，effect 会永久 INERT、元素永挂（源码只注册 onfinish，无 oncancel）。`【源码+推断，高危】`

**2.2 节点 wrapper：可行且无冲突。**
- 本仓节点定位是 `left/top`（`src/svelte/CanvasNodes.svelte:106-109`），`transform` 空着 → 进场/退场直接动 `transform`+`opacity` 即可，不与定位打架。反例：Svelte Flow 用 `style:transform="translate(x,y)"` 定位（[NodeWrapper.svelte#L274](https://github.com/xyflow/xyflow/blob/c4fdcb1150e247b715545fc1b045a213daed37ce/packages/svelte/src/lib/components/NodeWrapper/NodeWrapper.svelte#L274)），动画就得再套一层或用 `composite:'add'`。`【本仓+源码】`

**2.3 边生长（`stroke-dasharray`）：可行，但有一个单位坑必须先钉死。**
- 本仓每条边（含四型形状、跨线桥）都是**单个 `<path>` 的单个 `d` 串**（`src/svelte/link-render.ts` 的 `edgePathD`；`src/svelte/edge-jump-path.ts:22-33`），适合 dash 揭示；箭头是**另一条 path**（`src/svelte/CanvasLinks.svelte:74-83`），需要单独的延迟淡入。`【本仓】`
- `stroke-dashoffset` 是 CSS 属性、按计算值动画，可用 WAAPI 关键帧（[MDN stroke-dashoffset](https://developer.mozilla.org/en-US/docs/Web/CSS/stroke-dashoffset)）。`【文档】`
- **坑**：SVG WG 裁定 `vector-effect="non-scaling-stroke"` 下**所有 stroke 属性（含 dasharray/dashoffset）都在 host space 计算**，并明确承认这会打乱「长度=路径长度」的 draw-on 手法（[w3c/svgwg#323](https://github.com/w3c/svgwg/issues/323)）。本仓边全部带这个属性（`src/svelte/CanvasLinks.svelte:71`）→ dash 长度**不是路径的用户单位长度**；若 host space 计入 `.fl-world` 的 CSS scale（见 5.4），则等于用户长 × scale。`【源码+规范讨论】`
- 两条落地式：
  - **A（保 vector-effect）**：给 path 加 `pathLength="1"`（把距离计算标定为 1，[MDN pathLength](https://developer.mozilla.org/en-US/docs/Web/SVG/Reference/Attribute/pathLength)），host 长 = `viewport.scale`；`dasharray = scale`、`dashoffset: scale → 0`。缩放中途变化要按比例换算或直接取消。
  - **B（去 vector-effect + 描边宽 1/scale 补偿）**：则 dash 在用户单位，`pathLength=1` + `dasharray 1` + `dashoffset 1 → 0`，**与缩放无关、无需测量**。箭头已有「按镜头 1/scale 折算世界长」的先例（`src/svelte/CanvasLinks.svelte:37-42` 贯入 scale、`src/svelte/link-render.ts` 出几何），B 与现风格一致。`【推断，需 06 实测】`
- 内建 `draw()` 不建议用：它直接 `node.getTotalLength()`（[transition/index.js#L197-L221](https://github.com/sveltejs/svelte/blob/svelte@5.57.0/packages/svelte/src/transition/index.js#L197-L221)），既没按 vector-effect/缩放折算，**jsdom 也未实现 `getTotalLength()`**（WPT `SVGPathElement.getTotalLength-01.html` 在 jsdom 标 `Not implemented`，[jsdom to-run.yaml](https://github.com/jsdom/jsdom/blob/v30.1.3/test/web-platform-tests/to-run.yaml)）→ 不可测、且必然要自己算长度。`【源码+推断】`

**2.4 合成与性能。**
- `transform` 是可合成属性（层提升后可 GPU 动画，[MDN 动画性能](https://developer.mozilla.org/en-US/docs/Web/Performance/Guides/CSS_Javascript_animation_performance)、[will-change](https://developer.mozilla.org/en-US/docs/Web/CSS/will-change) 以 transform/opacity 为例）；`stroke-dashoffset` 是绘制属性，只能主线程重绘。`【文档+推断】`
- world 层 `transform: translate/scale` 是祖先变换，子元素各自动画互不冲突；但整棵树被提升为一个图层，**镜头缓动每帧改 world transform = 整棵栅格重绘**，比节点合成动画贵；不要给大量节点常驻 `will-change`（内存/图层成本，文档明确要求动画前加、结束撤）。`【推断，06 实测】`

### 3. `prefers-reduced-motion`

- Svelte **没有自动处理**；文档明确：transition 由 WAAPI 驱动，CSS 的 `@media (prefers-reduced-motion: reduce)` 把时长清零**对它们无效**；官方给的姿势是 `prefersReducedMotion`（`svelte/motion`，5.7.0+）写进参数（[transition 文档](https://svelte.dev/docs/svelte/transition)、[svelte-motion](https://svelte.dev/docs/svelte/svelte-motion#prefersReducedMotion)）。`【文档】`
- 实现是 `new MediaQuery('(prefers-reduced-motion: reduce)')`，**模块求值时**就 `window.matchMedia(...)`（[motion/index.js](https://github.com/sveltejs/svelte/blob/svelte@5.57.0/packages/svelte/src/motion/index.js)、[media-query.js](https://github.com/sveltejs/svelte/blob/svelte@5.57.0/packages/svelte/src/reactivity/media-query.js)）；`svelte/reactivity` 的 server 入口有桩（`current=false`）。jsdom **未实现 `matchMedia`**（`lib/jsdom/browser/Window.js` 无此 API；WPT `matchMedia*` 在 jsdom 标 fail/Not implemented；本仓 `src/svelte/export-actions.ts:158` 已有同结论注释）→ 测试环境里它要么恒 false、要么在解析到 browser 条件时抛，**不能作为可测面**。`【源码+推断】`
- 建议：库内**不在模块顶层 import 它**；把「系统偏好」做成可注入探针（默认 `typeof matchMedia === 'function' && matchMedia(...).matches`），并提供 `mode: 'system'` 档；默认 `none`（零变化）。"宿主整体关闭"（历史瞬现）与"用户偏好"是两个开关，不要合并。`【推断】`

### 4. 同类库的形态

**React Flow / Svelte Flow（xyflow）**
- **没有节点/边进出场原语**：React/Svelte 组件目录 grep `transition` 0 命中，节点集变了就直接挂/卸。`【源码】`
- `animated` 边 = CSS 无限跑马灯：`stroke-dasharray: 5; animation: dashdraw .5s linear infinite`（[init.css#L134-L137](https://github.com/xyflow/xyflow/blob/c4fdcb1150e247b715545fc1b045a213daed37ce/packages/system/src/styles/init.css#L134-L137)、[#L333-L337](https://github.com/xyflow/xyflow/blob/c4fdcb1150e247b715545fc1b045a213daed37ce/packages/system/src/styles/init.css#L333-L337)）——不是生长揭示、不可 await。`【源码】`
- 边「流动/生长」由示例手搓：SMIL `<animateMotion>` 或 WAAPI `offset-path/offsetDistance`（[Animated Edges 示例](https://reactflow.dev/examples/edges/animating-edges)）。`【文档】`
- 镜头：`fitView/setViewport/setCenter` 收 `{duration, ease, interpolate}`，返回 **`Promise<boolean>`**，内部 d3-transition，`on('end')` 时 resolve（[fit-view-options](https://reactflow.dev/api-reference/types/fit-view-options)、[utils.ts#L26-L35](https://github.com/xyflow/xyflow/blob/c4fdcb1150e247b715545fc1b045a213daed37ce/packages/system/src/xypanzoom/utils.ts#L26-L35)、[XYPanZoom.ts#L104-L113](https://github.com/xyflow/xyflow/blob/c4fdcb1150e247b715545fc1b045a213daed37ce/packages/system/src/xypanzoom/XYPanZoom.ts#L104-L113)、[Svelte Flow 签名](https://github.com/xyflow/xyflow/blob/c4fdcb1150e247b715545fc1b045a213daed37ce/packages/svelte/src/lib/hooks/useSvelteFlow.svelte.ts#L123)）。**坑**：d3-zoom 在滚轮/拖拽时 `interrupt(this)`，而 d3-transition 打断时派发的是 `interrupt` 而非 `end`（[zoom.js#L256,L282,L335](https://github.com/d3/d3-zoom/blob/v3.0.0/src/zoom.js)、[interrupt.js](https://github.com/d3/d3-transition/blob/v3.0.1/src/interrupt.js)、[schedule.js#L141](https://github.com/d3/d3-transition/blob/v3.0.1/src/transition/schedule.js#L141)）→ xyflow 把 resolve 绑在 `'end'` 上，用户接管镜头时这个 promise **会悬空**。`【源码】`
- 形态：声明式 props + 命令式 promise 方法；**没有统一动画序列抽象**，编排靠宿主 await。`【源码】`

**LiteGraph.js**
- 立即模式 canvas，增删节点/边无动画（`LGraph.add/remove` 直改数组，[litegraph.js#L1469](https://github.com/jagenjo/litegraph.js/blob/master/src/litegraph.js#L1469)、[#L1548](https://github.com/jagenjo/litegraph.js/blob/master/src/litegraph.js#L1548)）；`centerOnNode`/`setZoom` 瞬时（[#L7656-L7673](https://github.com/jagenjo/litegraph.js/blob/master/src/litegraph.js#L7656-L7673)、[#L7701](https://github.com/jagenjo/litegraph.js/blob/master/src/litegraph.js#L7701)）。`【源码】`
- 维护版才加镜头动画：`animateToBounds(bounds, {duration=350, zoom=0.75, easing})`，手写 rAF 缓动，**无 Promise、无取消**（再调一次=两个循环并存）（[DragAndScale.ts#L15-L22](https://github.com/Comfy-Org/litegraph.js/blob/master/src/DragAndScale.ts#L15-L22)、[#L220-L293](https://github.com/Comfy-Org/litegraph.js/blob/master/src/DragAndScale.ts#L220-L293)、[LGraphCanvas.ts#L7797-L7818](https://github.com/Comfy-Org/litegraph.js/blob/master/src/LGraphCanvas.ts#L7797-L7818)）。`【源码】`
- 形态：纯命令式，无序列、无 await。`【源码】`

### 5. 结论面：给 05 号票（动画钩子 API）

**5.1 候选与推荐**
- A 纯声明式（`CanvasView` 的 `animation` 配置）：不足以满足「可序列化」——Svelte transition 没有 promise，编排只能靠事件/计时猜。
- B 纯命令式（`controller.animate(plan): Promise`）：拿不到退场——图状态已删，只有 Svelte 的 keyed each 能让 DOM 比状态多活一个过渡。
- **推荐 C＝分层混合**：
  - **内核（纯函数，jsdom 可测）**：id 差集已有现成 `diffExternalGraph`（`src/kernel/external-diff.ts:47`）；再加一个「时间线编译器」把 `plan + config` 编译成 `{kind, id, delay, duration, easing}[]`；镜头 tween 用纯函数 `lerpViewport(from,to,t)`（`centerViewportOn` 已在 `src/kernel/viewport.ts:48`）。
  - **渲染层（DOM）**：新增/退场用 keyed each 的 `transition:`（唯一能延迟删 DOM 的机制）；边生长与镜头用库自有 WAAPI/rAF（可 await）。延迟/时长全部来自同一份编译结果。
  - **对外**：`animation` 配置（默认 `none`，零变化）+ `controller.animate(plan): Promise` 编排壳。
- 类型草图：
  ```ts
  type AnimationMode = 'none' | 'full' | 'system';
  type AnimStep =
    | { kind: 'edges-grow'; edgeIds?: readonly string[] | 'added'; duration?: number }
    | { kind: 'nodes-in';   nodeIds?: readonly string[] | 'added'; delay?: number; duration?: number }
    | { kind: 'camera';     viewport: CanvasViewport; duration?: number };
  controller.animate(steps: readonly AnimStep[], opts?: { signal?: AbortSignal }):
    Promise<{ completed: number; aborted: boolean }>;
  ```
- 编排最小面只有四种 kind：`edges-grow` / `nodes-in` / `nodes-out`（隐式，由 keyed each 的 out 承担）/ `camera`。「边生长 → 节点淡入 → 镜头跟随」= **同一条时间线上的三个 offset**（例如 grow@0、nodes@D1、camera@D1+D2），不是三个 await 链——Svelte 的 transition 支持 `delay`，直接吃编译出的 offset，天然可序列化且可预计算。`【文档+推断】`
- 缺口（实装票要补）：`'added'` 目前没有现成通道——`diffExternalGraph` 是纯函数但 controller 不暴露「上一次变化单」。要么 controller 记下最后一次 change set，要么 `animate()` 只收显式 id 名单（更简单、零状态）。`【本仓】`

**5.2 边界清单（05 要逐条定）**
- `duration: 0` 必须真同步（`transitions.js:370`），保证 G9 历史瞬现已及 jsdom 测试零 WAAPI。
- 无 WAAPI（jsdom）/无 matchMedia：库内统一入口降级为 duration 0，不抛。
- 中途重加同 id：反向播放（不重播）；同批删+加：无动画。`【源码】`
- 画布整体卸载：局部 transition 不播，`outroend` 不会来 → 退场 promise 用 duration 计时兜底，别只等事件。`【推断】`
- 用户接管镜头：wheel/pointerdown 取消 rAF 相机 tween，`animate()` **resolve `{aborted:true}`**（不要 reject，避免宿主吞错路径）；**别学 xyflow 把 resolve 绑在 d3 的 `'end'` 上**——用户打断时它派发 `interrupt`，promise 会永远悬空（见 4）。
- 箭头与边路径是两个元素：同一 delay/duration 或箭头延迟到 `duration` 结束时淡入，否则箭头孤悬。
- 宿主 CSS 的 `opacity`（focus/dim，07 号票）：WAAPI 关键帧 fill forwards 期间会压过宿主 class；动画结束即撤，别让过渡常驻。
- 边 `d` 在生长期间重算（拖节点/桥接变化）：方案 A 的 scale 需重算，方案 B 的归一化揭示对 `d` 变化免疫。`【推断】`
- 不用 `animate:`（见 1.4）；不给节点加 `|global`（见 1.2）。

**5.3 测试切分**
- node 环境：时间线编译器、id 差集、viewport 插值、abort 状态机（全纯函数）。
- jsdom：`mode:'none'` 下「无 `element.animate` 也不抛、DOM 同步增删」；`duration: 0` 路径仍会**同步**派发 `outrostart/outroend`（`transitions.js:370-380` 的 `on_finish`），可据此断言删除顺序；断言同一次 flush 结束后退场元素已不在 DOM。
- 真手感（缓动、时长、dash 单位归属 A/B）→ 06 号票原型，不在单测里假装。

**5.4 未能从一手来源核实 / 待 06 实测**
- `vector-effect="non-scaling-stroke"` 与 **CSS 祖先 transform**（`.fl-world`）的 host space 边界：SVG WG 只给出「最外层 SVG viewport / context boundary」的定义与「stroke 属性全部按 host space」的裁定，浏览器是否把 HTML 祖先的 CSS transform 计入未在规范中明说；方案 A 的 `dasharray = scale` 必须在 06 用原型逐缩放比实测。`【未核实】`
- 本仓 jsdom 测试里 `svelte/motion` / `svelte/reactivity` 实际解析到 browser 条件还是 server 桩（决定 `prefersReducedMotion` 导入是抛还是恒 false）：需一条 5 行实验钉死；无论哪种都拿不到真实媒体查询。`【未核实】`
