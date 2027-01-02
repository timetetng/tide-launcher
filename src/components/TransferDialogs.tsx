import { useEffect, useRef } from 'react';
import {
  Download,
  Gauge,
  History,
  LoaderCircle,
  ShieldAlert,
  Timer,
  TriangleAlert,
  X,
} from 'lucide-react';
import type { DownloadProgress, LaunchAlert, PendingDownload, UpdateReminder } from '../api/types';
import { reminderPredownloadCopy } from './updateCopy';

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let value = bytes;
  let index = 0;
  while (value >= 1024 && index < units.length - 1) {
    value /= 1024;
    index += 1;
  }
  if (index === 0) return `${Math.round(value)} B`;
  const digits = value >= 100 ? 0 : value >= 10 ? 1 : 2;
  return `${value.toFixed(digits)} ${units[index]}`;
}

export function formatSpeed(bytesPerSecond: number): string {
  if (!Number.isFinite(bytesPerSecond) || bytesPerSecond < 1) return '0 B/s';
  return `${formatBytes(bytesPerSecond)}/s`;
}

export function formatEta(seconds: number | null): string {
  if (seconds === null || !Number.isFinite(seconds) || seconds < 0) return '计算中';
  const total = Math.ceil(seconds);
  if (total < 60) return `${total} 秒`;
  const minutes = Math.floor(total / 60);
  const rest = total % 60;
  if (minutes < 60) return `${minutes} 分 ${String(rest).padStart(2, '0')} 秒`;
  const hours = Math.floor(minutes / 60);
  return `${hours} 小时 ${String(minutes % 60).padStart(2, '0')} 分`;
}

function progressPercent(progress: DownloadProgress): number {
  if (progress.totalBytes > 0) {
    return Math.max(0, Math.min(100, (progress.completedBytes / progress.totalBytes) * 100));
  }
  return Math.max(0, Math.min(100, progress.percent || 0));
}

interface DownloadPopoverProps {
  progress: DownloadProgress;
}

/**
 * Non-modal progress card: it floats over the open artwork area and never
 * covers the launch dock, so a cache-only download cannot block launching the
 * current server. Closing the window is the pause gesture.
 */
export function DownloadPopover({ progress }: DownloadPopoverProps) {
  const percent = progressPercent(progress);
  const determinate = !progress.indeterminate && progress.totalBytes > 0;
  const processing = !progress.downloading;
  return (
    <div
      className="transfer-popover download-popover"
      role="dialog"
      aria-modal="false"
      aria-labelledby="download-progress-title"
      aria-describedby="download-progress-note"
    >
      <div className="transfer-popover__head">
        <span className="transfer-popover__icon" aria-hidden="true">
          {processing ? (
            <LoaderCircle className="spin" size={19} strokeWidth={1.9} />
          ) : (
            <Download size={19} strokeWidth={1.9} />
          )}
        </span>
        <div className="transfer-popover__heading">
          <span className="transfer-popover__eyebrow">下载进度</span>
          <h2 id="download-progress-title" className="transfer-popover__title">
            {progress.label || '正在下载'}
          </h2>
        </div>
        <span className={`transfer-popover__state${processing ? ' is-processing' : ''}`}>
          {processing ? '下载后处理中' : '下载中'}
        </span>
      </div>

      <div className="download-popover__summary">
        <strong className="download-popover__percent" aria-label={`已完成 ${percent.toFixed(1)}%`}>
          {percent.toFixed(1)}
          <span>%</span>
        </strong>
        <div className="download-popover__meter">
          <div
            className={`download-meter${determinate ? '' : ' is-indeterminate'}${processing ? ' is-processing' : ''}`}
            role="progressbar"
            aria-label={progress.label || '下载进度'}
            aria-valuemin={0}
            aria-valuemax={determinate ? 100 : undefined}
            aria-valuenow={determinate ? Number(percent.toFixed(1)) : undefined}
            aria-valuetext={determinate ? `已完成 ${percent.toFixed(1)}%` : '正在获取下载大小'}
          >
            <span
              className="download-meter__fill"
              style={determinate ? { width: `${percent}%` } : undefined}
            />
          </div>
          <div className="download-popover__bytes">
            <span>
              已下载 {formatBytes(progress.completedBytes)}
              {progress.totalBytes > 0 ? ` / ${formatBytes(progress.totalBytes)}` : ''}
            </span>
            <span>{determinate ? `${formatBytes(Math.max(0, progress.totalBytes - progress.completedBytes))} 剩余` : '正在获取大小'}</span>
          </div>
        </div>
      </div>

      <dl className="download-popover__stats">
        <div>
          <dt>
            <Gauge size={14} strokeWidth={1.9} aria-hidden="true" />
            网速
          </dt>
          <dd className="download-popover__speed">
            {progress.downloading ? formatSpeed(progress.speedBps) : '处理中'}
          </dd>
        </div>
        <div>
          <dt>
            <Timer size={14} strokeWidth={1.9} aria-hidden="true" />
            预计剩余
          </dt>
          <dd>{progress.downloading ? formatEta(progress.etaSeconds) : '等待完成'}</dd>
        </div>
        <div className="download-popover__stat-file">
          <dt>当前文件</dt>
          <dd title={progress.file ?? undefined}>{progress.file ?? '正在准备下载…'}</dd>
        </div>
      </dl>

      <p id="download-progress-note" className="transfer-popover__note">
        可直接启动当前服务器。关闭窗口会立即停止下载并保存进度，下次打开可继续。
      </p>
    </div>
  );
}

interface ResumePromptProps {
  pending: PendingDownload;
  busy: boolean;
  onContinue: () => void;
  onLater: () => void;
  onDiscard: () => void;
}

/** Non-modal resume question so the launch dock stays usable immediately. */
export function ResumePrompt({ pending, busy, onContinue, onLater, onDiscard }: ResumePromptProps) {
  const progress = pending.progress;
  const percent = progressPercent(progress);
  return (
    <div
      className="transfer-popover resume-popover"
      role="dialog"
      aria-modal="false"
      aria-labelledby="resume-download-title"
      aria-describedby="resume-download-desc"
    >
      <div className="transfer-popover__head">
        <span className="transfer-popover__icon transfer-popover__icon--gold" aria-hidden="true">
          <History size={19} strokeWidth={1.9} />
        </span>
        <div className="transfer-popover__heading">
          <span className="transfer-popover__eyebrow">已保存下载断点</span>
          <h2 id="resume-download-title" className="transfer-popover__title">
            继续上次的下载？
          </h2>
        </div>
        <button
          type="button"
          className="transfer-popover__close"
          aria-label="暂不继续，保留下载进度"
          title="暂不继续（保留进度）"
          disabled={busy}
          onClick={onLater}
        >
          <X size={16} strokeWidth={1.8} aria-hidden="true" />
        </button>
      </div>

      <p id="resume-download-desc" className="resume-popover__desc">
        上次「{pending.label || '下载'}」停在 <strong>{percent.toFixed(1)}%</strong>
        （{formatBytes(progress.completedBytes)}
        {progress.totalBytes > 0 ? ` / ${formatBytes(progress.totalBytes)}` : ''}）。下载已停止，进度已保存。
      </p>
      <div
        className="download-meter download-meter--compact"
        role="progressbar"
        aria-label="上次保存的下载进度"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Number(percent.toFixed(1))}
      >
        <span className="download-meter__fill" style={{ width: `${percent}%` }} />
      </div>

      <div className="resume-popover__footer">
        <button
          type="button"
          className="transfer-button transfer-button--quiet"
          disabled={busy}
          onClick={onDiscard}
        >
          丢弃进度
        </button>
        <div className="resume-popover__actions">
          <button
            type="button"
            className="transfer-button transfer-button--outline"
            disabled={busy}
            onClick={onLater}
          >
            暂不继续
          </button>
          <button
            type="button"
            className="transfer-button transfer-button--primary"
            disabled={busy}
            onClick={onContinue}
          >
            {busy ? '正在继续…' : '继续下载'}
          </button>
        </div>
      </div>
      <p className="transfer-popover__note">
        {pending.action === 'incremental-download'
          ? '继续后只写入下载缓存，不会改动游戏文件；也可以先直接启动游戏，稍后再处理。'
          : '继续后会接着完成上次的切换或校验下载；也可以先直接启动游戏，稍后再处理。'}
      </p>
    </div>
  );
}

interface LaunchAlertDialogProps {
  alert: LaunchAlert;
  busy: boolean;
  onDirectLaunch: () => void;
  onClose: () => void;
}

interface UpdateReminderPromptProps {
  reminder: UpdateReminder;
  busy?: boolean;
  onStart: () => void;
  onLater: () => void;
}

/**
 * Non-modal proactive reminder for a downloadable incremental bundle.
 * The title and schedule lines come verbatim from upstream ww-manager's own
 * reminder helpers; the CLI line "使用 ww predownload 下载" is represented by
 * the GUI primary action instead. Entering the game always stays available.
 */
export function UpdateReminderPrompt({
  reminder,
  busy = false,
  onStart,
  onLater,
}: UpdateReminderPromptProps) {
  const predownload = reminderPredownloadCopy(reminder);
  const kindLabel = predownload ? '大版本预下载' : '版本更新';
  const scheduleLines = Array.isArray(reminder.scheduleLines)
    ? reminder.scheduleLines.filter((line) => typeof line === 'string' && line.trim().length > 0)
    : [];
  const target = reminder.targetVersion || '新版本';
  return (
    <div
      className="transfer-popover update-reminder-popover"
      role="dialog"
      aria-modal="false"
      aria-labelledby="update-reminder-title"
      aria-describedby="update-reminder-note"
    >
      <div className="transfer-popover__head">
        <span className="transfer-popover__icon transfer-popover__icon--gold" aria-hidden="true">
          <Download size={19} strokeWidth={1.9} />
        </span>
        <div className="transfer-popover__heading">
          <span className="transfer-popover__eyebrow">{kindLabel}</span>
          <h2 id="update-reminder-title" className="transfer-popover__title">
            {reminder.title || (predownload ? '大版本可预下载' : '发现可用更新')}
          </h2>
        </div>
        <button
          type="button"
          className="transfer-popover__close"
          aria-label="稍后提醒，收起更新提醒"
          title="稍后提醒"
          disabled={busy}
          onClick={onLater}
        >
          <X size={16} strokeWidth={1.8} aria-hidden="true" />
        </button>
      </div>

      <p className="update-reminder-popover__desc">
        {predownload
          ? `上游检测到 ${target} 的预下载更新，可以提前下载；当前版本仍可正常游玩。`
          : `上游检测到 ${target} 的更新，可以现在下载；也可以先进入游戏。`}
      </p>

      {scheduleLines.length > 0 && (
        <ul className="update-reminder__schedule" aria-label="下一版本日程">
          {scheduleLines.map((line, index) => (
            <li key={`${index}-${line}`}>{line}</li>
          ))}
        </ul>
      )}

      <div className="resume-popover__footer update-reminder-popover__footer">
        <div className="resume-popover__actions">
          <button
            type="button"
            className="transfer-button transfer-button--outline"
            disabled={busy}
            onClick={onLater}
          >
            稍后提醒
          </button>
          <button
            type="button"
            className="transfer-button transfer-button--primary"
            disabled={busy}
            onClick={onStart}
          >
            {predownload ? '后台预下载' : '立即下载'}
          </button>
        </div>
      </div>
      <p id="update-reminder-note" className="transfer-popover__note">
        进入游戏时会自动暂停下载并保留进度；稍后提醒只在本会话收起，仍可在「手动处理更新」里手动下载。
      </p>
    </div>
  );
}

/** Explicit alert when ww-manager, another tool, or the system interfered. */
export function LaunchAlertDialog({
  alert,
  busy,
  onDirectLaunch,
  onClose,
}: LaunchAlertDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const safeRef = useRef<HTMLButtonElement>(null);
  const openerRef = useRef<Element | null>(null);

  useEffect(() => {
    openerRef.current = document.activeElement;
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (!dialog.open) dialog.showModal();
    const frame = window.requestAnimationFrame(() => safeRef.current?.focus());
    const opener = openerRef.current as HTMLElement | null;
    return () => {
      window.cancelAnimationFrame(frame);
      if (dialog.open) dialog.close();
      if (opener && document.contains(opener)) opener.focus();
    };
  }, []);

  return (
    <dialog
      ref={dialogRef}
      className="tool-dialog launch-alert-dialog"
      aria-labelledby="launch-alert-title"
      aria-describedby="launch-alert-desc"
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onClose();
      }}
      onClick={(event) => {
        if (event.target === dialogRef.current && !busy) onClose();
      }}
    >
      <div className="tool-dialog__surface launch-alert__surface">
        <div className="launch-alert__body">
          <span className="launch-alert__icon" aria-hidden="true">
            <TriangleAlert size={23} strokeWidth={1.75} />
          </span>
          <div className="launch-alert__copy">
            <span className="launch-alert__eyebrow">
              <ShieldAlert size={13} strokeWidth={2} aria-hidden="true" />
              启动保护提示
            </span>
            <h2 id="launch-alert-title" className="launch-alert__title">
              {alert.title}
            </h2>
            <p id="launch-alert-desc" className="launch-alert__desc">
              {alert.message}
            </p>
            {alert.tool ? <span className="launch-alert__tool">涉及工具：{alert.tool}</span> : null}
          </div>
        </div>
        <footer className="launch-alert__footer">
          <button
            ref={safeRef}
            type="button"
            className="button button--outline"
            disabled={busy}
            onClick={onClose}
          >
            {alert.canDirectLaunch ? '取消' : '知道了'}
          </button>
          {alert.canDirectLaunch ? (
            <button
              type="button"
              className="button button--primary"
              disabled={busy}
              onClick={onDirectLaunch}
            >
              {busy ? '正在启动…' : '跳过工具，直接启动当前服'}
            </button>
          ) : null}
        </footer>
      </div>
    </dialog>
  );
}
