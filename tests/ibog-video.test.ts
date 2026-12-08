// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { videoFor } from '@/lib/ibog/video';
import { toBlocks } from '@/lib/ibog/render';

const HOST = 'eksistens.systime.dk';

describe('videos in iBøger', () => {
  it('plays YouTube addresses with youtube-nocookie', () => {
    for (const url of ['https://youtu.be/stOQA7-qA3I', 'https://www.youtube.com/watch?v=stOQA7-qA3I', 'https://www.youtube-nocookie.com/embed/stOQA7-qA3I?rel=0&start=']) {
      expect(videoFor(url)).toMatchObject({ site: 'youtube', id: 'stOQA7-qA3I', player: 'https://www.youtube-nocookie.com/embed/stOQA7-qA3I?autoplay=1&rel=0', watch: 'https://www.youtube.com/watch?v=stOQA7-qA3I' });
    }
    expect(videoFor('https://youtu.be/stOQA7-qA3I?t=1m30s')?.player).toContain('start=90');
    expect(videoFor('https://www.youtube.com/@kanal')).toBeNull();
  });

  it('plays Vimeo, keeping the key of unlisted videos', () => {
    expect(videoFor('https://vimeo.com/35314617')).toMatchObject({ site: 'vimeo', id: '35314617', player: 'https://player.vimeo.com/video/35314617?autoplay=1&dnt=1', watch: 'https://vimeo.com/35314617' });
    expect(videoFor('https://vimeo.com/35314617/ab12cd34ef')?.player).toContain('h=ab12cd34ef');
    expect(videoFor('https://vimeo.com/channels/staffpicks/35314617')?.id).toBe('35314617');
    const template = '<div><iframe src="https://player.vimeo.com/video/35314617?h=ab12cd34ef&amp;title=0" allowfullscreen></iframe></div>';
    expect(videoFor('https://vimeo.com/35314617', template)?.player).toBe('https://player.vimeo.com/video/35314617?autoplay=1&dnt=1&h=ab12cd34ef');
    expect(videoFor('https://example.com/film')).toBeNull();
  });

  it('gives embed elements their caption', () => {
    const [block] = toBlocks(
      [
        {
          id: 569,
          type: 'systime_embed_pi1',
          content: {
            header: 'Alle os på landet',
            url: 'https://vimeo.com/35314617',
            template: '<iframe src="https://player.vimeo.com/video/35314617"></iframe>',
            imageMetaData: { medialabels: 'Video 1', imagecaption: '' },
            elementMetaData: { caption: '<p>Musikvideo fra 2016</p>', credits: '<p>Viola Faber</p>' },
          },
        },
      ],
      HOST,
    );
    expect(block).toMatchObject({ kind: 'embed', label: 'Video 1', caption: 'Musikvideo fra 2016', credits: 'Viola Faber', video: { site: 'vimeo', id: '35314617' } });
  });
});
