import { useEffect, useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Bell, CalendarDays, HardDrive, Trash2, Check, CheckCircle2, CirclePause, Copy, ExternalLink, KeyRound, Library, Loader2, MessageSquare, LogOut, Monitor, Moon, Palette, Plug, RefreshCw, School, ShieldCheck, Sparkles, Sun, ThumbsUp, TriangleAlert } from 'lucide-react';
import { Page, PageHeader } from '@/components/ui/page';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { Select } from '@/components/ui/select';
import { Input } from '@/components/ui/input';
import { Segmented } from '@/components/ui/segmented';
import { Badge } from '@/components/ui/badge';
import { roomVotesOn, studienetOn, teacherVotesOn, useSettings } from '@/lib/settings';
import { useStudienetAccess } from '@/features/studienet/StudienetRelated';
import { originalLectioUrl } from '@/lib/takeover';
import { extApi, isExtension } from '@/lib/storage';
import { fmtTime, relativeDay } from '@/lib/format';
import { send, useAccount, useCalendarStatus, usePrefs } from '@/lib/sync/hooks';
import { BUILT_IN_CLIENT_ID, INTERVALS, WEEK_CHOICES } from '@/lib/sync/store';
import { FEED_KEY, FEED_STATUS_KEY, feedUrl, webcalUrl, type FeedPrefs, type FeedStatus } from '@/lib/sync/feed';
import { cn } from '@/lib/cn';
import { BRIDGE_DEFAULTS, BRIDGE_KEY, BRIDGE_ORIGINS, BRIDGE_STATUS_KEY, DEFAULT_PORT, newToken, saveBridge, type BridgePrefs, type BridgeStatus } from '@/lib/agent/bridge';
import { connectChatGPT, useChatAccount, useStored } from '@/features/chat/hooks';
import { requestKeyPermissions, saveAccount, type ChatAccount } from '@/lib/agent/account';
import { CUSTOM_PROVIDER, PROVIDERS, checkBaseUrl, isLocalUrl, providerOf } from '@/lib/agent/completions';
import { clearPhotoCache, photoCacheStats } from '@/lib/photo-cache';
import { clearSavedPages, savedPageCount } from '@/lib/lectio/offline';
import { requestVotesPermissions } from '@/lib/votes';
import { VOTES_PERMISSION_KEY } from '@/features/people/votes';
import { SubjectColorSettings } from './SubjectColors';
import { Row } from './Row';
import { AppearanceSettings } from './AppearanceSettings';
import { NoticeTypes, QuietHours } from './NotificationOptions';

const redirectUrl: string = (() => {
  try {
    return extApi?.identity?.getRedirectURL?.() ?? '';
  } catch {
    return '';
  }
})();

function CopyField({ value, label }: { value: string; label: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex items-center gap-2 rounded-lg border border-border bg-surface-2 py-1 pr-1 pl-3">
      <code className="min-w-0 flex-1 truncate font-mono text-[12px] text-fg" title={value}>{value}</code>
      <Button size="sm" variant="ghost" aria-label={label} onClick={() => navigator.clipboard.writeText(value).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); })}>
        {copied ? <Check /> : <Copy />} {copied ? 'Kopieret' : 'Kopiér'}
      </Button>
    </div>
  );
}

/** Shown until a client id exists: how to make one, and where to paste it. */
function ClientIdSetup({ value, onSave }: { value: string; onSave: (id: string) => void }) {
  const [draft, setDraft] = useState(value);
  const valid = /^[\w-]+\.apps\.googleusercontent\.com$/.test(draft.trim());
  return (
    <div className="space-y-3 border-t border-border bg-surface-2/40 px-5 py-4">
      <div>
        <div className="text-[13.5px] font-medium">Opsætning: Google-klient-ID</div>
        <ol className="mt-1.5 list-decimal space-y-1 pl-4 text-[12.5px] text-fg-muted">
          <li>Opret et projekt i <a className="text-accent-soft-fg underline" href="https://console.cloud.google.com/apis/library/calendar-json.googleapis.com" target="_blank" rel="noreferrer">Google Cloud Console</a> og aktivér <b>Google Calendar API</b>.</li>
          <li>Under <b>Google Auth Platform</b>: vælg <i>External</i>, behold <i>Testing</i>, tilføj dig selv som testbruger og scopet <code className="font-mono">calendar.app.created</code>.</li>
          <li>Opret en OAuth-klient af typen <b>Web application</b> med denne adresse som <i>Authorized redirect URI</i>:</li>
        </ol>
      </div>
      {redirectUrl ? <CopyField value={redirectUrl} label="Kopiér redirect-adresse" /> : <p className="text-[12.5px] text-fg-subtle">(Adressen vises, når Lectiomizer kører som udvidelse.)</p>}
      <div className="text-[12.5px] text-fg-muted">4. Indsæt klient-ID'et her:</div>
      <div className="flex gap-2">
        <Input value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="1234-abc.apps.googleusercontent.com" className="font-mono text-[12.5px]" aria-label="Google-klient-ID" />
        <Button onClick={() => onSave(draft.trim())} disabled={!valid || draft.trim() === value}>Gem</Button>
      </div>
    </div>
  );
}

function when(ts?: number) {
  if (!ts) return 'aldrig';
  const d = new Date(ts);
  return `${relativeDay(d)} kl. ${fmtTime(d)}`;
}

function Section({ icon, title, description, children, aside }: { icon: ReactNode; title: string; description?: ReactNode; children: ReactNode; aside?: ReactNode }) {
  return (
    <Card className="overflow-hidden">
      <div className="flex items-start gap-3 border-b border-border px-5 py-4">
        <span className="mt-0.5 flex size-8 items-center justify-center rounded-lg bg-surface-2 text-fg-muted [&_svg]:size-4">{icon}</span>
        <div className="min-w-0 flex-1">
          <h2 className="text-[15px] font-semibold tracking-[-0.01em]">{title}</h2>
          {description && <p className="mt-0.5 text-[13px] text-fg-muted">{description}</p>}
        </div>
        {aside}
      </div>
      <div className="divide-y divide-border">{children}</div>
    </Card>
  );
}


function StatusLine({ state, message, children }: { state?: string; message?: string; children: ReactNode }) {
  const Icon = state === 'error' ? TriangleAlert : state === 'syncing' ? Loader2 : state === 'paused' ? CirclePause : CheckCircle2;
  return (
    <div className={cn('flex items-start gap-2 px-5 py-3 text-[12.5px]', state === 'error' ? 'bg-danger-soft text-danger-soft-fg' : 'bg-surface-2/60 text-fg-muted')}>
      <Icon className={cn('mt-px size-3.5 shrink-0', state === 'syncing' && 'animate-spin', state === 'ok' && 'text-success')} />
      <span>
        {children}
        {message && <span className="block">{message}</span>}
      </span>
    </div>
  );
}

function NotificationSettings() {
  const [prefs, save] = usePrefs();
  const account = useAccount();
  const status = account.status || {};
  const [busy, setBusy] = useState(false);
  const checkNow = async () => {
    setBusy(true);
    await send({ type: 'check-now' }).catch(() => {});
    setBusy(false);
  };
  const checking = busy || status.state === 'syncing';
  return (
    <Section
      icon={<Bell />}
      title="Notifikationer"
      description="Lectiomizer tjekker Lectio i baggrunden – også når appen er lukket – og giver besked om ændringer i skemaet, nye beskeder, opgaver, karakterer og frister."
    >
      <Row label="Systemnotifikationer" hint="Vis en notifikation fra browseren, når der er nyt.">
        <Switch label="Systemnotifikationer" checked={prefs.system} onChange={(system) => save({ system })} />
      </Row>
      <NoticeTypes prefs={prefs} save={save} />
      <QuietHours prefs={prefs} save={save} />
      <Row label="Tjek Lectio" hint="Hvor ofte der tjekkes for nyt, mens browseren er åben.">
        <Select value={prefs.interval} onChange={(e) => save({ interval: Number(e.target.value) })} aria-label="Interval">
          {INTERVALS.map((i) => (
            <option key={i.minutes} value={i.minutes}>{i.label}</option>
          ))}
        </Select>
        <Button size="md" onClick={checkNow} disabled={checking}>
          <RefreshCw className={cn(checking && 'animate-spin')} /> Tjek nu
        </Button>
      </Row>
      <Row label="Tjek ved åbning og genindlæsning" hint="Hent også nyt fra Lectio, når du åbner eller genindlæser siden – ikke kun i det valgte interval.">
        <Switch label="Tjek ved åbning og genindlæsning" checked={prefs.checkOnOpen} onChange={(checkOnOpen) => save({ checkOnOpen })} />
      </Row>
      <StatusLine state={checking ? 'syncing' : status.state} message={status.state !== 'syncing' ? status.message : ''}>
        {checking ? 'Tjekker Lectio…' : `Sidst tjekket ${when(status.checkedAt)}.`}
      </StatusLine>
    </Section>
  );
}

/** A subsection heading inside the Kalender card. */
function SubHeading({ children, aside }: { children: ReactNode; aside?: ReactNode }) {
  return (
    <div className="flex items-center gap-2 bg-surface-2/40 px-5 py-2 text-[12px] font-medium tracking-wide text-fg-subtle uppercase">
      <span className="flex-1">{children}</span>
      {aside}
    </div>
  );
}

function GoogleCalendar() {
  const { settings } = useSettings();
  const [prefs, save] = usePrefs();
  const status = useCalendarStatus();
  const [busy, setBusy] = useState<'' | 'connect' | 'sync' | 'disconnect'>('');
  const [error, setError] = useState('');
  const run = async (kind: typeof busy, message: Record<string, unknown>) => {
    setBusy(kind);
    setError('');
    const r = await send(message).catch((e: Error) => ({ ok: false, message: e.message }));
    if (!r?.ok && r?.message) setError(r.message);
    setBusy('');
  };
  // Firefox's consent to send website content (the schedule) to Google is given at install.
  const connect = () => run('connect', { type: 'calendar:connect' });
  return (
    <>
      <SubHeading aside={prefs.connected ? <Badge tone="success">Forbundet</Badge> : null}>Google Kalender</SubHeading>
      {!prefs.connected ? (
        <div className="px-5 py-4">
          <ul className="mb-4 space-y-1.5 text-[13px] text-fg-muted">
            <li>• Skemaet kommer i en separat “Lectio”-kalender og opdateres ved hvert tjek af Lectio.</li>
            <li>• Lectiomizer kan kun se og ændre den kalender, den selv opretter – aldrig dine andre kalendere.</li>
            <li>• Ændrede moduler bliver grønne, aflyste røde, og lektier/noter kommer med i beskrivelsen.</li>
          </ul>
          <Button variant="primary" onClick={connect} disabled={!!busy || !isExtension || !(prefs.googleClientId || BUILT_IN_CLIENT_ID)}>
            {busy === 'connect' ? <Loader2 className="animate-spin" /> : <CalendarDays />} Forbind Google Kalender
          </Button>
        </div>
      ) : (
        <>
          <Row label="Google-konto" hint={prefs.email || 'Ukendt konto'}>
            <Button variant="ghost" onClick={() => run('disconnect', { type: 'calendar:disconnect' })} disabled={!!busy}>
              <LogOut /> Afbryd
            </Button>
          </Row>
          <Row label="Synkronisér" hint="Sker automatisk ved hvert tjek af Lectio.">
            <Button onClick={() => run('sync', { type: 'calendar:sync-now', schoolId: settings.school?.id })} disabled={!!busy || status.state === 'syncing'}>
              <RefreshCw className={cn((busy === 'sync' || status.state === 'syncing') && 'animate-spin')} /> Synkronisér nu
            </Button>
          </Row>
          <StatusLine state={status.state === 'idle' ? 'ok' : status.state} message={status.message}>
            {status.state === 'syncing'
              ? 'Synkroniserer…'
              : status.syncedAt
                ? `Synkroniseret ${when(status.syncedAt)} · ${status.lessons ?? 0} moduler i ${status.weeks ?? 0} uger.`
                : 'Ikke synkroniseret endnu.'}
          </StatusLine>
          {status.reconnect && (
            <div className="px-5 py-3">
              <Button variant="soft" onClick={connect} disabled={!!busy}>Forbind igen</Button>
            </div>
          )}
        </>
      )}
      {!prefs.connected && (!BUILT_IN_CLIENT_ID || prefs.googleClientId) && (
        <ClientIdSetup value={prefs.googleClientId} onSave={(googleClientId) => save({ googleClientId })} />
      )}
      {error && <div className="bg-danger-soft px-5 py-3 text-[13px] text-danger-soft-fg">{error}</div>}
    </>
  );
}

/** A secret link that Proton, Apple, Outlook and other calendars subscribe to (src/lib/sync/feed.ts). */
function CalendarLink() {
  const { settings } = useSettings();
  const feed = useStored<FeedPrefs>(FEED_KEY, { enabled: false, token: '', write: '' });
  const status = useStored<FeedStatus>(FEED_STATUS_KEY, {});
  const [busy, setBusy] = useState<'' | 'toggle' | 'renew' | 'sync'>('');
  const [confirmRenew, setConfirmRenew] = useState(false);
  const run = async (kind: typeof busy, message: Record<string, unknown>) => {
    setBusy(kind);
    await send({ ...message, schoolId: settings.school?.id }).catch(() => {});
    setBusy('');
  };
  const on = feed.enabled && !!feed.token;
  const syncing = busy === 'sync' || status.state === 'syncing';
  return (
    <>
      <SubHeading
        aside={
          <>
            <Badge tone="info" title="Funktionen er ny og kan ændre sig. Sig til, hvis noget ikke virker.">Preview</Badge>
            {on && <Badge tone="success">Slået til</Badge>}
          </>
        }
      >
        Proton, Apple, Outlook og andre
      </SubHeading>
      <Row
        label="Kalenderlink"
        hint="Et hemmeligt link, som din kalender abonnerer på. Skemaet bliver lagt krypteret på Lectiomizers server og opdateres ved hvert tjek af Lectio. Funktionen er ny (preview), så sig til, hvis noget ikke virker."
      >
        <Switch
          label="Kalenderlink"
          checked={on}
          disabled={!isExtension || busy === 'toggle' || !settings.school?.id}
          onChange={(enabled) => run('toggle', { type: enabled ? 'feed:enable' : 'feed:disable' })}
        />
      </Row>
      {on && (
        <>
          <div className="space-y-3 px-5 py-4">
            <CopyField value={feedUrl(feed.token)} label="Kopiér kalenderlink" />
            <div className="flex flex-wrap gap-2">
              <Button variant="soft" onClick={() => window.open(webcalUrl(feed.token), '_blank')}>
                <ExternalLink /> Åbn i kalender-app
              </Button>
              <Button onClick={() => run('sync', { type: 'feed:sync-now' })} disabled={!!busy || syncing}>
                <RefreshCw className={cn(syncing && 'animate-spin')} /> Opdatér nu
              </Button>
              {confirmRenew ? (
                <Button variant="ghost" onClick={() => { setConfirmRenew(false); run('renew', { type: 'feed:renew' }); }} disabled={!!busy}>
                  <KeyRound /> Ja, lav et nyt link
                </Button>
              ) : (
                <Button variant="ghost" onClick={() => setConfirmRenew(true)} disabled={!!busy}>
                  <KeyRound /> Nyt link
                </Button>
              )}
            </div>
            {confirmRenew && <p className="text-[12.5px] text-fg-muted">Det gamle link holder op med at virke, og du skal abonnere igen med det nye.</p>}
            <ul className="space-y-1.5 text-[12.5px] text-fg-muted">
              <li>
                • <b>Proton Kalender:</b> Indstillinger → Kalendere → <i>Tilføj kalender</i> → <i>Tilføj fra URL</i>, og indsæt linket.
              </li>
              <li>• <b>Apple og Outlook:</b> Tryk “Åbn i kalender-app”, eller abonnér på linket fra internettet.</li>
              <li>• Kalender-apps henter selv ændringer, men nogle gør det kun få gange i døgnet.</li>
              <li>• Alle med linket kan se dit skema. Del det ikke, og lav et nyt, hvis det er sluppet ud.</li>
            </ul>
          </div>
          <StatusLine state={syncing ? 'syncing' : status.state === 'idle' || !status.state ? 'ok' : status.state} message={!syncing ? status.message : ''}>
            {syncing
              ? 'Opdaterer kalenderen…'
              : status.syncedAt
                ? `Opdateret ${when(status.syncedAt)} · ${status.lessons ?? 0} moduler i ${status.weeks ?? 0} uger${status.deadlines ? ` og ${status.deadlines} afleveringsfrister` : ''}.`
                : 'Ikke opdateret endnu.'}
          </StatusLine>
        </>
      )}
    </>
  );
}

function CalendarSettings() {
  const [prefs, save] = usePrefs();
  const feed = useStored<FeedPrefs>(FEED_KEY, { enabled: false, token: '', write: '' });
  return (
    <Section
      icon={<CalendarDays />}
      title="Kalender"
      description="Få dit skema i kalenderen på telefonen – i Google Kalender eller som et kalenderlink til Proton, Apple, Outlook og andre."
    >
      <GoogleCalendar />
      <CalendarLink />
      {(prefs.connected || feed.enabled) && (
        <>
          <SubHeading>Hvad kommer med</SubHeading>
          <Row label="Antal uger" hint="Denne uge og de kommende uger.">
            <Select value={prefs.weeks} onChange={(e) => save({ weeks: Number(e.target.value) })} aria-label="Antal uger">
              {WEEK_CHOICES.map((w) => (
                <option key={w} value={w}>{w === 1 ? '1 uge' : `${w} uger`}</option>
              ))}
            </Select>
          </Row>
          <Row label="Medtag aflyste moduler" hint="Vises som “Aflyst: …” og blokerer ikke tiden.">
            <Switch label="Medtag aflyste moduler" checked={prefs.cancelled} onChange={(cancelled) => save({ cancelled })} />
          </Row>
          <Row label="Afleveringsfrister" hint="Opgaver, du ikke har afleveret, som “Aflevering: …” ved fristen. Forsvinder, når du har afleveret.">
            <Switch label="Afleveringsfrister" checked={prefs.deadlines} onChange={(deadlines) => save({ deadlines })} />
          </Row>
        </>
      )}
    </Section>
  );
}

/** Anonymous 👍/👎 on teachers and rooms. On by default; turning one on here also asks for the server's host. */
function TeacherVotesSettings() {
  const { settings, update } = useSettings();
  const client = useQueryClient();
  const [error, setError] = useState('');
  const toggle = async (key: 'teacherVotes' | 'roomVotes', on: boolean) => {
    setError('');
    // In the click: the extension needs permission to reach the server.
    if (on) {
      const granted = await requestVotesPermissions();
      client.setQueryData(VOTES_PERMISSION_KEY, granted);
      if (!granted) return setError('Lectiomizer skal have lov til at kontakte sin server for at vise og gemme bedømmelser.');
    }
    update({ [key]: on });
  };
  return (
    <Section icon={<ThumbsUp />} title="Bedømmelser" description="Giv dine lærere og skolens lokaler 👍 eller 👎. Du har én stemme per lærer og lokale og kan altid ændre eller fjerne den.">
      <Row label="Bedøm lærere" hint={teacherVotesOn(settings) ? 'Slået til. Du ser og giver bedømmelser på lærernes sider.' : 'Slået fra. Du ser ingen bedømmelser af lærere.'}>
        <Switch label="Bedøm lærere" checked={teacherVotesOn(settings)} onChange={(on) => toggle('teacherVotes', on)} />
      </Row>
      <Row label="Bedøm lokaler" hint={roomVotesOn(settings) ? 'Slået til. Du ser og giver bedømmelser på lokalernes sider.' : 'Slået fra. Du ser ingen bedømmelser af lokaler.'}>
        <Switch label="Bedøm lokaler" checked={roomVotesOn(settings)} onChange={(on) => toggle('roomVotes', on)} />
      </Row>
      <div className="flex items-start gap-2 bg-surface-2/60 px-5 py-3 text-[12.5px] leading-relaxed text-fg-muted">
        <ShieldCheck className="mt-[3px] size-3.5 shrink-0" />
        <p>
          Når du åbner en lærers eller et lokales side eller stemmer, sender Lectiomizer din skoles nummer, lærerens eller lokalets Lectio-id og dit elev-id til
          Lectiomizers server. Serveren laver dem straks om til koder, der ikke kan læses tilbage, og gemmer kun koderne og din stemme – aldrig navne, id'er
          eller din IP-adresse. Andre ser kun ét samlet tal (👍 minus 👎), når mindst 5 har stemt, og ikke hvem der har stemt hvad. Lærere kan fravælge bedømmelser.
        </p>
      </div>
      {error && <div className="bg-danger-soft px-5 py-3 text-[13px] text-danger-soft-fg">{error}</div>}
    </Section>
  );
}

function StudienetSettings() {
  const { settings, update } = useSettings();
  const { grant } = useStudienetAccess();
  const [error, setError] = useState('');
  const on = studienetOn(settings);
  const toggle = async (next: boolean) => {
    setError('');
    // In the click: the extension needs permission to search studienet.dk.
    if (next && isExtension && !(await grant())) return setError('Lectiomizer skal have lov til at søge på studienet.dk for at vise relaterede artikler.');
    update({ studienet: next });
  };
  return (
    <Section icon={<Library />} title="Studienet.dk" description="Find noter og artikler om det, du har for, med studienet.dks egen søgning.">
      <Row
        label="Relateret på studienet.dk"
        hint={on ? 'Slået til. Du ser relaterede artikler på moduler, opgaver, lektier og i iBøger.' : 'Slået fra. Du ser ingen forslag fra studienet.dk.'}
      >
        <Switch label="Relateret på studienet.dk" checked={on} onChange={(next) => void toggle(next)} />
      </Row>
      <div className="flex items-start gap-2 bg-surface-2/60 px-5 py-3 text-[12.5px] leading-relaxed text-fg-muted">
        <ShieldCheck className="mt-[3px] size-3.5 shrink-0" />
        <p>Lectiomizer sender kun modulets, opgavens eller sidens titel og faget til studienet.dks søgning – aldrig dit navn, dit login eller andet fra Lectio. Mange artikler på studienet.dk kræver et abonnement.</p>
      </div>
      {error && <div className="bg-danger-soft px-5 py-3 text-[13px] text-danger-soft-fg">{error}</div>}
    </Section>
  );
}

function AssistantSettings() {
  const account = useChatAccount();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const run = async (action: () => Promise<string>) => {
    setBusy(true);
    setError(await action().catch((e: Error) => e.message));
    setBusy(false);
  };
  const byKey = account.mode === 'key';
  return (
    <Section
      icon={<Sparkles />}
      title="Assistent"
      description="Assistenten kan læse – men ikke ændre – dit skema, opgaver, lektioner, beskeder, karakterer og fravær. Den svarer med din egen ChatGPT-plan (kræver et betalt abonnement, fx Plus) eller med din egen API-nøgle fra en AI-udbyder."
      aside={byKey && <Badge tone="info" title="Egen API-nøgle er ny og kan ændre sig. Sig til, hvis noget ikke virker.">Preview</Badge>}
    >
      <Row label="Svar med" hint={byKey ? 'Din egen API-nøgle. Udbyderen tager betaling for brugen. Funktionen er ny (preview), så sig til, hvis noget ikke virker.' : 'Din ChatGPT-plan.'}>
        <Segmented
          value={account.mode}
          onChange={(mode) => {
            setError('');
            saveAccount({ mode });
          }}
          options={[
            { value: 'chatgpt', label: 'ChatGPT-login' },
            { value: 'key', label: <><KeyRound className="size-3.5" /> Egen API-nøgle (preview)</> },
          ]}
        />
      </Row>
      {byKey ? (
        <ApiKeySettings account={account} />
      ) : (
        <>
          <Row
            label="ChatGPT"
            hint={account.connected ? `Logget ind som ${account.email || 'din ChatGPT-konto'}${account.planEnabled ? '' : ' – uden adgang til planen'}.` : account.pending ? 'Venter på login i ChatGPT-fanen…' : 'Ikke forbundet.'}
          >
            {account.connected ? (
              <Button onClick={() => run(async () => ((await send({ type: 'chat:disconnect' }))?.ok ? '' : 'Kunne ikke logge ud.'))} disabled={busy}>
                <LogOut /> Log ud
              </Button>
            ) : (
              <Button variant="primary" onClick={() => run(() => connectChatGPT())} disabled={busy || account.pending}>
                Fortsæt med ChatGPT
              </Button>
            )}
          </Row>
          {(error || account.message) && <div className="bg-danger-soft px-5 py-3 text-[13px] text-danger-soft-fg">{error || account.message}</div>}
        </>
      )}
    </Section>
  );
}

/** "Egen API-nøgle": any OpenAI-compatible provider. The key goes to the background and is never shown again, only its last characters. */
function ApiKeySettings({ account }: { account: ChatAccount }) {
  const [provider, setProvider] = useState(account.keyProvider || providerOf(account.keyBaseUrl) || PROVIDERS[0].id);
  const [baseUrl, setBaseUrl] = useState(account.keyBaseUrl || PROVIDERS[0].baseUrl);
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  // The account loads from storage after the first render, and changes when a save lands.
  useEffect(() => {
    if (!account.keyBaseUrl) return;
    setBaseUrl(account.keyBaseUrl);
    setProvider(account.keyProvider || providerOf(account.keyBaseUrl));
  }, [account.keyBaseUrl, account.keyProvider]);
  const typed = checkBaseUrl(baseUrl);
  const sameAsSaved = account.keySaved && typed.ok && typed.baseUrl === account.keyBaseUrl;
  const local = isLocalUrl(baseUrl);

  const pick = (id: string) => {
    setProvider(id);
    const preset = PROVIDERS.find((p) => p.id === id);
    if (preset) setBaseUrl(preset.baseUrl);
  };
  const save = async () => {
    setError('');
    // Checked before any await: the permission request below must come first in the click.
    const checked = checkBaseUrl(baseUrl);
    if (!checked.ok) return setError(checked.message);
    if (!key.trim() && !checked.local && !sameAsSaved) return setError('Skriv din API-nøgle.');
    // First await in the click: Firefox only grants permissions during the student's click.
    if (!(await requestKeyPermissions(checked.origin))) return setError(`Lectiomizer skal have lov til at kontakte ${checked.host} for at kunne svare.`);
    setBusy(true);
    const result = await send({ type: 'chat:key-save', provider, baseUrl: checked.baseUrl, key }).catch((e: Error) => ({ ok: false, message: e.message }));
    setBusy(false);
    if (!result?.ok) return setError(result?.message || 'Kunne ikke gemme nøglen.');
    setKey('');
    setBaseUrl(checked.baseUrl);
  };
  const remove = async () => {
    setError('');
    setBusy(true);
    await send({ type: 'chat:key-remove' }).catch(() => {});
    setBusy(false);
  };

  const host = (() => {
    try {
      return new URL(account.keyBaseUrl).host;
    } catch {
      return account.keyBaseUrl;
    }
  })();
  return (
    <>
      <Row label="Udbyder" hint="Alle udbydere med en OpenAI-kompatibel API virker. Vælg Anden, og skriv adressen, hvis din ikke er på listen.">
        <Select value={provider} onChange={(e) => pick(e.target.value)} aria-label="Udbyder" className="w-56">
          {PROVIDERS.map((p) => (
            <option key={p.id} value={p.id}>{p.name}</option>
          ))}
          <option value={CUSTOM_PROVIDER}>Anden</option>
        </Select>
      </Row>
      <Row label="Adresse" hint="Udbyderens API-adresse (base URL).">
        <Input
          value={baseUrl}
          onChange={(e) => {
            setBaseUrl(e.target.value);
            setProvider(providerOf(e.target.value.trim()));
          }}
          placeholder="https://…/v1"
          spellCheck={false}
          aria-label="Adresse"
          className="w-72 font-mono text-[12px]"
        />
      </Row>
      <Row
        label={<span className="flex items-center gap-1.5"><KeyRound className="size-3.5" /> API-nøgle</span>}
        hint={sameAsSaved && account.keyHint ? `Gemt (${account.keyHint}). Lad feltet stå tomt for at beholde den.` : local ? 'Ikke nødvendig for en server på din computer.' : 'Lav en nøgle hos udbyderen, og indsæt den her.'}
      >
        <Input
          type="password"
          value={key}
          onChange={(e) => setKey(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && save()}
          placeholder={sameAsSaved && account.keyHint ? account.keyHint : local ? 'Valgfri' : 'sk-…'}
          autoComplete="off"
          spellCheck={false}
          aria-label="API-nøgle"
          className="w-56 font-mono text-[12px]"
        />
      </Row>
      <div className="flex flex-wrap items-center justify-end gap-2 px-5 py-3">
        {account.keySaved && (
          <Button variant="ghost" onClick={remove} disabled={busy}>
            <Trash2 /> Fjern
          </Button>
        )}
        <Button variant="primary" onClick={save} disabled={busy}>
          {busy && <Loader2 className="animate-spin" />} Gem
        </Button>
      </div>
      {account.keySaved && (
        <StatusLine state={account.keyModels.length ? 'ok' : 'error'}>
          {`Gemt til ${host}${account.keyHint ? ` med nøglen ${account.keyHint}` : ''}. `}
          {account.keyModels.length ? `${account.keyModels.length} modeller at vælge mellem i assistenten.` : account.keyMessage}
        </StatusLine>
      )}
      <div className="flex items-start gap-2 bg-surface-2/60 px-5 py-3 text-[12.5px] leading-relaxed text-fg-muted">
        <ShieldCheck className="mt-[3px] size-3.5 shrink-0" />
        <p>
          Nøglen gemmes ukrypteret i din browser på denne computer og synkroniseres ikke. Lectio-indhold sendes direkte til udbyderen, når du stiller et spørgsmål,
          og udbyderen tager betaling for brugen efter sine egne priser. Fjern nøglen her, og slet den hos udbyderen, hvis den er kommet i forkerte hænder.
        </p>
      </div>
      {error && <div className="bg-danger-soft px-5 py-3 text-[13px] text-danger-soft-fg">{error}</div>}
    </>
  );
}

const SERVER_PATH = '/sti/til/lectiomizer/mcp/server.mjs';

function McpSettings() {
  const prefs = { ...BRIDGE_DEFAULTS, ...useStored<Partial<BridgePrefs>>(BRIDGE_KEY, {}) };
  const status = useStored<BridgeStatus>(BRIDGE_STATUS_KEY, { state: 'off', at: 0 });
  const [error, setError] = useState('');
  const port = prefs.port || DEFAULT_PORT;
  const toggle = async (enabled: boolean) => {
    setError('');
    if (enabled && isExtension) {
      // In the click: the extension may need permission to reach 127.0.0.1.
      const granted = await extApi.permissions.request({ origins: BRIDGE_ORIGINS }).catch(() => false);
      if (!granted) return setError('Lectiomizer skal have lov til at kontakte 127.0.0.1 for at tale med MCP-serveren.');
    }
    await saveBridge({ enabled, token: prefs.token || newToken() });
  };
  const env = `LECTIOMIZER_TOKEN=${prefs.token || '…'}${port !== DEFAULT_PORT ? ` LECTIOMIZER_PORT=${port}` : ''}`;
  const desktop = JSON.stringify(
    { mcpServers: { lectio: { command: 'node', args: [SERVER_PATH], env: { LECTIOMIZER_TOKEN: prefs.token || '…', ...(port !== DEFAULT_PORT ? { LECTIOMIZER_PORT: String(port) } : {}) } } } },
    null,
    2,
  );
  const cli = `claude mcp add lectio ${env.split(' ').map((e) => `-e ${e}`).join(' ')} -- node ${SERVER_PATH}`;
  const state = !prefs.enabled ? 'off' : status.state;
  return (
    <Section
      icon={<Plug />}
      title="MCP-server"
      description="Brug dine Lectio-data fra Claude, Cursor eller en anden MCP-klient. Klienten starter mcp/server.mjs fra Lectiomizers kildekode; udvidelsen udfører opslagene med dit Lectio-login, mens browseren er åben. Kun læsning."
    >
      <Row label="Tillad MCP-klienter" hint="Udvidelsen forbinder til MCP-serveren på denne computer (127.0.0.1).">
        <Switch label="Tillad MCP-klienter" checked={prefs.enabled} onChange={toggle} />
      </Row>
      {prefs.enabled && (
        <>
          <Row label={<span className="flex items-center gap-1.5"><KeyRound className="size-3.5" /> Nøgle</span>} hint="Klienten skal have samme nøgle i LECTIOMIZER_TOKEN. Lav en ny, hvis den er kommet i forkerte hænder.">
            <Button size="sm" variant="ghost" onClick={() => saveBridge({ token: newToken() })}>
              <RefreshCw /> Ny nøgle
            </Button>
          </Row>
          <div className="space-y-3 px-5 py-4">
            <CopyField value={prefs.token} label="Kopiér nøgle" />
            <div className="text-[12.5px] text-fg-muted">Claude Code:</div>
            <CopyField value={cli} label="Kopiér kommando" />
            <div className="text-[12.5px] text-fg-muted">Claude Desktop (claude_desktop_config.json) og andre klienter:</div>
            <div className="relative">
              <pre className="overflow-x-auto rounded-lg border border-border bg-surface-2 p-3 pr-24 font-mono text-[12px]">{desktop}</pre>
              <Button size="sm" variant="ghost" className="absolute top-1.5 right-1.5" onClick={() => navigator.clipboard.writeText(desktop)}>
                <Copy /> Kopiér
              </Button>
            </div>
            <p className="text-[12px] text-fg-subtle">Erstat <code className="font-mono">{SERVER_PATH}</code> med stien til din Lectiomizer-mappe. Kræver Node 18+.</p>
          </div>
          <Row label="Port" hint="Skift kun, hvis 47123 er optaget. Sæt også LECTIOMIZER_PORT i klienten.">
            <Input type="number" min={1024} max={65535} value={port} onChange={(e) => saveBridge({ port: Number(e.target.value) || DEFAULT_PORT })} className="w-28" aria-label="Port" />
          </Row>
        </>
      )}
      {prefs.enabled && (
        <StatusLine state={state === 'connected' ? 'ok' : state === 'waiting' && status.message?.includes('afviste') ? 'error' : 'syncing'}>
          {state === 'connected'
            ? `Forbundet til MCP-serveren.${status.lastCall ? ` Seneste opslag: ${status.lastCall.name} ${when(status.lastCall.at)}.` : ''}`
            : status.message || 'Venter på MCP-serveren… Start en MCP-klient, der bruger den.'}
        </StatusLine>
      )}
      {error && <div className="bg-danger-soft px-5 py-3 text-[13px] text-danger-soft-fg">{error}</div>}
    </Section>
  );
}

const megabytes = (bytes: number) => (bytes < 100_000 ? '< 0,1 MB' : `${(bytes / 1_000_000).toLocaleString('da', { maximumFractionDigits: 1 })} MB`);

/** What is kept on this computer to make the app fast and work offline, and a button to forget it all. */
function CacheSettings() {
  const { settings } = useSettings();
  const school = settings.school?.id;
  const client = useQueryClient();
  const [stats, setStats] = useState<{ photos: number; bytes: number; pages: number } | null>(null);
  const [state, setState] = useState<'idle' | 'clearing' | 'done' | 'error'>('idle');
  const refresh = () =>
    Promise.all([photoCacheStats(), school ? savedPageCount(school) : 0])
      .then(([p, pages]) => setStats({ ...p, pages }))
      .catch(() => setStats(null));
  useEffect(() => {
    refresh();
  }, [school]);

  const clear = async () => {
    setState('clearing');
    try {
      await clearPhotoCache();
      if (school) await clearSavedPages(school);
      // Everything read from Lectio this session; what is on screen is fetched again.
      await client.resetQueries();
      setState('done');
    } catch {
      setState('error');
    }
    refresh();
  };

  const summary = stats
    ? [stats.photos ? `${stats.photos} profilbilleder (${megabytes(stats.bytes)})` : 'Ingen profilbilleder', `${stats.pages} ${stats.pages === 1 ? 'side' : 'sider'} til offline-visning`].join(' · ')
    : 'Profilbilleder og sider til offline-visning';
  return (
    <Section icon={<HardDrive />} title="Gemte data" description="Lectiomizer gemmer profilbilleder i op til 7 dage og dine mest brugte sider, så appen er hurtig og virker uden net.">
      <Row label="Cache" hint={summary}>
        <Button onClick={clear} disabled={state === 'clearing'}>
          {state === 'clearing' ? <Loader2 className="animate-spin" /> : state === 'done' ? <Check /> : <Trash2 />}
          {state === 'done' ? 'Cache ryddet' : 'Ryd cache'}
        </Button>
      </Row>
      {state === 'error' && <StatusLine state="error">Noget af cachen kunne ikke ryddes. Prøv igen.</StatusLine>}
    </Section>
  );
}

export default function SettingsPage() {
  const { settings, update } = useSettings();
  return (
    <Page className="max-w-[760px]">
      <PageHeader title="Indstillinger" description="Notifikationer, kalender, udseende og assistent." />
      <div className="space-y-5">
        <NotificationSettings />
        <CalendarSettings />
        <Section icon={<Palette />} title="Udseende">
          <Row label="Tema">
            <Segmented
              value={settings.theme}
              onChange={(theme) => update({ theme })}
              options={[
                { value: 'system', label: <><Monitor className="size-3.5" /> System</> },
                { value: 'light', label: <><Sun className="size-3.5" /> Lyst</> },
                { value: 'dark', label: <><Moon className="size-3.5" /> Mørkt</> },
              ]}
            />
          </Row>
          <AppearanceSettings />
          <Row label="Vis overblik fra værktøjslinjen" hint="Knappen i værktøjslinjen viser næste modul og nyt. Slået fra åbner den appen direkte.">
            <Switch label="Vis overblik fra værktøjslinjen" checked={settings.toolbarPopup !== false} onChange={(toolbarPopup) => update({ toolbarPopup })} />
          </Row>
          <Row label="Åbn Lectiomizer i stedet for Lectio" hint="Når du åbner Lectios forside, får du Lectiomizer. Klikker du rundt inde i Lectio, eller tilføjer ?lectiomizer=fra til adressen, ser du det originale Lectio.">
            <Switch label="Åbn Lectiomizer i stedet for Lectio" checked={settings.openInsteadOfLectio === true} onChange={(openInsteadOfLectio) => update({ openInsteadOfLectio })} />
          </Row>
          <SubjectColorSettings />
        </Section>
        <Section icon={<MessageSquare />} title="Beskeder">
          <Row label="Sendt med Lectiomizer" hint="Tilføj et link til Lectiomizer nederst i de beskeder, du sender herfra.">
            <Switch label="Sendt med Lectiomizer" checked={settings.messageSignature} onChange={(messageSignature) => update({ messageSignature })} />
          </Row>
        </Section>
        <TeacherVotesSettings />
        <StudienetSettings />
        {/* The technical integrations last, so everyday settings stay at the top. */}
        <AssistantSettings />
        <McpSettings />
        <CacheSettings />
        <Section icon={<School />} title="Skole">
          <Row label={settings.school?.name ?? 'Ingen skole'} hint="Lectiomizer bruger dit eget Lectio-login på denne skole.">
            {settings.school && (
              <Button variant="ghost" asChild>
                <a href={originalLectioUrl(settings.school.id)} target="_blank" rel="noreferrer">
                  <ExternalLink /> Åbn Lectio
                </a>
              </Button>
            )}
            <Button onClick={() => update({ school: null })}>Skift skole</Button>
          </Row>
          <Row label="Rundtur" hint="Se den korte introduktion til Lectiomizer igen.">
            <Button onClick={() => update({ tour: 'pending' })}>Vis rundtur</Button>
          </Row>
        </Section>
        <p className="pt-2 text-center text-[12.5px] text-fg-subtle">
          <a href="#/wrapped" className="hover:text-accent hover:underline">Lectio Wrapped – dit skoleår i tal</a>
        </p>
      </div>
    </Page>
  );
}
