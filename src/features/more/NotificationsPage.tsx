// The phone app's notifications: the extension's side panel as a page of its own, with
// "check now" and the notification settings as the top bar's buttons.
import { useNavigate } from 'react-router';
import { cn } from '@/lib/cn';
import { NoticeList, useNotificationCenter } from '@/app/NotificationCenter';
import { Page, usePageBar } from '@/components/ui/page';

export default function NotificationsPage() {
  const navigate = useNavigate();
  const center = useNotificationCenter();
  usePageBar({
    title: 'Notifikationer',
    actions: [
      { id: 'check', icon: 'refresh', label: 'Tjek Lectio nu', onSelect: () => void center.checkNow() },
      { id: 'settings', icon: 'settings', label: 'Indstillinger for notifikationer', onSelect: () => navigate('/settings?vis=notifikationer') },
    ],
  });
  return (
    // The notices bring their own side padding.
    <Page className="max-w-[720px] px-2 fold:px-4">
      <p role="status" className={cn('px-3 text-[13px]', center.status.state === 'error' ? 'text-danger-soft-fg' : 'text-fg-subtle')}>
        {center.statusText}
      </p>
      <NoticeList center={center} className="overflow-visible" />
    </Page>
  );
}
