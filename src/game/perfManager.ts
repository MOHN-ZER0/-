import type { GraphicsSettings } from './types';

export function detectSoftwareWebGL(): boolean {
  if (typeof document === 'undefined') return false;
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export function getPresetGraphics(
  preset: 'low' | 'medium' | 'high' | 'ultra',
): GraphicsSettings {
  switch (preset) {
    case 'low':
      return {
        preset: 'low',
        resolutionScale: 0.75,
        fpsLimit: 30,
        shadowQuality: 'off',
        textureQuality: 'low',
        viewDistance: 2,
        grassDensity: 0.35,
        antiAliasing: false,
        vsync: true,
        motionBlur: false,
        ambientOcclusion: false,
        autoOptimize: true,
      };
    case 'medium':
      return {
        preset: 'medium',
        resolutionScale: 0.9,
        fpsLimit: 60,
        shadowQuality: 'low',
        textureQuality: 'medium',
        viewDistance: 3,
        grassDensity: 0.6,
        antiAliasing: true,
        vsync: true,
        motionBlur: false,
        ambientOcclusion: false,
        autoOptimize: true,
      };
    case 'high':
      return {
        preset: 'high',
        resolutionScale: 1.0,
        fpsLimit: 60,
        shadowQuality: 'medium',
        textureQuality: 'high',
        viewDistance: 3,
        grassDensity: 0.85,
        antiAliasing: true,
        vsync: true,
        motionBlur: false,
        ambientOcclusion: true,
        autoOptimize: true,
      };
    case 'ultra':
      return {
        preset: 'ultra',
        resolutionScale: 1.0,
        fpsLimit: 0,
        shadowQuality: 'high',
        textureQuality: 'high',
        viewDistance: 4,
        grassDensity: 1.0,
        antiAliasing: true,
        vsync: true,
        motionBlur: true,
        ambientOcclusion: true,
        autoOptimize: false,
      };
  }
}

export interface PerfMetricsSnapshot {
  fps: number;
  frameTimeMs: number;
  lastChunkBuildMs: number;
  drawCalls: number;
  triangles: number;
  adaptiveGrassScale: number;
  adaptiveViewScale: number;
}

export class PerformanceManager {
  private samples: number[] = [];
  private frameTimesMs: number[] = [];
  private lastAdjustTime = 0;
  public currentFps = 60;
  public avgFrameTimeMs = 16.6;
  public lastChunkBuildMs = 0;
  public drawCalls = 0;
  public triangles = 0;
  public adaptiveViewScale = 1.0;
  public adaptiveGrassScale = 1.0;
  public adaptiveWildlifeBudget = 1.0;
  public adaptiveShadowEnabled = true;

  public recordFrame(dtSeconds: number, autoOptimize: boolean, isSoftwareGl: boolean): void {
    if (dtSeconds <= 0.0001) return;
    const clampedMs = Math.min(250, dtSeconds * 1000);
    const fps = Math.min(240, 1 / dtSeconds);
    this.samples.push(fps);
    this.frameTimesMs.push(clampedMs);
    if (this.samples.length > 30) this.samples.shift();
    if (this.frameTimesMs.length > 30) this.frameTimesMs.shift();

    const avg = this.samples.reduce((acc, v) => acc + v, 0) / this.samples.length;
    this.currentFps = Math.round(avg);
    this.avgFrameTimeMs = Number(
      (this.frameTimesMs.reduce((acc, v) => acc + v, 0) / this.frameTimesMs.length).toFixed(2),
    );

    if (!autoOptimize || isSoftwareGl) return;

    const now = performance.now();
    if (now - this.lastAdjustTime < 2200 || this.samples.length < 18) return;
    this.lastAdjustTime = now;

    if (avg < 36) {
      this.adaptiveGrassScale = Math.max(0.35, this.adaptiveGrassScale - 0.14);
      this.adaptiveWildlifeBudget = Math.max(0.5, this.adaptiveWildlifeBudget - 0.15);
      if (avg < 26) {
        this.adaptiveViewScale = Math.max(0.75, this.adaptiveViewScale - 0.1);
        this.adaptiveShadowEnabled = false;
      }
    } else if (avg > 52) {
      this.adaptiveGrassScale = Math.min(1.0, this.adaptiveGrassScale + 0.08);
      this.adaptiveWildlifeBudget = Math.min(1.0, this.adaptiveWildlifeBudget + 0.1);
      this.adaptiveViewScale = Math.min(1.0, this.adaptiveViewScale + 0.06);
      this.adaptiveShadowEnabled = true;
    }
  }

  public recordRenderStats(drawCalls: number, triangles: number): void {
    this.drawCalls = drawCalls;
    this.triangles = triangles;
  }

  public getMetrics(): PerfMetricsSnapshot {
    return {
      fps: this.currentFps,
      frameTimeMs: this.avgFrameTimeMs,
      lastChunkBuildMs: this.lastChunkBuildMs,
      drawCalls: this.drawCalls,
      triangles: this.triangles,
      adaptiveGrassScale: Number(this.adaptiveGrassScale.toFixed(2)),
      adaptiveViewScale: Number(this.adaptiveViewScale.toFixed(2)),
    };
  }
}
