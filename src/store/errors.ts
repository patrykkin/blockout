/** Text of a thrown value: browser APIs throw Error / DOMException, Tauri plugins reject with a plain string. */
export function errorText(e: unknown): string {
  const text = e instanceof Error ? e.message : typeof e === 'string' ? e : '';
  return text.trim().replace(/\.+$/, '') || 'unknown error';
}

/** How to fix a failed file or folder step, from the error's kind: browser error names, OS error codes in desktop messages. */
export function fixHint(e: unknown): string {
  const name = e instanceof Error ? e.name : '';
  const t = errorText(e).toLowerCase();
  if (['NotAllowedError', 'SecurityError', 'NoModificationAllowedError'].includes(name) || /os error (5|13)\b|access is denied|permission denied|forbidden path/.test(t)) {
    return 'BLOCKOUT has no write access there: allow it when asked, pick the folder again, or make the file writable (a read-only file in Perforce needs a check-out).';
  }
  if (name === 'NotFoundError' || /os error (2|3)\b|cannot find|no such file|not found/.test(t)) {
    return 'It was moved, renamed or deleted outside BLOCKOUT: open it again from the Project panel.';
  }
  if (/os error (32|33)\b|used by another process/.test(t)) return 'Another program has the file open: close it there, then try again.';
  if (name === 'QuotaExceededError' || /os error (28|112)\b|not enough space|no space left/.test(t)) return 'The disk is full: free some space, then try again.';
  return 'Check the folder still exists and you can write to it, then try again.';
}

/** "What failed: why. How to fix it." A call site that knows a better fix passes it. */
export const failText = (what: string, e: unknown, fix = fixHint(e)) => `${what}: ${errorText(e)}. ${fix}`;
