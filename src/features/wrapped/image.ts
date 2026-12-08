// "Del / Gem som billede": draws the summary card on a canvas (no dependency) in
// story format (1080×1920) and shares or downloads it as a PNG. Only the
// student's own numbers, subjects and Lectio type – never names of other people
// (teachers, classmates).

export interface ImageTile {
  value: string;
  label: string;
}

export interface ImageSummary {
  /** "2025/26" */
  year: string;
  /** "aug. 2025 – maj 2026" */
  period: string;
  /** "Morgenfuglen" */
  persona: string;
  /** Up to five subject names, most first. */
  topSubjects: string[];
  /** Up to four big numbers. */
  tiles: ImageTile[];
}

const W = 1080;
const H = 1920;

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** Shrink the font until `text` fits `max` px. */
function fit(ctx: CanvasRenderingContext2D, text: string, weight: number, size: number, family: string, max: number) {
  let s = size;
  ctx.font = `${weight} ${s}px ${family}`;
  while (s > 18 && ctx.measureText(text).width > max) {
    s -= 2;
    ctx.font = `${weight} ${s}px ${family}`;
  }
}

function blob(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, color);
  g.addColorStop(1, 'transparent');
  ctx.fillStyle = g;
  ctx.fillRect(x - r, y - r, r * 2, r * 2);
}

export async function renderSummary(summary: ImageSummary): Promise<HTMLCanvasElement> {
  await document.fonts?.ready;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;
  const family = getComputedStyle(document.body).fontFamily || 'sans-serif';
  const pad = 80;
  const inner = W - pad * 2;

  ctx.fillStyle = '#121212';
  ctx.fillRect(0, 0, W, H);

  // Colour card on top
  const cardH = 720;
  ctx.save();
  roundRect(ctx, pad, pad, inner, cardH, 48);
  ctx.clip();
  const g = ctx.createLinearGradient(pad, pad, W - pad, pad + cardH);
  g.addColorStop(0, '#ff4fd8');
  g.addColorStop(0.55, '#6c3bff');
  g.addColorStop(1, '#1438d6');
  ctx.fillStyle = g;
  ctx.fillRect(pad, pad, inner, cardH);
  blob(ctx, W - pad - 60, pad + 120, 360, 'rgba(255,216,77,0.75)');
  blob(ctx, pad + 80, pad + cardH - 40, 420, 'rgba(79,195,255,0.6)');
  ctx.restore();

  ctx.fillStyle = '#ffffff';
  ctx.textBaseline = 'alphabetic';
  ctx.font = `600 40px ${family}`;
  ctx.fillText('Mit Lectio Wrapped', pad + 64, pad + 110);
  fit(ctx, summary.year, 800, 210, family, inner - 128);
  ctx.fillText(summary.year, pad + 54, pad + 380);
  ctx.globalAlpha = 0.85;
  ctx.font = `500 36px ${family}`;
  ctx.fillText(summary.period, pad + 64, pad + 450);
  ctx.font = `600 34px ${family}`;
  ctx.fillText('Min Lectio-type', pad + 64, pad + cardH - 150);
  ctx.globalAlpha = 1;
  fit(ctx, summary.persona, 800, 96, family, inner - 128);
  ctx.fillText(summary.persona, pad + 62, pad + cardH - 60);

  // Top subjects
  let y = pad + cardH + 110;
  ctx.fillStyle = '#b3b3b3';
  ctx.font = `600 36px ${family}`;
  ctx.fillText('Top-fag', pad, y);
  y += 30;
  summary.topSubjects.slice(0, 5).forEach((name, i) => {
    y += 74;
    ctx.fillStyle = '#1ed760';
    ctx.font = `800 52px ${family}`;
    ctx.fillText(String(i + 1), pad, y);
    ctx.fillStyle = '#ffffff';
    fit(ctx, name, 700, 52, family, inner - 80);
    ctx.fillText(name, pad + 70, y);
  });

  // Numbers, two per row
  const tiles = summary.tiles.slice(0, 4);
  const colW = inner / 2;
  const top = Math.max(y + 140, pad + cardH + 650);
  tiles.forEach((tile, i) => {
    const x = pad + (i % 2) * colW;
    const ty = top + Math.floor(i / 2) * 175;
    ctx.fillStyle = '#b3b3b3';
    fit(ctx, tile.label, 600, 32, family, colW - 30);
    ctx.fillText(tile.label, x, ty);
    ctx.fillStyle = '#ffffff';
    fit(ctx, tile.value, 800, 84, family, colW - 30);
    ctx.fillText(tile.value, x, ty + 90);
  });

  // Footer
  ctx.fillStyle = '#1ed760';
  ctx.font = `700 34px ${family}`;
  ctx.fillText('Lavet med Lectiomizer', pad, H - pad + 6);
  return canvas;
}

async function toFile(summary: ImageSummary): Promise<File> {
  const canvas = await renderSummary(summary);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('Billedet kunne ikke laves');
  return new File([blob], `lectio-wrapped-${summary.year.replace('/', '-')}.png`, { type: 'image/png' });
}

/** Whether the browser can hand the image to another app (mostly phones). */
export const canShareImage = () => {
  try {
    return typeof navigator.canShare === 'function' && navigator.canShare({ files: [new File([''], 'x.png', { type: 'image/png' })] });
  } catch {
    return false;
  }
};

/** Share through the system share sheet when asked and possible, otherwise download `lectio-wrapped-2025-26.png`. */
export async function saveSummaryImage(summary: ImageSummary, share = false): Promise<void> {
  const file = await toFile(summary);
  if (share && canShareImage()) {
    try {
      await navigator.share({ files: [file], title: `Mit Lectio Wrapped ${summary.year}` });
      return;
    } catch (e) {
      if ((e as Error)?.name === 'AbortError') return;
    }
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = file.name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
