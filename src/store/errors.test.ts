import { describe, expect, it } from 'vitest';
import { errorText, failText, fixHint } from './errors';

describe('errorText', () => {
  it('reads an Error, a DOMException and the plain string a Tauri plugin rejects with', () => {
    expect(errorText(new Error('boom.'))).toBe('boom');
    expect(errorText(new DOMException('The user denied it', 'NotAllowedError'))).toBe('The user denied it');
    expect(errorText('failed to open file at path: C:\a.blk with error: Access is denied. (os error 5)')).toBe('failed to open file at path: C:\a.blk with error: Access is denied. (os error 5)');
    expect(errorText(undefined)).toBe('unknown error');
  });
});

describe('fixHint', () => {
  it('no access: browser permission or an OS access error (a read-only file too)', () => {
    expect(fixHint(new DOMException('x', 'NotAllowedError'))).toMatch(/no write access/);
    expect(fixHint('failed to write: Access is denied. (os error 5)')).toMatch(/no write access/);
    expect(fixHint('Permission denied (os error 13)')).toMatch(/read-only/);
  });

  it('moved or deleted', () => {
    expect(fixHint(new DOMException('x', 'NotFoundError'))).toMatch(/moved, renamed or deleted/);
    expect(fixHint('The system cannot find the file specified. (os error 2)')).toMatch(/moved, renamed or deleted/);
  });

  it('in use by another program (Windows)', () => {
    expect(fixHint('The process cannot access the file because it is being used by another process. (os error 32)')).toMatch(/Another program/);
  });

  it('disk full', () => {
    expect(fixHint(new DOMException('x', 'QuotaExceededError'))).toMatch(/disk is full/);
    expect(fixHint('There is not enough space on the disk. (os error 112)')).toMatch(/disk is full/);
  });

  it('anything else gets the general advice', () => {
    expect(fixHint(new Error('weird'))).toMatch(/still exists/);
  });
});

describe('failText', () => {
  it('what failed, why, and how to fix it; a call site can give its own fix', () => {
    expect(failText('Could not save a.blk', 'nope (os error 2)')).toBe(`Could not save a.blk: nope (os error 2). ${fixHint('os error 2')}`);
    expect(failText('Could not read the library', new Error('gone'), 'Pick it again.')).toBe('Could not read the library: gone. Pick it again.');
  });
});
