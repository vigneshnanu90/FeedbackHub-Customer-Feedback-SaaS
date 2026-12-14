import { IconMoodEmpty, IconMoodHappy, IconMoodNeutral, IconMoodSad, type Icon } from '@tabler/icons-react';

export interface ScoreAppearance {
  color: string;
  label: string;
  icon: Icon;
}

/** Map an average sentiment score in [-1, 1] to a color / label / icon. */
export function getScoreAppearance(score: number | null | undefined): ScoreAppearance {
  if (score === null || score === undefined || Number.isNaN(score)) {
    return { color: 'gray', label: 'No data', icon: IconMoodEmpty };
  }
  if (score >= 0.25) return { color: 'teal', label: 'Positive', icon: IconMoodHappy };
  if (score <= -0.25) return { color: 'red', label: 'Negative', icon: IconMoodSad };
  return { color: 'yellow', label: 'Mixed', icon: IconMoodNeutral };
}
