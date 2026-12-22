import type { CSSProperties } from 'react';
import { ArrowUpRight, Check, LoaderCircle, ShieldCheck } from 'lucide-react';
import {
  CACHE_HELP,
  CACHE_OPTIONS,
  SERVERS,
  type CacheMode,
  type ServerId,
} from '../data/mock';
import type { BusyState } from '../types';

interface ServerRailProps {
  current: ServerId;
  busy: BusyState | null;
  cacheMode: CacheMode;
  onlySwitch: boolean;
  onLaunch: (server: ServerId) => void;
  onCacheChange: (mode: CacheMode) => void;
}

export function ServerRail({
  current,
  busy,
  cacheMode,
  onlySwitch,
  onLaunch,
  onCacheChange,
}: ServerRailProps) {
  const activeCacheIndex = CACHE_OPTIONS.findIndex((option) => option.id === cacheMode);

  return (
    <section className="server-rail" aria-labelledby="server-heading">
      <div className="rail-intro">
        <h1 id="server-heading" className="rail-title">
          选择服务器
        </h1>
        <p className="rail-lede">切换完成后，会自动启动游戏。</p>
      </div>

      <ul className="server-list" role="list" aria-label="要启动的服务器">
        {SERVERS.map((server, index) => {
          const isCurrent = server.id === current;
          const isBusyHere = busy?.server === server.id;
          const isPrimary = isCurrent && !busy;

          let stageText = `${server.tagline} · 点击切换并启动`;
          if (isPrimary) stageText = '当前服务器 · 点击直接启动';
          if (isBusyHere && busy) {
            if (busy.stage === 'checking') stageText = '正在检查游戏环境…';
            else if (busy.stage === 'switching') stageText = `正在切换到${server.name}…`;
            else if (busy.stage === 'launching') stageText = '正在启动游戏…';
            else stageText = onlySwitch ? '已切换到当前服务器' : '已启动 · 流程完成';
          }

          const buttonClass = [
            'server-button',
            isPrimary ? 'is-current' : '',
            isBusyHere ? 'is-busy' : '',
          ]
            .filter(Boolean)
            .join(' ');

          return (
            <li
              key={server.id}
              className="reveal-item"
              style={{ '--reveal-index': index + 1 } as CSSProperties}
            >
              <button
                type="button"
                className={buttonClass}
                disabled={busy !== null}
                onClick={() => onLaunch(server.id)}
                aria-label={`${isCurrent ? '启动游戏，当前服务器为' : '切换并启动'}${server.name}`}
              >
                <span className="server-mark" aria-hidden="true">
                  <span
                    className="server-mark__dot"
                    style={{ '--server-color': server.color } as CSSProperties}
                  />
                </span>

                <span className="server-copy">
                  <span className="server-name-line">
                    <span className="server-name">{server.name}</span>
                    <span className="server-code">{server.code}</span>
                  </span>
                  <span className="server-tagline">{stageText}</span>
                </span>

                <span className="server-go" aria-hidden="true">
                  {isBusyHere ? (
                    busy?.stage === 'done' ? (
                      <Check size={17} strokeWidth={2.1} />
                    ) : (
                      <LoaderCircle className="spin" size={17} strokeWidth={2} />
                    )
                  ) : (
                    <ArrowUpRight size={17} strokeWidth={1.9} />
                  )}
                </span>

                {isBusyHere && busy && (
                  <span
                    className="server-progress"
                    role="progressbar"
                    aria-label={`${server.name}启动进度`}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={busy.progress}
                  >
                    <span
                      className="server-progress__fill"
                      style={{ width: `${busy.progress}%` }}
                    />
                  </span>
                )}
              </button>
            </li>
          );
        })}
      </ul>

      <fieldset className="cache-group" disabled={busy !== null}>
        <legend className="cache-legend">
          <span className="cache-legend__title">国际服缓存</span>
          <span className="cache-legend__hint">仅切换国际服时生效</span>
        </legend>

        <div
          className="segmented"
          style={{ '--segment-index': activeCacheIndex } as CSSProperties}
        >
          <span className="segmented__thumb" aria-hidden="true" />
          {CACHE_OPTIONS.map((option) => (
            <label className="segmented__option" key={option.id}>
              <input
                type="radio"
                name="cache-mode"
                value={option.id}
                checked={cacheMode === option.id}
                onChange={() => onCacheChange(option.id)}
                aria-describedby="cache-help"
              />
              <span>{option.label}</span>
            </label>
          ))}
        </div>

        <p className="cache-help" id="cache-help" aria-live="polite">
          {CACHE_HELP[cacheMode]}
        </p>
      </fieldset>

      <p className="rail-footnote">
        <ShieldCheck size={14} strokeWidth={1.8} aria-hidden="true" />
        <span>界面预览 · 不会执行真实切服、清理或更新</span>
      </p>
    </section>
  );
}
