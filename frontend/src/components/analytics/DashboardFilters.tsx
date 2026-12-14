import { Card, Group, SegmentedControl, Select } from '@mantine/core';
import { DatePickerInput } from '@mantine/dates';
import { IconCalendar, IconForms } from '@tabler/icons-react';
import type { FormSummary, TrendInterval } from '../../types';

export type DateRange = [string | null, string | null];

export interface DashboardFiltersProps {
  forms: FormSummary[];
  formsLoading?: boolean;
  /** Selected form id as string, or null for "All forms". */
  formId: string | null;
  onFormChange: (formId: string | null) => void;
  range: DateRange;
  onRangeChange: (range: DateRange) => void;
  interval: TrendInterval;
  onIntervalChange: (interval: TrendInterval) => void;
}

const ALL_FORMS = 'all';

/** Dashboard filter row: form selector, date range, trend interval. */
export function DashboardFilters({
  forms,
  formsLoading = false,
  formId,
  onFormChange,
  range,
  onRangeChange,
  interval,
  onIntervalChange,
}: DashboardFiltersProps) {
  const data = [
    { value: ALL_FORMS, label: 'All forms' },
    ...forms.map((form) => ({ value: String(form.id), label: form.title })),
  ];
  return (
    <Card padding="md" mb="lg">
      <Group gap="md" align="flex-end" wrap="wrap">
        <Select
          label="Form"
          data={data}
          value={formId ?? ALL_FORMS}
          onChange={(value) => onFormChange(!value || value === ALL_FORMS ? null : value)}
          leftSection={<IconForms size={16} />}
          searchable
          allowDeselect={false}
          disabled={formsLoading}
          w={{ base: '100%', sm: 260 }}
          nothingFoundMessage="No forms"
        />
        <DatePickerInput
          type="range"
          label="Date range"
          value={range}
          onChange={(value) => onRangeChange([value[0], value[1]])}
          leftSection={<IconCalendar size={16} />}
          valueFormat="MMM D, YYYY"
          allowSingleDateInRange
          w={{ base: '100%', sm: 280 }}
        />
        <SegmentedControl
          value={interval}
          onChange={(value) => onIntervalChange(value === 'week' ? 'week' : 'day')}
          data={[
            { value: 'day', label: 'Daily' },
            { value: 'week', label: 'Weekly' },
          ]}
          aria-label="Trend interval"
        />
      </Group>
    </Card>
  );
}

export default DashboardFilters;
