import { Badge, Tooltip, type MantineSize } from '@mantine/core';
import { NPS_CATEGORY_META, npsCategory } from './utils';

export interface NpsBadgeProps {
  score: number;
  size?: MantineSize;
  /** Show the category name (Promoter / Passive / Detractor) after the score. */
  withCategory?: boolean;
}

/** NPS score badge tinted red (0–6), yellow (7–8) or teal (9–10). */
export function NpsBadge({ score, size = 'sm', withCategory = false }: NpsBadgeProps) {
  const meta = NPS_CATEGORY_META[npsCategory(score)];
  return (
    <Tooltip label={`${meta.label} — NPS ${score}/10`} withArrow>
      <Badge size={size} variant="light" color={meta.color}>
        NPS {score}
        {withCategory ? ` · ${meta.label}` : ''}
      </Badge>
    </Tooltip>
  );
}

export default NpsBadge;
