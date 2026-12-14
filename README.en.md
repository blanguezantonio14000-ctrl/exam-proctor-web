# MingJing · ExamProctor Web

> A general-purpose online exam proctoring library for the browser. **MingJing** (明镜) means "discern traces, keep evidence like a mirror".
>
> Extracted from a real recruitment platform's anti-cheat module with all business API coupling removed. It keeps only what the browser can reliably do: **detect + preserve evidence + suggest automated actions**. 中文说明见 [`README.md`](README.md).

## 1. Scope first (important)

A browser **cannot** stop a test-taker from opening other programs or pages — that is defined by the web permission model. Any claim of "webpage screen locking" oversteps that boundary. This library only:

- Detects abnormal behavior: blur, page hidden, fullscreen exit, abnormal zoom, copy/paste, blocked keys;
- Preserves evidence: device fingerprint, camera frame SHA-256 digests, event timeline;
- Suggests actions: whether the auto-submit threshold is met, and the overall severity.

**Whether something counts as cheating is decided by your server and human review** — this library never makes that verdict. True physical locking requires a Kiosk client, which is out of scope for the web.

Privacy commitments: camera frames are **hashed locally and never uploaded as images**; the device fingerprint is a deterministic hash of environment features with no PII; a failed upload never interrupts the exam.

## 2. What is included

| Module | Contents | Purpose |
| --- | --- | --- |
| `core.ts` | Pure functions, zero DOM dependency | Zoom check, severity, device fingerprint, event dedup, auto-submit suggestion, severity aggregation |
| `useProctor.ts` | React hook | Listener setup, camera frame digests, batched dedup, reporting via `onEvents` callback |

The functions in `core.ts` share a lineage with [BedrockKit's TypeScript version](https://github.com/blanguezantonio14000-ctrl/bedrock-kit). This library adds the React hook layer and makes event fields business-neutral (`applicationId` → `sessionId`, `paperId` → `subjectId`), with no import of any specific reporting client.

## 3. Quick start

```bash
npm install exam-proctor-web react
```

```tsx
import { useProctor } from 'exam-proctor-web';

function ExamPage({ sessionId, subjectId }) {
  const handleEvents = async (events) => {
    // Reporting is entirely up to you: HTTP / WebSocket / SDK
    await fetch('/api/proctor/events', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(events),
    });
  };

  useProctor({
    active: true,          // enable only during the answering phase
    sessionId,
    subjectId,
    onEvents: handleEvents,
    enableCamera: true,    // frame digests only, no image upload
  });

  return <div>Exam content</div>;
}
```

Setting `active` to `false` removes all listeners and stops the camera stream — useful for pauses or after submission.

## 4. Pure function API

| Function | Signature | Description |
| --- | --- | --- |
| `isAbnormalZoom` | `(scale, tolerance = 0.15) => boolean` | True when zoom deviates from 1.0 beyond tolerance |
| `zoomSeverity` | `(scale) => 'MID' \| 'HIGH'` | Deviation ≤0.3 is MID, larger is HIGH |
| `deviceFingerprint` | `(features) => string` | 64-hex deterministic hash, works without crypto |
| `shouldAutoSubmit` | `(events, threshold = 3) => boolean` | True when switch/blur/fullscreen-exit events reach the threshold |
| `dedupeBurst` | `(events, windowMs = 1000) => ProctorEvent[]` | Merges same-type events within the window |
| `overallSeverity` | `(events) => 'LOW' \| 'MID' \| 'HIGH'` | Highest severity wins |

## 5. Hook options

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `active` | `boolean` | required | Whether listeners are enabled |
| `sessionId` | `string \| number \| null` | `null` | Session identifier, passed through unchanged |
| `subjectId` | `string \| number \| null` | `null` | Exam/paper identifier, passed through unchanged |
| `onEvents` | `(events) => void \| Promise<void>` | required | Batched event callback |
| `captureIntervalMs` | `number` | `15000` | Camera frame capture interval |
| `flushIntervalMs` | `number` | `5000` | Batch reporting interval |
| `enableCamera` | `boolean` | `true` | Whether to collect camera frame digests |

## 6. Verification

```bash
npm test        # node:test pure-function cases
npm run typecheck
```

## 7. Bring your exam scenario — we welcome change requests 🐾

This library came from a real online exam system, but proctoring rules vary widely across scenarios. We strongly welcome **change requests driven by concrete business scenarios**:

- Different exam types: certification, interview assessment, classroom quiz — should thresholds and event types be configurable?
- Different devices: tablets, phones, dual monitors, screen casting — should zoom/fullscreen rules change?
- Different compliance needs: privacy-sensitive settings that disable the camera by default and keep only behavior events?
- Different reporting protocols: WebSocket long connections, retry on disconnect, offline buffering?
- Different scoring strategies: weighted events, time-window aggregation, allow/deny lists?
- Any API design that felt awkward to you.

**How to contribute**: for Issues, describe the scenario, current behavior, and expected behavior; mark feature requests `enhancement`. For PRs, pass `npm test` and `npm run typecheck` first; discuss large changes in an Issue before implementing. Report security issues privately via GitHub Security Advisories — never put real data, credentials, or internal network information into public Issues.

## 8. License

MIT. See `LICENSE`.
