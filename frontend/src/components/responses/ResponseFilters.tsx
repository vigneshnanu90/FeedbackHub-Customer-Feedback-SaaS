import { useState } from 'react';
import { Button, Card, Group, NumberInput, Select, SimpleGrid, TextInput } from '@mantine/core';
import { DatePickerInput } from '@mantine/dates';
import { useDebouncedCallback } from '@mantine/hooks';
import { IconCalendar, IconFilterOff, IconSearch } from '@tabler/icons-react';
import type { ResponseSource, SentimentFilter } from '../../types';
import { countActiveFilters, type InboxFilters } from './utils';

export interface ResponseFiltersProps {
  filters: InboxFilters;
  /** Apply a partial change; implementations should reset the page to 1. */
  onChange: (patch: Partial<InboxFilters>) => void;
  onReset: () => void;
}

const SENTIMENT_OPTIONS: { value: SentimentFilter; label: string }[] = [
  { value: 'positive', label: 'Positive' },
  { value: 'neutral', label: 'Neutral' },
  { value: 'negative', label: 'Negative' },
  { value: 'pending', label: 'Analyzing' },
  { value: 'failed', label: 'Analysis failed' },
  { value: 'skipped', label: 'No sentiment' },
];

const SOURCE_OPTIONS: { value: ResponseSource; label: string }[] = [
  { value: 'link', label: 'Link' },
  { value: 'qr', label: 'QR code' },
];

function toRating(value: string | number): number | null {
  const n = typeof value === 'number' ? value : Number(value);
  return value === '' || !Number.isFinite(n) ? null : Math.round(n);
}

/** Inbox filter bar: search (debounced), sentiment, source, rating range and date range. */
export function ResponseFilters({ filters, onChange, onReset }: ResponseFiltersProps) {
  const [search, setSearch] = useState(filters.q);
  const [range, setRange] = useState<[string | null, string | null]>([filters.dateFrom, filters.dateTo]);
  const applySearch = useDebouncedCallback((value: string) => onChange({ q: value }), 400);

  const active = countActiveFilters(filters);

  const handleReset = () => {
    setSearch('');
    setRange([null, null]);
    onReset();
  };

  return (
    <Card padding="md" mb="md">
      <SimpleGrid cols={{ base: 1, sm: 2, lg: 3 }} spacing="sm" verticalSpacing="sm">
        <TextInput
          label="Search"
          placeholder="Search answers, names, emails…"
          leftSection={<IconSearch size={16} />}
          value={search}
          onChange={(e) => {
            const value = e.currentTarget.value;
            setSearch(value);
            applySearch(value);
          }}
        />
        <Select
          label="Sentiment"
          placeholder="All sentiments"
          data={SENTIMENT_OPTIONS}
          value={filters.sentiment}
          onChange={(value) => onChange({ sentiment: (value as SentimentFilter | null) ?? null })}
          clearable
        />
        <Select
          label="Source"
          placeholder="All sources"
          data={SOURCE_OPTIONS}
          value={filters.source}
          onChange={(value) => onChange({ source: (value as ResponseSource | null) ?? null })}
          clearable
        />
        <Group grow gap="xs" align="flex-start">
          <NumberInput
            label="Min rating"
            placeholder="Any"
            min={1}
            max={10}
            allowDecimal={false}
            value={filters.minRating ?? ''}
            onChange={(value) => onChange({ minRating: toRating(value) })}
          />
          <NumberInput
            label="Max rating"
            placeholder="Any"
            min={1}
            max={10}
            allowDecimal={false}
            value={filters.maxRating ?? ''}
            onChange={(value) => onChange({ maxRating: toRating(value) })}
          />
        </Group>
        <DatePickerInput
          type="range"
          label="Submitted between"
          placeholder="Any date"
          leftSection={<IconCalendar size={16} />}
          value={range}
          onChange={(value) => {
            const [from, to] = value;
            setRange([from, to]);
            if ((from && to) || (!from && !to)) onChange({ dateFrom: from, dateTo: to });
          }}
          clearable
          allowSingleDateInRange
          valueFormat="MMM D, YYYY"
        />
        <Group align="flex-end" justify="flex-end">
          <Button
            variant="subtle"
            color="gray"
            leftSection={<IconFilterOff size={16} />}
            onClick={handleReset}
            disabled={active === 0 && !search}
          >
            Clear filters{active > 0 ? ` (${active})` : ''}
          </Button>
        </Group>
      </SimpleGrid>
    </Card>
  );
}

export default ResponseFilters;
