import { useSyncExternalStore } from 'react';
import { getBackupStatus, subscribeBackupStatus, type BackupStatus } from '@/backup/sync';

/** The card backup's state, for the Identity screen. */
export function useBackupStatus(): BackupStatus {
  return useSyncExternalStore(subscribeBackupStatus, getBackupStatus, getBackupStatus);
}
