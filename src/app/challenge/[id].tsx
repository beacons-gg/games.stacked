import { sendContribution, SessionExpiredError } from '@/beacon/challenges';
import { CardSeal } from '@/components/card-seal';
import { PlayerTag } from '@/components/avatar';
import { HelpButton, HelpPart } from '@/components/help';
import { ChallengeProgress } from '@/components/challenge-progress';
import { openPayout, runsLeftWords, useRunsLeft } from '@/components/challenge-runs';
import { PlayingCardView } from '@/components/playing-card';
import { Screen, text } from '@/components/layout';
import { useJoinWorld } from '@/components/join-world';
import { Button, Panel } from '@/components/ui';
import { UpgradeChip } from '@/components/upgrade-card';
import { cardFromId, cardId, cardLabel, DEFAULT_GAME_DATA, getUpgrade, getVariant, rankLabel } from '@/game';
import { useBeacon } from '@/hooks/use-beacon';
import { useSealFor } from '@/hooks/use-seal-for';
import { useChallenge } from '@/hooks/use-challenge';
import { usePlayerDid } from '@/hooks/use-player-did';
import { contributedBy, loadContributions, type Contribution } from '@/storage/collection';
import { anyUnseenPayout } from '@/storage/payouts';
import { useBlockedPlayers } from '@/storage/blocked';
import { loadRun } from '@/storage/saves';
import { colors, formatScore, textGlyphs } from '@/theme';
import { haptic } from '@/utils/haptics';
import {
  challengePhase,
  formatDuration,
  getChallenge,
  impactShare,
  isTaking,
  payoutKeys,
  payoutLeft,
  playerPayout,
  rewardExample,
  scoreCounts,
  topContributors,
  type ChallengeDefinition,
} from '@/world';
import { plural } from '@/utils/names';
import { playSound } from '@/audio/sfx';
import { PhaseBanner, tierCardName } from '@/components/phase-banner';
import { openCard } from '@/utils/navigation';
import { router, useFocusEffect, useIsFocused, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

const data = DEFAULT_GAME_DATA;

export default function ChallengeScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const def = getChallenge(id);
  const beacon = useBeacon();
  const joinWorld = useJoinWorld();
  const did = usePlayerDid();
  const myDid = did ?? null;
  // Covered (by the payout, a run): no need to follow the room.
  const focused = useIsFocused();
  const live = useChallenge(focused ? def : undefined, myDid);
  const runs = useRunsLeft(def, live.roomState, myDid);
  const blocked = useBlockedPlayers();
  const sealOf = useSealFor();
  const [allContributions, setContributions] = useState<Contribution[]>([]);
  const [hasSavedRun, setHasSavedRun] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  // A goal reached with a card for this player (or to play for): the payout opens by itself, once per
  // goal and kind (the payout screen marks it seen). Not before it can be told which.
  const payout = playerPayout(live.progress, did);
  const keys = def && payout && payout.kind !== 'gone' ? payoutKeys(def, payout).join(' ') : '';
  const opened = useRef('');
  useEffect(() => {
    if (!def || !keys || !focused || opened.current === keys) return;
    let live = true;
    anyUnseenPayout(keys.split(' ')).then((unseen) => {
      if (!live || !unseen) return;
      opened.current = keys;
      openPayout(def.id);
    });
    return () => {
      live = false;
    };
  }, [def, keys, focused]);

  const reload = useCallback(() => {
    if (!def) return;
    loadContributions(def.id).then(setContributions);
    loadRun(`challenge:${def.id}`).then((r) => setHasSavedRun(!!r));
  }, [def]);
  useFocusEffect(reload);

  if (!def) {
    return (
      <Screen kicker="COMMUNITY CHALLENGE" title="Unknown challenge">
        <Text style={styles.p}>This challenge isn’t in this version of STACKED.</Text>
      </Screen>
    );
  }

  const progress = live.progress;
  // Runs this device recorded: unsent ones can be sent by whoever is signed in; sent ones belong to their identity.
  const contributions = allContributions.filter((c) => c.status !== 'confirmed' || !myDid || contributedBy(c) === myDid);
  const sent = contributions.filter((c) => c.status === 'confirmed');

  const failed = (err: unknown) => {
    if (err instanceof SessionExpiredError) beacon.sessionExpired();
    setMessage(err instanceof Error ? err.message : String(err));
  };

  const contribute = async (c: Contribution) => {
    const wallet = await joinWorld(`then add ${formatScore(c.score)}`);
    if (!wallet) return;
    setBusy(c.runId);
    setMessage(null);
    try {
      await sendContribution(def, wallet, c.runId);
      haptic.success();
      playSound('contribute');
      setMessage(`Added ${formatScore(c.score)} to the community total.`);
    } catch (err) {
      failed(err);
    } finally {
      setBusy(null);
      reload();
      live.refresh();
    }
  };

  const reward = def.rewards[0].card;
  const phase = challengePhase(def, progress);
  const top = topContributors(live.roomState, myDid, 5, blocked);
  const share = impactShare(progress);
  const example = rewardExample(reward.rank, reward.suit, reward.variant);
  const claimable = payout?.kind === 'claim' ? payout.tiers : null;
  // Today's runs, while the challenge takes them; used up, a run in progress can still be finished.
  const runsToday = isTaking(phase) ? runs : null;
  const noRunsLeft = runsToday?.left === 0 && !hasSavedRun;

  return (
    <Screen
      kicker="COMMUNITY CHALLENGE"
      title={def.title}
      intro={def.tagline}
      right={<ChallengeHelp def={def} host={live.hostLabel ?? def.room.host} example={example} />}
    >
      {live.state === 'live' ? <PhaseBanner phase={phase} progress={progress} tiers={def.rewards} minScore={def.contribution.minScore} /> : null}

      <Panel style={styles.gap}>
        <Text style={text.kicker}>COMMUNITY TOTAL</Text>
        <ChallengeProgress live={live} phase={phase} />
        {progress?.me && progress.me.runs > 0 ? (
          <Text style={styles.impact}>
            Your share: <Text style={styles.impactNum}>{formatScore(progress.me.contributed)}</Text> from {plural(progress.me.runs, 'run', 'runs')},{' '}
            {Math.max(1, Math.round(share * 100))}% of the total.
          </Text>
        ) : null}
      </Panel>

      {/* The things to do sit right under the total, above the fold on a phone: claim first, then play. */}
      {claimable ? (
        <Button
          label={claimable.length > 1 ? 'CLAIM YOUR CARDS' : `CLAIM YOUR ${tierCardName(claimable[0].tier).toUpperCase()}`}
          sublabel={payoutLeft(payout!)}
          size="lg"
          onPress={() => openPayout(def.id)}
        />
      ) : null}
      <Button
        label={hasSavedRun ? 'CONTINUE' : noRunsLeft ? 'BACK TOMORROW' : 'PLAY CHALLENGE'}
        sublabel={
          phase.kind === 'upcoming'
            ? `opens in ${formatDuration(phase.startsInMs)}`
            : hasSavedRun
              ? 'your challenge run'
              : runsToday
                ? runsLeftWords(runsToday)
                : 'finish a run, win or lose, to add your score'
        }
        pips={!hasSavedRun && runsToday ? runsToday : undefined}
        size="lg"
        variant={claimable ? 'secondary' : 'primary'}
        disabled={phase.kind === 'upcoming' || (!progress?.open && live.state === 'live') || noRunsLeft}
        onPress={() => router.push({ pathname: '/run', params: { mode: hasSavedRun ? 'continue' : 'new', challenge: def.id } })}
      />
      {message ? <Text style={styles.message}>{message}</Text> : null}

      {contributions.length ? (
        <Panel style={styles.gap}>
          <Text style={text.kicker}>YOUR RUNS</Text>
          {contributions
            .slice()
            .reverse()
            .map((c) => (
              <View key={c.runId} style={styles.contrib}>
                <Text style={styles.contribScore}>{formatScore(c.score)}</Text>
                {c.status === 'confirmed' ? (
                  <Text style={styles.ok}>✓ Contributed</Text>
                ) : !scoreCounts(def, c.score) ? (
                  <Text style={text.small}>Under {formatScore(def.contribution.minScore ?? 0)}</Text>
                ) : (
                  <Button
                    label={busy === c.runId ? 'Sending…' : c.status === 'sending' ? 'Retry' : 'Contribute'}
                    variant="secondary"
                    disabled={!!busy || !progress?.open}
                    onPress={() => contribute(c)}
                  />
                )}
              </View>
            ))}
        </Panel>
      ) : null}

      {live.state === 'live' && phase.kind !== 'upcoming' ? (
        <Panel style={styles.gap}>
          <Text style={text.kicker}>TOP PLAYERS · {plural(progress?.contributors ?? 0, 'PLAYER', 'PLAYERS')}</Text>
          {top.length ? (
            top.map((p, i) => (
              <View key={p.did} style={styles.player}>
                <Text style={styles.rank}>{i + 1}</Text>
                <View style={{ flex: 1 }}>
                  <PlayerTag did={p.did} you={p.mine} link style={[styles.playerName, p.mine && { color: colors.gold }]} />
                </View>
                <Text style={styles.playerScore}>
                  {formatScore(p.total)} <Text style={text.small}>· {plural(p.runs, 'run', 'runs')}</Text>
                </Text>
              </View>
            ))
          ) : (
            <Text style={text.small}>No contributions yet. Be the first.</Text>
          )}
        </Panel>
      ) : null}

      <Panel style={styles.gap}>
        <Text style={text.kicker}>{def.rewards.length > 1 ? 'REWARDS · ONE OF EACH PER PLAYER' : 'REWARD · ONE PER PLAYER'}</Text>
        {def.rewards.map((tier, i) => {
          const t = progress?.tiers[i];
          const card = { id: cardId(tier.card.rank, tier.card.suit), rank: tier.card.rank, suit: tier.card.suit, variant: tier.card.variant };
          const owned = !!t?.mine;
          // While there's one to win: what it would add to the collection.
          const seal = t && !owned && (t.reached ? t.left > 0 : phase.kind !== 'ended') ? sealOf(tier.card) : null;
          return (
            <View key={tier.pool} style={styles.rewardRow}>
              <View>
                <PlayingCardView card={card} width={56} dimmed={!owned && !t?.reached} onPress={() => openCard(card.id, tier.card.variant, tier.card.back)} />
                {seal ? <CardSeal seal={seal} spoken cardWidth={56} flat /> : null}
              </View>
              <View style={{ flex: 1, gap: 3 }}>
                <Text style={styles.rewardName}>
                  {tierCardName(tier)} <Text style={text.small}>{i === 0 ? 'at' : 'stretch goal'} {formatScore(tier.goal)}</Text>
                </Text>
                <Text style={text.body}>{getVariant(data, tier.card.variant).description}</Text>
                <Text style={owned ? styles.owned : text.small}>
                  {owned
                    ? '★ Yours, in your Arcade deck.'
                    : t?.reached
                      ? `Unlocked · ${t.left} of ${tier.supply} left`
                      : phase.kind === 'ended'
                        ? `Not unlocked: the goal was ${formatScore(tier.goal)}`
                        : `Locked until the community reaches ${formatScore(tier.goal)}`}
                </Text>
              </View>
            </View>
          );
        })}
        {phase.kind === 'goal-reached' && progress && progress.rewardsLeft > 0 && !sent.length && !progress.me?.runs ? <Text style={text.small}>Add a run to become eligible.</Text> : null}
      </Panel>

      <Panel style={styles.gap}>
        <Text style={text.kicker}>EVERYONE PLAYS THE SAME DECK</Text>
        <View style={styles.conditions}>
          {def.game.startingUpgrades.map((u) => (
            <UpgradeChip key={u} upgrade={getUpgrade(data, u)} size={58} />
          ))}
          {Object.entries(def.game.variants).map(([cid, v]) => {
            const card = cardFromId(cid, v);
            return card ? <PlayingCardView key={cid} card={card} width={48} onPress={() => openCard(cid, v)} /> : null;
          })}
        </View>
      </Panel>
    </Screen>
  );
}

/** How the challenge works, why it's fair, and where it lives: for the few who ask. */
function ChallengeHelp({ def, host, example }: { def: ChallengeDefinition; host: string; example: { plain: number; withReward: number } }) {
  const reward = def.rewards[0];
  return (
    <HelpButton title={def.title}>
      <HelpPart title="HOW IT WORKS">{textGlyphs(def.description)}</HelpPart>
      <HelpPart title="WHAT THE CARD DOES">
        {`A pair of ${rankLabel(reward.card.rank)}s scores ${formatScore(example.plain)} normally, ${formatScore(example.withReward)} with the ${tierCardName(reward)}. It replaces your plain ${textGlyphs(cardLabel(reward.card))} in every Arcade run.`}
      </HelpPart>
      <HelpPart title="FAIR FOR EVERYONE">
        {`Every run deals the same seeded deck (${def.game.seed}) with the same bonus cards. Your own collected variants are ${def.game.allowPersonalVariants ? 'allowed' : 'not used'}.`}
      </HelpPart>
      <HelpPart title="WHERE IT LIVES">
        {`Home: ${def.home.name}${def.requiresPresence ? '' : ', but you can join from anywhere'}. The shared total lives on a Beacon server (${host}), not on this phone. Scores are reported by players and are not verified.`}
      </HelpPart>
    </HelpButton>
  );
}

const styles = StyleSheet.create({
  p: { color: colors.textDim, fontSize: 14, lineHeight: 20 },
  gap: { gap: 8 },
  player: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  rank: { color: colors.textMute, fontSize: 13, fontWeight: '900', width: 14, textAlign: 'center', fontVariant: ['tabular-nums'] },
  playerName: { color: colors.text, fontSize: 14, fontWeight: '800' },
  playerScore: { color: colors.chips, fontSize: 14, fontWeight: '900', fontVariant: ['tabular-nums'] },
  conditions: { flexDirection: 'row', gap: 8, alignItems: 'center', flexWrap: 'wrap' },
  contrib: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  contribScore: { color: colors.text, fontSize: 18, fontWeight: '900', fontVariant: ['tabular-nums'] },
  ok: { color: colors.win, fontWeight: '900' },
  owned: { color: colors.gold, fontWeight: '900', fontSize: 15 },
  // The margin keeps a card's seal off the heading above it.
  rewardRow: { flexDirection: 'row', gap: 12, alignItems: 'center', marginTop: 10 },
  rewardName: { color: colors.text, fontSize: 17, fontWeight: '900' },
  impact: { color: colors.textDim, fontSize: 14 },
  impactNum: { color: colors.gold, fontWeight: '900' },
  message: { color: colors.gold, textAlign: 'center', fontWeight: '700' },
});
