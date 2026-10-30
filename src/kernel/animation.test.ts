/** 动画内核·配置与时间线（票 12）：归一的缺省/守卫/clamp 与 05 §4 时间线逐式 ——
 * 纯函数面在 node 环境直测；镜头/几何函数见 animation-geometry.test.ts。 */
import { describe, expect, it } from 'vitest';
import {
  ANIMATION_CONFIG_VERSION,
  ANIMATION_DEFAULTS,
  compileEntryTimeline,
  resolveAnimationConfig,
  type AnimationConfig,
} from './animation';

describe('resolveAnimationConfig（配置归一）', () => {
  it('undefined 恒等于 ANIMATION_DEFAULTS（逐字段钉 06 定稿 + 21 lift 缺省）', () => {
    const resolved = resolveAnimationConfig();
    expect(resolved).toEqual(ANIMATION_DEFAULTS);
    expect(resolved).toEqual({
      version: 2,
      mode: 'full',
      entryDelay: 320,
      edge: { duration: 600, reveal: 'endpoint', easing: 'outCubic', arrowFade: 0.12 },
      node: {
        duration: 340,
        style: 'opacity',
        offset: 14,
        easing: 'linear',
        overlap: 0.35,
        stagger: 0,
        exitDuration: 340,
      },
      camera: {
        enabled: true,
        when: 'always',
        mode: 'zoom',
        scale: 0.86,
        anchor: 0.5,
        duration: 1000,
        easing: 'outCubic',
        delay: 'parallel',
        focusDuration: 460,
      },
      lift: { shape: 'flip', duration: 640, easing: 'spring', exitDuration: 160, fromScale: 0.94 },
    });
    expect(ANIMATION_CONFIG_VERSION).toBe(2);
  });

  it('缺省合并：只给一字段时其余面保持缺省（深合并非整段替换）', () => {
    const resolved = resolveAnimationConfig({ edge: { duration: 100 } });
    expect(resolved.edge).toEqual({ ...ANIMATION_DEFAULTS.edge, duration: 100 });
    expect(resolved.node).toEqual(ANIMATION_DEFAULTS.node);
    expect(resolved.camera).toEqual(ANIMATION_DEFAULTS.camera);
    expect(resolved.lift).toEqual(ANIMATION_DEFAULTS.lift);
  });

  it('枚举守卫：坏字面量逐字段回落缺省（词表宿主数据不设信）', () => {
    const resolved = resolveAnimationConfig({
      mode: 'blur',
      edge: { reveal: 'magic', easing: 'bounce' },
      node: { style: 'explode', easing: 'wobble' },
      camera: { when: 'sometimes', mode: 'tilt', easing: 'nope', delay: 'later' },
      lift: { shape: 'spin', easing: 'rubber' },
    } as unknown as AnimationConfig);
    expect(resolved).toEqual(ANIMATION_DEFAULTS);
  });

  it('数值 clamp：负时长归零、overlap/anchor/arrowFade 夹 [0,1]', () => {
    const resolved = resolveAnimationConfig({
      entryDelay: -50,
      edge: { duration: -5, arrowFade: 3 },
      node: { duration: -2, overlap: -0.5, stagger: -10 },
      camera: { duration: -1, anchor: 2, focusDuration: -3 },
      lift: { duration: -4, exitDuration: -6, fromScale: -0.5 },
    });
    expect(resolved.entryDelay).toBe(0);
    expect(resolved.edge.duration).toBe(0);
    expect(resolved.edge.arrowFade).toBe(1);
    expect(resolved.node.duration).toBe(0);
    expect(resolved.node.exitDuration).toBe(0); // 缺省跟随 duration（归零后仍 0）
    expect(resolved.node.overlap).toBe(0);
    expect(resolved.node.stagger).toBe(0);
    expect(resolved.camera.duration).toBe(0);
    expect(resolved.camera.focusDuration).toBe(0);
    expect(resolved.camera.anchor).toBe(1);
    const upper = resolveAnimationConfig({ node: { overlap: 4 }, camera: { anchor: -2 } });
    expect(upper.node.overlap).toBe(1);
    expect(upper.camera.anchor).toBe(0);
  });

  it('node.exitDuration 缺省跟随 node.duration；显式给值则独立', () => {
    expect(resolveAnimationConfig({ node: { duration: 900 } }).node.exitDuration).toBe(900);
    expect(
      resolveAnimationConfig({ node: { duration: 900, exitDuration: 120 } }).node.exitDuration,
    ).toBe(120);
    expect(resolveAnimationConfig({ node: { exitDuration: 0 } }).node.exitDuration).toBe(0);
  });

  it('version:1 旧配置接受并补齐 lift 缺省；非数坏值回落（NaN/Infinity 不设信）', () => {
    const legacy = {
      version: 1,
      edge: { duration: 300 },
      camera: { scale: NaN },
    } as unknown as AnimationConfig;
    const resolved = resolveAnimationConfig(legacy);
    expect(resolved.version).toBe(2);
    expect(resolved.edge.duration).toBe(300);
    expect(resolved.camera.scale).toBe(ANIMATION_DEFAULTS.camera.scale);
    expect(resolved.lift).toEqual(ANIMATION_DEFAULTS.lift);
  });
});

describe('compileEntryTimeline（入场时间线：纯算术三段偏移）', () => {
  it('缺省 + n=1：钉 06 的文字时间线（320–920 / 530–870 / 320–1320 / total 1320）', () => {
    const timeline = compileEntryTimeline(ANIMATION_DEFAULTS, 1);
    expect(timeline).toEqual({
      edgeStart: 320,
      edgeEnd: 920,
      nodeStart: 530,
      nodeSpacing: 0,
      nodeEnd: 870,
      camStart: 320,
      camEnd: 1320,
      total: 1320,
    });
  });

  it('camDelay 三档：parallel=edgeStart、afterEdges=edgeEnd、afterNodes=nodeEnd', () => {
    const config = resolveAnimationConfig();
    expect(
      compileEntryTimeline({ ...config, camera: { ...config.camera, delay: 'afterEdges' } }, 1),
    ).toMatchObject({ camStart: 920, camEnd: 1920, total: 1920 });
    expect(
      compileEntryTimeline({ ...config, camera: { ...config.camera, delay: 'afterNodes' } }, 1),
    ).toMatchObject({ camStart: 870, camEnd: 1870, total: 1870 });
  });

  it('stagger：n=3 时最后节点起点按间距后推，total 取三轨最大', () => {
    const config = resolveAnimationConfig({ node: { stagger: 60 } });
    const timeline = compileEntryTimeline(config, 3);
    expect(timeline.nodeSpacing).toBe(60);
    expect(timeline.nodeStart).toBe(530);
    expect(timeline.nodeEnd).toBe(530 + 120 + 340); // 990
    expect(timeline.camStart).toBe(320);
    expect(timeline.total).toBe(1320); // 镜头仍最长
    const late = resolveAnimationConfig({ node: { stagger: 400 } });
    const lateTimeline = compileEntryTimeline(late, 3);
    expect(lateTimeline.nodeEnd).toBe(1670); // 530 + 400×2 + 340
    expect(lateTimeline.total).toBe(1670); // 节点轨反超镜头
  });

  it('overlap 两端：0=节点与边同时起步、1=节点在边收尾时起步（按边时长比例）', () => {
    const zero = resolveAnimationConfig({ node: { overlap: 0 } });
    expect(compileEntryTimeline(zero, 1).nodeStart).toBe(320);
    const full = resolveAnimationConfig({ node: { overlap: 1 } });
    expect(compileEntryTimeline(full, 1).nodeStart).toBe(920);
  });
});
