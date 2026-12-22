/* 潮汐驾驶台 · 外观预览脚本（仅演示数据，不调用任何真实启动器接口）。
 * 壁纸列表与随机播放顺序复用正式版的 WALLPAPERS 与主题生成函数。 */
import { WALLPAPERS } from '../src/data/wallpapers';
import { WALLPAPER_INTERVAL_MS, shuffledOrder, wallpaperStyle } from '../src/lib/tideWallpapers';

(() => {
  'use strict';

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));
  const GIB = 1024 ** 3;
  const MIB = 1024 ** 2;

  const servers = {
    cn: { name: '官服', latest: '3.8.0', note: '一切就绪。选择服务器后，直接进入游戏。' },
    bilibili: { name: 'B 服', latest: '3.8.0', note: '一切就绪。B 服差异缓存会在切换时自动校验。' },
    global: { name: '国际服', latest: '3.9.0', note: '国际服有 3.9.0 新版本，版本开放前可直接游玩，开放后由更新提示引导安装。' },
  };
  const cacheHints = {
    auto: '按文件系统自动选择，省空间也省心。',
    full: '保存完整资源，切换国际服时通常更快。',
    patch: '只保存差异部分，占用空间更小。',
  };
  const logSamples = [
    ['04:21:08', '检查游戏环境与 ww-manager…', ''],
    ['04:21:08', '> ww checkout global --cache-mode patch', 'command'],
    ['04:21:09', '正在读取资源索引并比较差异…', ''],
    ['04:21:12', '[完成] 已切换到国际服。', 'success'],
    ['04:21:12', '正在启动游戏（-krqlv=sd）…', ''],
    ['04:21:13', '[完成] 国际服 · 游戏已启动，可以开始游玩了。', 'success'],
  ];
  const VALID_MODES = ['idle', 'preload', 'smallupdate', 'updating', 'paused', 'ready', 'blocked', 'log', 'menu'];
  const MODE_ALIASES = { download: 'updating', resume: 'paused' };

  const UPDATES = {
    major: {
      kind: 'major',
      version: '3.9.0',
      label: '大版本预下载',
      promptKind: '大版本预下载',
      // 标题与日程行照上游 ui/reminder.py::incremental_reminder_text 与
      // commands/incremental_reminder.py::schedule_hint_lines 的输出；
      // 版本号、大小、时间为预览演示数据。正文里上游的 CLI 指令
      // 「使用 ww predownload 下载」在 GUI 里由主按钮与说明替代。
      promptTitle: '[鸣潮] 3.9.0 可下载增量包！',
      promptCta: '后台预下载',
      promptCopy: '3.9.0 增量包已可预下载（演示 2.72 GB）。当前 3.8.0 仍可照常游玩；进入游戏时会自动暂停并保留进度。',
      scheduleLines: [
        '下一版本：3.9',
        '预下载：2026-12-24 11:00（UTC+8）',
        '维护时间：2026-12-25 06:00~11:00（UTC+8）',
      ],
      promptNote: '预下载只写入更新缓存，不会改动正在游玩的 3.8.0；点「稍后提醒」会收起，可从启动按钮上方恢复。',
      runningTitle: '正在预下载 3.9.0',
      pausedTitle: '3.9.0 预下载已暂停',
      pausedCopy: '进度已保存。可以继续更新，也可以先进入游戏；进入游戏不会清除已下载内容。',
      pausedNote: '稍后继续或关闭窗口都不会丢失进度；下次打开时仍会提示你。',
      readyTitle: '3.9.0 预下载已完成',
      readyCopy: '更新内容已下载到本机。版本正式开放后、关闭游戏时即可安装，当前 3.8.0 仍可正常游玩。',
      readyNote: '安装前会先确认游戏已关闭；不会在你进入游戏时强制安装。',
      totalBytes: 2.72 * GIB,
      baseSpeed: 18.4 * MIB,
      file: 'Client/Content/Paks/pakchunk9-WindowsNoEditor.pak',
    },
    minor: {
      kind: 'minor',
      version: '3.8.1',
      label: '版本更新',
      promptKind: '版本更新',
      promptTitle: '[鸣潮] 3.8.1 可下载增量包！',
      promptCta: '立即下载',
      promptCopy: '3.8.1 增量包已可下载（演示 420 MB）。可以现在更新，也可以先进入游戏；更新时进入游戏会自动暂停并保留进度。',
      // 小更新没有可用的下一版本日程，上游 schedule_hint_lines(None) 返回 []。
      scheduleLines: [],
      promptNote: '小更新也会主动提醒，但不会锁住「进入游戏」。',
      runningTitle: '正在更新到 3.8.1',
      pausedTitle: '3.8.1 更新已暂停',
      pausedCopy: '进度已保存。可以继续更新，也可以先进入游戏；进入游戏不会清除已下载内容。',
      pausedNote: '稍后继续或关闭窗口都不会丢失进度；下次打开时仍会提示你。',
      readyTitle: '3.8.1 更新已下载',
      readyCopy: '关闭游戏后即可安装这次小更新；当前版本仍可正常进入游戏。',
      readyNote: '安装前会先确认游戏已关闭；不会在你进入游戏时强制安装。',
      totalBytes: 420 * MIB,
      baseSpeed: 22 * MIB,
      file: 'Client/Content/Paks/pakchunk-patch-3.8.1.pak',
    },
  };

  const stage = $('#stage');
  const toastHost = $('#toastHost');
  const statusPanel = $('#statusPanel');
  const updatePromptPanel = $('#updatePromptPanel');
  const downloadPanel = $('#downloadPanel');
  const pausedPanel = $('#pausedPanel');
  const readyPanel = $('#readyPanel');
  const runLog = $('#runLog');
  const utilityPanel = $('#utilityPanel');
  const utilityToggle = $('#utilityToggle');
  const updateChip = $('#updateChip');
  const blockedDialog = $('#blockedDialog');
  const launchButton = $('#launchButton');
  const launchLabel = $('#launchLabel');
  const launchSub = $('#launchSub');
  const launchMeta = $('#launchMeta');
  const onlySwitch = $('#onlySwitchOption');
  const forceVerify = $('#forceVerifyOption');
  const refreshButton = $('#refreshButton');
  const wallpaperCurrent = $('#wallpaperCurrent');
  const wallpaperPrevious = $('#wallpaperPrevious');
  const wallpaperName = $('#wallpaperName');
  const wallpaperTab = $('#wallpaperTab');
  const wallpaperCount = $('#wallpaperCount');
  const wallpaperToggle = $('#wallpaperToggle');
  const wallpaperToggleIcon = $('#wallpaperToggleIcon');

  let mode = 'idle';
  let currentServer = 'cn';
  let cacheMode = 'auto';
  let updateKind = 'major';
  /** 'available' | 'paused' | 'ready' | null — an update the user set aside while idle. */
  let dormantState = null;
  let launching = false;
  let launchTimer = null;
  let toastTimer = null;
  let tickTimer = null;
  let wallpaperOrder = shuffledOrder(WALLPAPERS.length);
  let wallpaperCursor = 0;
  let wallpaperTimer = null;
  let wallpaperPaused = false;
  let activeWallpaper = null;
  let wallpaperPreload = null;
  const progress = { completed: 0, speed: 0, baseSpeed: 0 };

  function wallpaperAt(cursor) {
    const total = WALLPAPERS.length;
    return WALLPAPERS[wallpaperOrder[((cursor % total) + total) % total]];
  }

  function applyWallpaper(asset, previous, animate = true) {
    const theme = asset.theme;
    const variables = {
      ...wallpaperStyle(theme),
      '--panel': `rgba(${theme.panelRgb}, 0.92)`,
      '--panel-solid': `rgb(${theme.panelStrongRgb})`,
      '--line': `rgba(${theme.lineRgb}, 0.17)`,
      '--line-strong': `rgba(${theme.lineRgb}, 0.28)`,
      '--line-soft': `rgba(${theme.lineRgb}, 0.10)`,
    };
    for (const [key, value] of Object.entries(variables)) stage.style.setProperty(key, value);
    stage.dataset.wallpaperId = asset.id;
    if (previous && animate) {
      wallpaperPrevious.src = previous.src;
      wallpaperPrevious.style.objectPosition = previous.position;
      wallpaperPrevious.hidden = false;
    } else {
      wallpaperPrevious.hidden = true;
    }
    wallpaperCurrent.src = asset.src;
    wallpaperCurrent.style.objectPosition = asset.position;
    wallpaperCurrent.style.animation = 'none';
    void wallpaperCurrent.offsetWidth;
    wallpaperCurrent.style.animation = '';
    wallpaperName.textContent = asset.title;
    wallpaperTab.textContent = asset.tab;
    wallpaperCount.textContent = `${String((((wallpaperCursor % WALLPAPERS.length) + WALLPAPERS.length) % WALLPAPERS.length) + 1).padStart(2, '0')} / ${String(WALLPAPERS.length).padStart(2, '0')}`;
    wallpaperCount.setAttribute('aria-label', `第 ${(((wallpaperCursor % WALLPAPERS.length) + WALLPAPERS.length) % WALLPAPERS.length) + 1} 张，共 ${WALLPAPERS.length} 张`);
    wallpaperCurrent.closest('.launcher-stage')?.setAttribute(
      'aria-label',
      `鸣潮启动台外观预览，当前壁纸：${asset.title} · ${asset.tab}`,
    );
    activeWallpaper = asset;
    wallpaperPreload = new Image();
    wallpaperPreload.src = wallpaperAt(wallpaperCursor + 1).src;
  }

  function scheduleWallpaper() {
    window.clearTimeout(wallpaperTimer);
    if (wallpaperPaused || WALLPAPERS.length < 2) return;
    wallpaperTimer = window.setTimeout(() => {
      const previous = activeWallpaper;
      wallpaperCursor += 1;
      applyWallpaper(wallpaperAt(wallpaperCursor), previous, true);
      scheduleWallpaper();
    }, WALLPAPER_INTERVAL_MS);
  }

  function moveWallpaper(delta) {
    const previous = activeWallpaper;
    wallpaperCursor += delta;
    applyWallpaper(wallpaperAt(wallpaperCursor), previous, true);
    scheduleWallpaper();
  }

  function setWallpaperPaused(paused) {
    wallpaperPaused = paused;
    wallpaperToggle.setAttribute('aria-label', paused ? '继续壁纸轮播' : '暂停壁纸轮播');
    wallpaperToggle.setAttribute('aria-pressed', paused ? 'true' : 'false');
    wallpaperToggle.title = paused ? '继续壁纸轮播' : '暂停壁纸轮播';
    wallpaperToggleIcon.setAttribute('href', paused ? '#i-play' : '#i-pause');
    scheduleWallpaper();
  }

  function currentUpdate() {
    return UPDATES[updateKind] || UPDATES.major;
  }

  function formatBytes(bytes) {
    if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
    if (bytes >= GIB) return `${(bytes / GIB).toFixed(2)} GB`;
    if (bytes >= MIB) return `${Math.round(bytes / MIB)} MB`;
    if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`;
    return `${Math.round(bytes)} B`;
  }

  function formatSpeed(bytesPerSecond) {
    if (!Number.isFinite(bytesPerSecond) || bytesPerSecond < 1) return '0 B/s';
    return `${(bytesPerSecond / MIB).toFixed(1)} MB/s`;
  }

  function formatEta(seconds) {
    if (!Number.isFinite(seconds) || seconds < 0) return '计算中';
    const rounded = Math.ceil(seconds);
    if (rounded < 60) return `约 ${rounded} 秒`;
    const minutes = Math.floor(rounded / 60);
    const rest = rounded % 60;
    if (minutes < 60) return `约 ${minutes} 分 ${String(rest).padStart(2, '0')} 秒`;
    const hours = Math.floor(minutes / 60);
    return `约 ${hours} 小时 ${String(minutes % 60).padStart(2, '0')} 分`;
  }

  function icon(id) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
    use.setAttribute('href', `#${id}`);
    svg.setAttribute('aria-hidden', 'true');
    svg.appendChild(use);
    return svg;
  }

  function showToast(message, tone = 'success') {
    window.clearTimeout(toastTimer);
    toastHost.replaceChildren();
    const toast = document.createElement('div');
    toast.className = `toast${tone === 'error' ? ' is-error' : ''}`;
    toast.appendChild(icon(tone === 'error' ? 'i-shield' : 'i-check'));
    const text = document.createElement('span');
    text.textContent = message;
    toast.appendChild(text);
    toastHost.appendChild(toast);
    toastTimer = window.setTimeout(() => {
      toastHost.replaceChildren();
    }, tone === 'error' ? 5200 : 3200);
  }

  function stopDownloadTimer() {
    window.clearInterval(tickTimer);
    tickTimer = null;
  }

  function completedRatio() {
    const update = currentUpdate();
    return Math.max(0, Math.min(1, progress.completed / update.totalBytes));
  }

  function setProgressRatio(ratio, withSpeed = false) {
    const update = currentUpdate();
    progress.completed = update.totalBytes * Math.max(0, Math.min(1, ratio));
    progress.baseSpeed = update.baseSpeed;
    progress.speed = withSpeed ? update.baseSpeed * (0.92 + Math.random() * 0.16) : 0;
  }

  function renderDownload() {
    const update = currentUpdate();
    const ratio = completedRatio();
    const percent = ratio * 100;
    const value = percent.toFixed(1);
    const completed = progress.completed >= update.totalBytes;
    $('#downloadPercent').textContent = `${value}%`;
    $('#downloadFill').style.width = `${value}%`;
    const meter = $('#downloadMeter');
    meter.setAttribute('aria-valuenow', value);
    meter.setAttribute('aria-valuetext', `已下载 ${value}%`);
    meter.setAttribute('aria-label', `${update.label}进度`);
    $('#downloadAmount').textContent = `${formatBytes(progress.completed)} / ${formatBytes(update.totalBytes)}`;
    if (completed) {
      $('#downloadSpeed').textContent = '更新已下载';
      $('#downloadEta').textContent = '已就绪';
    } else if (mode === 'updating') {
      $('#downloadSpeed').textContent = formatSpeed(progress.speed);
      const eta = progress.speed > 1 ? (update.totalBytes - progress.completed) / progress.speed : NaN;
      $('#downloadEta').textContent = formatEta(eta);
    } else {
      $('#downloadSpeed').textContent = '已暂停';
      $('#downloadEta').textContent = `已保存 ${value}%`;
    }
  }

  function completeUpdateDownload() {
    stopDownloadTimer();
    const update = currentUpdate();
    progress.completed = update.totalBytes;
    progress.speed = 0;
    mode = 'ready';
    dormantState = null;
    render();
    showToast(update.kind === 'major' ? `${update.version} 预下载完成，更新已就绪` : `${update.version} 更新已下载，可安装`);
  }

  function startDownloadTicker() {
    stopDownloadTimer();
    tickTimer = window.setInterval(() => {
      if (mode !== 'updating') return;
      const update = currentUpdate();
      if (progress.completed >= update.totalBytes) {
        completeUpdateDownload();
        return;
      }
      progress.completed = Math.min(update.totalBytes, progress.completed + progress.speed * 0.26);
      progress.speed = update.baseSpeed * (0.9 + Math.random() * 0.2);
      renderDownload();
      if (progress.completed >= update.totalBytes) {
        completeUpdateDownload();
      }
    }, 260);
  }

  function startUpdateDownload(ratio = 0) {
    stopDownloadTimer();
    dormantState = null;
    mode = 'updating';
    setProgressRatio(ratio, true);
    renderDownload();
    startDownloadTicker();
    render();
  }

  function pauseUpdate() {
    stopDownloadTimer();
    progress.speed = 0;
    mode = 'paused';
    dormantState = null;
  }

  function renderLog() {
    const lines = $('#logLines');
    lines.replaceChildren();
    logSamples.forEach(([time, text, tone]) => {
      const item = document.createElement('li');
      if (tone) item.className = `log-line--${tone}`;
      const timeNode = document.createElement('span');
      timeNode.className = 'log-time';
      timeNode.textContent = time;
      const textNode = document.createElement('span');
      textNode.className = 'log-text';
      textNode.textContent = text;
      item.append(timeNode, textNode);
      lines.appendChild(item);
    });
    const state = $('#logState');
    state.textContent = launching ? '进行中' : '已完成';
    state.classList.toggle('is-error', false);
  }

  function launchMetaText(server, switchOnly) {
    if (launching) return '正在准备游戏环境，若工具无响应会弹出提示。';
    if (switchOnly) return '只切换，不启动游戏 · 版本更新仍会保留';
    const update = currentUpdate();
    if (mode === 'preload') return '预下载已开放 · 可直接进入游戏，不被迫更新';
    if (mode === 'smallupdate') return `有可用更新 ${update.version} · 可先进入游戏`;
    if (mode === 'updating') return '更新进行中 · 进入游戏会暂停更新并保留进度';
    if (mode === 'paused') return `更新已暂停 · 已保存 ${(completedRatio() * 100).toFixed(1)}% · 可先继续游戏`;
    if (mode === 'ready') return '更新已就绪 · 进入游戏不受影响，关闭游戏后可安装';
    if (mode === 'idle' && dormantState === 'available') {
      return update.kind === 'major' ? '预下载已开放 · 可从上方条恢复提醒' : `有更新 ${update.version} · 可从上方条恢复提醒`;
    }
    if (mode === 'idle' && dormantState === 'paused') {
      return `更新已暂停 · 已保存 ${(completedRatio() * 100).toFixed(1)}% · 可稍后继续`;
    }
    if (mode === 'idle' && dormantState === 'ready') return '更新已就绪 · 可稍后安装，不影响进入游戏';
    if (currentServer === 'global') return '国际服有新版本 3.9.0 · 可先更新再进入';
    if (forceVerify.checked) return '启动前会强制全量校验 · 当前无需更新';
    return '启动后自动记录运行状态 · 当前无需更新';
  }

  function render() {
    const update = currentUpdate();
    const isPrompt = mode === 'preload' || mode === 'smallupdate';
    const isUpdating = mode === 'updating';
    const isPaused = mode === 'paused';
    const isReady = mode === 'ready';

    $$('.prototype-state-nav button').forEach((button) => {
      const active = button.dataset.state === mode;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-pressed', active ? 'true' : 'false');
    });

    // The left rail swaps content in place: status → update prompt → progress
    // → paused → ready. Right-side tools never carry version updates.
    statusPanel.hidden = isPrompt || isUpdating || isPaused || isReady;
    updatePromptPanel.hidden = !isPrompt;
    downloadPanel.hidden = !isUpdating;
    pausedPanel.hidden = !isPaused;
    readyPanel.hidden = !isReady;
    runLog.hidden = mode !== 'log';
    utilityPanel.hidden = mode !== 'menu';
    utilityToggle.setAttribute('aria-expanded', mode === 'menu' ? 'true' : 'false');

    // Routes and status.
    const server = servers[currentServer];
    $$('.route').forEach((button) => {
      const active = button.dataset.server === currentServer;
      button.classList.toggle('is-current', active);
      button.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
    $('#statusServer').textContent = server.name;
    const latest = $('#statusLatest');
    if (currentServer === 'global') {
      latest.textContent = '可更新至 3.9.0';
      latest.classList.add('is-update');
    } else {
      latest.textContent = '已是最新';
      latest.classList.remove('is-update');
    }
    let statusNote = server.note;
    if (mode === 'idle' && dormantState === 'available') {
      statusNote = `${update.version} ${update.kind === 'major' ? '预下载已开放' : '有可用更新'}，可在启动按钮上方恢复提醒；也可以先进入游戏。`;
    } else if (mode === 'idle' && dormantState === 'paused') {
      statusNote = `${update.label}已暂停，进度已保存；可进入游戏，或从上方条继续更新。`;
    } else if (mode === 'idle' && dormantState === 'ready') {
      statusNote = `${update.version} 更新已就绪，可稍后安装；当前游戏仍可正常进入。`;
    }
    $('#statusNote').textContent = statusNote;

    // Proactive update prompt (major pre-download or small update).
    $('#updatePromptKind').textContent = update.promptKind;
    $('#updatePromptVersion').textContent = update.version;
    $('#update-prompt-title').textContent = update.promptTitle;
    $('#updatePromptCopy').textContent = update.promptCopy;
    $('#updatePromptStart').textContent = update.promptCta;
    $('#updatePromptNote').textContent = update.promptNote;
    const schedule = $('#updateSchedule');
    const scheduleLines = Array.isArray(update.scheduleLines) ? update.scheduleLines : [];
    schedule.hidden = scheduleLines.length === 0;
    schedule.replaceChildren(
      ...scheduleLines.map((line) => {
        const item = document.createElement('li');
        item.textContent = line;
        return item;
      }),
    );

    // Active update panel copy.
    $('#downloadTitleText').textContent = update.label;
    $('#updateRunningTitle').textContent = update.runningTitle;
    $('#downloadFile').textContent = update.file;
    $('#downloadNote').textContent = update.kind === 'major'
      ? '进入游戏时会自动暂停预下载并保留当前进度；关闭窗口也会保存进度，下次打开由你决定是否继续。'
      : '进入游戏时会自动暂停这次更新并保留进度；小更新不会锁住「进入游戏」。';

    // Paused panel copy + meter.
    const ratio = completedRatio();
    const percent = (ratio * 100).toFixed(1);
    $('#pausedPercent').textContent = `${percent}%`;
    $('#pausedFill').style.width = `${percent}%`;
    $('#pausedUpdateTitle').textContent = update.pausedTitle;
    $('#pausedCopy').textContent = update.pausedCopy;
    $('#pausedNote').textContent = update.pausedNote;

    // Ready panel copy.
    $('#readyVersion').textContent = update.version;
    $('#ready-title').textContent = update.readyTitle;
    $('#readyCopy').textContent = update.readyCopy;
    $('#readyNote').textContent = update.readyNote;

    // Collapsed update chip (only in idle; launching from idle keeps it stable).
    const chipVisible = mode === 'idle' && dormantState !== null;
    updateChip.hidden = !chipVisible;
    if (chipVisible) {
      let chipText = '';
      if (dormantState === 'available') {
        chipText = update.kind === 'major'
          ? `预下载 ${update.version} · ${formatBytes(update.totalBytes)}`
          : `更新 ${update.version} · ${formatBytes(update.totalBytes)}`;
      } else if (dormantState === 'paused') {
        chipText = `继续更新 ${update.version} · ${percent}%`;
      } else {
        chipText = `安装更新 ${update.version}`;
      }
      $('#updateChipText').textContent = chipText;
      updateChip.setAttribute('aria-label', `${chipText}，打开更新面板`);
    }

    // Launch helm: entering the game is never disabled by an update.
    const switchOnly = onlySwitch.checked;
    launchButton.setAttribute('aria-busy', launching ? 'true' : 'false');
    if (launching) {
      launchLabel.textContent = '正在启动…';
    } else if (switchOnly) {
      launchLabel.textContent = '只切换服务器';
    } else {
      launchLabel.textContent = '进入游戏';
    }
    launchSub.textContent = switchOnly ? `${server.name} · 不启动游戏` : `${server.name} · 3.8.0`;
    launchMeta.textContent = launchMetaText(server, switchOnly);

    $$('.cache-option').forEach((button) => {
      const selected = button.dataset.cache === cacheMode;
      button.classList.toggle('is-selected', selected);
      button.setAttribute('aria-checked', selected ? 'true' : 'false');
    });
    $('#cacheHint').textContent = cacheHints[cacheMode];

    renderDownload();
    if (mode === 'log') renderLog();
  }

  function closeBlockedDialog() {
    if (blockedDialog.open) blockedDialog.close();
  }

  function setMode(next) {
    if (!VALID_MODES.includes(next)) return;
    if (launching) {
      launching = false;
      window.clearTimeout(launchTimer);
    }
    stopDownloadTimer();
    mode = next;
    dormantState = null;

    if (mode === 'preload') {
      updateKind = 'major';
      setProgressRatio(0, false);
    } else if (mode === 'smallupdate') {
      updateKind = 'minor';
      setProgressRatio(0, false);
    } else if (mode === 'updating') {
      updateKind = 'major';
      setProgressRatio(0.184, true);
      startDownloadTicker();
    } else if (mode === 'paused') {
      updateKind = 'major';
      setProgressRatio(0.375, false);
    } else if (mode === 'ready') {
      updateKind = 'major';
      setProgressRatio(1, false);
    } else if (mode === 'idle') {
      updateKind = 'major';
      setProgressRatio(0, false);
    }
    if (mode === 'blocked') {
      render();
      if (!blockedDialog.open) blockedDialog.showModal();
      return;
    }
    closeBlockedDialog();
    render();
  }

  function startLaunch() {
    if (launching) return;
    let pausedForLaunch = false;
    let dismissedPrompt = false;

    if (mode === 'updating') {
      // User intent to enter the game wins: freeze progress first, then launch.
      pauseUpdate();
      pausedForLaunch = true;
    } else if (mode === 'preload' || mode === 'smallupdate') {
      dormantState = 'available';
      mode = 'idle';
      dismissedPrompt = true;
    } else if (mode === 'menu') {
      mode = 'idle';
    }

    launching = true;
    render();
    window.clearTimeout(launchTimer);
    launchTimer = window.setTimeout(() => {
      launching = false;
      const server = servers[currentServer];
      if (onlySwitch.checked) {
        showToast(`${server.name} · 切换完成，游戏未启动${pausedForLaunch ? ' · 更新已暂停' : ''}`);
      } else if (pausedForLaunch) {
        showToast(`${server.name} · 游戏已启动 · 更新已暂停，进度保留`);
      } else if (dismissedPrompt) {
        showToast(`${server.name} · 游戏已启动 · 更新提醒已收起`);
      } else {
        showToast(`${server.name} · 游戏已启动`);
      }
      render();
    }, 850);
  }

  /* Wire events ----------------------------------------------------------- */

  $$('.prototype-state-nav button').forEach((button) => {
    button.addEventListener('click', () => setMode(button.dataset.state));
  });

  $$('.route').forEach((button) => {
    button.addEventListener('click', () => {
      if (launching) return;
      currentServer = button.dataset.server;
      render();
    });
  });

  utilityToggle.addEventListener('click', () => {
    setMode(mode === 'menu' ? 'idle' : 'menu');
  });
  $('#utilityClose').addEventListener('click', () => {
    setMode('idle');
    utilityToggle.focus();
  });

  launchButton.addEventListener('click', startLaunch);

  // Proactive update prompt actions.
  $('#updatePromptStart').addEventListener('click', () => startUpdateDownload(0));
  $('#updatePromptLater').addEventListener('click', () => {
    dormantState = 'available';
    mode = 'idle';
    window.clearTimeout(toastTimer);
    render();
    showToast('已稍后提醒，可从启动按钮上方的更新条恢复');
  });

  // Paused update actions.
  $('#pausedResume').addEventListener('click', () => {
    const ratio = completedRatio();
    startUpdateDownload(ratio);
  });
  $('#pausedLater').addEventListener('click', () => {
    stopDownloadTimer();
    progress.speed = 0;
    dormantState = 'paused';
    mode = 'idle';
    render();
    showToast('已收起更新面板，进度和已下载内容都会保留');
  });

  // Ready update actions.
  $('#readyInstall').addEventListener('click', () => {
    const update = currentUpdate();
    showToast(
      update.kind === 'major'
        ? `预览：${update.version} 正式开放后，先确认游戏已关闭，再安装更新`
        : `预览：先确认游戏已关闭，再安装 ${update.version}`,
    );
  });
  $('#readyLater').addEventListener('click', () => {
    dormantState = 'ready';
    mode = 'idle';
    render();
    showToast('已稍后安装，更新状态仍保留在启动按钮上方');
  });

  // Collapsed update chip restores whichever update panel was set aside.
  updateChip.addEventListener('click', () => {
    if (dormantState === 'available') {
      mode = updateKind === 'major' ? 'preload' : 'smallupdate';
      dormantState = null;
    } else if (dormantState === 'paused') {
      mode = 'paused';
      dormantState = null;
    } else if (dormantState === 'ready') {
      mode = 'ready';
      dormantState = null;
    }
    render();
  });

  $('#refreshButton').addEventListener('click', () => {
    if (refreshButton.classList.contains('is-spinning')) return;
    refreshButton.classList.add('is-spinning');
    refreshButton.disabled = true;
    window.setTimeout(() => {
      refreshButton.classList.remove('is-spinning');
      refreshButton.disabled = false;
      showToast('状态已刷新');
    }, 460);
  });

  $('#logCollapse').addEventListener('click', () => setMode('idle'));

  blockedDialog.addEventListener('cancel', (event) => {
    event.preventDefault();
    setMode('idle');
    utilityToggle.focus();
  });
  $('#blockedCancel').addEventListener('click', () => {
    setMode('idle');
    utilityToggle.focus();
  });
  $('#blockedSkip').addEventListener('click', () => {
    closeBlockedDialog();
    mode = 'idle';
    render();
    window.setTimeout(startLaunch, 40);
  });

  $$('.tool-item').forEach((button) => {
    button.addEventListener('click', () => {
      showToast(`预览：这里会打开「${button.dataset.tool}」`);
    });
  });
  $$('.utility-quick button').forEach((button) => {
    button.addEventListener('click', () => {
      const dangerous = button.dataset.quick === '强制结束游戏';
      showToast(
        dangerous
          ? '预览：结束游戏前会先弹出确认，不会直接结束进程'
          : `预览：将执行「${button.dataset.quick}」`,
        dangerous ? 'error' : 'success',
      );
    });
  });
  $$('.cache-option').forEach((button) => {
    button.addEventListener('click', () => {
      cacheMode = button.dataset.cache;
      render();
    });
  });
  onlySwitch.addEventListener('change', render);
  forceVerify.addEventListener('change', render);

  $$('.window-action').forEach((button) => {
    button.addEventListener('click', () => {
      showToast('这是设计预览，窗口控制不会真的执行');
    });
  });

  // Wallpaper reel: random launch order, fifteen-second changes, and manual
  // previous / pause / next controls. The ?wallpaper=<id> override is only
  // for deterministic preview checks and documentation shots.
  $('[data-wallpaper-action="previous"]').addEventListener('click', () => moveWallpaper(-1));
  $('[data-wallpaper-action="next"]').addEventListener('click', () => moveWallpaper(1));
  wallpaperToggle.addEventListener('click', () => setWallpaperPaused(!wallpaperPaused));

  // Close the utility panel on an outside click, matching a light popover.
  stage.addEventListener('click', (event) => {
    if (mode !== 'menu') return;
    const target = event.target;
    if (!(target instanceof Element)) return;
    if (target.closest('#utilityPanel') || target.closest('#utilityToggle')) return;
    setMode('idle');
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && mode === 'menu') {
      setMode('idle');
      utilityToggle.focus();
    }
  });

  /* Boot ------------------------------------------------------------------ */

  const requestedWallpaper = new URLSearchParams(window.location.search).get('wallpaper');
  const fixedWallpaper = requestedWallpaper
    ? WALLPAPERS.find((asset) => asset.id === requestedWallpaper)
    : null;
  if (fixedWallpaper) {
    const rest = WALLPAPERS.map((_, index) => index).filter((index) => index !== WALLPAPERS.indexOf(fixedWallpaper));
    const shuffledRest = shuffledOrder(rest.length).map((index) => rest[index]);
    wallpaperOrder = [WALLPAPERS.indexOf(fixedWallpaper), ...shuffledRest];
    wallpaperCursor = 0;
  }
  applyWallpaper(wallpaperAt(0), null, false);
  scheduleWallpaper();

  const requestedRaw = new URLSearchParams(window.location.search).get('state');
  const requested = requestedRaw ? (MODE_ALIASES[requestedRaw] || requestedRaw) : null;
  if (requested && VALID_MODES.includes(requested)) {
    mode = requested;
    if (mode === 'preload' || mode === 'smallupdate') {
      updateKind = mode === 'preload' ? 'major' : 'minor';
      setProgressRatio(0, false);
    } else if (mode === 'updating') {
      updateKind = 'major';
      setProgressRatio(0.184, true);
    } else if (mode === 'paused') {
      updateKind = 'major';
      setProgressRatio(0.375, false);
    } else if (mode === 'ready') {
      updateKind = 'major';
      setProgressRatio(1, false);
    }
  }
  render();
  if (mode === 'updating') {
    startDownloadTicker();
  } else if (mode === 'blocked') {
    window.requestAnimationFrame(() => {
      if (mode === 'blocked' && !blockedDialog.open) blockedDialog.showModal();
    });
  }
})();
