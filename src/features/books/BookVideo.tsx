// A YouTube or Vimeo video in an iBog, played right in the reader. It starts
// as a picture with a play button: the first click asks for the players'
// hosts (needed to play Vimeo videos that only play on the publisher's sites,
// see src/lib/ibog/video.ts) and then loads the player.
import { useState } from 'react';
import { useParams } from 'react-router';
import { ExternalLink, Play } from 'lucide-react';
import { allowVideoFrames, requestVideoAccess, type BookVideo } from '@/lib/ibog/video';
import { can, platformHost } from '@/lib/platform';

export function BookVideoView({ video, title }: { video: BookVideo; title: string }) {
  const host = (useParams().host || '').toLowerCase();
  const [state, setState] = useState<'idle' | 'loading' | 'playing'>('idle');
  const [thumbFailed, setThumbFailed] = useState(false);
  const site = video.site === 'youtube' ? 'YouTube' : 'Vimeo';
  const name = title || `Video på ${site}`;

  const play = () => {
    // Where the player can't run inside the page (the phone app), the video opens on its own site instead.
    if (!can.inlineBookVideos) {
      const app = platformHost();
      if (app) void app.openUrl(video.watch).catch(() => {});
      else window.open(video.watch, '_blank', 'noreferrer');
      return;
    }
    // The permission prompt needs the click, so it comes before any await.
    const asked = requestVideoAccess();
    setState('loading');
    void asked.then(() => allowVideoFrames(host)).finally(() => setState('playing'));
  };

  return (
    <div className="ib-video">
      <div className="relative aspect-video overflow-hidden rounded-xl bg-black">
        {state === 'playing' ? (
          <iframe
            src={video.player}
            title={name}
            allow="autoplay; fullscreen; picture-in-picture; encrypted-media"
            allowFullScreen
            referrerPolicy="strict-origin-when-cross-origin"
            className="absolute inset-0 size-full border-0"
          />
        ) : (
          <button type="button" onClick={play} disabled={state === 'loading'} aria-label={`Afspil ${name}`} className="group absolute inset-0 block size-full cursor-pointer">
            {video.site === 'youtube' && !thumbFailed && (
              <img
                src={`https://i.ytimg.com/vi/${video.id}/hqdefault.jpg`}
                alt=""
                loading="lazy"
                onError={() => setThumbFailed(true)}
                className="size-full object-cover opacity-90 transition-opacity group-hover:opacity-100 mobile:opacity-100"
              />
            )}
            <span className="absolute inset-0 flex items-center justify-center">
              <span className="flex size-16 items-center justify-center rounded-full bg-black/65 text-white shadow-pop transition-transform group-hover:scale-105">
                <Play className="ml-1 size-7 fill-current" />
              </span>
            </span>
          </button>
        )}
      </div>
      <a href={video.watch} target="_blank" rel="noreferrer" className="ib-video-source">
        Åbn på {site} <ExternalLink className="size-3" />
      </a>
    </div>
  );
}
