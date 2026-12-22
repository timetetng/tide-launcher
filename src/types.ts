import type { LaunchStage, ServerId } from './api/types';

export interface BusyState {
  server: ServerId;
  stage: LaunchStage;
  progress: number;
}

export type LogTone = 'default' | 'command' | 'success' | 'warn' | 'error';

/** Running: task in flight. Done: success (the record will dismiss itself). Error: keep the record. */
export type ActivityStatus = 'running' | 'done' | 'error';

export interface LogEntry {
  id: number;
  time: string;
  text: string;
  tone: LogTone;
}

export type ToastTone = 'success' | 'error';

export interface ToastState {
  id: number;
  message: string;
  tone: ToastTone;
}
