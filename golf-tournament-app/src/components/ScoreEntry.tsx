import React, { useState } from 'react';
import { View, StyleSheet, TouchableOpacity } from 'react-native';
import Text from './Text';
import ScoreMark from './ScoreMark';
import { Button, Dialog, Field, Icon } from './ui';
import { Hole, pickupScore, scoreLook, stablefordPoints } from '../utils/scoring';
import { plural } from '../utils/courses';
import { colors, radius } from '../theme';

// How scores are entered, the same on the group scorecard and on your own card

// One-tap scores, relative to par
const QUICK_SCORES: { diff: number; label: string }[] = [
  { diff: -1, label: 'Birdie' },
  { diff: 0, label: 'Par' },
  { diff: 1, label: 'Bogey' },
  { diff: 2, label: 'Double' },
];

type Common = {
  hole: Hole;
  score: number | undefined;
  pickedUp?: boolean;
  handicap: number;
  playerName: string;
  // Picking up records the lowest score worth 0 points
  onPickUp: (score: number) => void;
};

const pickUpFor = ({ hole, handicap }: Common) => pickupScore(hole.par || 4, hole.handicap, handicap);

// − score +. The first tap on an empty hole gives par, whichever button it is; holding + picks up.
export function ScoreStepper(props: Common & { onChange: (score: number) => void }) {
  const { hole, score, pickedUp, playerName, onChange, onPickUp } = props;
  const step = (delta: number) => onChange(score === undefined ? hole.par || 4 : Math.min(20, Math.max(1, score + delta)));
  return (
    <View style={styles.stepper}>
      <TouchableOpacity style={styles.step} onPress={() => step(-1)} accessibilityRole="button" accessibilityLabel={`One less for ${playerName}`}>
        <Icon name="minus" size={19} color={colors.green} />
      </TouchableOpacity>
      <ScoreSlot hole={hole} score={score} pickedUp={pickedUp} />
      <TouchableOpacity
        style={[styles.step, styles.stepPlus]}
        onPress={() => step(1)}
        onLongPress={() => onPickUp(pickUpFor(props))}
        delayLongPress={500}
        accessibilityRole="button"
        accessibilityLabel={`One more for ${playerName}`}
        accessibilityHint="Hold to pick up"
      >
        <Icon name="plus" size={19} color={colors.onGreen} />
      </TouchableOpacity>
    </View>
  );
}

export function ScoreSlot({ hole, score, pickedUp }: { hole: Hole; score: number | undefined; pickedUp?: boolean }) {
  return (
    <View style={styles.slot}>
      {score !== undefined && hole.par
        ? <ScoreMark score={score} par={hole.par} size={44} suffix={pickedUp ? '*' : ''} />
        : <Text style={styles.slotEmpty}>{score ?? '–'}</Text>}
    </View>
  );
}

// The row of one-tap scores under an open player or hole
export function QuickScores(props: Common & { onPick: (score: number) => void; onClear: () => void }) {
  const { hole, score, pickedUp, handicap, playerName, onPick, onPickUp, onClear } = props;
  const points = stablefordPoints(score, hole.par, hole.handicap, handicap);
  const choice = (label: string, value: string, selected: boolean, onPress: () => void) => (
    <TouchableOpacity
      key={label}
      style={[styles.quick, selected && styles.quickSelected]}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${label} for ${playerName}`}
      activeOpacity={0.7}
    >
      <Text style={[styles.quickValue, selected && styles.quickTextSelected]}>{value}</Text>
      <Text style={[styles.quickLabel, selected && styles.quickTextSelected]}>{label}</Text>
    </TouchableOpacity>
  );
  return (
    <View style={styles.quickArea}>
      {!!hole.par && (
        <View style={styles.quickRow}>
          {QUICK_SCORES.map(({ diff, label }) => choice(label, String(hole.par! + diff), score === hole.par! + diff && !pickedUp, () => onPick(hole.par! + diff)))}
          {choice('Pick up', '–', !!pickedUp, () => onPickUp(pickUpFor(props)))}
        </View>
      )}
      {score !== undefined && (
        <View style={styles.quickFoot}>
          <Text style={styles.quickInfo}>
            {pickedUp ? 'Picked up' : hole.par ? scoreLook(score, hole.par).label : score}, {plural(points, 'point')}
          </Text>
          <TouchableOpacity style={styles.clear} onPress={onClear} accessibilityRole="button" accessibilityLabel={`Clear ${playerName}'s score for this hole`}>
            <Text style={styles.clearText}>Clear</Text>
          </TouchableOpacity>
        </View>
      )}
    </View>
  );
}

// Asks for a course handicap. Mount it when it's needed, so it starts from the current value.
export function HandicapDialog({ playerName, handicap, onSave, onClose }: {
  playerName: string;
  handicap: number | undefined;
  onSave: (handicap: number) => void;
  onClose: () => void;
}) {
  const [text, setText] = useState(handicap !== undefined ? String(handicap) : '');
  const value = parseInt(text, 10);
  const valid = !isNaN(value) && value >= 0 && value <= 54;
  const save = () => {
    if (!valid) return;
    onSave(value);
    onClose();
  };
  return (
    <Dialog
      visible
      onClose={onClose}
      title="Course handicap"
      subtitle={`For ${playerName} on this course, from the club's handicap table.`}
      actions={(
        <>
          <Button variant="secondary" label="Cancel" onPress={onClose} style={{ flex: 1 }} />
          <Button label="Save" onPress={save} disabled={!valid} style={{ flex: 1 }} />
        </>
      )}
    >
      <Field
        style={styles.handicapField}
        value={text}
        onChangeText={t => setText(t.replace(/\D/g, ''))}
        onSubmitEditing={save}
        keyboardType="numeric"
        placeholder="0 to 54"
        maxLength={2}
        autoFocus
        accessibilityLabel="Course handicap"
      />
    </Dialog>
  );
}

const styles = StyleSheet.create({
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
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
  stepPlus: {
    backgroundColor: colors.green,
    borderColor: colors.green,
  },
  slot: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  slotEmpty: {
    fontSize: 20,
    color: colors.placeholder,
  },
  quickArea: {
    marginTop: 10,
  },
  quickRow: {
    flexDirection: 'row',
    gap: 6,
  },
  quick: {
    flex: 1,
    minHeight: 52,
    borderRadius: radius.control,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickSelected: {
    backgroundColor: colors.green,
    borderColor: colors.green,
  },
  quickValue: {
    fontSize: 18,
    fontWeight: '700',
    lineHeight: 23,
    color: colors.ink,
  },
  quickLabel: {
    fontSize: 12,
    color: colors.muted,
  },
  quickTextSelected: {
    color: colors.onGreen,
  },
  quickFoot: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 44,
    marginBottom: -8,
  },
  quickInfo: {
    fontSize: 14,
    color: colors.muted,
  },
  clear: {
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  clearText: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.ink,
    textDecorationLine: 'underline',
  },
  handicapField: {
    marginTop: 16,
    minHeight: 56,
    fontSize: 24,
    fontWeight: '700',
    textAlign: 'center',
  },
});
