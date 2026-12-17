import type { Photo, Ref } from '@viewmeter/providers/imagery';

export class PreviewUnavailable extends Error {
  constructor(readonly hostWide: boolean) {
    super(
      hostWide ? 'Panoramax image server unreachable.' : 'This Panoramax photo is unavailable.',
    );
  }
}

// A working federation search doesn't guarantee that its independent photo hosts are online.
// Keep failures in this tab only. A missing file must not hide the rest of its collection.
export class PanoramaAvailability {
  private blocked = new Map<string, number>();
  private expires(key: string) {
    const until = this.blocked.get(key);
    if (until && until > Date.now()) return true;
    this.blocked.delete(key);
    return false;
  }
  available = (ref: Pick<Ref, 'id' | 'imageHost'>) =>
    !this.expires(ref.id) && !(ref.imageHost && this.expires(ref.imageHost));
  reset() {
    this.blocked.clear();
  }

  async preview(photo: Photo): Promise<Blob> {
    const host = new URL(photo.preview).host;
    if (this.expires(host)) throw new PreviewUnavailable(true);
    if (this.expires(photo.id)) throw new PreviewUnavailable(false);
    try {
      const res = await fetch(photo.preview, {
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        signal: AbortSignal.timeout(12000),
      });
      if (!res.ok) throw new PreviewUnavailable(res.status === 429 || res.status >= 500);
      const blob = await res.blob();
      if (!blob.size || /^(text\/|application\/json)/i.test(blob.type))
        throw new PreviewUnavailable(false);
      return blob;
    } catch (error) {
      const failure = error instanceof PreviewUnavailable ? error : new PreviewUnavailable(true);
      this.blocked.set(failure.hostWide ? host : photo.id, Date.now() + 60000);
      throw failure;
    }
  }
}
