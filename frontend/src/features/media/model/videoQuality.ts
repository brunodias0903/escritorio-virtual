import {
  AudioPresets,
  ScreenSharePresets,
  VideoPresets,
  type RoomOptions,
  type ScreenShareCaptureOptions,
  type TrackPublishOptions,
  type VideoCaptureOptions,
} from 'livekit-client';

export type VideoQualityMode = 'fixed1080p' | 'auto';

const QUALITY_STORAGE_KEY = 'ev.media.videoQuality';

export const VIDEO_QUALITY_LABELS: Record<VideoQualityMode, string> = {
  fixed1080p: '1080p Fixo',
  auto: 'Automático',
};

export const VIDEO_QUALITY_HINTS: Record<VideoQualityMode, string> = {
  fixed1080p: 'Mantém câmera e tela em 1080p nítido sem oscilar a resolução.',
  auto: 'Adapta a resolução conforme a banda disponível (ideal para 4G).',
};

export const readSavedVideoQualityMode = (): VideoQualityMode => {
  if (typeof window === 'undefined') return 'fixed1080p';
  try {
    const raw = window.localStorage.getItem(QUALITY_STORAGE_KEY);
    if (raw === 'auto' || raw === 'fixed1080p') return raw;
  } catch {
    // ignore storage errors
  }
  return 'fixed1080p';
};

export const saveVideoQualityMode = (mode: VideoQualityMode): void => {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(QUALITY_STORAGE_KEY, mode);
  } catch {
    // ignore storage errors
  }
};

export const isSafariUserAgent = (ua: string): boolean =>
  /Safari/i.test(ua) && !/Chrome|Chromium|Edg|OPR|Android/i.test(ua);

const CAMERA_FIXED_ENCODING = {
  maxBitrate: 3_500_000,
  maxFramerate: 30,
  priority: 'high' as const,
};

const CAMERA_AUTO_ENCODING = {
  maxBitrate: 3_000_000,
  maxFramerate: 30,
  priority: 'high' as const,
};

const SCREEN_FIXED_ENCODING = {
  maxBitrate: 5_500_000,
  maxFramerate: 30,
  priority: 'high' as const,
};

const SCREEN_AUTO_ENCODING = {
  maxBitrate: 4_500_000,
  maxFramerate: 30,
  priority: 'high' as const,
};

/** Opções da sala LiveKit para 1080p fixo (sem downgrade por tamanho de tile/simulcast) ou modo automático. */
export const buildRoomOptions = (mode: VideoQualityMode): RoomOptions => {
  const fixed = mode === 'fixed1080p';
  return {
    adaptiveStream: !fixed,
    dynacast: !fixed,
    audioCaptureDefaults: {
      autoGainControl: true,
      echoCancellation: true,
      noiseSuppression: true,
    },
    videoCaptureDefaults: {
      resolution: VideoPresets.h1080.resolution,
    },
    publishDefaults: {
      simulcast: !fixed,
      videoCodec: 'h264',
      backupCodec: true,
      videoEncoding: fixed ? CAMERA_FIXED_ENCODING : CAMERA_AUTO_ENCODING,
      ...(fixed
        ? {}
        : { videoSimulcastLayers: [VideoPresets.h720, VideoPresets.h360] }),
      screenShareEncoding: fixed ? SCREEN_FIXED_ENCODING : SCREEN_AUTO_ENCODING,
      ...(fixed
        ? {}
        : { screenShareSimulcastLayers: [ScreenSharePresets.h720fps15] }),
      degradationPreference: 'maintain-resolution',
      audioPreset: AudioPresets.musicHighQuality,
    },
  };
};

/** Opções de captura de webcam sempre solicitando 1080p @ 30fps. */
export const buildCameraCaptureOptions = (
  deviceId?: string,
): VideoCaptureOptions => ({
  resolution: VideoPresets.h1080.resolution,
  ...(deviceId ? { deviceId } : {}),
});

/** Opções de publicação da webcam respeitando o modo escolhido (1080p fixo ou automático). */
export const buildCameraPublishOptions = (
  mode: VideoQualityMode,
): TrackPublishOptions => {
  const fixed = mode === 'fixed1080p';
  return {
    simulcast: !fixed,
    videoCodec: 'h264',
    backupCodec: true,
    videoEncoding: fixed ? CAMERA_FIXED_ENCODING : CAMERA_AUTO_ENCODING,
    ...(fixed
      ? {}
      : { videoSimulcastLayers: [VideoPresets.h720, VideoPresets.h360] }),
    degradationPreference: 'maintain-resolution',
  };
};

/** Opções de captura de tela com foco em nitidez de texto/UI (`detail`) e 1080p30. */
export const buildScreenShareCaptureOptions = (
  userAgent = typeof navigator !== 'undefined' ? navigator.userAgent : '',
): ScreenShareCaptureOptions => ({
  audio: true,
  systemAudio: 'include',
  surfaceSwitching: 'include',
  contentHint: 'detail',
  ...(isSafariUserAgent(userAgent)
    ? {}
    : { resolution: ScreenSharePresets.h1080fps30.resolution }),
});

/** Opções de publicação do compartilhamento de tela travando alta resolução e bitrate. */
export const buildScreenSharePublishOptions = (
  mode: VideoQualityMode,
): TrackPublishOptions => {
  const fixed = mode === 'fixed1080p';
  return {
    simulcast: !fixed,
    videoCodec: 'h264',
    backupCodec: true,
    screenShareEncoding: fixed ? SCREEN_FIXED_ENCODING : SCREEN_AUTO_ENCODING,
    ...(fixed
      ? {}
      : { screenShareSimulcastLayers: [ScreenSharePresets.h720fps15] }),
    degradationPreference: 'maintain-resolution',
  };
};
