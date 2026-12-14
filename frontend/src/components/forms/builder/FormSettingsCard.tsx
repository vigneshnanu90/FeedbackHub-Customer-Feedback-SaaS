import { Card, Stack, Text, Textarea, TextInput, Title } from '@mantine/core';
import { LIMITS, type DraftErrors, type DraftForm } from './draft';

export interface FormSettingsCardProps {
  draft: DraftForm;
  errors: DraftErrors;
  onChange: (patch: Partial<Omit<DraftForm, 'questions'>>) => void;
}

export function FormSettingsCard({ draft, errors, onChange }: FormSettingsCardProps) {
  return (
    <Card>
      <Stack gap="md">
        <div>
          <Title order={4}>Form settings</Title>
          <Text size="sm" c="dimmed">
            What respondents see at the top of the form and after they submit.
          </Text>
        </div>
        <TextInput
          label="Title"
          placeholder="e.g. How was your visit?"
          required
          maxLength={LIMITS.title}
          value={draft.title}
          error={errors.title}
          onChange={(event) => onChange({ title: event.currentTarget.value })}
        />
        <Textarea
          label="Description"
          placeholder="Tell customers why their feedback matters (optional)"
          autosize
          minRows={2}
          maxRows={6}
          value={draft.description}
          error={errors.description}
          onChange={(event) => onChange({ description: event.currentTarget.value })}
        />
        <Textarea
          label="Thank-you message"
          description={`${draft.thank_you_message.length}/${LIMITS.thankYou}`}
          placeholder="Thanks for your feedback!"
          autosize
          minRows={1}
          maxRows={4}
          maxLength={LIMITS.thankYou}
          value={draft.thank_you_message}
          error={errors.thank_you_message}
          onChange={(event) => onChange({ thank_you_message: event.currentTarget.value })}
        />
      </Stack>
    </Card>
  );
}

export default FormSettingsCard;
