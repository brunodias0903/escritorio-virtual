import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  compressImageForChat,
  formatBytes,
  formatDurationMs,
  inferClientKind,
  MAX_BYTES_BY_KIND,
  prepareFileForChat,
} from './mediaCompress';

describe('mediaCompress', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('formata bytes, duração e infere tipo do arquivo', () => {
    expect(formatBytes(-5)).toBe('0 B');
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(2048)).toBe('2.0 KB');
    expect(formatBytes(50_000)).toBe('49 KB');
    expect(formatBytes(3 * 1024 * 1024)).toBe('3.0 MB');

    expect(formatDurationMs(undefined)).toBe('0:00');
    expect(formatDurationMs(-100)).toBe('0:00');
    expect(formatDurationMs(5_000)).toBe('0:05');
    expect(formatDurationMs(125_000)).toBe('2:05');

    expect(inferClientKind('image/png')).toBe('image');
    expect(inferClientKind('image/svg+xml')).toBe('file');
    expect(inferClientKind('video/mp4; codecs="avc1"')).toBe('video');
    expect(inferClientKind('audio/webm;codecs=opus')).toBe('audio');
    expect(inferClientKind('application/pdf')).toBe('file');
  });

  it('preserva GIF animado e lida com falha de decodificação de imagem', async () => {
    const gif = new File([new Uint8Array(100)], 'anim.gif', {
      type: 'image/gif',
    });
    const resGif = await compressImageForChat(gif);
    expect(resGif.mimeType).toBe('image/gif');
    expect(resGif.name).toBe('anim.gif');

    // Mock Image error -> fallback para arquivo original
    const origImage = globalThis.Image;
    const origCreateObjectURL = URL.createObjectURL;
    const origRevokeObjectURL = URL.revokeObjectURL;
    URL.createObjectURL = vi.fn(() => 'blob:mock');
    URL.revokeObjectURL = vi.fn();

    class FailingImage {
      onerror: (() => void) | null = null;
      onload: (() => void) | null = null;
      set src(_v: string) {
        queueMicrotask(() => this.onerror?.());
      }
    }
    vi.stubGlobal('Image', FailingImage);
    try {
      const png = new File([new Uint8Array(200)], 'foto.png', {
        type: 'image/png',
      });
      const fallback = await compressImageForChat(png);
      expect(fallback.blob).toBe(png);
    } finally {
      vi.stubGlobal('Image', origImage);
      URL.createObjectURL = origCreateObjectURL;
      URL.revokeObjectURL = origRevokeObjectURL;
    }
  });

  it('comprime imagem grande para WebP e faz fallback JPEG ou original quando não reduz', async () => {
    const origImage = globalThis.Image;
    const origCreateObjectURL = URL.createObjectURL;
    const origRevokeObjectURL = URL.revokeObjectURL;
    URL.createObjectURL = vi.fn(() => 'blob:img');
    URL.revokeObjectURL = vi.fn();

    class MockImage {
      naturalWidth = 3840;
      naturalHeight = 2160;
      width = 3840;
      height = 2160;
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      set src(_v: string) {
        queueMicrotask(() => this.onload?.());
      }
    }
    vi.stubGlobal('Image', MockImage);

    let mode: 'webp' | 'jpeg' | 'no-ctx' | 'none' = 'webp';
    vi.stubGlobal('document', {
      createElement: (tag: string) => {
        if (tag === 'canvas') {
          return {
            width: 0,
            height: 0,
            getContext: () =>
              mode === 'no-ctx'
                ? null
                : {
                    imageSmoothingEnabled: false,
                    imageSmoothingQuality: 'low',
                    drawImage: vi.fn(),
                  },
            toBlob: (cb: (b: Blob | null) => void, mime: string) => {
              if (mode === 'webp' && mime === 'image/webp') {
                cb(new Blob([new Uint8Array(120)], { type: 'image/webp' }));
              } else if (mode === 'jpeg' && mime === 'image/jpeg') {
                cb(new Blob([new Uint8Array(150)], { type: 'image/jpeg' }));
              } else {
                cb(null);
              }
            },
          } as unknown as HTMLCanvasElement;
        }
        return {} as unknown as HTMLElement;
      },
    });

    try {
      const bigJpg = new File([new Uint8Array(5000)], 'photo.jpg', {
        type: 'image/jpeg',
      });
      mode = 'webp';
      const webpRes = await compressImageForChat(bigJpg);
      expect(webpRes.mimeType).toBe('image/webp');
      expect(webpRes.name).toBe('photo.webp');
      expect(webpRes.width).toBe(1920);
      expect(webpRes.height).toBe(1080);

      mode = 'jpeg';
      const jpegRes = await compressImageForChat(
        new File([new Uint8Array(5000)], 'semext', { type: 'image/jpeg' }),
      );
      expect(jpegRes.mimeType).toBe('image/jpeg');
      expect(jpegRes.name).toBe('semext.jpg');

      mode = 'no-ctx';
      const noCtxRes = await compressImageForChat(bigJpg);
      expect(noCtxRes.blob).toBe(bigJpg);

      mode = 'none';
      const noneRes = await compressImageForChat(bigJpg);
      expect(noneRes.blob).toBe(bigJpg);
    } finally {
      vi.stubGlobal('Image', origImage);
      URL.createObjectURL = origCreateObjectURL;
      URL.revokeObjectURL = origRevokeObjectURL;
    }
  });

  it('prepara documentos, vídeos, áudios e rejeita arquivos acima do limite', async () => {
    const origCreateObjectURL = URL.createObjectURL;
    const origRevokeObjectURL = URL.revokeObjectURL;
    URL.createObjectURL = vi.fn(() => 'blob:media');
    URL.revokeObjectURL = vi.fn();

    let mediaFail = false;
    vi.stubGlobal('document', {
      createElement: (tag: string) => {
        if (tag === 'video' || tag === 'audio') {
          const el: Record<string, unknown> = {
            preload: '',
            duration: 12.5,
            videoWidth: 1280,
            videoHeight: 720,
            onloadedmetadata: null,
            onerror: null,
          };
          Object.defineProperty(el, 'src', {
            set() {
              queueMicrotask(() => {
                if (mediaFail) (el.onerror as (() => void) | null)?.();
                else (el.onloadedmetadata as (() => void) | null)?.();
              });
            },
          });
          return el as unknown as HTMLElement;
        }
        return {} as unknown as HTMLElement;
      },
    });

    try {
      const pdf = new File([new Uint8Array(50)], 'spec.pdf', {
        type: 'application/pdf',
      });
      const prepPdf = await prepareFileForChat(pdf);
      expect(prepPdf.ok).toBe(true);
      if (prepPdf.ok) expect(prepPdf.prepared.kind).toBe('file');

      const vid = new File([new Uint8Array(100)], 'demo.mp4', {
        type: 'video/mp4',
      });
      const prepVid = await prepareFileForChat(vid);
      expect(prepVid.ok).toBe(true);
      if (prepVid.ok) {
        expect(prepVid.prepared.width).toBe(1280);
        expect(prepVid.prepared.durationMs).toBe(12_500);
      }

      mediaFail = true;
      const aud = new File([new Uint8Array(100)], 'rec.webm', {
        type: 'audio/webm',
      });
      const prepAud = await prepareFileForChat(aud);
      expect(prepAud.ok).toBe(true);

      // Rejeita vídeo maior que o limite
      const huge = new File([new Uint8Array(10)], 'huge.mp4', {
        type: 'video/mp4',
      });
      Object.defineProperty(huge, 'size', {
        value: MAX_BYTES_BY_KIND.video + 1,
      });
      const errVid = await prepareFileForChat(huge);
      expect(errVid.ok).toBe(false);

      // Rejeita imagem GIF maior que o limite
      const hugeGif = new File([new Uint8Array(10)], 'huge.gif', {
        type: 'image/gif',
      });
      Object.defineProperty(hugeGif, 'size', {
        value: MAX_BYTES_BY_KIND.image + 1,
      });
      const errImg = await prepareFileForChat(hugeGif);
      expect(errImg.ok).toBe(false);
    } finally {
      URL.createObjectURL = origCreateObjectURL;
      URL.revokeObjectURL = origRevokeObjectURL;
    }
  });
});
