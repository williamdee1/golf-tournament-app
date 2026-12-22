import React from 'react';
import { View, TouchableOpacity, StyleSheet } from 'react-native';
import Text from './Text';
import { FieldLabel, Icon, Segment } from './ui';
import { colors, radius } from '../theme';
import { SCORING_METHODS, TournamentFormat, explainFormat } from '../utils/scoring';

type Props = {
  value: TournamentFormat;
  onChange: (format: TournamentFormat) => void;
};

const MAX_BEST_OF = 10;

// Choosing how a tournament is ranked: the scoring method, then which rounds count
export default function FormatPicker({ value, onChange }: Props) {
  const bestOf = value.bestOf;
  const setBestOf = (n: number) => onChange({ ...value, bestOf: Math.min(MAX_BEST_OF, Math.max(1, n)) });

  return (
    <View>
      <FieldLabel>How each round is scored</FieldLabel>
      <View style={styles.options}>
        {SCORING_METHODS.map((method, index) => {
          const selected = value.scoring === method.key;
          return (
            <TouchableOpacity
              key={method.key}
              style={[styles.option, index > 0 && styles.optionDivider, selected && styles.optionSelected]}
              onPress={() => onChange({ ...value, scoring: method.key })}
              activeOpacity={0.75}
              accessibilityRole="radio"
              accessibilityState={{ selected }}
            >
              <View style={[styles.radio, selected && styles.radioSelected]} />
              <View style={{ flex: 1 }}>
                <Text style={styles.optionName}>{method.name}</Text>
                <Text style={styles.optionText}>{method.description}</Text>
              </View>
            </TouchableOpacity>
          );
        })}
      </View>

      <FieldLabel>Which rounds count</FieldLabel>
      <Segment
        options={[{ key: 'best', label: 'Best rounds only' }, { key: 'every', label: 'Every round' }]}
        value={bestOf === null ? 'every' : 'best'}
        onChange={choice => onChange({ ...value, bestOf: choice === 'every' ? null : bestOf ?? 3 })}
      />
      {bestOf !== null && (
        <View style={styles.stepperRow}>
          <Text style={[styles.stepperLabel, { flex: 1 }]}>Rounds that count for each player</Text>
          <TouchableOpacity style={[styles.step, bestOf <= 1 && styles.disabled]} onPress={() => setBestOf(bestOf - 1)} disabled={bestOf <= 1} accessibilityRole="button" accessibilityLabel="Fewer rounds">
            <Icon name="minus" size={18} color={colors.green} />
          </TouchableOpacity>
          <Text style={styles.stepValue}>{bestOf}</Text>
          <TouchableOpacity style={[styles.step, bestOf >= MAX_BEST_OF && styles.disabled]} onPress={() => setBestOf(bestOf + 1)} disabled={bestOf >= MAX_BEST_OF} accessibilityRole="button" accessibilityLabel="More rounds">
            <Icon name="plus" size={18} color={colors.green} />
          </TouchableOpacity>
        </View>
      )}
      <Text style={styles.summary}>{explainFormat(value)}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  options: {
    borderRadius: radius.control,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.surface,
    overflow: 'hidden',
  },
  option: {
    flexDirection: 'row',
    gap: 12,
    padding: 14,
  },
  optionDivider: {
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  optionSelected: {
    backgroundColor: colors.greenSoft,
  },
  radio: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: colors.borderStrong,
    backgroundColor: colors.surface,
    marginTop: 1,
  },
  radioSelected: {
    borderWidth: 6,
    borderColor: colors.green,
  },
  optionName: {
    fontSize: 16,
    lineHeight: 21,
    fontWeight: '600',
    color: colors.ink,
  },
  optionText: {
    fontSize: 14,
    lineHeight: 20,
    color: colors.muted,
    marginTop: 2,
  },
  stepperRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 12,
  },
  stepperLabel: {
    fontSize: 15,
    color: colors.ink,
  },
  step: {
    width: 44,
    height: 44,
    borderRadius: radius.control,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepValue: {
    fontSize: 20,
    fontWeight: '700',
    color: colors.ink,
    minWidth: 28,
    textAlign: 'center',
  },
  disabled: {
    opacity: 0.35,
  },
  summary: {
    fontSize: 13,
    lineHeight: 19,
    color: colors.muted,
    marginTop: 12,
  },
});
