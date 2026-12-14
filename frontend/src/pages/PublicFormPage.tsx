import { useState, type FormEvent } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  Alert,
  Button,
  Divider,
  Group,
  Image,
  Skeleton,
  Stack,
  Text,
  TextInput,
  Title,
} from '@mantine/core';
import { IconAlertCircle, IconMail, IconSend, IconUser } from '@tabler/icons-react';
import { PublicFormStatus } from '../components/public/PublicFormStatus';
import { PublicPageShell } from '../components/public/PublicPageShell';
import classes from '../components/public/PublicPageShell.module.css';
import { QuestionField } from '../components/public/QuestionField';
import {
  EMAIL_MAX,
  NAME_MAX,
  buildSubmission,
  hasErrors,
  validateSubmission,
  type AnswerValue,
  type AnswerValues,
  type ValidationErrors,
} from '../components/public/validation';
import { usePublicForm, useSubmitPublicResponse } from '../hooks/usePublicForm';
import { getErrorMessage, getErrorStatus } from '../services/api';
import type { PublicForm } from '../types';

interface ThankYouState {
  thankYouMessage: string;
  formTitle?: string;
}

const EMPTY_ERRORS: ValidationErrors = { answers: {} };

function submitErrorMessage(error: unknown): string {
  const status = getErrorStatus(error);
  if (status === 429) return 'You are sending responses too quickly. Please wait a minute and try again.';
  if (status === 410) return 'This form has just been closed and is no longer accepting responses.';
  if (status === 404) return 'This form no longer exists.';
  return getErrorMessage(error, 'We could not submit your response. Please try again.');
}

function FormSkeleton() {
  return (
    <Stack gap="lg" aria-busy="true" aria-label="Loading form">
      <Skeleton h={28} w="70%" />
      <Skeleton h={14} w="90%" />
      {[0, 1, 2].map((i) => (
        <Stack key={i} gap="xs">
          <Skeleton h={16} w="55%" />
          <Skeleton h={40} />
        </Stack>
      ))}
      <Skeleton h={44} />
    </Stack>
  );
}

interface FeedbackFormProps {
  form: PublicForm;
  slug: string;
}

function FeedbackForm({ form, slug }: FeedbackFormProps) {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const source = searchParams.get('src') === 'qr' ? 'qr' : undefined;
  const submit = useSubmitPublicResponse(slug);

  const [values, setValues] = useState<AnswerValues>({});
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [errors, setErrors] = useState<ValidationErrors>(EMPTY_ERRORS);
  const [attempted, setAttempted] = useState(false);

  const setAnswer = (questionId: number, value: AnswerValue) => {
    const next = { ...values, [questionId]: value };
    setValues(next);
    if (attempted) setErrors(validateSubmission(form.questions, next, { name, email }));
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setAttempted(true);
    const respondent = { name, email };
    const found = validateSubmission(form.questions, values, respondent);
    setErrors(found);
    if (hasErrors(found)) {
      const firstInvalid = form.questions.find((q) => found.answers[q.id]);
      if (firstInvalid) {
        document.getElementById(`question-${firstInvalid.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
      return;
    }
    submit.mutate(
      { body: buildSubmission(form.questions, values, respondent), source },
      {
        onSuccess: (result) => {
          const state: ThankYouState = { thankYouMessage: result.thank_you_message, formTitle: form.title };
          navigate(`/f/${encodeURIComponent(slug)}/thanks`, { state, replace: true });
        },
      },
    );
  };

  const errorCount = Object.keys(errors.answers).length + (errors.name ? 1 : 0) + (errors.email ? 1 : 0);

  return (
    <form onSubmit={handleSubmit} noValidate>
      <Stack gap="xl">
        <Stack gap="xs">
          {form.logo_url ? <Image src={form.logo_url} alt="" h={48} w="auto" fit="contain" maw={200} /> : null}
          <Title order={1} size="h2">
            {form.title}
          </Title>
          {form.description ? (
            <Text c="dimmed" className={classes.preWrap}>
              {form.description}
            </Text>
          ) : null}
          {form.questions.some((q) => q.is_required) ? (
            <Text size="xs" c="dimmed">
              Questions marked with <Text span c="red">*</Text> are required.
            </Text>
          ) : null}
        </Stack>

        {form.questions.map((question, idx) => (
          <div key={question.id} id={`question-${question.id}`}>
            <QuestionField
              question={question}
              index={idx + 1}
              value={values[question.id]}
              onChange={(value) => setAnswer(question.id, value)}
              error={errors.answers[question.id]}
            />
          </div>
        ))}

        <Divider label="About you (optional)" labelPosition="left" />
        <Group grow align="flex-start" wrap="wrap" gap="md">
          <TextInput
            label="Name"
            placeholder="Jane Doe"
            leftSection={<IconUser size={16} />}
            value={name}
            onChange={(e) => setName(e.currentTarget.value)}
            maxLength={NAME_MAX}
            error={errors.name}
            autoComplete="name"
            miw={220}
          />
          <TextInput
            label="Email"
            type="email"
            placeholder="jane@example.com"
            leftSection={<IconMail size={16} />}
            value={email}
            onChange={(e) => setEmail(e.currentTarget.value)}
            maxLength={EMAIL_MAX}
            error={errors.email}
            autoComplete="email"
            miw={220}
          />
        </Group>

        {attempted && errorCount > 0 ? (
          <Alert color="orange" variant="light" icon={<IconAlertCircle size={18} />} role="alert">
            Please fix {errorCount} highlighted {errorCount === 1 ? 'field' : 'fields'} before submitting.
          </Alert>
        ) : null}

        {submit.isError ? (
          <Alert color="red" variant="light" title="Submission failed" icon={<IconAlertCircle size={18} />} role="alert">
            {submitErrorMessage(submit.error)}
          </Alert>
        ) : null}

        <Button
          type="submit"
          size="lg"
          variant="gradient"
          gradient={{ from: 'indigo', to: 'violet', deg: 135 }}
          rightSection={<IconSend size={18} />}
          loading={submit.isPending}
          fullWidth
        >
          Submit feedback
        </Button>
      </Stack>
    </form>
  );
}

export default function PublicFormPage() {
  const { slug = '' } = useParams<{ slug: string }>();
  const { data: form, isLoading, error, refetch } = usePublicForm(slug);

  let content;
  if (isLoading) {
    content = <FormSkeleton />;
  } else if (error) {
    const status = getErrorStatus(error);
    if (status === 404) content = <PublicFormStatus kind="not_found" />;
    else if (status === 410) content = <PublicFormStatus kind="closed" />;
    else
      content = (
        <PublicFormStatus
          kind="error"
          message={getErrorMessage(error)}
          action={
            <Button variant="light" onClick={() => void refetch()}>
              Try again
            </Button>
          }
        />
      );
  } else if (form) {
    content = <FeedbackForm form={form} slug={slug} />;
  } else {
    content = <PublicFormStatus kind="not_found" />;
  }

  return <PublicPageShell>{content}</PublicPageShell>;
}
