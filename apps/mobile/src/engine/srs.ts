import type { SrsState } from '../types';

export type SrsRating = 'again' | 'hard' | 'good' | 'easy';

const DAY_MS = 24 * 60 * 60 * 1000;

export function defaultSrs(): SrsState {
  return {
    ease: 2.5,
    interval: 0,
    reps: 0,
    nextReview: 0,
  };
}

/**
 * SM-2 inspired spaced repetition scheduling tuned for medical exam review.
 */
export function scheduleSrs(current: SrsState | undefined, rating: SrsRating, now = Date.now()): SrsState {
  const prev = current || defaultSrs();
  let ease = prev.ease || 2.5;
  let reps = prev.reps || 0;
  let interval = prev.interval || 0;

  if (rating === 'again') {
    reps = 0;
    interval = 0.01; // ~15 minutes later
    ease = Math.max(1.3, ease - 0.2);
  } else if (rating === 'hard') {
    reps = Math.max(1, reps);
    interval = reps <= 1 ? 0.5 : Math.max(1, Math.round(interval * 1.2 * 10) / 10);
    ease = Math.max(1.3, ease - 0.15);
  } else if (rating === 'good') {
    reps += 1;
    if (reps === 1) interval = 1;
    else if (reps === 2) interval = 3;
    else interval = Math.round(interval * ease);
  } else {
    // easy
    reps += 1;
    if (reps === 1) interval = 4;
    else interval = Math.round(interval * ease * 1.3);
    ease = Math.min(3.0, ease + 0.15);
  }

  return {
    ease: Math.round(ease * 100) / 100,
    interval,
    reps,
    nextReview: now + Math.round(interval * DAY_MS),
  };
}

export function isDueForReview(srs: SrsState | undefined, now = Date.now()): boolean {
  if (!srs || !srs.nextReview) return false;
  return srs.nextReview <= now;
}

export function formatIntervalLabel(intervalDays: number): string {
  if (intervalDays < 0.05) return '15分钟后';
  if (intervalDays < 1) return `${Math.round(intervalDays * 24)}小时后`;
  return `${Math.round(intervalDays)}天后`;
}
