Status: resolved
Type: task
Blocked by: 19（已 resolved）；顺序边 11, 12, 13, 15
AFK
Resolved: 2026-10-30

# 实装：缩放档低配渲染

## Question

按 19 号票 `## Answer` 实装缩放档低配（15 的剔除先落地——低配节点仍走剔除矩形与钉住集）：

1. 档位解析纯函数（kernel：scale → 档位；阈值可配，缺省见 19）。
2. 渲染层低配分支：`CanvasNodes` / `CanvasLinks` 接档位参数；数据属性钩（`data-fl-lod` 类）按 19 定稿。
3. 覆盖规则：选中 / 标题编辑目标 / 宿主 `fullIds` 回全量；钉住、连线/reroute 手势、
   focus/dim、动画 run 不回（口径见 19 §4）。
4. 与 05 动画、07 focus/dim、09 剔除的接缝收口。
5. 测试：阈值边界、覆盖规则、换档往返无泄漏；压力页扩档读数；文档新节。
6. `npm run check` 全绿；`dist` 本票不重建。

## Notes（2026-10-30，21 号票扩展）

`LodOptions` 加 `selectionFull?: boolean`（缺省 true = 19 零变化；false = 选中只保留选中视觉）；全量公式加抬升节点豁免：

```
full = (selected.has(id) && selectionFull !== false && id !== liftedId)
    || titleEdit.open?.nodeId === id
    || hostFullIds.has(id)
```

`liftedId` 读 controller 的 lift 侧车（22 接线）；20 一并实装该开关与豁免。细节见 21 Answer §6。

## Answer（2026-10-30）

按 19 §1–§9 落地；`npm run check` 全绿（1105/1105，新测 24 面），`dist` 未重建。

**1. kernel `src/kernel/lod.ts`（纯 TS，已进 barrel）**

- `LodTier = 'full' | 'mid' | 'low'`；`ResolvedLodThresholds { lowBelowScale, midBelowScale: number | false }`。
- `resolveLodThresholds(opts?)`：缺省 0.3 / 0.6；非有限/负阈值回落缺省；`midBelowScale:false` 两档；归一后 `mid<=low` 关闭中间档；不抛。
- `resolveLodTier(scale, thresholds)`：闭区间 `scale<=low → low`；`mid!==false && scale<=mid → mid`；否则 full；`scale` 非有限/≤0 → full（fail-open）。无上限（阈值高于视口上限=常驻低配）。
- 导出 `LOD_DEFAULT_LOW_BELOW_SCALE` / `LOD_DEFAULT_MID_BELOW_SCALE`。

**2. props 与接线**

- 新 `src/svelte/lod-props.ts`：`LodOptions { lowBelowScale?, midBelowScale?: number | false, fullIds?, selectionFull? }` + `LodProp = boolean | LodOptions`（零 kernel 依赖）；`CanvasView` 新 prop `lod?: LodProp`；`flowloom/svelte` barrel 导出两类型。无 controller 面（无 `setLod`/`getLod`）。
- 新 `src/svelte/lod-view.svelte.ts`：`$derived` 单点解析——关档零成本；开档 = `resolveLodTier(viewport.scale, resolveLodThresholds(opts))` + 覆盖集一次算成 `Set`。多画布各自解析，无共享模块态。
- 覆盖公式（21 §6）：`full = (selected && selectionFull !== false && id !== liftedId) || titleEdit.open?.nodeId === id || hostFullIds.has(id)`；抬升 seam=`controller.getLiftedId?.()`（窄本地接口读取，方法不存在=undefined；未新增任何 lift 方法/模块）。侧车不是反应式值，`lod-view` 经 controller 通知刷新抬升镜像后再由 `$derived` 重算——22 加方法+发通知即生效。
- `data-fl-lod`：节点根=实际档位（含覆盖）；`.fl-edges` svg 根=基准档。不传 `lod` → 无该属性、DOM 逐字同今天。

**3. 档位渲染（19 §3）**

- 全量档逐字如旧；中间档=标题条（含徽章）+ 内容组件（`lod:'mid'`）+ 进度条，无端口行/widget 行/chevron；低配档根零子元素（`childElementCount===0`），仅加 `fl-node-lod-low`（`box-shadow:none`），其余视觉全宿主 CSS。
- 根契约三档一致：`.fl-node` / `data-fl-node`/`data-fl-type` / DOM id / `role="group"` / `aria-label` / `--fl-node-cat` / 选中类 / `fl-node-rich` / `fl-node-content` / 状态 `data-fl-state-*` / focus-dim / 只读画布根——只减子树不减根。几何、命中、边锚点零改。
- `NodeContentProps` 加 `lod?: 'full' | 'mid'`（无 `'low'`；低配不挂组件，回全量传 `'full'`）。
- 拆件：`NodePortRows.svelte` / `NodeWidgetRows.svelte`（`CanvasNodes` 守 400 行红线，盒模型静态测试扫描面随之扩展）。

**4. 边与配件（19 §5）**

- 低配档=骨架：每边保留 `<path>`（形状/`data-fl-edge`/高亮类不变，无桥时 `d` 与全量档逐字相同）；无箭头、无中继点、无跨线桥，`detectEdgeJumps` 不执行；端口点只给逐节点回全量集。中间档与全量档逐字相同；线宽不变。
- `link-render` extras 加 `lod` / `lodFullNodeIds`；`LinkEdgeView.arrow` 变可选（`export-image` 加全量守卫）。低配无回全量节点时端口点展开整体短路。
- 换档不新开 run：节点根 keyed 不重挂，仅子树增减（shim 动画探针零调用 + `runOf('graph')` 空验证）。

**5. 与剔除（19 §6）**

- 剔除决定成员、LOD 决定保真度：`data-fl-mounted-*` 与纯 `visibleNodes` 结果一致、不随档位变；`fullIds` 只对已挂载节点生效（圈外点名不挂——有测试）。

**6. 测试（19 §8 A–E）**

- A（kernel 7）：0.61/0.6/0.31/0.3/0.29 边界、两档 0.31/0.3、可配阈值、强制低配、NaN/Infinity/0/负 scale、NaN/负阈值、mid<=low、0 阈值合法。
- B（jsdom 4，3000 节点/1280×800/scale 0.2/cull+lod）：逐节点 `data-fl-lod='low'`、根零子树与类别色/几何/aria/状态/focus/readOnly 根契约；内容组件/`[data-fl-node-content]`/徽章/进度/端口行/widget/chevron 0；边路径数=挂载边数、`data-fl-edge` 逐边、无箭头/中继点/端口点/桥（spy 零调用）、无桥 `d`=全量档；挂载数=纯剔除结果；不传 lod 无 `data-fl-lod` 且行块/内容照旧。
- C（jsdom 9）：选中→标题条+内容+`lod='full'`、取消回块；标题编辑目标与 `fullIds` 回全量；`selectionFull:false` 选中仍低配；`getLiftedId` 存在时抬升节点豁免；`fullIds` 不强制挂载；中间档形状与内容组件 `lod:'mid'`、进度保留；0.2↔0.8 十次往返——元素数/挂载/内容组件回基线、根不重挂、内容组件挂卸 1:1、DOM id 唯一、无 `Element.animate` 调用与 graph run；`lod:false`/两档/强制低配。
- D：`playground/lod.html`（5000 节点+约 8400 边、内容型/控件型两预设）——剔除/缩放档开关、低配/中间阈值滑杆、缩放控制、逐档/内容组件/边配件/DOM/平移帧 p95/换档耗时读数、全量→低配降幅门槛（内容 70% / 控件 90%）与往返回基线；挂 `hub.html`。
- E：`docs/usage.md` + `.en.md` 新节、API props 行、演示页清单；`CHANGELOG.md`「未发布」；`npm run play:build` 通过（lod 页另以临时 config 单独构建验证）。

**7. 边界/偏差记录**

- 低缩放/`Ctrl+A`/无回差/hover 不回全量/边配件无配置开关/按 scale 不按节点数——按 19 §9 记录，无额外开关。
- `CanvasViewBoxModel` 静态几何测试改为扫描 `NodePortRows`/`NodeWidgetRows`（行块抽件后的同一红线）。
- `dist` 未重建（18 统一）；未触碰 map/其他票。
- 给 22 的公共面：`LodOptions.selectionFull`（缺省 true 零变化）、`controller.getLiftedId?()` 读取缝（22 加方法+通知即生效，无需改 `CanvasView`）、`data-fl-lod` 实际档位钩、`NodeContentProps.lod`、`LodOptions.fullIds`。

