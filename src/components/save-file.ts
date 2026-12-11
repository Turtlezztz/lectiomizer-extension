// Handing a file to the student (.ics, .zip, an image). In the phone app a
// `<a download>` does nothing, so the file goes to the system's share/save sheet;
// everywhere else it is an ordinary download.
import { platformHost } from '@/lib/platform';

/** Resolves when the file is handed over; rejects only if the phone's share sheet fails. */
export async function saveFile(file: Blob, filename: string): Promise<void> {
  const host = platformHost();
  if (host?.saveFile) return host.saveFile(file, filename);
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
