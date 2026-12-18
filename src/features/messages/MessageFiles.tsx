import { useRef, useState, type DragEvent } from 'react';
import { Image as ImageIcon, Paperclip, Upload, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Lightbox, useObjectUrl } from './AttachmentView';
import { fileType, formatSize, transferFiles } from './files';
import type { DraftFile } from './types';

// Files stay in memory until Send. Local drafts only contain text and recipients.
export function useMessageFiles(clearError: () => void) {
  const [files, setFiles] = useState<File[]>([]);
  const add = (picked: File[]) => {
    setFiles((current) => [...current, ...picked]);
    clearError();
  };
  const remove = (index: number) => {
    setFiles((current) => current.filter((_, i) => i !== index));
    clearError();
  };
  return { files, add, remove, clear: () => setFiles([]) };
}

/** onPaste for a text field: pasted pictures and files are attached, text is pasted as usual. */
export function pasteFiles(onPick: (files: File[]) => void, enabled: boolean) {
  return (e: React.ClipboardEvent) => {
    if (!enabled) return;
    const files = transferFiles(e.clipboardData, true);
    if (!files.length) return;
    e.preventDefault();
    onPick(files);
  };
}

// A key per chosen file that stays the same when other files are removed, so the remaining
// previews keep their picture instead of loading it again.
const fileIds = new WeakMap<File, number>();
let nextFileId = 0;
const fileId = (file: File) => {
  if (!fileIds.has(file)) fileIds.set(file, ++nextFileId);
  return fileIds.get(file)!;
};

const hasFiles = (e: DragEvent) => [...e.dataTransfer.types].includes('Files');

/** Files dragged onto an element are attached. `over` is true while they hover it. */
export function useFileDrop(onPick: (files: File[]) => void, enabled: boolean) {
  const [over, setOver] = useState(false);
  // dragenter/dragleave fire for every child the pointer crosses; count them so it doesn't flicker.
  const depth = useRef(0);
  const reset = () => {
    depth.current = 0;
    setOver(false);
  };
  const handlers = {
    // Enter and leave are counted also while attaching is off, so the count stays right when
    // it is turned on or off in the middle of a drag; `over` is only shown while it is on.
    onDragEnter: (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      depth.current += 1;
      setOver(true);
    },
    // Files are always caught, also while attaching is off: a file let go of here would
    // otherwise be opened by the browser in place of the page, and the draft lost with it.
    onDragOver: (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = enabled ? 'copy' : 'none';
    },
    onDragLeave: (e: DragEvent) => {
      if (!hasFiles(e)) return;
      depth.current = Math.max(0, depth.current - 1);
      if (!depth.current) setOver(false);
    },
    onDrop: (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      reset();
      if (!enabled) return;
      const files = transferFiles(e.dataTransfer, false);
      if (files.length) onPick(files);
    },
  };
  return { over: enabled && over, handlers };
}

/** Shown over the drop area while files are dragged onto it. Its parent must be `relative`. */
export function DropOverlay({ show }: { show: boolean }) {
  if (!show) return null;
  return (
    <div className="pointer-events-none absolute inset-2 z-30 flex items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-accent bg-accent-soft/90 text-[14px] font-medium text-accent-soft-fg animate-fade">
      <Upload className="size-4" /> Slip for at vedhæfte
    </div>
  );
}

/** A picture waiting to be sent, shown like the pictures in the conversation. */
function ImagePreview({ file, disabled, onRemove }: { file: File; disabled: boolean; onRemove: () => void }) {
  const [open, setOpen] = useState(false);
  const { mime } = fileType(file.name);
  const type = file.type || mime;
  const url = useObjectUrl(file, type);
  const size = formatSize(file.size);
  return (
    <li className="w-[200px] shrink-0 overflow-hidden rounded-2xl border border-border bg-surface shadow-card">
      <button
        type="button"
        onClick={() => setOpen(true)}
        disabled={!url}
        className="flex h-32 w-full cursor-zoom-in items-center justify-center bg-surface-2"
        aria-label={`Vis ${file.name} i stor størrelse`}
      >
        {url && <img src={url} alt={file.name} className="block max-h-full max-w-full object-contain" />}
      </button>
      <div className="flex items-center gap-1.5 border-t border-border py-1 pr-1 pl-2.5 text-[12.5px]">
        <ImageIcon className="size-3.5 shrink-0 text-fg-subtle" />
        <span className="min-w-0 flex-1 truncate font-medium text-fg" title={file.name}>
          {file.name}
        </span>
        <span className="shrink-0 text-[11.5px] text-fg-subtle tabular-nums">{size}</span>
        <Button variant="ghost" size="icon-sm" className="size-6" aria-label={`Fjern ${file.name}`} disabled={disabled} onClick={onRemove}>
          <X />
        </Button>
      </div>
      {url && <Lightbox open={open} onOpenChange={setOpen} file={{ name: file.name, href: url, size }} kind="image" url={url} blob={file} mime={type} />}
    </li>
  );
}

export function AttachButton({ onPick, disabled, compact }: { onPick: (files: File[]) => void; disabled: boolean; compact?: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <Button
        variant="ghost"
        size={compact ? 'icon-sm' : 'sm'}
        className={compact ? 'size-8 rounded-xl' : undefined}
        aria-label="Vedhæft fil"
        title="Vedhæft fil"
        disabled={disabled}
        onClick={() => input.current?.click()}
      >
        <Paperclip /> {!compact && 'Vedhæft fil'}
      </Button>
      <input
        ref={input}
        type="file"
        hidden
        multiple
        disabled={disabled}
        onChange={(e) => {
          if (e.target.files?.length) onPick(Array.from(e.target.files));
          e.target.value = '';
        }}
      />
    </>
  );
}

export function MessageFiles({
  selection,
  attached = [],
  disabled,
}: {
  selection: ReturnType<typeof useMessageFiles>;
  attached?: DraftFile[];
  disabled: boolean;
}) {
  if (!selection.files.length && !attached.length) return null;
  const chosen = selection.files.map((file, index) => ({ file, index }));
  const images = chosen.filter((c) => fileType(c.file.name).kind === 'image' || c.file.type.startsWith('image/'));
  const others = chosen.filter((c) => !images.includes(c));
  return (
    <div className="mb-2 space-y-1.5">
      {images.length > 0 && (
        <ul aria-label="Vedhæftede billeder" className="flex gap-2 overflow-x-auto pb-1">
          {images.map(({ file, index }) => (
            <ImagePreview key={fileId(file)} file={file} disabled={disabled} onRemove={() => selection.remove(index)} />
          ))}
        </ul>
      )}
      {(attached.length > 0 || others.length > 0) && (
        <ul aria-label="Vedhæftede filer" className="flex max-h-28 flex-wrap gap-1.5 overflow-y-auto">
          {attached.map((file, i) => (
            <li key={`a${i}`} className="inline-flex max-w-full items-center gap-1.5 rounded-xl bg-surface-2 px-2 py-1 text-[12.5px] text-fg">
              <Paperclip className="size-3.5 shrink-0 text-fg-subtle" />
              <span className="truncate" title={file.name}>{file.name}</span>
            </li>
          ))}
          {others.map(({ file, index }) => (
            <li key={`f${fileId(file)}`} className="inline-flex max-w-full items-center gap-1.5 rounded-xl bg-surface-2 px-2 py-1 text-[12.5px] text-fg">
              <Paperclip className="size-3.5 shrink-0 text-fg-subtle" />
              <span className="truncate" title={file.name}>{file.name}</span>
              <Button variant="ghost" size="icon-sm" className="size-6" aria-label={`Fjern ${file.name}`} disabled={disabled} onClick={() => selection.remove(index)}>
                <X />
              </Button>
            </li>
          ))}
        </ul>
      )}
      <p className="text-[12px] text-fg-subtle">Filer gemmes ikke i kladder.</p>
    </div>
  );
}
