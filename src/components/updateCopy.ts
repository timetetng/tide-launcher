import type { UpdatePlan, UpdateReminder } from '../api/types';

/** 预下载文案只用于主版本/小版本更新，补丁更新仍按普通版本更新展示。 */
export function reminderPredownloadCopy(
  reminder: Pick<UpdateReminder, 'isPredownload' | 'releaseKind'>,
): boolean {
  return reminder.isPredownload && reminder.releaseKind !== 'patch';
}

export function planPredownloadCopy(
  plan: Pick<UpdatePlan, 'predownload' | 'releaseKind'>,
): boolean {
  return plan.predownload && plan.releaseKind !== 'patch';
}
