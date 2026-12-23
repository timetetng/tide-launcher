import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  CircleAlert,
  Download,
  Github,
  LoaderCircle,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import type {
  BackendInfo,
  DownloadProgress,
  LauncherApi,
  ServerId,
  TierRow,
  TierStatus,
  WallpaperPackStatus,
  WallpaperProgress,
} from '../api/types';
import { SERVERS } from '../data/mock';
import { formatBytes } from './ToolDialog';

const TIER_LABEL: Record<string, string> = {
  sd: 'SD · 流畅',
  hd: 'HD · 高清',
  uhd: 'UHD · 极致',
};

const TIER_STATE_LABEL: Record<string, string> = {
  installed: '已安装',
  unfinished: '未完成',
  unverified: '未校验',
  missing: '未安装',
};

function tierLabel(tier: string): string {
  return TIER_LABEL[tier.toLowerCase()] ?? tier.toUpperCase();
}

function errorText(error: unknown): string {
  if (typeof error === 'string') return error;
  if (error instanceof Error) return error.message;
  return String(error);
}

/** Live transfer read-out shown inside the long-running job dialogs. */
function TransferProgressPanel({
  progress,
  fallback,
}: {
  progress: DownloadProgress | null;
  fallback: string;
}) {
  const percent = progress ? Math.max(0, Math.min(100, progress.percent)) : 0;
  const parts: string[] = [];
  if (progress) {
    parts.push(`${percent.toFixed(1)}%`);
    if (progress.totalBytes > 0) {
      parts.push(`${formatBytes(progress.completedBytes)} / ${formatBytes(progress.totalBytes)}`);
    }
    if (progress.speedBps > 0) parts.push(`${formatBytes(progress.speedBps)}/s`);
    if (progress.file) parts.push(progress.file);
  }
  return (
    <div className="tide-pack-progress" role="status" aria-live="polite">
      <div
        className="tide-pack-progress__bar"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(percent)}
      >
        <span style={{ width: `${percent}%` }} />
      </div>
      <p className="tide-pack-progress__text">
        {progress ? parts.join(' · ') : fallback}
      </p>
    </div>
  );
}

/* -------------------------------------------------------------------------- */

interface DialogShellProps {
  id: string;
  heading: string;
  subtitle?: string;
  icon?: ReactNode;
  locked?: boolean;
  footer: ReactNode;
  onClose: () => void;
  children: ReactNode;
}

function DialogShell({
  id,
  heading,
  subtitle,
  icon,
  locked = false,
  footer,
  onClose,
  children,
}: DialogShellProps) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (!dialog.open) dialog.showModal();
    return () => {
      if (dialog.open) dialog.close();
    };
  }, []);
  return (
    <dialog
      ref={ref}
      id={id}
      className="tool-dialog tide-pack-dialog"
      aria-labelledby={`${id}-title`}
      onCancel={(event) => {
        event.preventDefault();
        if (!locked) onClose();
      }}
      onClick={(event) => {
        if (event.target === ref.current && !locked) onClose();
      }}
    >
      <div className="tool-dialog__surface tide-pack-dialog__surface">
        <header className="tool-dialog__header">
          {icon && (
            <span className="tool-dialog__icon" aria-hidden="true">
              {icon}
            </span>
          )}
          <div className="tool-dialog__heading-wrap">
            <h2 id={`${id}-title`} className="tool-dialog__heading">
              {heading}
            </h2>
            {subtitle && <p className="tool-dialog__subtitle">{subtitle}</p>}
          </div>
        </header>
        <div className="tool-dialog__body tide-pack-dialog__body">{children}</div>
        <footer className="tool-dialog__footer">{footer}</footer>
      </div>
    </dialog>
  );
}

/* -------------------------------------------------------------------------- */
/* Backend panel (click the top-right ww-manager badge)                       */
/* -------------------------------------------------------------------------- */

export interface BackendDialogProps {
  info: BackendInfo | null;
  busy: boolean;
  checking: boolean;
  error: string | null;
  onCheck: () => void;
  onUpdate: () => void;
  onCancel: () => void;
  onGithub: () => void;
  onClose: () => void;
}

export function BackendDialog({
  info,
  busy,
  checking,
  error,
  onCheck,
  onUpdate,
  onCancel,
  onGithub,
  onClose,
}: BackendDialogProps) {
  const installed = Boolean(info?.installed);
  let stateText = '正在读取…';
  if (info) {
    if (!installed) stateText = '未连接';
    else if (info.updateAvailable) stateText = `有新版本 ${info.latestVersion ?? ''}`;
    else stateText = '已连接 · 最新';
  }
  const versionText = info?.version ?? '—';
  const latestText = info?.latestVersion ?? (checking ? '检查中…' : '未知');
  return (
    <DialogShell
      id="backend-dialog"
      heading="ww-manager 后端"
      subtitle="启动器通过 ww-manager 读取状态并执行更新；不会自动升级。"
      icon={<RefreshCw size={18} strokeWidth={1.8} />}
      locked={busy}
      onClose={onClose}
      footer={
        <>
          <button
            type="button"
            className="button button--outline tide-pack-dialog__icon-button"
            title="打开 ww-manager 的 GitHub 项目"
            aria-label="打开 ww-manager 的 GitHub 项目"
            disabled={busy}
            onClick={onGithub}
          >
            <Github size={15} strokeWidth={1.9} aria-hidden="true" />
            <span>GitHub</span>
          </button>
          <div className="dialog-actions">
            <button
              type="button"
              className="button button--outline"
              disabled={busy || checking}
              onClick={onCheck}
            >
              {checking ? '检查中…' : '检查更新'}
            </button>
            {installed && info?.updateAvailable && info.latestVersion && (
              <button
                type="button"
                className="button button--primary"
                disabled={busy || checking}
                onClick={onUpdate}
              >
                {busy ? (
                  <LoaderCircle size={14} className="spin" aria-hidden="true" />
                ) : (
                  <Download size={14} aria-hidden="true" />
                )}
                {busy ? '正在更新…' : `更新到 ${info.latestVersion}`}
              </button>
            )}
            {busy && (
              <button type="button" className="button button--outline" onClick={onCancel}>
                取消更新
              </button>
            )}
            <button type="button" className="button button--outline" disabled={busy} onClick={onClose}>
              关闭
            </button>
          </div>
        </>
      }
    >
      <dl className="tide-pack-facts">
        <div>
          <dt>状态</dt>
          <dd className={info?.updateAvailable ? 'is-update' : undefined}>{stateText}</dd>
        </div>
        <div>
          <dt>当前版本</dt>
          <dd>{versionText}</dd>
        </div>
        <div>
          <dt>最新版本</dt>
          <dd className={info?.updateAvailable ? 'is-update' : undefined}>{latestText}</dd>
        </div>
        <div>
          <dt>安装来源</dt>
          <dd>{info?.managed ? '启动器自己的目录' : installed ? '本机已有安装' : '—'}</dd>
        </div>
        {info?.wwExe && (
          <div className="tide-pack-facts__wide">
            <dt>ww.exe</dt>
            <dd className="tide-pack-path">{info.wwExe}</dd>
          </div>
        )}
        {info?.gameDir && (
          <div className="tide-pack-facts__wide">
            <dt>游戏目录</dt>
            <dd className="tide-pack-path">{info.gameDir}</dd>
          </div>
        )}
      </dl>
      {(error || info?.error) && (
        <p className="tide-pack-error" role="alert">
          <CircleAlert size={14} aria-hidden="true" />
          <span>{error ?? info?.error}</span>
        </p>
      )}
    </DialogShell>
  );
}

/* -------------------------------------------------------------------------- */
/* Quality tier switcher (ww resource)                                        */
/* -------------------------------------------------------------------------- */

export interface TierDialogProps {
  api: LauncherApi;
  activeTier: string;
  busy: boolean;
  disabled: boolean;
  progress: DownloadProgress | null;
  onClose: () => void;
  onSelect: (tier: string) => void;
  onCancel: () => void;
}

export function TierDialog({
  api,
  activeTier,
  busy,
  disabled,
  progress,
  onClose,
  onSelect,
  onCancel,
}: TierDialogProps) {
  const [status, setStatus] = useState<TierStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = () => {
    setLoading(true);
    setError(null);
    void api
      .tierStatus()
      .then((next) => setStatus(next))
      .catch((reason) => setError(errorText(reason)))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const rows: TierRow[] = status?.rows ?? [];
  const locked = busy || disabled;
  return (
    <DialogShell
      id="tier-dialog"
      heading="画质档位"
      subtitle="切到已安装档位或下载新档位（ww resource）；下载会写入游戏目录，可能需要较长时间。"
      icon={<Download size={18} strokeWidth={1.8} />}
      onClose={onClose}
      footer={
        <>
          <span className="dialog-footnote">
            {busy
              ? '任务在后台运行，关闭这个面板不会中断下载。'
              : status?.gameDir
                ? `游戏目录：${status.gameDir}`
                : '未读取到游戏目录'}
          </span>
          <div className="dialog-actions">
            {busy && (
              <button type="button" className="button button--outline" onClick={onCancel}>
                取消任务
              </button>
            )}
            <button
              type="button"
              className="button button--outline"
              disabled={loading || busy}
              onClick={load}
            >
              <RefreshCw size={14} className={loading ? 'spin' : undefined} aria-hidden="true" />
              刷新
            </button>
            <button type="button" className="button button--outline" onClick={onClose}>
              关闭
            </button>
          </div>
        </>
      }
    >
      {busy && (
        <TransferProgressPanel
          progress={progress}
          fallback="正在准备画质档位任务，等待 ww-manager 返回进度…"
        />
      )}
      {loading && rows.length === 0 && (
        <p className="tide-pack-note">正在读取画质档位…</p>
      )}
      {(error || (status && !status.ok && status.error)) && (
        <p className="tide-pack-error" role="alert">
          <CircleAlert size={14} aria-hidden="true" />
          <span>{error ?? status?.error}</span>
        </p>
      )}
      {rows.length > 0 && (
        <ul className="tier-list">
          {rows.map((row) => {
            const isActive = row.active || row.tier.toLowerCase() === activeTier.toLowerCase();
            const size = row.installed
              ? row.totalSize
              : row.downloadSize ?? row.totalSize;
            const stateText = isActive ? '当前档位' : TIER_STATE_LABEL[row.state] ?? row.state;
            const action = isActive ? '使用中' : row.installed ? '切换到该档位' : '下载并切换';
            return (
              <li key={row.tier} className={`tier-row${isActive ? ' is-active' : ''}`}>
                <div className="tier-row__info">
                  <strong className="tier-row__name">{tierLabel(row.tier)}</strong>
                  <span className="tier-row__meta">
                    {stateText}
                    {row.version ? ` · v${row.version}` : ''}
                    {size ? ` · ${formatBytes(size)}` : ''}
                  </span>
                </div>
                <button
                  type="button"
                  className={`button ${isActive ? 'button--outline' : 'button--primary'}`}
                  disabled={isActive || locked}
                  onClick={() => onSelect(row.tier)}
                >
                  {busy && !isActive ? '处理中…' : action}
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {status && status.ok && rows.length === 0 && (
        <p className="tide-pack-note">ww-manager 没有返回任何画质档位。</p>
      )}
    </DialogShell>
  );
}

/* -------------------------------------------------------------------------- */
/* First-time game download (ww download <server> <tier>)                     */
/* -------------------------------------------------------------------------- */

export interface GameDownloadDialogProps {
  api: LauncherApi;
  defaultServer: ServerId | '';
  defaultTier: string;
  busy: boolean;
  progress: DownloadProgress | null;
  onClose: () => void;
  onConfirm: (server: ServerId, tier: string) => void;
  onCancel: () => void;
}

export function GameDownloadDialog({
  api,
  defaultServer,
  defaultTier,
  busy,
  progress,
  onClose,
  onConfirm,
  onCancel,
}: GameDownloadDialogProps) {
  const [server, setServer] = useState<ServerId>(defaultServer || 'cn');
  const [tier, setTier] = useState(defaultTier || 'sd');
  const [sizes, setSizes] = useState<Record<string, number | null>>({});

  useEffect(() => {
    void api
      .tierStatus()
      .then((status) => {
        const next: Record<string, number | null> = {};
        status.rows.forEach((row) => {
          next[row.tier.toLowerCase()] = row.totalSize;
        });
        setSizes(next);
      })
      .catch(() => {});
  }, [api]);

  return (
    <DialogShell
      id="game-download-dialog"
      heading="下载游戏本体"
      subtitle="会调用 ww download 把完整客户端下载到游戏目录；需要稳定网络和足够磁盘空间。"
      icon={<Download size={18} strokeWidth={1.8} />}
      onClose={onClose}
      footer={
        <>
          <span className="dialog-footnote">
            {busy ? '任务在后台运行，关闭这个面板不会中断下载。' : '首次下载耗时较长，可先下载后继续其他操作。'}
          </span>
          <div className="dialog-actions">
            {busy && (
              <button type="button" className="button button--outline" onClick={onCancel}>
                取消任务
              </button>
            )}
            <button type="button" className="button button--outline" onClick={onClose}>
              {busy ? '关闭' : '取消'}
            </button>
            <button
              type="button"
              className="button button--primary"
              disabled={busy}
              onClick={() => onConfirm(server, tier)}
            >
              {busy ? (
                <LoaderCircle size={14} className="spin" aria-hidden="true" />
              ) : (
                <Download size={14} aria-hidden="true" />
              )}
              {busy ? '正在下载…' : '开始下载'}
            </button>
          </div>
        </>
      }
    >
      {busy && (
        <TransferProgressPanel
          progress={progress}
          fallback="正在下载游戏本体，等待 ww-manager 返回进度…"
        />
      )}
      <fieldset className="tide-pack-fieldset" disabled={busy}>
        <legend>服务器</legend>
        <div className="tide-pack-options">
          {SERVERS.map((item) => (
            <label key={item.id} className={`tide-pack-option${server === item.id ? ' is-selected' : ''}`}>
              <input
                type="radio"
                name="game-download-server"
                value={item.id}
                checked={server === item.id}
                onChange={() => setServer(item.id)}
              />
              <span>{item.name}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset className="tide-pack-fieldset" disabled={busy}>
        <legend>画质档位</legend>
        <div className="tide-pack-options">
          {['sd', 'hd', 'uhd'].map((id) => (
            <label key={id} className={`tide-pack-option${tier === id ? ' is-selected' : ''}`}>
              <input
                type="radio"
                name="game-download-tier"
                value={id}
                checked={tier === id}
                onChange={() => setTier(id)}
              />
              <span>
                {tierLabel(id)}
                {sizes[id] ? ` · ${formatBytes(sizes[id] as number)}` : ''}
              </span>
            </label>
          ))}
        </div>
      </fieldset>
    </DialogShell>
  );
}

/* -------------------------------------------------------------------------- */
/* Official wallpaper pack                                                    */
/* -------------------------------------------------------------------------- */

export interface WallpaperPackDialogProps {
  pack: WallpaperPackStatus | null;
  progress: WallpaperProgress | null;
  busy: boolean;
  onClose: () => void;
  onFetch: () => void;
  onCancel: () => void;
  onRemove: () => void;
}

export function WallpaperPackDialog({
  pack,
  progress,
  busy,
  onClose,
  onFetch,
  onCancel,
  onRemove,
}: WallpaperPackDialogProps) {
  const installed = pack?.installedCount ?? 0;
  const total = pack?.totalCount ?? 0;
  const remaining = total - installed;
  const fetching = busy || Boolean(pack?.busy);
  const percent = progress ? Math.max(0, Math.min(100, progress.percent)) : 0;
  return (
    <DialogShell
      id="wallpaper-pack-dialog"
      heading="官方壁纸包"
      subtitle="把官方壁纸下载到启动器自己的目录，下载完成后会立刻替换轮播壁纸。"
      icon={<Download size={18} strokeWidth={1.8} />}
      locked={busy}
      onClose={onClose}
      footer={
        <>
          <span className="dialog-footnote">
            {pack?.complete ? '壁纸包已完整下载。' : total > 0 ? `还差 ${remaining} 张未下载。` : ''}
          </span>
          <div className="dialog-actions">
            {installed > 0 && (
              <button
                type="button"
                className="button button--outline"
                disabled={fetching}
                onClick={onRemove}
              >
                <Trash2 size={14} aria-hidden="true" />
                删除已下载
              </button>
            )}
            <button
              type="button"
              className="button button--primary"
              disabled={fetching || (total > 0 && installed >= total)}
              onClick={onFetch}
            >
              {fetching ? (
                <LoaderCircle size={14} className="spin" aria-hidden="true" />
              ) : (
                <Download size={14} aria-hidden="true" />
              )}
              {fetching
                ? '正在拉取…'
                : total > 0 && installed >= total
                  ? '壁纸包已完整'
                  : installed > 0
                    ? `继续拉取（${installed}/${total}）`
                    : `拉取壁纸包${pack?.totalBytes ? ` · ${formatBytes(pack.totalBytes)}` : ''}`}
            </button>
            {fetching && (
              <button type="button" className="button button--outline" onClick={onCancel}>
                取消下载
              </button>
            )}
            <button type="button" className="button button--outline" disabled={busy} onClick={onClose}>
              关闭
            </button>
          </div>
        </>
      }
    >
      <dl className="tide-pack-facts">
        <div>
          <dt>已下载</dt>
          <dd>
            {installed} / {total || '—'} 张
          </dd>
        </div>
        <div>
          <dt>占用空间</dt>
          <dd>
            {pack ? formatBytes(pack.installedBytes) : '—'}
            {pack && pack.totalBytes > 0 ? ` / ${formatBytes(pack.totalBytes)}` : ''}
          </dd>
        </div>
        {pack?.dir && (
          <div className="tide-pack-facts__wide">
            <dt>存放位置</dt>
            <dd className="tide-pack-path">{pack.dir}</dd>
          </div>
        )}
      </dl>
      {fetching && (
        <div className="tide-pack-progress" role="status" aria-live="polite">
          <div className="tide-pack-progress__bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(percent)}>
            <span style={{ width: `${percent}%` }} />
          </div>
          <p className="tide-pack-progress__text">
            {progress
              ? `${progress.file} · ${progress.index}/${progress.count} · ${percent.toFixed(1)}%`
              : '正在准备下载…'}
          </p>
        </div>
      )}
      {pack?.error && (
        <p className="tide-pack-error" role="alert">
          <CircleAlert size={14} aria-hidden="true" />
          <span>{pack.error}</span>
        </p>
      )}
    </DialogShell>
  );
}
