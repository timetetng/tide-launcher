import { useEffect, useRef } from 'react';
import { SquareTerminal } from 'lucide-react';
import type { ActivityStatus, LogEntry } from '../types';

interface ActivityPanelProps {
  logs: LogEntry[];
  status: ActivityStatus;
  onClear: () => void;
}

const ACTIVITY_STATUS_LABEL: Record<ActivityStatus, string> = {
  running: '进行中',
  done: '已完成',
  error: '出错',
};

/**
 * Live run log in the bottom-left rail. Success records dismiss after the
 * existing read-out delay; errors stay until cleared or replaced by a new run.
 */
export function ActivityPanel({ logs, status, onClear }: ActivityPanelProps) {
  const listRef = useRef<HTMLOListElement>(null);
  return (
    <section
      className={`rail-panel tide-run-log run-log is-${status}${logs.length === 0 ? ' is-empty' : ''}`}
      aria-labelledby="run-log-title"
    >
      <div className="panel-heading">
        <span className="panel-heading__title" id="run-log-title">
          <span className="panel-heading__icon" aria-hidden="true">
            <SquareTerminal size={15} strokeWidth={1.8} />
          </span>
          运行记录
          <i className={`tide-log-status log-state activity-status is-${status}`}>
            {ACTIVITY_STATUS_LABEL[status]}
          </i>
        </span>
        <button
          type="button"
          className="tide-clear-button clear-button"
          onClick={onClear}
          title="清空当前运行记录"
        >
          清空
        </button>
      </div>
      {logs.length > 0 ? (
        <ol
          className="tide-log-list log-list"
          ref={listRef}
          role="list"
          aria-label="本次操作运行记录"
          tabIndex={0}
        >
          {logs.map((entry) => (
            <li key={entry.id} className={`tide-log-line tide-log-line--${entry.tone}`}>
              <time className="tide-log-time">{entry.time}</time>
              <span className="tide-log-text">{entry.text}</span>
            </li>
          ))}
        </ol>
      ) : (
        <p className="tide-log-empty">准备就绪。开始一次启动或处理后，这里会实时显示过程。</p>
      )}
    </section>
  );
}
