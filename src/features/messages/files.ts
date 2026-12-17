// Message attachments: what kind of file a name is, and how big Lectio says it is.
// Lectio serves every file as application/octet-stream, so the type comes from the name.

export type FileKind = 'image' | 'pdf' | 'video' | 'audio' | 'text' | 'docx' | 'other';

const FILE_TYPES: Record<string, [FileKind, string]> = {
  jpg: ['image', 'image/jpeg'],
  jpeg: ['image', 'image/jpeg'],
  png: ['image', 'image/png'],
  gif: ['image', 'image/gif'],
  webp: ['image', 'image/webp'],
  avif: ['image', 'image/avif'],
  bmp: ['image', 'image/bmp'],
  svg: ['image', 'image/svg+xml'],
  pdf: ['pdf', 'application/pdf'],
  mp4: ['video', 'video/mp4'],
  m4v: ['video', 'video/mp4'],
  mov: ['video', 'video/mp4'],
  webm: ['video', 'video/webm'],
  mp3: ['audio', 'audio/mpeg'],
  m4a: ['audio', 'audio/mp4'],
  aac: ['audio', 'audio/aac'],
  wav: ['audio', 'audio/wav'],
  ogg: ['audio', 'audio/ogg'],
  oga: ['audio', 'audio/ogg'],
  flac: ['audio', 'audio/flac'],
  txt: ['text', 'text/plain'],
  csv: ['text', 'text/plain'],
  md: ['text', 'text/plain'],
  log: ['text', 'text/plain'],
  json: ['text', 'text/plain'],
  docx: ['docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
};

/** What a message attachment is, from its file name. */
export function fileType(name: string): { kind: FileKind; mime: string; ext: string } {
  const ext = name.match(/\.([a-z0-9]+)\s*$/i)?.[1]?.toLowerCase() || '';
  const [kind, mime] = FILE_TYPES[ext] || ['other', 'application/octet-stream'];
  return { kind, mime, ext };
}

/** Lectio's "3 MB", "512 KB", "1,5 MB" → bytes; 0 when unknown. */
export function sizeBytes(size: string): number {
  const m = size.match(/(\d+(?:[.,]\d+)?)\s*([KMG]?)B/i);
  if (!m) return 0;
  const units: Record<string, number> = { '': 1, K: 1024, M: 1024 ** 2, G: 1024 ** 3 };
  return parseFloat(m[1].replace(',', '.')) * units[m[2].toUpperCase()];
}

/** Files up to this size load by themselves; bigger ones wait for a click. */
export const AUTO_LOAD_BYTES = 25 * 1024 ** 2;

/** Bytes → Lectio's own way of writing a size: "512 KB", "1,5 MB". */
export function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const [value, unit] = bytes < 1024 ** 2 ? [bytes / 1024, 'KB'] : [bytes / 1024 ** 2, 'MB'];
  return `${(value < 10 ? Math.round(value * 10) / 10 : Math.round(value)).toString().replace('.', ',')} ${unit}`;
}

const pad = (n: number) => String(n).padStart(2, '0');

/**
 * A pasted picture is called "image.png" by every browser, so two of them would look alike
 * in the message: those get a name from the time instead, e.g. "billede-20261217-143005.png".
 */
export function pastedName(file: File, now: Date, number?: number): File {
  if (!/^image\.[a-z0-9]+$/i.test(file.name) && file.name) return file;
  const ext = file.name.match(/\.([a-z0-9]+)$/i)?.[1] || file.type.split('/')[1]?.replace('jpeg', 'jpg') || 'png';
  const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
  return new File([file], `billede-${stamp}${number ? `-${number}` : ''}.${ext.toLowerCase()}`, { type: file.type, lastModified: file.lastModified });
}

/**
 * The files in a paste or a drop. A paste that also carries text (a copy from Word, a web
 * page) is left to the text field, so the student gets the text they copied.
 */
export function transferFiles(data: DataTransfer | null, paste: boolean, now = new Date()): File[] {
  if (!data) return [];
  if (paste && data.getData('text/plain').trim()) return [];
  const files = [...data.items].filter((i) => i.kind === 'file').map((i) => i.getAsFile()).filter((f): f is File => !!f);
  const list = files.length ? files : [...(data.files || [])];
  return paste ? list.map((f, i) => pastedName(f, now, list.length > 1 ? i + 1 : undefined)) : list;
}
