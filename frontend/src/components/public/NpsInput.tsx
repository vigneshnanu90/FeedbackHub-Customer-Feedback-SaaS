import { useRef, type KeyboardEvent } from 'react';
import { Group, SimpleGrid, Stack, Text, UnstyledButton } from '@mantine/core';
import classes from './NpsInput.module.css';

export interface NpsInputProps {
  value: number | null;
  onChange: (value: number) => void;
  /** id of the element labelling this group (question label). */
  labelledBy?: string;
  describedBy?: string;
  invalid?: boolean;
}

const SCORES = Array.from({ length: 11 }, (_, i) => i);

function tone(score: number): 'detractor' | 'passive' | 'promoter' {
  if (score <= 6) return 'detractor';
  if (score <= 8) return 'passive';
  return 'promoter';
}

/** 0–10 Net Promoter Score selector; a radio group with arrow-key navigation. */
export function NpsInput({ value, onChange, labelledBy, describedBy, invalid = false }: NpsInputProps) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);

  const focusScore = (score: number) => {
    const next = Math.min(10, Math.max(0, score));
    onChange(next);
    refs.current[next]?.focus();
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>, score: number) => {
    if (event.key === 'ArrowRight' || event.key === 'ArrowUp') {
      event.preventDefault();
      focusScore(score + 1);
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowDown') {
      event.preventDefault();
      focusScore(score - 1);
    } else if (event.key === 'Home') {
      event.preventDefault();
      focusScore(0);
    } else if (event.key === 'End') {
      event.preventDefault();
      focusScore(10);
    }
  };

  const tabStop = value ?? 0;

  return (
    <Stack gap={6}>
      <SimpleGrid
        cols={11}
        spacing={4}
        role="radiogroup"
        aria-labelledby={labelledBy}
        aria-describedby={describedBy}
        aria-invalid={invalid || undefined}
      >
        {SCORES.map((score) => {
          const selected = value === score;
          return (
            <UnstyledButton
              key={score}
              ref={(node: HTMLButtonElement | null) => {
                refs.current[score] = node;
              }}
              role="radio"
              aria-checked={selected}
              aria-label={`${score} out of 10`}
              tabIndex={score === tabStop ? 0 : -1}
              className={classes.score}
              data-tone={tone(score)}
              data-selected={selected || undefined}
              onClick={() => onChange(score)}
              onKeyDown={(event) => handleKeyDown(event, score)}
            >
              {score}
            </UnstyledButton>
          );
        })}
      </SimpleGrid>
      <Group justify="space-between">
        <Text size="xs" c="dimmed">
          Not likely
        </Text>
        <Text size="xs" c="dimmed">
          Very likely
        </Text>
      </Group>
    </Stack>
  );
}

export default NpsInput;
