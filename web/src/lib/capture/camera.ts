export const CAMERA_CONSTRAINTS: MediaStreamConstraints = {
  audio: false,
  video: { width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 30, max: 30 }, facingMode: 'user' },
};

export type CameraError = 'permission_denied' | 'no_camera' | 'in_use' | 'insecure_context' | 'stopped' | 'unknown' | ClipError;
/** About the clip that stands in for the camera on the sample page. 'clip_unfinished': nobody has watched it to its end. */
export type ClipError = 'clip_unavailable' | 'clip_unfinished';
/** `asking`: the browser waits for an answer about the camera. */
export type CameraStatus = 'opening' | 'asking' | 'ready' | 'error';

/** Is the browser asking right now? One that cannot tell probably is, because opening a camera is quick. */
export async function isAsking(permissions: Pick<Permissions, 'query'> | undefined = globalThis.navigator?.permissions): Promise<boolean> {
  try {
    return !permissions || (await permissions.query({ name: 'camera' as PermissionName })).state === 'prompt';
  } catch {
    return true;
  }
}

export async function openCamera(
  mediaDevices: MediaDevices | undefined = typeof navigator !== 'undefined' ? navigator.mediaDevices : undefined,
): Promise<MediaStream> {
  if (!mediaDevices?.getUserMedia) {
    throw Object.assign(new Error('Camera API unavailable (needs HTTPS or localhost)'), { name: 'InsecureContextError' });
  }
  return mediaDevices.getUserMedia(CAMERA_CONSTRAINTS);
}

export function classifyCameraError(e: unknown): CameraError {
  const name = typeof e === 'object' && e !== null && 'name' in e ? String((e as { name: unknown }).name) : '';
  switch (name) {
    case 'NotAllowedError':
    case 'SecurityError':
      return 'permission_denied';
    case 'NotFoundError':
    case 'OverconstrainedError':
      return 'no_camera';
    case 'NotReadableError':
    case 'AbortError':
      return 'in_use';
    case 'InsecureContextError':
      return 'insecure_context';
    default:
      return 'unknown';
  }
}
