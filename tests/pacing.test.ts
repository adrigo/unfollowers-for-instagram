import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createScanPacer,
  estimateBulkUnfollowMs,
  formatCountdown,
  nextUnfollowWait,
  SCAN_BREAK_EVERY_RANGE,
  SCAN_BREAK_MS,
  SCAN_PAGE_DELAY_MS,
  UNFOLLOW_BREAK_EVERY,
  UNFOLLOW_BREAK_MS,
  UNFOLLOW_DELAY_MS,
} from '../src/pacing';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('nextUnfollowWait', () => {
  it('waits a few seconds between unfollows', () => {
    for (const processed of [1, 5, UNFOLLOW_BREAK_EVERY - 1]) {
      const { ms, isBreak } = nextUnfollowWait(processed);
      expect(isBreak).toBe(false);
      expect(ms).toBeGreaterThanOrEqual(UNFOLLOW_DELAY_MS.min);
      expect(ms).toBeLessThanOrEqual(UNFOLLOW_DELAY_MS.max);
    }
  });

  it('takes a long break every N unfollows', () => {
    for (const processed of [UNFOLLOW_BREAK_EVERY, UNFOLLOW_BREAK_EVERY * 3]) {
      const { ms, isBreak } = nextUnfollowWait(processed);
      expect(isBreak).toBe(true);
      expect(ms).toBeGreaterThanOrEqual(UNFOLLOW_BREAK_MS.min);
      expect(ms).toBeLessThanOrEqual(UNFOLLOW_BREAK_MS.max);
    }
  });
});

describe('createScanPacer', () => {
  it('pauses between pages and takes breaks at randomized intervals within the configured range', () => {
    const pacer = createScanPacer();
    const breakAtPages: number[] = [];
    let pagesSinceBreak = 0;

    for (let i = 0; i < 60; i++) {
      const { ms, isBreak } = pacer.next();
      pagesSinceBreak++;
      if (isBreak) {
        expect(ms).toBeGreaterThanOrEqual(SCAN_BREAK_MS.min);
        expect(ms).toBeLessThanOrEqual(SCAN_BREAK_MS.max);
        breakAtPages.push(pagesSinceBreak);
        pagesSinceBreak = 0;
      } else {
        expect(ms).toBeGreaterThanOrEqual(SCAN_PAGE_DELAY_MS.min);
        expect(ms).toBeLessThanOrEqual(SCAN_PAGE_DELAY_MS.max);
      }
    }

    expect(breakAtPages.length).toBeGreaterThanOrEqual(4);
    for (const interval of breakAtPages) {
      expect(interval).toBeGreaterThanOrEqual(SCAN_BREAK_EVERY_RANGE.min);
      expect(interval).toBeLessThanOrEqual(SCAN_BREAK_EVERY_RANGE.max);
    }
  });
});

describe('formatCountdown', () => {
  it.each([
    [0, '0:00'],
    [-500, '0:00'],
    [999, '0:01'],
    [65_000, '1:05'],
    [300_000, '5:00'],
  ])('formats %i ms as %s', (ms, expected) => {
    expect(formatCountdown(ms)).toBe(expected);
  });
});

describe('estimateBulkUnfollowMs', () => {
  it('is zero for a single unfollow', () => {
    expect(estimateBulkUnfollowMs(1)).toBe(0);
  });

  it('adds one long break per completed block of unfollows', () => {
    const avgDelay = (UNFOLLOW_DELAY_MS.min + UNFOLLOW_DELAY_MS.max) / 2;
    const avgBreak = (UNFOLLOW_BREAK_MS.min + UNFOLLOW_BREAK_MS.max) / 2;
    // 11 unfollows: 10 waits, the 10th of which is a break
    expect(estimateBulkUnfollowMs(UNFOLLOW_BREAK_EVERY + 1)).toBe(avgBreak + (UNFOLLOW_BREAK_EVERY - 1) * avgDelay);
  });
});
