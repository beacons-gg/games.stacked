import type { GameData } from '../types';
import { HANDS } from './hands';
import { RULES } from './rules';
import { UPGRADES } from './upgrades';
import { VARIANTS } from './variants';

export const DEFAULT_GAME_DATA: GameData = { rules: RULES, hands: HANDS, upgrades: UPGRADES, variants: VARIANTS };
