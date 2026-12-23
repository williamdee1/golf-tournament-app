import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Text from './Text';
import { Button, Dialog, ErrorText, Field } from './ui';
import { API_ENDPOINTS } from '../config/api';
import { api } from '../services/api';
import { setTournament } from '../services/tournamentStore';
import { holeNumberOf } from '../utils/scoring';
import { colors, fonts } from '../theme';

type Props = { tournamentId: string; sessionToken: string; course: any; onClose: () => void };

// Corrects a course's pars and stroke indexes. Mount it when it's needed, so it starts from the course as it is.
export default function EditHolesDialog({ tournamentId, sessionToken, course, onClose }: Props) {
  const [holes, setHoles] = useState<any[]>(() => course.holes.map((hole: any) => ({ ...hole })));
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState('');

  const change = (index: number, key: 'par' | 'handicap', text: string) =>
    setHoles(prev => prev.map((hole, i) => (i === index ? { ...hole, [key]: parseInt(text, 10) || null } : hole)));

  // Two holes with the same stroke index would hand out handicap strokes wrongly
  const indexes = holes.map(hole => hole.handicap).filter(Boolean);
  const repeated = [...new Set(indexes.filter((si, i) => indexes.indexOf(si) !== i))].sort((a, b) => a - b);

  const save = async () => {
    setIsSaving(true);
    setError('');
    const result = await api(API_ENDPOINTS.updateCourse(tournamentId, course.id), sessionToken, 'PUT', { holes });
    setIsSaving(false);
    if (!result.ok) return setError(result.error);
    setTournament(result.data.tournament);
    onClose();
  };

  return (
    <Dialog
      visible
      onClose={onClose}
      title="Edit holes"
      subtitle={course.name}
      actions={(
        <>
          <Button variant="cancel" label="Cancel" onPress={onClose} style={{ flex: 1 }} />
          <Button label={isSaving ? 'Saving...' : 'Save'} onPress={save} disabled={isSaving} style={{ flex: 1 }} />
        </>
      )}
    >
      <View style={[styles.row, { minHeight: 36, marginTop: 8 }]}>
        <Text style={[styles.head, { flex: 1 }]}>Hole</Text>
        <Text style={[styles.head, styles.column]}>Par</Text>
        <Text style={[styles.head, styles.column]}>SI</Text>
      </View>
      {holes.map((hole, index) => {
        const number = holeNumberOf(hole, index);
        return (
          <View key={number} style={styles.row}>
            <Text style={styles.number}>{number}</Text>
            <Field style={[styles.column, styles.field]} value={hole.par ? String(hole.par) : ''} onChangeText={text => change(index, 'par', text)} keyboardType="numeric" maxLength={1} accessibilityLabel={`Par for hole ${number}`} />
            <Field style={[styles.column, styles.field]} value={hole.handicap ? String(hole.handicap) : ''} onChangeText={text => change(index, 'handicap', text)} keyboardType="numeric" maxLength={2} accessibilityLabel={`Stroke index for hole ${number}`} />
          </View>
        );
      })}
      {repeated.length > 0 && <Text style={styles.warning}>Stroke index {repeated.join(', ')} {repeated.length === 1 ? 'is' : 'are'} on more than one hole.</Text>}
      <ErrorText>{error}</ErrorText>
    </Dialog>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 52,
    borderBottomWidth: 1,
    borderBottomColor: colors.hairline,
  },
  head: {
    fontSize: 11,
    letterSpacing: 1.5,
    fontWeight: '600',
    color: colors.muted,
  },
  column: {
    width: 72,
    textAlign: 'center',
  },
  number: {
    flex: 1,
    fontFamily: fonts.display,
    fontSize: 20,
    fontWeight: '600',
    color: colors.green,
  },
  field: {
    minHeight: 42,
    paddingHorizontal: 4,
  },
  warning: {
    fontSize: 13,
    color: colors.brass,
    marginTop: 12,
  },
});
