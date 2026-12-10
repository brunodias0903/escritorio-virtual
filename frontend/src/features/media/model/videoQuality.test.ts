import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  buildCameraCaptureOptions,
  buildCameraPublishOptions,
  buildRoomOptions,
  buildScreenShareCaptureOptions,
  buildScreenSharePublishOptions,
  isSafariUserAgent,
  readSavedVideoQualityMode,
  saveVideoQualityMode,
} from './videoQuality';

describe('videoQuality', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('configura 1080p fixo sem adaptiveStream/simulcast e mantendo resolução', () => {
    const room = buildRoomOptions('fixed1080p');
    expect(room.adaptiveStream).toBe(false);
    expect(room.dynacast).toBe(false);
    expect(room.videoCaptureDefaults?.resolution).toMatchObject({
      width: 1920,
      height: 1080,
      frameRate: 30,
    });
    expect(room.publishDefaults).toMatchObject({
      simulcast: false,
      videoCodec: 'h264',
      backupCodec: true,
      degradationPreference: 'maintain-resolution',
      videoEncoding: { maxBitrate: 3_500_000, maxFramerate: 30 },
      screenShareEncoding: { maxBitrate: 5_500_000, maxFramerate: 30 },
    });

    const camCapture = buildCameraCaptureOptions('cam-1');
    expect(camCapture).toMatchObject({
      deviceId: 'cam-1',
      resolution: { width: 1920, height: 1080, frameRate: 30 },
    });
    expect(buildCameraCaptureOptions().deviceId).toBeUndefined();

    const camPub = buildCameraPublishOptions('fixed1080p');
    expect(camPub.simulcast).toBe(false);
    expect(camPub.degradationPreference).toBe('maintain-resolution');

    const screenPub = buildScreenSharePublishOptions('fixed1080p');
    expect(screenPub.simulcast).toBe(false);
    expect(screenPub.screenShareEncoding?.maxBitrate).toBe(5_500_000);
  });

  it('configura modo automático com adaptiveStream e camadas simulcast de alta nitidez', () => {
    const room = buildRoomOptions('auto');
    expect(room.adaptiveStream).toBe(true);
    expect(room.dynacast).toBe(true);
    expect(room.publishDefaults?.simulcast).toBe(true);
    expect(room.publishDefaults?.videoSimulcastLayers).toHaveLength(2);
    expect(room.publishDefaults?.screenShareSimulcastLayers).toHaveLength(1);

    const camPub = buildCameraPublishOptions('auto');
    expect(camPub.simulcast).toBe(true);
    expect(camPub.videoSimulcastLayers).toHaveLength(2);

    const screenPub = buildScreenSharePublishOptions('auto');
    expect(screenPub.simulcast).toBe(true);
    expect(screenPub.screenShareSimulcastLayers).toHaveLength(1);
  });

  it('configura captura de tela em 1080p detail no Chrome e evita bug de resolução no Safari', () => {
    const chromeUa =
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36';
    const safariUa =
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.6 Safari/605.1.15';

    expect(isSafariUserAgent(chromeUa)).toBe(false);
    expect(isSafariUserAgent(safariUa)).toBe(true);

    const chromeScreen = buildScreenShareCaptureOptions(chromeUa);
    expect(chromeScreen.contentHint).toBe('detail');
    expect(chromeScreen.resolution).toMatchObject({
      width: 1920,
      height: 1080,
      frameRate: 30,
    });

    const safariScreen = buildScreenShareCaptureOptions(safariUa);
    expect(safariScreen.contentHint).toBe('detail');
    expect(safariScreen.resolution).toBeUndefined();
  });

  it('persiste e restaura o modo de qualidade no localStorage com padrão fixed1080p', () => {
    const storage = new Map<string, string>();
    vi.stubGlobal('window', {
      localStorage: {
        getItem: (k: string) => storage.get(k) ?? null,
        setItem: (k: string, v: string) => storage.set(k, v),
      },
    });

    expect(readSavedVideoQualityMode()).toBe('fixed1080p');
    saveVideoQualityMode('auto');
    expect(readSavedVideoQualityMode()).toBe('auto');
    saveVideoQualityMode('fixed1080p');
    expect(readSavedVideoQualityMode()).toBe('fixed1080p');
  });
});
