import { statModifier } from '../stats/statModifier';
import type { LevelUpgradeStatSummary, UpgradeCard } from './progressionTypes';
import type { ProgressionTelemetry } from './progressionTelemetry';
import type { StatModifier } from '../stats/statModifier';

/** Any authoritative stat-modifier sink (MatchRules or TankRulesRuntime). */
export interface StatModifierSink {
  addModifier(modifier: StatModifier): void;
}

/**
 * Level-up cards become individual stat modifiers. Percent upgrades use
 * multiply with stack=true (duplicate cards multiply); flat upgrades use
 * add with stack=true.
 */
export function applyUpgradeCard(
  rules: StatModifierSink,
  offerId: string,
  card: UpgradeCard,
  telemetry: ProgressionTelemetry,
  summary?: LevelUpgradeStatSummary[],
  owner?: { tankId?: number; playerId?: string; station?: 'driver' | 'gunner' | 'solo' },
): void {
  const modifierId = owner?.tankId !== undefined
    ? `tankUpgrade:${owner.tankId}:${offerId}:${card.cardId}`
    : owner?.playerId
      ? `playerUpgrade:${owner.playerId}:${offerId}:${card.cardId}`
      : `upgrade.${offerId}.${card.cardId}`;
  const source = owner?.tankId !== undefined
    ? `tankUpgrade:${owner.tankId}:${card.categoryId}`
    : owner?.playerId
      ? `playerUpgrade:${owner.playerId}:${card.categoryId}`
      : `progression:level:${card.categoryId}`;
  for (const effect of card.rolledEffects) {
    rules.addModifier(
      statModifier(modifierId, effect.statId, effect.operation, effect.value, {
        source,
        priority: 40,
        stacking: 'stack',
        tags: ['levelUpgrade', card.categoryId],
      }),
    );
    if (summary) recordLevelUpgradeEffect(summary, effect);
  }
  telemetry.upgradePickRates[card.categoryId] = (telemetry.upgradePickRates[card.categoryId] ?? 0) + 1;
  telemetry.rarityDistribution[card.rarity] = (telemetry.rarityDistribution[card.rarity] ?? 0) + 1;
}

/** Update replicated summary only after the corresponding modifier succeeds. */
export function recordLevelUpgradeEffect(
  summary: LevelUpgradeStatSummary[],
  effect: UpgradeCard['rolledEffects'][number],
): LevelUpgradeStatSummary {
  let row = summary.find((entry) => entry.statId === effect.statId);
  if (!row) {
    row = { statId: effect.statId, additiveTotal: 0, multiplierProduct: 1, effectCount: 0 };
    summary.push(row);
  }
  if (effect.operation === 'add') row.additiveTotal += effect.value;
  else row.multiplierProduct *= effect.value;
  row.effectCount++;
  return row;
}
