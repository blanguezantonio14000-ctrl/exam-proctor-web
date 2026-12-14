/**
 * 在线考试监考核心规则（纯函数，零 DOM 依赖，确定性可测）。
 *
 * 边界声明：浏览器无法阻止考生打开其他程序或网页——这是 Web 权限模型决定的。
 * 本模块只做「检测 + 留证 + 自动处置建议」；真正的物理锁定需要 Kiosk 客户端，
 * 不在 Web 范围。是否判定为作弊由服务端与人工复核决定，本库不替你下结论。
 */

export type ProctorEventType =
  | 'ZOOM'
  | 'BLUR'
  | 'VISIBILITY'
  | 'FULLSCREEN_EXIT'
  | 'PASTE'
  | 'COPY'
  | 'CAMERA_OFF'
  | 'CAMERA_OK'
  | 'DEVICE';

export type Severity = 'LOW' | 'MID' | 'HIGH';

/**
 * 通用监考事件。刻意不绑定任何业务实体：
 * - sessionId：本次考试/测评会话标识（原 applicationId）
 * - subjectId：试卷/题目集标识（原 paperId）
 */
export interface ProctorEvent {
  eventType: ProctorEventType;
  sessionId: string | number | null;
  subjectId: string | number | null;
  deviceFingerprint: string | null;
  detail: Record<string, unknown>;
  severity: Severity;
  frameDigest?: string;
  ts: number;
}

/** 缩放判定：以 1.0 为基准，超过 ±tolerance 视为异常缩放。 */
export function isAbnormalZoom(scale: number, tolerance = 0.15): boolean {
  if (!Number.isFinite(scale) || scale <= 0) return false;
  return Math.abs(scale - 1) > tolerance;
}

/** 缩放事件严重度：偏离 ≤0.3 为 MID，更大为 HIGH。 */
export function zoomSeverity(scale: number): 'MID' | 'HIGH' {
  return Math.abs(scale - 1) <= 0.3 ? 'MID' : 'HIGH';
}

/**
 * 稳定设备指纹（纯字符串哈希，不依赖 canvas，避免隐私合规争议）。
 * 输入为环境特征串，输出 64 位十六进制摘要。FNV-1a 双散列模拟，
 * 确定性、可在无 crypto 环境降级使用。
 */
export function deviceFingerprint(features: string): string {
  const h1 = fnv1a64(features);
  const h2 = fnv1a64(
    features
      .split('')
      .reverse()
      .join('') + '|salt',
  );
  const hex = (h1 + h2).toString(16).padStart(16, '0');
  return (hex + hex + hex + hex).slice(0, 64);
}

/** FNV-1a 64 位（用两个 32 位半字模拟，确定性）。 */
function fnv1a64(s: string): bigint {
  let h = 0xcbf29ce484222325n;
  const prime = 0x100000001b3n;
  const mask = 0xffffffffffffffffn;
  for (let i = 0; i < s.length; i++) {
    h ^= BigInt(s.charCodeAt(i));
    h = (h * prime) & mask;
  }
  return h;
}

/** 切屏次数阈值：达到即建议自动交卷。可按需覆盖。 */
export const AUTO_SUBMIT_SWITCH_THRESHOLD = 3;

const SWITCH_TYPES: ReadonlySet<ProctorEventType> = new Set([
  'BLUR',
  'VISIBILITY',
  'FULLSCREEN_EXIT',
]);

/** 是否达到自动交卷建议阈值。仅返回建议，不执行交卷动作。 */
export function shouldAutoSubmit(events: ProctorEvent[], threshold = AUTO_SUBMIT_SWITCH_THRESHOLD): boolean {
  return events.filter((e) => SWITCH_TYPES.has(e.eventType)).length >= threshold;
}

/** 批量上报前去重：同类型窗口期内的重复事件合并（防抖）。 */
export function dedupeBurst(events: ProctorEvent[], windowMs = 1000): ProctorEvent[] {
  const last = new Map<ProctorEventType, number>();
  const out: ProctorEvent[] = [];
  for (const e of events) {
    const lastTs = last.get(e.eventType) ?? -Infinity;
    if (e.ts - lastTs >= windowMs) {
      out.push(e);
      last.set(e.eventType, e.ts);
    }
  }
  return out;
}

/** 严重度聚合：任一 HIGH → HIGH；否则任一 MID → MID；否则 LOW。 */
export function overallSeverity(events: ProctorEvent[]): 'LOW' | 'MID' | 'HIGH' {
  if (events.some((e) => e.severity === 'HIGH')) return 'HIGH';
  if (events.some((e) => e.severity === 'MID')) return 'MID';
  return 'LOW';
}
