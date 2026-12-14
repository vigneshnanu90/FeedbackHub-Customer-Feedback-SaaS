import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import dayjs from 'dayjs';
import { Alert, Button, Container, Grid } from '@mantine/core';
import { IconInfoCircle, IconPlus, IconSparkles } from '@tabler/icons-react';
import { DashboardFilters, type DateRange } from '../components/analytics/DashboardFilters';
import { KpiCards } from '../components/analytics/KpiCards';
import { LatestNegativeFeedback } from '../components/analytics/LatestNegativeFeedback';
import { SentimentDonut } from '../components/analytics/SentimentDonut';
import { SourceSplit } from '../components/analytics/SourceSplit';
import { TopTopicsChart } from '../components/analytics/TopTopicsChart';
import { TrendChart } from '../components/analytics/TrendChart';
import { EmptyState } from '../components/common/EmptyState';
import { ErrorState } from '../components/common/ErrorState';
import { LoadingState } from '../components/common/LoadingState';
import { PageHeader } from '../components/common/PageHeader';
import {
  useAnalyticsOverview,
  useAnalyticsSentiment,
  useAnalyticsSources,
  useAnalyticsTopics,
  useAnalyticsTrends,
  useDashboardForms,
  useLatestNegativeFeedback,
} from '../hooks/useAnalytics';
import { getErrorMessage } from '../services/api';
import type { AnalyticsFilters, TrendInterval } from '../types';

/** Max forms scanned for "latest negative feedback" when no form is selected. */
const NEGATIVE_SCAN_FORMS = 5;

function defaultRange(): DateRange {
  const today = dayjs();
  return [today.subtract(29, 'day').format('YYYY-MM-DD'), today.format('YYYY-MM-DD')];
}

export default function DashboardPage() {
  const [formId, setFormId] = useState<string | null>(null);
  const [range, setRange] = useState<DateRange>(defaultRange);
  const [interval, setTrendInterval] = useState<TrendInterval>('day');

  // Only apply a complete date range; a half-picked range keeps the previous query.
  const [appliedRange, setAppliedRange] = useState<DateRange>(range);
  const handleRangeChange = (next: DateRange) => {
    setRange(next);
    if ((next[0] && next[1]) || (!next[0] && !next[1])) setAppliedRange(next);
  };

  const filters = useMemo<AnalyticsFilters>(
    () => ({
      form_id: formId ? Number(formId) : undefined,
      date_from: appliedRange[0] ?? undefined,
      date_to: appliedRange[1] ?? undefined,
    }),
    [formId, appliedRange],
  );

  const formsQuery = useDashboardForms();
  const overview = useAnalyticsOverview(filters);
  const trends = useAnalyticsTrends(filters, interval);
  const sentiment = useAnalyticsSentiment(filters);
  const topics = useAnalyticsTopics(filters, 8);
  const sources = useAnalyticsSources(filters);

  const forms = useMemo(() => formsQuery.data?.items ?? [], [formsQuery.data]);
  const negativeScope = useMemo(() => {
    if (formId) {
      const selected = forms.find((f) => String(f.id) === formId);
      return selected ? [{ id: selected.id, title: selected.title }] : [];
    }
    return [...forms]
      .filter((f) => f.response_count > 0)
      .sort((a, b) => b.response_count - a.response_count)
      .slice(0, NEGATIVE_SCAN_FORMS)
      .map((f) => ({ id: f.id, title: f.title }));
  }, [forms, formId]);
  const latestNegative = useLatestNegativeFeedback(negativeScope, filters, 5);

  if (formsQuery.isLoading) {
    return (
      <Container size="xl" py="md">
        <PageHeader title="Dashboard" description="Your customer feedback at a glance" />
        <LoadingState message="Loading your dashboard…" />
      </Container>
    );
  }

  if (formsQuery.isSuccess && formsQuery.data.total === 0) {
    return (
      <Container size="xl" py="md">
        <PageHeader title="Dashboard" description="Your customer feedback at a glance" />
        <EmptyState
          icon={IconSparkles}
          title="Create your first form"
          description="Build a feedback form in minutes, share it by link or QR code, and watch AI-powered insights appear here."
          action={
            <Button
              component={Link}
              to="/forms/new"
              variant="gradient"
              gradient={{ from: 'indigo', to: 'violet', deg: 135 }}
              leftSection={<IconPlus size={16} />}
            >
              Create your first form
            </Button>
          }
        />
      </Container>
    );
  }

  const analyticsError = overview.error ?? trends.error ?? sentiment.error ?? topics.error ?? sources.error;
  const noResponses = overview.data?.total_responses === 0;
  const scopeNote = formId
    ? 'Most recent negative responses for this form'
    : negativeScope.length > 0
      ? `Across your ${negativeScope.length} most active form${negativeScope.length === 1 ? '' : 's'}`
      : undefined;

  return (
    <Container size="xl" py="md">
      <PageHeader
        title="Dashboard"
        description="Your customer feedback at a glance"
        actions={
          <Button component={Link} to="/forms/new" variant="light" leftSection={<IconPlus size={16} />}>
            New form
          </Button>
        }
      />

      <DashboardFilters
        forms={forms}
        formsLoading={formsQuery.isLoading}
        formId={formId}
        onFormChange={setFormId}
        range={range}
        onRangeChange={handleRangeChange}
        interval={interval}
        onIntervalChange={setTrendInterval}
      />

      {formsQuery.isError ? (
        <ErrorState
          title="Could not load your forms"
          message={getErrorMessage(formsQuery.error)}
          onRetry={() => void formsQuery.refetch()}
        />
      ) : null}

      {analyticsError ? (
        <ErrorState
          title="Could not load analytics"
          message={getErrorMessage(analyticsError)}
          onRetry={() => {
            void overview.refetch();
            void trends.refetch();
            void sentiment.refetch();
            void topics.refetch();
            void sources.refetch();
          }}
        />
      ) : null}

      {noResponses ? (
        <Alert variant="light" color="indigo" icon={<IconInfoCircle size={18} />} mb="lg">
          No responses in the selected period. Share your forms or widen the date range to see insights.
        </Alert>
      ) : null}

      <KpiCards overview={overview.data} loading={overview.isLoading} />

      <Grid gap="md">
        <Grid.Col span={{ base: 12, lg: 8 }}>
          <TrendChart trends={trends.data} loading={trends.isLoading} />
        </Grid.Col>
        <Grid.Col span={{ base: 12, md: 6, lg: 4 }}>
          <SentimentDonut counts={sentiment.data} loading={sentiment.isLoading} />
        </Grid.Col>
        <Grid.Col span={{ base: 12, md: 6, lg: 8 }}>
          <TopTopicsChart topics={topics.data} loading={topics.isLoading} />
        </Grid.Col>
        <Grid.Col span={{ base: 12, lg: 4 }}>
          <SourceSplit sources={sources.data} loading={sources.isLoading} />
        </Grid.Col>
        <Grid.Col span={12}>
          <LatestNegativeFeedback
            items={negativeScope.length === 0 ? [] : latestNegative.data}
            loading={latestNegative.isLoading}
            scopeNote={scopeNote}
          />
        </Grid.Col>
      </Grid>
    </Container>
  );
}
