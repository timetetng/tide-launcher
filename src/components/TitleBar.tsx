import { Minus, X } from 'lucide-react';
import { BrandMark } from './BrandMark';
import brandLogo from '../assets/brand/wuthering-waves-logo.png';

export type WindowAction = 'minimize' | 'close';
export type ConnectionState = 'loading' | 'ready' | 'error';

interface TitleBarProps {
  onWindowAction: (action: WindowAction) => void;
  mode: 'native' | 'preview';
  connection: ConnectionState;
  toolVersion?: string;
  connectionDetail?: string | null;
  /** Red dot + hint when a newer ww-manager backend is available on PyPI. */
  hasBackendUpdate?: boolean;
  backendBusy?: boolean;
  onOpenBackend?: () => void;
}

export function TitleBar({
  onWindowAction,
  mode,
  connection,
  toolVersion,
  connectionDetail,
  hasBackendUpdate = false,
  backendBusy = false,
  onOpenBackend,
}: TitleBarProps) {
  let badgeText = '界面预览 · 模拟数据';
  let badgeTone = 'preview';
  let badgeTitle = '浏览器预览使用演示数据，不会调用 ww 或改动游戏文件。';
  if (mode === 'native') {
    if (connection === 'ready') {
      badgeText = toolVersion && toolVersion !== '—'
        ? `已连接 ww-manager ${toolVersion}`
        : '已连接 ww-manager';
      badgeTone = 'ready';
      badgeTitle = '已连接到本机 ww-manager；点击查看后端状态与更新。';
    } else if (connection === 'error') {
      badgeText = '未连接 · 请检查启动配置';
      badgeTone = 'error';
      badgeTitle = connectionDetail || '无法读取 ww 状态，请检查配置。';
    } else {
      badgeText = '正在读取 ww-manager…';
      badgeTone = 'loading';
      badgeTitle = '正在读取本机 ww-manager 的状态。';
    }
  }
  if (hasBackendUpdate) {
    badgeTitle = `有新版本 ww-manager 可用 · ${badgeTitle}`;
  }

  const badgeClass = `tide-connection preview-badge preview-badge--${badgeTone}${
    hasBackendUpdate ? ' preview-badge--hasUpdate' : ''
  }`;
  const badgeBody = (
    <>
      <span className="tide-connection__dot" aria-hidden="true" />
      <span>{badgeText}</span>
      {hasBackendUpdate && (
        <span className="tide-connection__update-dot" aria-label="ww-manager 有新版本" title="ww-manager 有新版本" />
      )}
    </>
  );

  return (
    <header className="tide-top" data-tauri-drag-region>
      <div className="tide-brand" data-tauri-drag-region>
        <span className="tide-brand__mark">
          <BrandMark size={25} />
        </span>
        <img className="tide-brand__logo" src={brandLogo} alt="鸣潮" draggable={false} />
        <span className="tide-brand__rule" aria-hidden="true" />
        <span className="tide-brand__sub">潮汐驾驶台</span>
      </div>

      <div className="tide-top__right" data-tauri-drag-region>
        {mode === 'native' ? (
          <button
            type="button"
            className={badgeClass}
            data-connection={badgeTone}
            title={badgeTitle}
            disabled={backendBusy}
            onClick={onOpenBackend}
          >
            {badgeBody}
          </button>
        ) : (
          <span
            className={badgeClass}
            data-tauri-drag-region
            data-connection={badgeTone}
            role="status"
            aria-live="polite"
            title={badgeTitle}
          >
            {badgeBody}
          </span>
        )}
        <div className="tide-window-actions" aria-label="窗口控制">
          <button
            type="button"
            className="tide-window-button"
            aria-label="最小化窗口"
            title="最小化"
            onClick={() => onWindowAction('minimize')}
          >
            <Minus size={15} strokeWidth={1.8} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="tide-window-button tide-window-button--close window-button--close"
            aria-label="关闭窗口"
            title="关闭"
            onClick={() => onWindowAction('close')}
          >
            <X size={15} strokeWidth={1.8} aria-hidden="true" />
          </button>
        </div>
      </div>
    </header>
  );
}
