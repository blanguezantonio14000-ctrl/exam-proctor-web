# 明镜 · ExamProctor Web

> 通用在线考试监考前端库。**明镜**取「明辨痕迹、如镜留证」之意。
>
> 从真实招聘平台的反作弊模块剥离，去掉全部业务 API 耦合，只保留浏览器侧能可靠做到的能力：**检测 + 留证 + 自动处置建议**。英文说明见 [`README.en.md`](README.en.md)。

## 一、先说边界（很重要）

浏览器**无法**阻止考生打开其他程序或网页——这是 Web 权限模型决定的，任何声称「网页锁屏」的方案都越过了事实边界。本库只做：

- 检测异常行为：失焦、切页、退出全屏、异常缩放、复制粘贴、屏蔽键；
- 留下证据：设备指纹、摄像头帧 SHA-256 摘要、事件时间序列；
- 给出建议：是否达到自动交卷阈值、整体严重度。

**是否判定作弊由你的服务端和人工复核决定**，本库不替你下结论。真正的物理锁定需要 Kiosk 客户端，不在 Web 范围。

隐私承诺：摄像头**只计算帧摘要，绝不上传原图**；设备指纹是环境特征的确定性哈希，不含 PII；上报失败不打断考试。

## 二、包含什么

| 模块 | 内容 | 用途 |
| --- | --- | --- |
| `core.ts` | 纯函数，零 DOM 依赖 | 缩放判定、严重度、设备指纹、事件去重、自动交卷建议、严重度聚合 |
| `useProctor.ts` | React hook | 采集监听、摄像头帧摘要、批量去重、通过 `onEvents` 回调上报 |

`core.ts` 的函数与 [BedrockKit 的 TS 版](https://github.com/blanguezantonio14000-ctrl/bedrock-kit) 同源；本库额外提供 React hook 层，并把事件字段业务无关化（`applicationId` → `sessionId`，`paperId` → `subjectId`），不再 import 任何具体上报客户端。

## 三、快速接入

```bash
npm install exam-proctor-web react
```

```tsx
import { useProctor, overallSeverity } from 'exam-proctor-web';

function ExamPage({ sessionId, subjectId }) {
  const handleEvents = async (events) => {
    // 由你决定上报方式：HTTP / WebSocket / SDK 都可以
    await fetch('/api/proctor/events', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(events),
    });
  };

  useProctor({
    active: true,          // 只在答题阶段为 true
    sessionId,
    subjectId,
    onEvents: handleEvents,
    enableCamera: true,    // 只采帧摘要，不传原图
  });

  return <div>考试内容</div>;
}
```

`active` 设为 `false` 时会移除全部监听并停止摄像头流，适合暂停、交卷后等场景。

## 四、纯函数 API

| 函数 | 签名 | 说明 |
| --- | --- | --- |
| `isAbnormalZoom` | `(scale, tolerance = 0.15) => boolean` | 缩放偏离 1.0 超过容差即异常 |
| `zoomSeverity` | `(scale) => 'MID' \| 'HIGH'` | 偏离 ≤0.3 为 MID，更大为 HIGH |
| `deviceFingerprint` | `(features) => string` | 64 位十六进制确定性哈希，无 crypto 环境可用 |
| `shouldAutoSubmit` | `(events, threshold = 3) => boolean` | 切屏/失焦/退出全屏累计达到阈值返回 true |
| `dedupeBurst` | `(events, windowMs = 1000) => ProctorEvent[]` | 同类型窗口期事件合并 |
| `overallSeverity` | `(events) => 'LOW' \| 'MID' \| 'HIGH'` | 取最高严重度 |

## 五、Hook 参数

| 参数 | 类型 | 默认 | 说明 |
| --- | --- | --- | --- |
| `active` | `boolean` | 必填 | 是否启用监听 |
| `sessionId` | `string \| number \| null` | `null` | 会话标识，原样透传 |
| `subjectId` | `string \| number \| null` | `null` | 试卷标识，原样透传 |
| `onEvents` | `(events) => void \| Promise<void>` | 必填 | 批量事件回调 |
| `captureIntervalMs` | `number` | `15000` | 摄像头抓帧间隔 |
| `flushIntervalMs` | `number` | `5000` | 批量上报间隔 |
| `enableCamera` | `boolean` | `true` | 是否采集摄像头帧摘要 |

## 六、验证

```bash
npm test        # node:test 纯函数用例
npm run typecheck
```

## 七、欢迎带着你的考试场景来提需求 🐾

这套库来自真实在线考试系统，但不同场景的监考规则差异很大。我们非常欢迎**具体业务场景驱动**的修改需求：

- 考试类型不同：资格考试、面试测评、课堂测验、证书考试，阈值和事件类型要不要可配置？
- 设备形态不同：平板、手机、双屏、投屏，缩放与全屏判定要不要调整？
- 合规要求不同：隐私敏感场景是否要默认关闭摄像头、只保留行为事件？
- 上报协议不同：需要 WebSocket 长连接、断网重传、离线缓存？
- 判定策略不同：需要按事件权重计分、时间窗口聚合、黑白名单？
- 你觉得别扭的任何 API 设计。

**参与方式**：提 Issue 请写清场景、当前行为、期望行为；功能需求标注 `enhancement`。提 PR 请先 `npm test` 与 `npm run typecheck` 通过，较大改动建议先开 Issue 讨论。涉及安全的问题请用 GitHub Security Advisories 私下报告，不要把真实数据、凭据、内部网络信息写进公开 Issue。

## 八、许可证

MIT，见 `LICENSE`。
