import { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  CircleAlert,
  Download,
  FolderOpen,
  LoaderCircle,
  Sparkles,
} from 'lucide-react';
import type { BackendInfo, GameDirPick, LauncherApi } from '../api/types';

interface SetupDialogProps {
  api: LauncherApi;
  info: BackendInfo;
  onInfoChange: (info: BackendInfo) => void;
  onFinished: () => void;
  onClose: () => void;
}

type SetupBusy = 'install' | 'pick' | 'save' | null;

function errorText(error: unknown): string {
  if (typeof error === 'string') return error;
  if (error instanceof Error) return error.message;
  try {
    return JSON.stringify(error);
  } catch {
    return String(error);
  }
}

/**
 * First-run setup: one-click ww-manager backend install (uv + ww-manager in
 * the launcher's own directory) and game directory selection. Shown only in
 * the native app when the backend or game directory is still missing.
 */
export function SetupDialog({ api, info, onInfoChange, onFinished, onClose }: SetupDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const openerRef = useRef<Element | null>(null);
  const [busy, setBusy] = useState<SetupBusy>(null);
  const [stepNote, setStepNote] = useState<string>('');
  const [error, setError] = useState<string | null>(null);
  const [picked, setPicked] = useState<GameDirPick | null>(null);

  useEffect(() => {
    openerRef.current = document.activeElement;
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (!dialog.open) dialog.showModal();
    const frame = window.requestAnimationFrame(() => headingRef.current?.focus());
    const opener = openerRef.current as HTMLElement | null;
    return () => {
      window.cancelAnimationFrame(frame);
      if (dialog.open) dialog.close();
      if (opener && document.contains(opener)) opener.focus();
    };
  }, []);

  useEffect(() => {
    let unlisten: (() => void) | undefined;
    let cancelled = false;
    void api
      .listenRunEvents((event) => {
        if (cancelled || event.kind !== 'log' || !event.text) return;
        if (event.action !== 'backend-install' && event.action !== 'backend-update') return;
        setStepNote(event.text);
      })
      .then((dispose) => {
        if (cancelled) dispose();
        else unlisten = dispose;
      })
      .catch(() => {});
    return () => {
      cancelled = true;
      unlisten?.();
    };
  }, [api]);

  const locked = busy !== null;
  const finishIfReady = (next: BackendInfo) => {
    if (next.installed && next.gameDir) onFinished();
  };

  const requestClose = () => {
    if (!locked) onClose();
  };

  const handleInstall = async () => {
    if (locked) return;
    setBusy('install');
    setError(null);
    setStepNote('正在准备下载…');
    try {
      const next = await api.backendInstall();
      onInfoChange(next);
      setStepNote('');
      finishIfReady(next);
    } catch (reason) {
      const text = errorText(reason);
      if (text.startsWith('已取消')) {
        setStepNote('');
        setError(null);
      } else {
        setError(text);
      }
    } finally {
      setBusy(null);
    }
  };

  const handleCancelInstall = async () => {
    try {
      await api.cancelJob();
    } catch {
      // Best-effort cancellation; the install promise reports the outcome.
    }
  };

  const handlePick = async () => {
    if (locked) return;
    setBusy('pick');
    setError(null);
    try {
      const result = await api.pickGameDir();
      if (!result) return;
      setPicked(result);
      if (!result.detected) {
        setError(null);
      }
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setBusy(null);
    }
  };

  const handleSaveGameDir = async () => {
    if (locked || !picked) return;
    setBusy('save');
    setError(null);
    try {
      const next = await api.setGameDir(picked.path);
      onInfoChange(next);
      finishIfReady(next);
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setBusy(null);
    }
  };

  const backendReady = info.installed;
  const gameReady = Boolean(info.gameDir) || picked !== null;

  return (
    <dialog
      ref={dialogRef}
      className="tool-dialog setup-dialog"
      aria-labelledby="setup-dialog-title"
      onCancel={(event) => {
        event.preventDefault();
        requestClose();
      }}
      onClick={(event) => {
        if (event.target === dialogRef.current) requestClose();
      }}
    >
      <div className="tool-dialog__surface setup-dialog__surface">
        <header className="tool-dialog__header">
          <span className="tool-dialog__icon" aria-hidden="true">
            <Sparkles size={20} strokeWidth={1.7} />
          </span>
          <div className="tool-dialog__heading-wrap">
            <h2 ref={headingRef} tabIndex={-1} id="setup-dialog-title" className="tool-dialog__heading">
              初始化启动台
            </h2>
            <p className="tool-dialog__subtitle">
              首次使用要准备 ww-manager 后端和游戏目录。所有内容都装在本机，不会改动游戏存档。
            </p>
          </div>
        </header>

        <div className="tool-dialog__body setup-dialog__body">
          <section className={`setup-step${backendReady ? ' is-done' : ''}`}>
            <div className="setup-step__head">
              <span className="setup-step__index">{backendReady ? <CheckCircle2 size={16} /> : '1'}</span>
              <h3 className="setup-step__title">后端 ww-manager</h3>
            </div>
            {backendReady ? (
              <p className="setup-step__copy">
                {info.version ? `已连接 ww-manager ${info.version}` : '已找到 ww-manager'}
                {info.managed ? '，安装在启动器自己的目录。' : '（使用本机已有安装）。'}
              </p>
            ) : (
              <p className="setup-step__copy">
                尚未安装。启动器会下载官方 uv，再由它把 ww-manager 和 Python 3.13
                装进启动器自己的目录，不影响系统里的其他工具。
              </p>
            )}
            {!backendReady && (
              <div className="setup-step__actions">
                <button
                  type="button"
                  className="button button--primary setup-step__action"
                  disabled={locked}
                  onClick={() => void handleInstall()}
                >
                  {busy === 'install' ? (
                    <LoaderCircle size={14} className="spin" aria-hidden="true" />
                  ) : (
                    <Download size={14} aria-hidden="true" />
                  )}
                  {busy === 'install' ? '正在安装 ww-manager…' : '一键安装 ww-manager'}
                </button>
                {busy === 'install' && (
                  <button
                    type="button"
                    className="button button--outline setup-step__action"
                    onClick={() => void handleCancelInstall()}
                  >
                    取消安装
                  </button>
                )}
              </div>
            )}
          </section>

          <section className={`setup-step${gameReady ? ' is-done' : ''}`}>
            <div className="setup-step__head">
              <span className="setup-step__index">{gameReady ? <CheckCircle2 size={16} /> : '2'}</span>
              <h3 className="setup-step__title">游戏目录</h3>
            </div>
            {info.gameDir ? (
              <p className="setup-step__copy setup-step__path">{info.gameDir}</p>
            ) : (
              <p className="setup-step__copy">
                选择包含 <code>Wuthering Waves.exe</code> 的文件夹；如果选的是外层目录，
                启动台会自动找到 <code>Wuthering Waves Game</code>。空目录也可以，之后可从启动台下载游戏。
              </p>
            )}
            {info.gameDirMissing && (
              <p className="setup-step__hint">之前记录的目录不存在：{info.gameDirMissing}</p>
            )}
            {picked && !info.gameDir && (
              <p className="setup-step__copy setup-step__path">{picked.path}</p>
            )}
            {picked && !picked.detected && !info.gameDir && (
              <p className="setup-step__hint">
                这个目录里没有找到 <code>Wuthering Waves.exe</code>；可以把它作为下载目标，稍后在启动台下载游戏。
              </p>
            )}
            {!info.gameDir && (
              <div className="setup-step__actions">
                <button
                  type="button"
                  className="button button--outline setup-step__action"
                  disabled={locked}
                  onClick={() => void handlePick()}
                >
                  {busy === 'pick' ? (
                    <LoaderCircle size={14} className="spin" aria-hidden="true" />
                  ) : (
                    <FolderOpen size={14} aria-hidden="true" />
                  )}
                  选择游戏目录…
                </button>
                {picked && (
                  <button
                    type="button"
                    className="button button--primary setup-step__action"
                    disabled={locked}
                    onClick={() => void handleSaveGameDir()}
                  >
                    {busy === 'save' ? '正在保存…' : '使用这个目录'}
                  </button>
                )}
              </div>
            )}
          </section>

          {stepNote && busy === 'install' && (
            <p className="setup-step__hint setup-step__hint--live" role="status" aria-live="polite">
              {stepNote}
            </p>
          )}
          {error && (
            <p className="setup-step__error" role="alert">
              <CircleAlert size={14} aria-hidden="true" />
              <span>{error}</span>
            </p>
          )}
        </div>

        <footer className="tool-dialog__footer setup-dialog__footer">
          <span className="dialog-footnote">
            {backendReady && gameReady
              ? '准备就绪，可以进入启动台。'
              : '也可以稍后再说，按 docs/BACKEND-SETUP.md 手动配置。'}
          </span>
          <div className="dialog-actions">
            <button type="button" className="button button--outline" disabled={locked} onClick={requestClose}>
              稍后再说
            </button>
            <button
              type="button"
              className="button button--primary"
              disabled={locked || !backendReady || !gameReady}
              onClick={onFinished}
            >
              进入启动台
            </button>
          </div>
        </footer>
      </div>
    </dialog>
  );
}
