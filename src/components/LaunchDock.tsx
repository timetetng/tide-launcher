import type { CSSProperties } from 'react';
import { ArrowUpRight, Check, LoaderCircle, RefreshCw } from 'lucide-react';
import type { CacheMode, LatestVersions, ServerId, StatusInfo, ToolId } from '../api/types';
import {
  CACHE_HELP,
  CACHE_OPTIONS,
  SERVERS,
} from '../data/mock';
import type { BusyState } from '../types';
import { ToolDock, Footer } from './ToolDock';

interface LaunchDockProps {
  current: ServerId | '';
  busy: BusyState | null;
  cacheMode: CacheMode;
  onlySwitch: boolean;
  forceVerify: boolean;
  status: StatusInfo;
  statusLoading: boolean;
  latestVersions: LatestVersions | null;
  versionsChecking: boolean;
  refreshing: boolean;
  /** True while a non-launch task (verify / incremental update) is running. */
  locked: boolean;
  /** Also locks status/cache/tools while a cache-only download runs; launch stays available. */
  auxLocked: boolean;
  cacheSaving: boolean;
  onLaunch: (server: ServerId) => void;
  onCacheChange: (mode: CacheMode) => void;
  onRefresh: () => void;
  onToolOpen: (tool: ToolId) => void;
  onOnlySwitchChange: (checked: boolean) => void;
  onForceVerifyChange: (checked: boolean) => void;
  onSystemAction: (action: 'open-dir' | 'config' | 'force-kill') => void;
}

function isNewerVersion(candidate: string, installed: string): boolean {
  if (!/^\d+(?:\.\d+)*$/.test(candidate.trim()) || !/^\d+(?:\.\d+)*$/.test(installed.trim())) {
    return false;
  }
  const left = candidate.trim().split('.').map(Number);
  const right = installed.trim().split('.').map(Number);
  const length = Math.max(left.length, right.length);
  for (let index = 0; index < length; index += 1) {
    const a = left[index] ?? 0;
    const b = right[index] ?? 0;
    if (a !== b) return a > b;
  }
  return false;
}

/**
 * v0.5 — quiet, typographic command shelf.
 * Same four related parts as v0.4, re-set with one sans-serif system, more air,
 * and far fewer competing micro-labels:
 *   启动：标题 + 三服分段轨道 + 启动选项/快捷操作
 *   状态：版本 / 画质 / 工具版本 + 刷新（当前服务器已由主按钮高亮表达，不再重复一行）
 *   国际服缓存：自动 / 完整 / 补丁 + 当前策略说明
 *   辅助工具：2×2，图标 + 名称
 */
export function LaunchDock({
  current,
  busy,
  cacheMode,
  onlySwitch,
  forceVerify,
  status,
  statusLoading,
  latestVersions,
  versionsChecking,
  refreshing,
  locked,
  auxLocked,
  cacheSaving,
  onLaunch,
  onCacheChange,
  onRefresh,
  onToolOpen,
  onOnlySwitchChange,
  onForceVerifyChange,
  onSystemAction,
}: LaunchDockProps) {
  const cacheIndex = CACHE_OPTIONS.findIndex((option) => option.id === cacheMode);
  const loadingLabel = statusLoading ? '读取中…' : '—';
  const currentLatest = status.ok ? latestVersions?.[status.server as ServerId] : undefined;
  const gameUpdateAvailable =
    Boolean(currentLatest?.ok && currentLatest.version) &&
    isNewerVersion(currentLatest?.version ?? '', status.version);
  const versionText = status.ok
    ? gameUpdateAvailable
      ? `${status.version}→${currentLatest?.version}`
      : status.version
    : loadingLabel;
  const tierText = status.ok ? status.tierLabel : loadingLabel;
  const toolText = status.ok
    ? status.latestVersion
      ? `${status.toolVersion}→${status.latestVersion}`
      : status.toolVersion
    : loadingLabel;
  const disabledForTask = busy !== null || locked;
  const disabledForAux = disabledForTask || auxLocked;

  return (
    <section className="v2-dock" aria-labelledby="server-heading">
      <div className="dock-launch glass-slab">
        <div className="dock-head">
          <div className="dock-title-block">
            <h1 id="server-heading" className="dock-title">
              选择服务器
            </h1>
            <p className="dock-lede">切换后自动启动</p>
          </div>
        </div>

        <ul className="dock-servers" role="list" aria-label="要启动的服务器">
          {SERVERS.map((server) => {
            const isCurrent = server.id === current;
            const isBusyHere = busy?.server === server.id;
            const showsCurrent = isCurrent && busy === null;
            const channelVersion = latestVersions?.[server.id];
            const versionReady = Boolean(channelVersion?.ok && channelVersion.version);
            const versionPending = versionsChecking && !versionReady;
            const channelVersionText = versionReady
              ? `最新 ${channelVersion?.version}`
              : versionPending
                ? '检查版本…'
                : '版本未知';
            const channelVersionTitle = versionReady
              ? `${server.name}官方最新版本 ${channelVersion?.version}，启动时自动检查。`
              : versionPending
                ? `正在查询${server.name}官方最新版本…`
                : `${server.name}官方版本暂不可用：${channelVersion?.error ?? latestVersions?.error ?? '网络不可达'}`;

            let stageText = '';
            if (showsCurrent) stageText = locked ? '当前' : '当前 · 直接启动';
            if (isBusyHere && busy) {
              if (busy.stage === 'checking') stageText = '检查游戏环境…';
              else if (busy.stage === 'switching') stageText = '正在切换…';
              else if (busy.stage === 'launching') stageText = '正在启动游戏…';
              else stageText = onlySwitch ? '切换完成' : '已启动 · 完成';
            }

            const buttonClass = [
              'dock-server',
              showsCurrent ? 'is-current' : '',
              isBusyHere ? 'is-busy' : '',
            ]
              .filter(Boolean)
              .join(' ');

            return (
              <li key={server.id} className={showsCurrent ? 'is-current' : undefined}>
                <button
                  type="button"
                  className={buttonClass}
                  disabled={disabledForTask}
                  onClick={() => onLaunch(server.id)}
                  aria-label={`${isCurrent ? '启动游戏，当前服务器为' : '切换并启动'}${server.name}${versionReady ? `，官方最新版本 ${channelVersion?.version}` : ''}`}
                  title={channelVersionTitle}
                >
                  <span className="dock-server__copy">
                    <span className="dock-server__name-line">
                      <span className="dock-server__name">{server.name}</span>
                    </span>
                    {stageText && (
                      <span className="dock-server__tag" key={stageText}>
                        {stageText}
                      </span>
                    )}
                  </span>
                  <span className="dock-server__go" aria-hidden="true">
                    {isBusyHere ? (
                      busy?.stage === 'done' ? (
                        <Check size={15} strokeWidth={2.1} />
                      ) : (
                        <LoaderCircle className="spin" size={15} strokeWidth={2} />
                      )
                    ) : (
                      <ArrowUpRight size={15} strokeWidth={1.9} />
                    )}
                  </span>
                  {isBusyHere && busy && (
                    <span
                      className="dock-server__progress"
                      role="progressbar"
                      aria-label={`${server.name}启动进度`}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={busy.progress}
                    >
                      <span
                        className="dock-server__progress-fill"
                        style={{ width: `${busy.progress}%` }}
                      />
                    </span>
                  )}
                  {/* Inside the button so the hover lift/scale moves the
                      version together with every other piece of the card. */}
                  <span
                    className={`dock-server__version${versionPending ? ' is-checking' : ''}${!versionReady && !versionPending ? ' is-unavailable' : ''}`}
                    aria-hidden="true"
                  >
                    {channelVersionText}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>

        <Footer
          disabled={disabledForAux}
          onlySwitch={onlySwitch}
          forceVerify={forceVerify}
          onOnlySwitchChange={onOnlySwitchChange}
          onForceVerifyChange={onForceVerifyChange}
          onSystemAction={onSystemAction}
        />
      </div>

      <div className="dock-side">
        <div className="dock-status glass-slab">
          <dl className="dock-stats">
            <div className="dock-stat">
              <dt>游戏版本</dt>
              <dd
                className={gameUpdateAvailable ? 'dock-stat__update' : undefined}
                title={
                  gameUpdateAvailable
                    ? `${status.server}官方最新版本 ${currentLatest?.version} 已发布，可打开「手动处理更新」获取。`
                    : undefined
                }
              >
                {versionText}
              </dd>
            </div>
            <div className="dock-stat">
              <dt>画质档位</dt>
              <dd title={status.tierUnfinished ? '当前档位更新未完成，可运行校验修复补齐。' : undefined}>
                {tierText}
              </dd>
            </div>
            <div className="dock-stat">
              <dt>工具版本</dt>
              <dd
                className={status.latestVersion ? 'dock-stat__update' : undefined}
                title={status.latestVersion ? `ww-manager 有新版本 ${status.latestVersion} 可用。` : undefined}
              >
                {toolText}
              </dd>
            </div>
          </dl>
          <button
            type="button"
            className="dock-refresh"
            onClick={onRefresh}
            disabled={refreshing || disabledForAux || cacheSaving}
            title="重新读取当前状态"
          >
            <RefreshCw
              size={14}
              strokeWidth={1.9}
              className={refreshing ? 'spin' : undefined}
              aria-hidden="true"
            />
            <span>{refreshing ? '刷新中…' : '刷新'}</span>
          </button>
        </div>

        <div className="dock-tiles">
          <fieldset
            className="v2-cache"
            aria-labelledby="cache-heading"
            disabled={disabledForAux || cacheSaving}
          >
            {/* Native fieldset keeps grouped-radio semantics and the disabled state.
                Its panel is a normal inner block: <legend> is painted over a fieldset's
                border by the browser and ignores normal padding, which is what made the
                heading hug the top edge in earlier builds. */}
            <div className="v2-cache__panel glass-slab">
              <h2 id="cache-heading" className="v2-cache__title">
                国际服缓存
                <span className="sr-only">（仅切换国际服时生效）</span>
              </h2>
              <div
                className="v2-segmented"
                style={{ '--segment-index': cacheIndex } as CSSProperties}
              >
                <span className="v2-segmented__thumb" aria-hidden="true" />
                {CACHE_OPTIONS.map((option) => (
                  <label className="v2-segmented__option" key={option.id}>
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
              <p className="v2-cache__help" id="cache-help" aria-live="polite">
                {cacheSaving ? '正在保存缓存策略…' : CACHE_HELP[cacheMode]}
              </p>
            </div>
          </fieldset>

          <section className="dock-tools glass-slab" aria-labelledby="tools-heading">
            <h2 id="tools-heading" className="dock-group-label">
              辅助工具
            </h2>
            <ToolDock disabled={disabledForAux} onOpen={onToolOpen} />
          </section>
        </div>
      </div>
    </section>
  );
}
