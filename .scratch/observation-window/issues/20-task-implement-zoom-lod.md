Status: open
Type: task
Blocked by: 19（已 resolved）；顺序边 11, 12, 13, 15
AFK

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
