/**
 * 通用在线考试监考 React hook。
 *
 * 从真实招聘平台剥离，去掉所有业务 API 耦合：不再 import 任何上报客户端，
 * 改为由调用方提供 onEvents 回调。这样可接入任意后端（HTTP / WebSocket / SDK）。
 *
 * 采集内容：设备指纹、异常缩放、失焦、页面隐藏、全屏退出、复制粘贴、
 * 屏蔽键（F12 / PrintScreen / Ctrl+P）、摄像头帧 SHA-256 摘要。
 *
 * 隐私边界：
 * - 摄像头只计算帧摘要，绝不上传原图；未授权或不支持时记 CAMERA_OFF 事件，不打断考试。
 * - 设备指纹是环境特征的确定性哈希，不含 PII。
 * - 上报失败不打断考试，证据链以服务端实际收到的为准。
 *
 * 注意：本 hook 只检测 + 留证，不承诺物理锁定浏览器或其他程序。
 */
import { useEffect } from 'react';
import {
  type ProctorEvent,
  type ProctorEventType,
  type Severity,
  dedupeBurst,
  deviceFingerprint,
  isAbnormalZoom,
  zoomSeverity,
} from './core';

const BLOCKED_KEYS = new Set(['F12', 'PrintScreen']);

export interface UseProctorOptions {
  /** 仅在答题阶段为 true；false 时不启动任何监听或摄像头。 */
  active: boolean;
  /** 本次会话标识，透传到事件里，hook 不解释其含义。 */
  sessionId?: string | number | null;
  /** 试卷 / 题目集标识，透传到事件里。 */
  subjectId?: string | number | null;
  /** 事件批处理回调。由调用方决定上报方式；失败不应抛错影响考试。 */
  onEvents: (events: ProctorEvent[]) => void | Promise<void>;
  /** 摄像头抓帧间隔毫秒，默认 15000。 */
  captureIntervalMs?: number;
  /** 批量flush间隔毫秒，默认 5000。 */
  flushIntervalMs?: number;
  /** 是否启用摄像头帧摘要采集，默认 true。 */
  enableCamera?: boolean;
}

/** 计算当前环境设备指纹（64 位十六进制），无浏览器环境返回 null。 */
function fingerprintOf(): string | null {
  if (typeof navigator === 'undefined') return null;
  const nav = navigator as Navigator & { hardwareConcurrency?: number };
  const features = [
    nav.userAgent ?? '',
    typeof screen !== 'undefined' ? `${screen.width}x${screen.height}x${screen.colorDepth}` : '',
    Intl.DateTimeFormat().resolvedOptions().timeZone ?? '',
    String(nav.language ?? ''),
    String(nav.hardwareConcurrency ?? ''),
  ].join('|');
  return deviceFingerprint(features);
}

/** canvas 帧 → SHA-256 十六进制摘要；失败返回 null。只产出摘要，绝不返回图像数据。 */
async function frameDigest(video: HTMLVideoElement): Promise<string | null> {
  if (!window.crypto?.subtle || typeof document === 'undefined') return null;
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 64;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(video, 0, 0, 64, 64);
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), 'image/webp', 0.3),
    );
    if (!blob) return null;
    const buf = await blob.arrayBuffer();
    const digest = await crypto.subtle.digest('SHA-256', buf);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  } catch {
    return null;
  }
}

export function useProctor({
  active,
  sessionId = null,
  subjectId = null,
  onEvents,
  captureIntervalMs = 15000,
  flushIntervalMs = 5000,
  enableCamera = true,
}: UseProctorOptions): void {
  useEffect(() => {
    if (!active) return;

    let fp: string | null = null;
    const queue: ProctorEvent[] = [];
    let disposed = false;

    const push = (
      eventType: ProctorEventType,
      detail: Record<string, unknown>,
      severity: Severity,
      digest?: string,
    ) => {
      if (fp === null) fp = fingerprintOf();
      queue.push({
        eventType,
        sessionId,
        subjectId,
        deviceFingerprint: fp,
        detail,
        severity,
        frameDigest: digest,
        ts: Date.now(),
      });
    };

    const flush = () => {
      if (queue.length === 0 || disposed) return;
      const batch = dedupeBurst(queue.splice(0, queue.length));
      if (batch.length === 0) return;
      try {
        void Promise.resolve(onEvents(batch)).catch(() => {
          // 上报失败不打断考试：证据链以服务端实际收到的为准
        });
      } catch {
        // 同步抛错同样吞掉，保证不影响考试流程
      }
    };

    push('DEVICE', { agent: 'web' }, 'LOW');

    const onBlur = () => push('BLUR', {}, 'MID');
    const onVisibility = () => {
      if (document.hidden) push('VISIBILITY', {}, 'MID');
    };
    const onFullscreen = () => {
      if (!document.fullscreenElement) push('FULLSCREEN_EXIT', {}, 'MID');
    };
    const onPaste = (e: ClipboardEvent) => {
      const len = e.clipboardData?.getData('text').length ?? 0;
      if (len > 0) push('PASTE', { length: len }, 'HIGH');
    };
    const onCopy = () => push('COPY', {}, 'LOW');
    const onKeyDown = (e: KeyboardEvent) => {
      if (BLOCKED_KEYS.has(e.key) || (e.ctrlKey && e.key.toLowerCase() === 'p')) {
        e.preventDefault();
        push('COPY', { key: e.key }, 'MID');
      }
    };
    const computeZoom = () => {
      const vv = (window as Window & { visualViewport?: { scale: number } }).visualViewport;
      const scale = vv?.scale ?? window.devicePixelRatio ?? 1;
      if (isAbnormalZoom(scale)) push('ZOOM', { scale }, zoomSeverity(scale));
    };

    window.addEventListener('blur', onBlur);
    document.addEventListener('visibilitychange', onVisibility);
    document.addEventListener('fullscreenchange', onFullscreen);
    document.addEventListener('paste', onPaste);
    document.addEventListener('copy', onCopy);
    document.addEventListener('keydown', onKeyDown);
    (window.visualViewport ?? window).addEventListener?.('resize', computeZoom);
    const flushTimer = window.setInterval(flush, flushIntervalMs);

    let stream: MediaStream | null = null;
    let captureTimer = 0;
    if (enableCamera) {
      const video = document.createElement('video');
      video.muted = true;
      video.playsInline = true;
      video.autoplay = true;
      (async () => {
        if (!navigator.mediaDevices?.getUserMedia) {
          push('CAMERA_OFF', { reason: 'browser does not support camera' }, 'MID');
          return;
        }
        try {
          stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
          if (disposed) {
            stream.getTracks().forEach((t) => t.stop());
            return;
          }
          video.srcObject = stream;
          push('CAMERA_OK', {}, 'LOW');
          captureTimer = window.setInterval(async () => {
            if (video.readyState < 2) return;
            const digest = await frameDigest(video);
            if (digest && !disposed) push('CAMERA_OK', { frame: 'digest-only' }, 'LOW', digest);
          }, captureIntervalMs);
        } catch {
          if (!disposed) push('CAMERA_OFF', { reason: 'permission denied or no camera' }, 'HIGH');
        }
      })();
    }

    return () => {
      disposed = true;
      window.clearInterval(flushTimer);
      window.clearInterval(captureTimer);
      window.removeEventListener('blur', onBlur);
      document.removeEventListener('visibilitychange', onVisibility);
      document.removeEventListener('fullscreenchange', onFullscreen);
      document.removeEventListener('paste', onPaste);
      document.removeEventListener('copy', onCopy);
      document.removeEventListener('keydown', onKeyDown);
      (window.visualViewport ?? window).removeEventListener?.('resize', computeZoom);
      stream?.getTracks().forEach((t) => t.stop());
      flush();
    };
  }, [active, sessionId, subjectId, onEvents, captureIntervalMs, flushIntervalMs, enableCamera]);
}
