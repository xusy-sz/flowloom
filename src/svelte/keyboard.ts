/** CanvasView 键盘桥（票 50 自组件搬出守 400 行红线——context-menu.ts 卫星接线
 * 先例同款）：key-down/key-up/blur 三处理器的单点。四道次序（票 47 裁 7+裁 5+
 * 票 03 Esc 分层）：①键盘隔离守卫——起自控件域（data-fl-satellite/widget）的键
 * 不进命令接线与派发环（isIsolatedEventTarget 双保险：常态包裹层自吞之外、panYield
 * 让位态包裹层整撤后仍拦——Tab 绑定后输入框 Tab 被吞=表单不可用的防线收口；失焦
 * 保护=画布根 blur 已派发空格 key-up，卡态无门）；①′plain Esc 分层——手势/选区走
 * 既有取消路（不拦截），菜单开面期归关菜单（不拦截，让派发环旁路收口），都无则
 * 消费并向前出口（宿主改绑后归属宿主）；②空格模式态
 * 方向键=机内平移直落（混合缝位：模式态归机不归命令表，命令表 nudge 不触发）；
 * ③命令注册制键位（票 14 接线原样）；未命中回落归一化派发管线（交互机语义原样）。 */
import type { CanvasController } from './controller';
import type { KeyCombo, ViewportMachineState } from '../kernel/index';
import { BUILTIN_COMMANDS } from './command-actions';
import { canvasGestureActive } from './canvas-gesture';
import { isIsolatedEventTarget } from './satellite';
import { comboFromKeyboardEvent, handleCommandKey } from './keybindings';
import { normalizeKey } from './input-normalize';

/** plain Esc 组合键（分层判定键——与默认键位表同形）。 */
const PLAIN_ESCAPE: KeyCombo = { key: 'escape', ctrl: false, alt: false, shift: false };

/** DOM 事件是否 plain Esc（无 Ctrl/Alt/Meta/Shift——带修饰的 Esc 不归分层）。
 * DOM→组合键域走 keybindings 单点（Meta 归一进 Ctrl——不手抄修饰键映射）。 */
function isPlainEscape(e: KeyboardEvent): boolean {
  const combo = comboFromKeyboardEvent(e);
  return (
    combo.key === PLAIN_ESCAPE.key &&
    combo.ctrl === PLAIN_ESCAPE.ctrl &&
    combo.alt === PLAIN_ESCAPE.alt &&
    combo.shift === PLAIN_ESCAPE.shift
  );
}

/** 宿主是否接管 plain Esc：组合键已改绑到非内建取消命令。未绑仍走出口分层
 * （spec §5.1「或该组合键未绑定」）。 */
function hostOwnsPlainEscape(controller: CanvasController): boolean {
  const binding = controller.commands.match(PLAIN_ESCAPE);
  return binding !== undefined && binding.commandId !== BUILTIN_COMMANDS.cancelGesture;
}

/** plain Esc 三层（票 03）：有手势→既有取消手势路；无手势有选区→既有清选区路
 * （两者都不拦截，照常落命令表/派发环）；都无→消费并执行向前出口，不碰选区。
 * repeat 只消费不执行（出口键防抖）；返回 true=本层已消费。 */
function handlePlainEscapeLayer(e: KeyboardEvent, controller: CanvasController): boolean {
  if (canvasGestureActive(controller)) return false;
  // 选区非空（节点或边，票 13 双集）→既有清选区路；都空才向前出口
  const selection = controller.getSelectionState();
  if (selection.selected.size > 0 || (selection.edges?.size ?? 0) > 0) return false;
  e.preventDefault();
  if (!e.repeat) controller.commands.executeCommand(BUILTIN_COMMANDS.exitCanvas);
  return true;
}

/** plain Esc 分层总入口（抽件守复杂度）：非 plain/宿主已接管返回 false 交命令表；
 * 菜单开面期返回 false——Esc 归 dispatch-loop 旁路关菜单（不复位到出口；命令表里
 * 的 Esc 别名仍经派发环走到旁路，不在此抢）。否则交三层判定。 */
function handleEscapeLayers(e: KeyboardEvent, controller: CanvasController): boolean {
  if (!isPlainEscape(e)) return false;
  if (controller.getContextMenuState() !== undefined) return false;
  if (hostOwnsPlainEscape(controller)) return false;
  return handlePlainEscapeLayer(e, controller);
}

export interface KeyboardBridgeDeps {
  controller: CanvasController;
  /** 视口机状态镜像（组件 $state 订阅直写——事件处理器时点读当前值）。 */
  machine(): ViewportMachineState;
}

export interface KeyboardBridge {
  onKeyDown(e: KeyboardEvent): void;
  onKeyUp(e: KeyboardEvent): void;
  /** 画布失焦：浏览器不再投递 keyup——空格若仍按住会卡平移模式，失焦即视同松开。 */
  onBlur(): void;
}

export function createKeyboardBridge(deps: KeyboardBridgeDeps): KeyboardBridge {
  return {
    onKeyDown(e: KeyboardEvent) {
      if (isIsolatedEventTarget(e.target)) return; // ①隔离守卫（命令+派发环双不进）
      // ①′ plain Esc 三层（票 03）：只在 Esc 仍指内建取消（或未绑）时生效；宿主
      // 改绑后完全归宿主（不拦截，交命令表）。手势/选区两态不拦截=既有取消路原样。
      if (handleEscapeLayers(e, deps.controller)) return;
      if (e.key === ' ') e.preventDefault(); // 画布空格=平移模式，不滚动页面
      if (deps.machine().spaceDown && e.key.startsWith('Arrow')) {
        // ②空格模式态方向键=机内平移（镜头域）——绕命令表，防抖口径不辖（连续步进）
        e.preventDefault();
        deps.controller.dispatchInput(normalizeKey(e, 'key-down'));
        return;
      }
      if (handleCommandKey(e, deps.controller)) return; // ③命令注册制键位消费（票 14）
      deps.controller.dispatchInput(normalizeKey(e, 'key-down'));
    },
    onKeyUp(e: KeyboardEvent) {
      if (isIsolatedEventTarget(e.target)) return; // 守卫对称收口（key-up 亦不进派发环）
      deps.controller.dispatchInput(normalizeKey(e, 'key-up'));
    },
    onBlur() {
      deps.controller.dispatchInput({ type: 'key-up', key: ' ', modifiers: [] });
    },
  };
}
