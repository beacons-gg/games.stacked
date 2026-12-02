import { emailSupport, SUPPORT_EMAIL, SUPPORT_MAILTO, type EmailResult } from '@/utils/contact';
import { Link } from 'expo-router';
import { useState } from 'react';
import { Text } from 'react-native';
import { text } from './layout';
import { Button } from './ui';

/** The support address as a link that opens a new email: tappable inside any paragraph. */
export function SupportEmail() {
  return (
    <Link href={SUPPORT_MAILTO} style={text.link}>
      {SUPPORT_EMAIL}
    </Link>
  );
}

/**
 * A button that opens an email to support, and says what happened after:
 * `sentNote` when a mail app opened, otherwise where to write instead.
 */
export function EmailSupportButton({ label, subject, body, sentNote }: { label: string; subject: string; body: string; sentNote?: string }) {
  const [result, setResult] = useState<EmailResult | null>(null);
  return (
    <>
      <Button label={label} variant="secondary" onPress={async () => setResult(await emailSupport(subject, body))} />
      {result === 'opened' && sentNote ? <Text style={text.body}>{sentNote}</Text> : null}
      {result === 'unknown' ? (
        <Text style={text.body}>
          If no email opened, write to <SupportEmail /> from any email account.
        </Text>
      ) : null}
      {result === 'none' ? (
        <Text style={text.body}>
          No mail app opened. Write to <SupportEmail /> from any email account.
        </Text>
      ) : null}
    </>
  );
}
