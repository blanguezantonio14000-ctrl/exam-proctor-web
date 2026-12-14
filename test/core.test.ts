import test from 'node:test';
import assert from 'node:assert/strict';
import {
  type ProctorEvent,
  type ProctorEventType,
  isAbnormalZoom,
  zoomSeverity,
  deviceFingerprint,
  shouldAutoSubmit,
  dedupeBurst,
  overallSeverity,
  AUTO_SUBMIT_SWITCH_THRESHOLD,
} from '../src/core.ts';

function ev(eventType: ProctorEventType, ts: number, severity: 'LOW' | 'MID' | 'HIGH' = 'LOW'): ProctorEvent {
  return {
    eventType,
    sessionId: 's1',
    subjectId: 'p1',
    deviceFingerprint: null,
    detail: {},
    severity,
    ts,
  };
}

test('isAbnormalZoom: normal and invalid values', () => {
  assert.equal(isAbnormalZoom(1), false);
  assert.equal(isAbnormalZoom(1.1), false);
  assert.equal(isAbnormalZoom(1.2), true);
  assert.equal(isAbnormalZoom(0.8), true);
  assert.equal(isAbnormalZoom(NaN), false);
  assert.equal(isAbnormalZoom(0), false);
  assert.equal(isAbnormalZoom(-1), false);
});

test('isAbnormalZoom: custom tolerance', () => {
  assert.equal(isAbnormalZoom(1.2, 0.3), false);
  assert.equal(isAbnormalZoom(1.4, 0.3), true);
});

test('zoomSeverity: MID vs HIGH', () => {
  assert.equal(zoomSeverity(1.2), 'MID');
  assert.equal(zoomSeverity(0.8), 'MID');
  assert.equal(zoomSeverity(1.5), 'HIGH');
  assert.equal(zoomSeverity(0.4), 'HIGH');
});

test('deviceFingerprint: deterministic and 64 hex chars', () => {
  const a = deviceFingerprint('ua|1920x1080|Asia/Shanghai|zh-CN|8');
  const b = deviceFingerprint('ua|1920x1080|Asia/Shanghai|zh-CN|8');
  const c = deviceFingerprint('different');
  assert.equal(a, b);
  assert.notEqual(a, c);
  assert.match(a, /^[0-9a-f]{64}$/);
});

test('shouldAutoSubmit: threshold over switch events only', () => {
  assert.equal(AUTO_SUBMIT_SWITCH_THRESHOLD, 3);
  assert.equal(shouldAutoSubmit([ev('BLUR', 1), ev('PASTE', 2), ev('COPY', 3)]), false);
  assert.equal(shouldAutoSubmit([ev('BLUR', 1), ev('VISIBILITY', 2), ev('FULLSCREEN_EXIT', 3)]), true);
  assert.equal(shouldAutoSubmit([ev('BLUR', 1), ev('VISIBILITY', 2)], 2), true);
});

test('dedupeBurst: merges same-type events inside window', () => {
  const events = [
    ev('BLUR', 1000),
    ev('BLUR', 1500),
    ev('BLUR', 3000),
    ev('PASTE', 3100),
  ];
  const out = dedupeBurst(events, 1000);
  assert.equal(out.length, 3);
  assert.deepEqual(out.map((e) => e.ts), [1000, 3000, 3100]);
});

test('dedupeBurst: custom window', () => {
  const events = [ev('COPY', 0), ev('COPY', 500), ev('COPY', 1500)];
  assert.equal(dedupeBurst(events, 1000).length, 2);
  assert.equal(dedupeBurst(events, 2000).length, 1);
});

test('overallSeverity: highest wins', () => {
  assert.equal(overallSeverity([]), 'LOW');
  assert.equal(overallSeverity([ev('COPY', 1, 'LOW')]), 'LOW');
  assert.equal(overallSeverity([ev('COPY', 1, 'LOW'), ev('BLUR', 2, 'MID')]), 'MID');
  assert.equal(overallSeverity([ev('PASTE', 1, 'HIGH'), ev('BLUR', 2, 'MID')]), 'HIGH');
});
