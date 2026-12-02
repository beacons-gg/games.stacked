import { reportPlayer, serversTakeReports } from '@/beacon/reports';
import { SessionExpiredError } from '@/beacon/trust';
import { useBeacon } from '@/hooks/use-beacon';
import { colors, radius } from '@/theme';
import { haptic } from '@/utils/haptics';
import { MAX_REPORT_NOTE, REPORT_REASONS, type ReportReason } from '@beaconsgg/protocol-types';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { EmailSupportButton } from './contact';
import { text } from './layout';
import { Button } from './ui';

/** Every reason Beacon takes, named for players. A Record, so a reason Beacon adds fails the build until it's named. */
const REASON_LABELS: Record<ReportReason, string> = {
  harassment: 'Harassment',
  hate: 'Hate',
  sexual: 'Sexual content',
  violence: 'Violence',
  spam: 'Spam',
  cheating: 'Cheating',
  illegal: 'Something illegal',
  other: 'Something else',
};

/** What a refusal means for the player (Beacon's report refusals). */
function problemText(problem: string): string {
  switch (problem) {
    case 'rateLimited':
      return 'Too many reports in a short time. Wait a minute and try again.';
    case 'full':
      return 'The server can’t take more reports right now. Try again later.';
    case 'writeLocked':
      return 'Our servers are in maintenance. Try again in a little while.';
    case 'denied':
      return 'The server isn’t taking reports from this identity.';
    case 'unreachable':
      return 'Couldn’t reach our servers. Check your connection and try again, or email us.';
    default:
      return 'The report wasn’t accepted. Try again, or email us instead.';
  }
}

/** Why this identity can't sign a report now, or null when it can (or is about to). */
function cantSign(status: ReturnType<typeof useBeacon>['status']): string | null {
  switch (status) {
    case 'locked':
      return 'Unlock your identity to send a report, or email us instead.';
    case 'none':
      return 'A report is signed by your identity: create one first, or email us instead.';
    case 'unsupported':
      return 'This browser can’t hold an identity, so email us instead.';
    default:
      return null;
  }
}

/**
 * Report a player to the people who run STACKED's servers: a reason, an
 * optional note, signed by the player's identity, into the servers'
 * moderation queue. Email instead when no server takes reports, or the
 * identity can't sign.
 */
export function ReportPlayer({ did, name }: { did: string; name: string }) {
  const beacon = useBeacon();
  // null until known; a failed lookup stays unknown, and sending tries again.
  const [takesReports, setTakesReports] = useState<boolean | null>(null);
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [note, setNote] = useState('');
  const [state, setState] = useState<'idle' | 'sending' | 'sent' | { problem: string }>('idle');

  useEffect(() => {
    serversTakeReports().then(setTakesReports, () => {});
  }, []);

  const email = (
    <EmailSupportButton
      label="Report by email"
      subject="Report a player"
      body={`Player ID: ${did}\nName shown in STACKED: ${name}\n\nWhat happened (their name, their avatar, or something else):\n`}
      sentNote="Thanks. Send the email to finish the report."
    />
  );
  if (takesReports === false) return email;

  // Changing the report clears the last refusal, so it never looks like the new one was refused.
  const edit = <T,>(set: (v: T) => void) => (v: T) => {
    set(v);
    if (typeof state === 'object') setState('idle');
  };

  const send = async () => {
    const wallet = beacon.requireWallet();
    if (!wallet || !reason) return;
    setState('sending');
    try {
      const r = await reportPlayer(wallet, did, reason, note);
      if (r.sent) haptic.success();
      setState(r.problem ? { problem: r.problem } : 'sent');
    } catch (err) {
      if (err instanceof SessionExpiredError) beacon.sessionExpired();
      setState('idle');
    }
  };

  if (state === 'sent') {
    return (
      <Text style={text.good}>
        Sent. The people who run our servers will look at it. Reporting {name} again replaces this report.
      </Text>
    );
  }
  const blocker = cantSign(beacon.status);
  return (
    <>
      <Text style={text.small}>Why are you reporting {name}?</Text>
      <View style={styles.reasons} accessibilityRole="radiogroup">
        {REPORT_REASONS.map((r) => (
          <Pressable
            key={r}
            onPress={() => edit(setReason)(r)}
            accessibilityRole="radio"
            aria-checked={reason === r}
            style={[styles.reason, reason === r && styles.reasonOn]}
          >
            <Text style={[styles.reasonText, reason === r && styles.reasonTextOn]}>{REASON_LABELS[r]}</Text>
          </Pressable>
        ))}
      </View>
      <TextInput
        style={styles.note}
        value={note}
        onChangeText={edit(setNote)}
        maxLength={MAX_REPORT_NOTE}
        multiline
        placeholder="What happened? (optional)"
        placeholderTextColor={colors.textMute}
        accessibilityLabel="What happened"
      />
      {blocker ? (
        <>
          <Text style={text.small}>{blocker}</Text>
          {email}
        </>
      ) : (
        <Button
          label={state === 'sending' ? 'Sending…' : 'Send report'}
          variant="secondary"
          disabled={!reason || state === 'sending' || beacon.status !== 'ready'}
          onPress={send}
        />
      )}
      {typeof state === 'object' ? <Text style={text.bad}>{problemText(state.problem)}</Text> : null}
      {typeof state === 'object' && state.problem === 'unreachable' ? email : null}
    </>
  );
}
const styles = StyleSheet.create({
  reasons: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  reason: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.bgDeep },
  reasonOn: { borderColor: colors.gold, borderWidth: 2 },
  reasonText: { color: colors.textDim, fontSize: 13, fontWeight: '700' },
  reasonTextOn: { color: colors.gold },
  note: { borderWidth: 1, borderColor: colors.line, borderRadius: radius, padding: 10, minHeight: 64, color: colors.text, backgroundColor: colors.bgDeep, textAlignVertical: 'top' },
});
