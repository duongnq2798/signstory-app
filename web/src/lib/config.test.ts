import { describe, expect, it } from 'vitest';
import { BETA_HEADER, FINAL_WAIT_MS, LIVE_TEXT_MS, LIVE_VIDEO, REALTIME_SESSION_CONFIG } from './config';

describe('the live session config', () => {
  it('reads the story as a whole: no continuous mode, in the session or in the beta header', () => {
    expect(REALTIME_SESSION_CONFIG.slr).not.toHaveProperty('continuous');
    expect(BETA_HEADER).toBe('sign-activity-detection');
  });
  it('keeps everything else as it was tested with the real service', () => {
    expect(REALTIME_SESSION_CONFIG).toEqual({
      modalities: ['slr'],
      slr: {
        model: 'iris.5.view',
        fps: 15,
        interim: { model: 'iris.5.glance', rate_hz: 4 },
        sign_activity_detection: { enabled: true, autotrigger: false },
      },
    });
  });
  it('waits long enough for the final text, trusts provisional text for 30 seconds, and starts the video fast', () => {
    expect(FINAL_WAIT_MS).toBe(30_000);
    expect(LIVE_TEXT_MS).toBe(30_000);
    expect(LIVE_VIDEO).toEqual({ maxBitrate: 2_500_000, startKbps: 2_000 });
  });
});
