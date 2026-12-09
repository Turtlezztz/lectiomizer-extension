// Small pieces shared by the Dokumenter pages.
import { useState, type ReactNode } from 'react';
import { Dialog } from 'radix-ui';
import {
  BookOpen, Clock, File, FileArchive, FileAudio, FileCode, FileImage, FileSpreadsheet, FileText, FileVideo, Folder, FolderHeart, GraduationCap, Layers, Link, Presentation, UserRound, Users, X,
} from 'lucide-react';
import { AttachmentView } from '@/features/messages/AttachmentView';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/cn';
import { docKind, type Affiliation, type DocKind, type FolderKind } from './model';

const DOC_ICONS: Record<DocKind, [typeof File, string]> = {
  pdf: [FileText, 'bg-danger-soft text-danger-soft-fg'],
  word: [FileText, 'bg-info-soft text-info-soft-fg'],
  slides: [Presentation, 'bg-warning-soft text-warning-soft-fg'],
  sheet: [FileSpreadsheet, 'bg-success-soft text-success-soft-fg'],
  image: [FileImage, 'bg-accent-soft text-accent-soft-fg'],
  video: [FileVideo, 'bg-accent-soft text-accent-soft-fg'],
  audio: [FileAudio, 'bg-accent-soft text-accent-soft-fg'],
  archive: [FileArchive, 'bg-surface-3 text-fg-muted'],
  code: [FileCode, 'bg-surface-3 text-fg-muted'],
  text: [FileText, 'bg-surface-3 text-fg-muted'],
  link: [Link, 'bg-info-soft text-info-soft-fg'],
  other: [File, 'bg-surface-3 text-fg-muted'],
};

export function DocIcon({ name, className }: { name: string; className?: string }) {
  const [Icon, tone] = DOC_ICONS[docKind(name)];
  return (
    <span className={cn('flex size-9 shrink-0 items-center justify-center rounded-lg', tone, className)}>
      <Icon className="size-4" />
    </span>
  );
}

const FOLDER_ICONS: Record<FolderKind, typeof Folder> = {
  newest: Clock,
  own: FolderHeart,
  activities: GraduationCap,
  materials: BookOpen,
  team: Layers,
  folder: Folder,
};
export const folderIcon = (kind: FolderKind) => FOLDER_ICONS[kind];

const PEOPLE_ICONS: Record<Affiliation['kind'], typeof Folder> = {
  student: UserRound,
  teacher: UserRound,
  user: UserRound,
  team: Layers,
  group: Users,
  other: Users,
};
export const affiliationIcon = (kind: Affiliation['kind']) => PEOPLE_ICONS[kind];

/** A Lectio file shown large: pictures, PDFs, Word, video, sound and text open in the app. */
export function PreviewDialog({ file, onClose }: { file: { name: string; href: string; size: string } | null; onClose: () => void }) {
  return (
    <Dialog.Root open={!!file} onOpenChange={(open) => !open && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px] animate-fade" />
        <Dialog.Content className="fixed top-1/2 left-1/2 z-50 flex max-h-[92vh] w-[min(720px,calc(100vw-32px))] -translate-x-1/2 -translate-y-1/2 flex-col gap-3 outline-none animate-in mobile:top-[calc(var(--chrome-top)+var(--page-height)/2)] mobile:max-h-[calc(var(--page-height)-1.5rem)]">
          <div className="flex items-center justify-between gap-3">
            <Dialog.Title className="min-w-0 truncate text-[14px] font-semibold text-white drop-shadow">{file?.name}</Dialog.Title>
            <Dialog.Close asChild>
              <Button variant="secondary" size="icon-sm" aria-label="Luk">
                <X />
              </Button>
            </Dialog.Close>
          </div>
          <Dialog.Description className="sr-only">Forhåndsvisning af dokumentet</Dialog.Description>
          {file && (
            <div className="min-h-0 overflow-auto [&>div]:w-full!">
              <AttachmentView file={file} />
            </div>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

export function usePreview() {
  const [file, setFile] = useState<{ name: string; href: string; size: string } | null>(null);
  return { file, open: setFile, close: () => setFile(null) };
}

/** A label + value row in the details card. */
export function Fact({ label, children }: { label: string; children: ReactNode }) {
  if (children == null || children === '') return null;
  return (
    <div className="flex gap-3 py-1.5 text-[13.5px]">
      <dt className="w-24 shrink-0 text-fg-subtle">{label}</dt>
      <dd className="min-w-0 flex-1 text-fg">{children}</dd>
    </div>
  );
}

export function ErrorText({ error }: { error: unknown }) {
  if (!error) return null;
  const message = error instanceof Error ? error.message : String(error);
  return (
    <p role="alert" className="rounded-lg bg-danger-soft px-3 py-2 text-[13px] text-danger-soft-fg">
      {message}
    </p>
  );
}
