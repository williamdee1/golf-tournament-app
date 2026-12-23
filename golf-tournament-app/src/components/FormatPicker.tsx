import React from 'react';
import { View, TouchableOpacity, StyleSheet } from 'react-native';
import Text from './Text';
import { Icon } from './ui';
import { colors, fonts, radius } from '../theme';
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
      <Text style={styles.label}>HOW EACH ROUND IS SCORED</Text>
      {SCORING_METHODS.map(method => {
        const selected = value.scoring === method.key;
        return (
          <TouchableOpacity
            key={method.key}
            style={[styles.option, selected && styles.optionSelected]}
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

      <Text style={[styles.label, { marginTop: 18 }]}>WHICH ROUNDS COUNT</Text>
      <View style={styles.countRow}>
        <TouchableOpacity
          style={[styles.countChoice, bestOf === null && styles.countChoiceSelected]}
          onPress={() => onChange({ ...value, bestOf: null })}
          accessibilityRole="radio"
          accessibilityState={{ selected: bestOf === null }}
        >
          <Text style={[styles.countText, bestOf === null && styles.countTextSelected]}>Every round</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.countChoice, bestOf !== null && styles.countChoiceSelected]}
          onPress={() => bestOf === null && onChange({ ...value, bestOf: 3 })}
          accessibilityRole="radio"
          accessibilityState={{ selected: bestOf !== null }}
        >
          <Text style={[styles.countText, bestOf !== null && styles.countTextSelected]}>Best rounds only</Text>
        </TouchableOpacity>
      </View>
      {bestOf !== null && (
        <View style={styles.stepperRow}>
          <Text style={styles.stepperLabel}>Each player's best</Text>
          <TouchableOpacity style={[styles.stepBtn, bestOf <= 1 && styles.disabled]} onPress={() => setBestOf(bestOf - 1)} disabled={bestOf <= 1} accessibilityLabel="Fewer rounds">
            <Icon name="minus" size={16} color={colors.green} />
          </TouchableOpacity>
          <Text style={styles.stepValue}>{bestOf}</Text>
          <TouchableOpacity style={[styles.stepBtn, bestOf >= MAX_BEST_OF && styles.disabled]} onPress={() => setBestOf(bestOf + 1)} disabled={bestOf >= MAX_BEST_OF} accessibilityLabel="More rounds">
            <Icon name="plus" size={16} color={colors.green} />
          </TouchableOpacity>
          <Text style={styles.stepperLabel}>round{bestOf === 1 ? '' : 's'}</Text>
        </View>
      )}
      <Text style={styles.summary}>{explainFormat(value)}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  label: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.muted,
    letterSpacing: 2.5,
    marginBottom: 8,
  },
  option: {
    flexDirection: 'row',
    gap: 12,
    padding: 14,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    marginBottom: 8,
  },
  optionSelected: {
    borderColor: colors.green,
    borderWidth: 2,
    padding: 13,
  },
  radio: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: colors.borderStrong,
    marginTop: 3,
  },
  radioSelected: {
    borderWidth: 6,
    borderColor: colors.green,
  },
  optionName: {
    fontFamily: fonts.display,
    fontSize: 21,
    fontWeight: '600',
    color: colors.ink,
  },
  optionText: {
    fontSize: 13,
    color: colors.muted,
    lineHeight: 18,
    marginTop: 2,
  },
  countRow: {
    flexDirection: 'row',
    gap: 8,
  },
  countChoice: {
    flex: 1,
    minHeight: 46,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
  },
  countChoiceSelected: {
    backgroundColor: colors.green,
    borderColor: colors.green,
  },
  countText: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.muted,
  },
  countTextSelected: {
    color: colors.cream,
  },
  stepperRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 12,
  },
  stepperLabel: {
    fontSize: 15,
    color: colors.ink,
  },
  stepBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepValue: {
    fontFamily: fonts.display,
    fontSize: 26,
    fontWeight: '600',
    color: colors.ink,
    minWidth: 20,
    textAlign: 'center',
  },
  disabled: {
    opacity: 0.35,
  },
  summary: {
    fontSize: 13,
    color: colors.muted,
    lineHeight: 18,
    marginTop: 14,
  },
});
