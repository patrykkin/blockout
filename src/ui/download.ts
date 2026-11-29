import { isTauri } from '@tauri-apps/api/core';
import { saveWithDialog } from '../store/tauriFs';

/** Save a file: native save dialog on desktop (Tauri), browser download on the web. False = the user cancelled. */
export async function download(name: string, data: BlobPart | Uint8Array, type: string): Promise<boolean> {
  const part = data as BlobPart; // TypeScript 5.7+ types Uint8Array over any buffer; ours are never shared
  if (isTauri()) return (await saveWithDialog(name, part)) !== null;
  const url = URL.createObjectURL(new Blob([part], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000); // WebKit (Safari, iPad) starts the download after click returns
  return true;
}
