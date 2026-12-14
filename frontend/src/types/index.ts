/**
 * FeedbackHub API types — mirror the backend contract (PRPs/feedbackhub-contract.md §4).
 * Field names are snake_case exactly as sent over the wire.
 */

// ---------------------------------------------------------------------------
// Enums (string unions)
// ---------------------------------------------------------------------------

export type QuestionType =
  | 'rating'
  | 'nps'
  | 'short_text'
  | 'long_text'
  | 'single_choice'
  | 'multiple_choice';

export const QUESTION_TYPES: readonly QuestionType[] = [
  'rating',
  'nps',
  'short_text',
  'long_text',
  'single_choice',
  'multiple_choice',
] as const;

export type ResponseSource = 'link' | 'qr';

export type AnalysisStatus = 'pending' | 'completed' | 'failed' | 'skipped';

export type SentimentLabel = 'positive' | 'neutral' | 'negative';

/** Values accepted by the `sentiment` filter on GET /forms/{id}/responses. */
export type SentimentFilter = SentimentLabel | 'pending' | 'failed' | 'skipped';

export type TrendInterval = 'day' | 'week';

export type QrFormat = 'png' | 'svg';

// ---------------------------------------------------------------------------
// Common
// ---------------------------------------------------------------------------

export interface Paginated<T> {
  items: T[];
  total: number;
  page: number;
  page_size: number;
}

export interface PaginationParams {
  page?: number;
  page_size?: number;
}

/** Standard error body returned by the API. */
export interface ApiErrorBody {
  detail: string | ValidationErrorItem[];
  code?: string;
}

/** FastAPI 422 validation error item. */
export interface ValidationErrorItem {
  loc: (string | number)[];
  msg: string;
  type: string;
}

// ---------------------------------------------------------------------------
// Auth / users
// ---------------------------------------------------------------------------

export interface UserOut {
  id: number;
  email: string;
  full_name: string | null;
  company_name: string | null;
  is_active: boolean;
  is_verified: boolean;
  is_admin: boolean;
  oauth_provider: string | null;
  created_at: string;
}

export interface TokenPair {
  access_token: string;
  refresh_token: string;
  token_type: 'bearer';
}

export interface RegisterRequest {
  email: string;
  password: string;
  full_name?: string | null;
  company_name?: string | null;
}

export interface LoginRequest {
  email: string;
  password: string;
}

export interface RefreshRequest {
  refresh_token: string;
}

export interface LogoutRequest {
  refresh_token: string;
}

export interface ProfileUpdate {
  full_name?: string | null;
  company_name?: string | null;
}

// ---------------------------------------------------------------------------
// Forms & questions
// ---------------------------------------------------------------------------

export interface QuestionIn {
  /** Existing question id to keep/update; omit for new questions. */
  id?: number;
  type: QuestionType;
  label: string;
  help_text?: string | null;
  is_required?: boolean;
  choices?: string[] | null;
  scale_max?: number | null;
}

export interface QuestionOut {
  id: number;
  type: QuestionType;
  label: string;
  help_text: string | null;
  is_required: boolean;
  choices: string[] | null;
  scale_max: number | null;
  position: number;
}

export interface FormCreate {
  title: string;
  description?: string | null;
  thank_you_message?: string;
  questions: QuestionIn[];
}

/** Full-replace semantics (same shape as FormCreate). */
export type FormUpdate = FormCreate;

export interface FormOut {
  id: number;
  title: string;
  description: string | null;
  slug: string;
  thank_you_message: string;
  logo_url: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
  public_url: string;
  questions: QuestionOut[];
}

export interface FormSummary {
  id: number;
  title: string;
  description: string | null;
  slug: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
  public_url: string;
  question_count: number;
  response_count: number;
  avg_sentiment_score: number | null;
}

export interface FormStatusUpdate {
  is_active: boolean;
}

export interface FormListParams extends PaginationParams {
  search?: string;
}

// ---------------------------------------------------------------------------
// Sharing
// ---------------------------------------------------------------------------

export interface ShareInfo {
  slug: string;
  public_url: string;
  qr_target_url: string;
  /** API-relative path, e.g. `/api/v1/forms/3/qr?format=png`. */
  qr_png_path: string;
  qr_svg_path: string;
}

export interface QrParams {
  format?: QrFormat;
  size?: number;
  download?: boolean;
}

// ---------------------------------------------------------------------------
// Sentiment
// ---------------------------------------------------------------------------

export interface SentimentOut {
  status: AnalysisStatus;
  label: SentimentLabel | null;
  score: number | null;
  confidence: number | null;
  topics: string[];
  summary: string | null;
  model: string | null;
  error: string | null;
  analyzed_at: string | null;
}

export interface AnalyzePendingResult {
  queued: number;
}

// ---------------------------------------------------------------------------
// Responses & answers
// ---------------------------------------------------------------------------

export interface AnswerIn {
  question_id: number;
  value_text?: string | null;
  value_number?: number | null;
  value_choices?: string[] | null;
}

export interface AnswerOut {
  question_id: number;
  question_label: string;
  question_type: QuestionType;
  /** Rating scale of this answer's question (rating questions only). */
  scale_max: number | null;
  value_text: string | null;
  value_number: number | null;
  value_choices: string[] | null;
}

export interface ResponseSummary {
  id: number;
  form_id: number;
  respondent_name: string | null;
  respondent_email: string | null;
  source: ResponseSource;
  submitted_at: string;
  rating: number | null;
  rating_max: number | null;
  nps: number | null;
  excerpt: string | null;
  sentiment: SentimentOut | null;
}

export interface ResponseDetail extends ResponseSummary {
  form_title: string;
  answers: AnswerOut[];
}

export interface ResponseListParams extends PaginationParams {
  sentiment?: SentimentFilter;
  source?: ResponseSource;
  min_rating?: number;
  max_rating?: number;
  /** YYYY-MM-DD, inclusive. */
  date_from?: string;
  /** YYYY-MM-DD, inclusive. */
  date_to?: string;
  q?: string;
}

// ---------------------------------------------------------------------------
// Public (respondent-facing)
// ---------------------------------------------------------------------------

export interface PublicForm {
  slug: string;
  title: string;
  description: string | null;
  logo_url: string | null;
  thank_you_message: string;
  questions: QuestionOut[];
}

export interface SubmitResponseIn {
  respondent_name?: string | null;
  respondent_email?: string | null;
  answers: AnswerIn[];
}

export interface SubmitResponseOut {
  id: number;
  thank_you_message: string;
}

// ---------------------------------------------------------------------------
// Analytics
// ---------------------------------------------------------------------------

export interface AnalyticsFilters {
  form_id?: number;
  /** YYYY-MM-DD, inclusive. */
  date_from?: string;
  /** YYYY-MM-DD, inclusive. */
  date_to?: string;
}

export interface AnalyticsOverview {
  total_responses: number;
  /** Normalized to 0–5. */
  avg_rating: number | null;
  /** -100..100. */
  nps: number | null;
  positive_pct: number;
  neutral_pct: number;
  negative_pct: number;
  analyzed_count: number;
  date_from: string;
  date_to: string;
}

export interface TrendPoint {
  /** YYYY-MM-DD (Monday for week interval). */
  date: string;
  responses: number;
  avg_score: number | null;
}

export interface TrendsResponse {
  interval: TrendInterval;
  points: TrendPoint[];
}

export interface SentimentCounts {
  positive: number;
  neutral: number;
  negative: number;
  pending: number;
  failed: number;
  skipped: number;
}

export interface TopicStat {
  topic: string;
  count: number;
  positive: number;
  neutral: number;
  negative: number;
}

export interface TopicsResponse {
  items: TopicStat[];
}

export interface DistributionItem {
  value: string;
  count: number;
}

export interface QuestionStats {
  question_id: number;
  form_id: number;
  type: QuestionType;
  label: string;
  total_answers: number;
  distribution: DistributionItem[];
  recent_text: string[];
}

export interface SourceCounts {
  link: number;
  qr: number;
}
