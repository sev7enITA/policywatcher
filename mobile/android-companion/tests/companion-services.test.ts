import { beforeEach, describe, expect, it, vi } from 'vitest';
import { exportLocalText } from '../src/services/localExport';
import { resolveOrigin } from '../src/services/origin';

const native = vi.hoisted(() => ({
  available: vi.fn(),
  share: vi.fn(),
  write: vi.fn(),
  remove: vi.fn(),
}));
vi.mock('react-native', () => ({ Platform: { OS: 'android' } }));
vi.mock('expo-file-system', () => ({
  Paths: { cache: 'cache' },
  File: class {
    exists = false;
    uri: string;
    constructor(parent: string, name: string) { this.uri = parent + '/' + name; }
    write(contents: string) { native.write(contents); this.exists = true; }
    delete() { native.remove(this.uri); this.exists = false; }
  },
}));
vi.mock('expo-sharing', () => ({ isAvailableAsync: native.available, shareAsync: native.share }));

describe('native draft sharing', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    native.available.mockResolvedValue(true);
  });
  it('shares the reviewed text and removes the temporary file afterward', async () => {
    await exportLocalText('Reviewed draft', 'chosen.txt');
    expect(native.write).toHaveBeenCalledWith('Reviewed draft');
    expect(native.share).toHaveBeenCalledWith('cache/chosen.txt', { mimeType: 'text/plain', dialogTitle: 'PolicyWatcher' });
    expect(native.remove).toHaveBeenCalledWith('cache/chosen.txt');
  });
  it('removes the temporary file if the platform share dialog fails', async () => {
    native.share.mockRejectedValue(new Error('cancelled'));
    await expect(exportLocalText('Private')).rejects.toThrow('cancelled');
    expect(native.remove).toHaveBeenCalledWith('cache/policywatcher-support.txt');
  });
  it('keeps the draft in memory when the platform cannot share it', async () => {
    native.available.mockResolvedValue(false);
    await expect(exportLocalText('Private')).rejects.toThrow('SHARING_UNAVAILABLE');
    expect(native.write).not.toHaveBeenCalled();
    expect(native.share).not.toHaveBeenCalled();
  });
});

describe('publication origin selection', () => {
  it('uses only the origin of the configured HTTPS service', () => {
    expect(resolveOrigin('https://example.test/a?b=c', false)).toBe('https://example.test');
  });
  it('permits a local HTTP origin only for development', () => {
    expect(resolveOrigin('http://10.0.2.2:3000/', true)).toBe('http://10.0.2.2:3000');
    expect(resolveOrigin('http://10.0.2.2:3000/', false)).toBe('https://policywatcher.online');
    expect(resolveOrigin('http://example.test', true)).toBe('https://policywatcher.online');
    expect(resolveOrigin('broken', true)).toBe('https://policywatcher.online');
  });
});
