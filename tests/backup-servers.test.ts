import { describe, expect, it } from 'vitest';
import { resolveBackupServers } from '@/backup/servers';

const A = 'https://a.test';
const B = 'https://b.test';

describe('which servers keep the backup', () => {
  it('starts on the default servers, and names them in the profile', () => {
    expect(resolveBackupServers(null, null, [A])).toEqual({ servers: [A], publish: true });
  });

  it('follows the profile once it names some: the player may have changed them on another device', () => {
    expect(resolveBackupServers({ servers: [A], published: true }, [B], [A])).toEqual({ servers: [B], publish: false });
    expect(resolveBackupServers(null, [], [A])).toEqual({ servers: [], publish: false });
  });

  it('keeps a change made here until the profile has it', () => {
    expect(resolveBackupServers({ servers: [], published: false }, [A], [A])).toEqual({ servers: [], publish: true });
  });

  it('keeps the list it knows when the profile held here is older', () => {
    expect(resolveBackupServers({ servers: [B], published: true }, null, [A])).toEqual({ servers: [B], publish: false });
  });

  it('has nothing to publish when no server keeps app data', () => {
    expect(resolveBackupServers(null, null, [])).toEqual({ servers: [], publish: false });
  });
});
