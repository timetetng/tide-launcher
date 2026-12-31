import {
  Check,
  Download,
  Gauge,
  History,
  LoaderCircle,
  Timer,
} from 'lucide-react';
import type {
  DownloadProgress,
  PendingDownload,
  UpdatePlan,
  UpdateReminder,
} from '../api/types';
import { formatBytes, formatEta, formatSpeed } from './TransferDialogs';
import { planPredownloadCopy, reminderPredownloadCopy } from './updateCopy';

export function progressPercent(progress: DownloadProgress): number {
  if (progress.totalBytes > 0) {
    return Math.max(0, Math.min(100, (progress.completedBytes / progress.totalBytes) * 100));
  }
  return Math.max(0, Math.min(100, progress.percent || 0));
}

export function isPlanPredownload(
  plan: UpdatePlan | null | undefined,
  reminder: UpdateReminder | null | undefined,
): boolean {
  if (!plan?.predownload) return false;
  if (
    reminder &&
    reminder.targetVersion === plan.targetVersion &&
    (reminder.available || reminder.applyPolicy)
  ) {
    if (reminder.applyPolicy) return reminder.applyPolicy === 'wait_until_maintenance';
    return reminder.isPredownload;
  }
  if (plan.applyPolicy) return plan.applyPolicy === 'wait_until_maintenance';
  return true;
}

interface DownloadProps {
  progress: DownloadProgress;
  onCancel?: () => void;
}

/** Live transfer instrument in the bottom-left rail. */
export function TideDownloadPanel({ progress, onCancel }: DownloadProps) {
  const percent = progressPercent(progress);
  const determinate = !progress.indeterminate && progress.totalBytes > 0;
  const processing = !progress.downloading;
  const percentLabel = determinate ? `${percent.toFixed(1)}%` : processing ? '处理中' : '获取中';
  return (
    <section
      className="rail-panel tide-download-panel download-panel"
      id="downloadPanel"
      role="dialog"
      aria-modal="false"
      aria-labelledby="download-title"
      aria-describedby="downloadNote"
    >
      <div className="panel-heading">
        <span className="panel-heading__title" id="download-title">
          <span className="panel-heading__icon" aria-hidden="true">
            {processing ? (
              <LoaderCircle className="spin" size={15} strokeWidth={1.9} />
            ) : (
              <Download size={15} strokeWidth={1.9} />
            )}
          </span>
          <span>{progress.label || '下载更新'}</span>
        </span>
        <span className={`panel-percent download-popover__percent${determinate ? '' : ' is-quiet'}`}>
          {percentLabel}
        </span>
      </div>

      <p className="update-running-title">{processing ? '正在校验或处理下载内容' : '正在下载更新内容'}</p>
      <div
        className={`tide-meter download-meter${determinate ? '' : ' is-indeterminate'}${processing ? ' is-processing' : ''}`}
        role="progressbar"
        aria-label={progress.label || '下载进度'}
        aria-valuemin={0}
        aria-valuemax={determinate ? 100 : undefined}
        aria-valuenow={determinate ? Number(percent.toFixed(1)) : undefined}
        aria-valuetext={determinate ? `已完成 ${percent.toFixed(1)}%` : '正在获取下载大小'}
      >
        <span
          className="tide-meter__fill download-meter__fill"
          style={determinate ? { width: `${percent}%` } : undefined}
        />
      </div>

      <div className="download-stats">
        <strong className="download-popover__speed" title="当前下载速度">
          <Gauge size={13} strokeWidth={1.9} aria-hidden="true" />
          {processing ? '处理中' : formatSpeed(progress.speedBps)}
        </strong>
        <span className="download-popover__amount">
          {determinate
            ? `${formatBytes(progress.completedBytes)} / ${formatBytes(progress.totalBytes)}`
            : `已下载 ${formatBytes(progress.completedBytes)} · 大小待确认`}
        </span>
        <span className="download-popover__eta">
          <Timer size={12} strokeWidth={1.9} aria-hidden="true" />
          {processing
            ? '等待完成'
            : determinate
              ? `约 ${formatEta(progress.etaSeconds)}`
              : '大小确认中'}
        </span>
      </div>

      <p className="download-file" title={progress.file ?? undefined}>
        {progress.file ?? '正在准备下载…'}
      </p>
      <p id="downloadNote" className="panel-note">
        可直接启动当前服务器；进入游戏或关闭窗口会先暂停下载并保存进度，下次打开仍可继续。
      </p>
      {onCancel && (
        <div className="download-actions">
          <button
            type="button"
            className="button button--outline button--small"
            onClick={onCancel}
          >
            {progress.action === 'resource-tier'
              ? '取消切换'
              : progress.action === 'incremental-apply'
                ? '取消应用'
                : '取消下载'}
          </button>
        </div>
      )}
    </section>
  );
}

interface ResumeProps {
  pending: PendingDownload;
  busy: boolean;
  onContinue: () => void;
  onLater: () => void;
  onDiscard: () => void;
}

/** Saved checkpoint, with the three real choices: continue, keep for later, discard. */
export function TideResumePanel({ pending, busy, onContinue, onLater, onDiscard }: ResumeProps) {
  const progress = pending.progress;
  const percent = progressPercent(progress);
  const updating = pending.action === 'incremental-download';
  return (
    <section
      className="rail-panel paused-panel tide-resume-panel resume-popover"
      id="pausedPanel"
      role="dialog"
      aria-modal="false"
      aria-labelledby="paused-title"
      aria-describedby="pausedCopy"
    >
      <div className="panel-heading">
        <span className="panel-heading__title" id="paused-title">
          <span className="panel-heading__icon" aria-hidden="true">
            <History size={15} strokeWidth={1.9} />
          </span>
          {updating ? '更新已暂停' : '已保存下载断点'}
        </span>
        <span className="panel-percent">{percent.toFixed(1)}%</span>
      </div>
      <h2 className="paused-title" id="pausedUpdateTitle">
        继续上次的「{pending.label || '下载'}」？
      </h2>
      <p className="resume-copy" id="pausedCopy">
        上次停在 <strong>{percent.toFixed(1)}%</strong>（{formatBytes(progress.completedBytes)}
        {progress.totalBytes > 0 ? ` / ${formatBytes(progress.totalBytes)}` : ''}）。下载已停止，进度已保存。
      </p>
      <div className="progress-track" aria-hidden="true">
        <span style={{ width: `${percent}%` }} />
      </div>
      <div className="resume-actions">
        <button
          type="button"
          className="button button--solid"
          disabled={busy}
          onClick={onContinue}
        >
          {busy ? '正在继续…' : updating ? '继续更新' : '继续下载'}
        </button>
        <button
          type="button"
          className="button button--line"
          disabled={busy}
          onClick={onLater}
        >
          稍后继续
        </button>
        <button
          type="button"
          className="button button--text-danger tide-resume__discard"
          disabled={busy}
          onClick={onDiscard}
          title={updating ? '丢弃保存的下载断点；不会删除游戏文件' : '丢弃保存的断点；不会删除游戏文件'}
        >
          丢弃进度
        </button>
      </div>
      <p className="panel-note">
        {updating
          ? '继续后只写入下载缓存，不会改动游戏文件；稍后或关闭窗口都不会丢失进度。'
          : '继续后会接着完成上次的切换或校验下载；稍后或关闭窗口都会保留进度。'}
      </p>
    </section>
  );
}

interface UpdatePromptProps {
  reminder: UpdateReminder;
  busy?: boolean;
  onStart: () => void;
  onLater: () => void;
}

/** Upstream-driven proactive reminder rendered as the rail's first-class state. */
export function TideUpdatePromptPanel({
  reminder,
  busy = false,
  onStart,
  onLater,
}: UpdatePromptProps) {
  const predownload = reminderPredownloadCopy(reminder);
  const kindLabel = predownload ? '大版本预下载' : '版本更新';
  const scheduleLines = Array.isArray(reminder.scheduleLines)
    ? reminder.scheduleLines.filter((line) => typeof line === 'string' && line.trim().length > 0)
    : [];
  const target = reminder.targetVersion || '新版本';
  return (
    <section
      className="rail-panel update-prompt tide-update-prompt update-reminder-popover"
      id="updatePromptPanel"
      role="dialog"
      aria-modal="false"
      aria-labelledby="update-reminder-title"
      aria-describedby="update-reminder-note"
    >
      <div className="panel-heading">
        <span className="panel-heading__title">
          <span className="panel-heading__icon" aria-hidden="true">
            <Download size={15} strokeWidth={1.9} />
          </span>
          <span>{kindLabel}</span>
        </span>
        <span className="update-version">{target}</span>
      </div>
      <h2 className="update-prompt__title" id="update-reminder-title">
        {reminder.title || (predownload ? '大版本可预下载' : '发现可用更新')}
      </h2>
      <p className="update-prompt__copy">
        {predownload
          ? `${target} 更新已可预下载。当前版本仍可正常进入游戏；下载只会写入更新缓存，不会改动当前游戏文件。`
          : `${target} 更新已可下载。可以现在更新，也可以先进入游戏；下载只会写入更新缓存。`}
      </p>
      {scheduleLines.length > 0 && (
        <ul className="update-schedule update-reminder__schedule" aria-label="下一版本日程">
          {scheduleLines.map((line, index) => (
            <li key={`${index}-${line}`}>{line}</li>
          ))}
        </ul>
      )}
      <div className="update-prompt__actions">
        <button
          type="button"
          className="button button--solid"
          disabled={busy}
          onClick={onStart}
        >
          {predownload ? '后台预下载' : '立即下载'}
        </button>
        <button
          type="button"
          className="button button--line"
          disabled={busy}
          onClick={onLater}
        >
          稍后提醒
        </button>
      </div>
      <p id="update-reminder-note" className="panel-note">
        进入游戏时会自动暂停下载并保留进度；稍后提醒只在本会话收起，可从启动按钮上方恢复，也可通过「工具 → 手动处理更新」进入。
      </p>
    </section>
  );
}

interface ReadyProps {
  plan: UpdatePlan;
  busy?: boolean;
  onInstall: () => void;
  onLater: () => void;
}

/** A real, ready-to-apply plan read from ww-manager's own plan.json. */
export function TideReadyPanel({ plan, busy = false, onInstall, onLater }: ReadyProps) {
  const predownload = planPredownloadCopy(plan);
  const target = plan.targetVersion || '新版本';
  const from = plan.fromVersion || '当前版本';
  return (
    <section
      className="rail-panel ready-panel tide-ready-panel"
      id="readyPanel"
      role="dialog"
      aria-modal="false"
      aria-labelledby="ready-title"
      aria-describedby="readyCopy readyNote"
    >
      <div className="panel-heading">
        <span className="panel-heading__title">
          <span className="panel-heading__icon" aria-hidden="true">
            <Check size={15} strokeWidth={2} />
          </span>
          更新已就绪
        </span>
        <span className="update-version">{target}</span>
      </div>
      <h2 className="update-prompt__title" id="ready-title">
        {target} {predownload ? '预下载已完成' : '更新已下载'}
      </h2>
      <p className="resume-copy" id="readyCopy">
        {predownload
          ? '更新内容已下载到本机。版本正式开放后、关闭游戏时即可安装，当前版本仍可正常游玩。'
          : '更新内容已下载到本机。关闭游戏后即可安装，当前版本仍可正常进入游戏。'}
      </p>
      <p className="tide-ready__meta">
        {from} → {target}
        {plan.tier ? ` · ${plan.tier.toUpperCase()}` : ''}
        {plan.server ? ` · ${plan.server}` : ''}
      </p>
      <div className="resume-actions">
        <button
          type="button"
          className="button button--solid"
          disabled={busy}
          onClick={onInstall}
        >
          安装更新
        </button>
        <button
          type="button"
          className="button button--line"
          disabled={busy}
          onClick={onLater}
        >
          稍后安装
        </button>
      </div>
      <p id="readyNote" className="panel-note">
        {predownload
          ? '安装前会先确认游戏已关闭；不会在进入游戏时强制安装，也不会自动应用预下载。'
          : '安装前会先确认游戏已关闭。'}
      </p>
    </section>
  );
}
