import type { CreateRunOptions } from '@/game';
import type { ChallengeDefinition } from '../types';

/** The only part of a challenge the engine sees. */
export function challengeRunOptions(def: ChallengeDefinition): { seed: string; options: CreateRunOptions } {
  return {
    seed: def.game.seed,
    options: {
      challenge: {
        id: def.id,
        startingUpgrades: def.game.startingUpgrades,
        variants: def.game.variants,
        allowPersonalVariants: def.game.allowPersonalVariants,
      },
    },
  };
}
