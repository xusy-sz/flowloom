Status: open
Type: task
Blocked by: 21（已 resolved）；顺序边 11, 12, 13, 14, 20
AFK

# 实装：抬升查看浮层

## Question

按 21 号票 `## Answer` 实装抬升查看浮层（21 已定：库内卫星模态对话框、content 档专属、B 真 FLIP）：

1. 库内卫星模态对话框：背板 + 细节卡（`role=dialog` / `aria-modal` / `aria-labelledby` / 焦点陷阱 / 焦点归还画布根）；卡片标题条 32 + 内容区，按内容区比例装 `maxSize`（缺省 560×420，margin 24），视口居中。
2. 触发：只读内建双击/Enter（`onNodeDoubleClick` 钩子优先）；可编辑只走 `controller.lift(id)`；只对 content 档；单击/Tab/框选/多选不开卡。
3. 与 19/20 的档位收口：底层保持当前档、抬升节点豁免「选中回全量」、`LodOptions.selectionFull`（缺省 true；观察窗 false）。
4. 内容组件第二次挂载（`NodeContentProps` 加 `lod:'full'` / `readOnly`，按 `liftedId` 键控、卸旧挂新）、07 focus/dim 不落卡片、08 只读、09 剔除不 pin/不计挂载数。
5. 动画走 05 v2 的 `lift` 独立频道：`flip` 缺省、640ms、spring（`ANIM_EASING.spring`）、退场 160ms 不 await；`lift()` 返回开场 run 的 `Promise<AnimationResult>`（无 reject；`noop`/`aborted`/`superseded`/`disposed`/`instant`）。
6. 收起契约（21 §5）：Esc / 点背板 / 用户视口手势关并吞手势；数据与程序化视口变化不关；无钉住；节点删除/切容器瞬时收场；焦点归还。
7. 测试：几何/起点/配置纯函数；jsdom 触发矩阵、dialog 焦点、收起、低配、只读、剔除、换节点键控、开/关往返无泄漏、`data-fl-lift*` 与 id 唯一；文档新节；`npm run check` 全绿；`dist` 本票不重建。
8. `playground/` 演示：原型 `lift-proto.*` 保留为调参台种子；17 验收页按 21 定稿接线。

12 提供频道/run 核心与 v2 配置解析；14 提供只读姿态；20 提供 `selectionFull` 与抬升豁免——三条边已补。
