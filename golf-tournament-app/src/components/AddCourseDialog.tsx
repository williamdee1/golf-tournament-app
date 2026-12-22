import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Text from './Text';
import { Button, Dialog, ErrorText, Field, FieldLabel, LinkButton, Segment } from './ui';
import { API_ENDPOINTS } from '../config/api';
import { api } from '../services/api';
import { setTournament } from '../services/tournamentStore';
import { colors } from '../theme';

type Props = {
  tournamentId: string;
  sessionToken: string;
  // Courses from the competition's other seasons that aren't in this one yet
  pastCourses: any[];
  // needsHoles: entered by hand, so its pars and stroke indexes still have to be filled in
  onAdded: (course: any, needsHoles: boolean) => void;
  onClose: () => void;
};

export default function AddCourseDialog({ tournamentId, sessionToken, pastCourses, onAdded, onClose }: Props) {
  const [mode, setMode] = useState<'url' | 'manual'>('url');
  const [url, setUrl] = useState('');
  const [name, setName] = useState('');
  const [holeCount, setHoleCount] = useState<number>(18);
  // What's being added: 'new', or the id of a past course
  const [adding, setAdding] = useState<string | null>(null);
  const [error, setError] = useState('');

  const saveCourse = async (course: any, needsHoles: boolean) => {
    const result = await api(API_ENDPOINTS.addCourse(tournamentId), sessionToken, 'POST', { course });
    if (!result.ok) return setError(result.error);
    setTournament(result.data.tournament);
    onAdded(result.data.tournament.courses[result.data.tournament.courses.length - 1], needsHoles);
  };

  const addFromLink = async () => {
    const link = url.trim();
    if (!link || adding) return;
    setAdding('new');
    setError('');
    const read = await api(API_ENDPOINTS.golfScrape, sessionToken, 'POST', { url: link });
    if (read.ok) {
      const { name: courseName, location, holes, tees } = read.data.course;
      await saveCourse({ name: courseName, location, holes, tees, url: link }, false);
    } else {
      const reason = read.data.message || read.error;
      setError(read.status === 0 ? read.error
        : reason.startsWith('BOT_PROTECTION:') ? "That site blocks automatic reading. Try the course's page on another site, or enter the scorecard yourself."
        : `Couldn't read a scorecard from that page. ${reason}`);
    }
    setAdding(null);
  };

  // For courses no site has a readable scorecard for: starts with par 4s, then the holes are filled in
  const addByHand = async () => {
    if (!name.trim() || adding) return;
    setAdding('new');
    setError('');
    const holes = Array.from({ length: holeCount }, (_, i) => ({ number: i + 1, par: 4, handicap: null }));
    await saveCourse({ name: name.trim(), location: '', holes, tees: [], url: '' }, true);
    setAdding(null);
  };

  const addPast = async (past: any) => {
    setAdding(past.courseId);
    setError('');
    const result = await api(API_ENDPOINTS.copyCourse(tournamentId), sessionToken, 'POST', { tournamentId: past.tournamentId, courseId: past.courseId });
    if (result.ok) {
      setTournament(result.data.tournament);
      onAdded(result.data.tournament.courses[result.data.tournament.courses.length - 1], false);
    } else {
      setError(result.error);
    }
    setAdding(null);
  };

  const ready = mode === 'url' ? !!url.trim() : !!name.trim();

  return (
    <Dialog
      visible
      onClose={onClose}
      title="Add a course"
      actions={(
        <>
          <Button variant="secondary" label="Cancel" onPress={onClose} style={{ flex: 1 }} />
          <Button
            label={mode === 'url' ? (adding === 'new' ? 'Reading...' : 'Add course') : (adding === 'new' ? 'Adding...' : 'Enter holes')}
            onPress={mode === 'url' ? addFromLink : addByHand}
            disabled={!ready || !!adding}
            style={{ flex: 1 }}
          />
        </>
      )}
    >
      {pastCourses.length > 0 && (
        <>
          <FieldLabel>From previous seasons</FieldLabel>
          {pastCourses.map(past => (
            <View key={`${past.tournamentId}-${past.courseId}`} style={styles.past}>
              <View style={{ flex: 1 }}>
                <Text style={styles.pastName}>{past.name}</Text>
                <Text style={styles.pastMeta}>{past.tournamentName}, par {past.totalPar ?? '–'}</Text>
              </View>
              <LinkButton label={adding === past.courseId ? 'Adding...' : 'Add'} onPress={() => addPast(past)} disabled={!!adding} />
            </View>
          ))}
          <View style={{ height: 14 }} />
        </>
      )}

      <Segment
        style={{ marginTop: 14 }}
        options={[{ key: 'url', label: 'From a web page' }, { key: 'manual', label: 'By hand' }]}
        value={mode}
        onChange={next => { setMode(next); setError(''); }}
      />
      {mode === 'url' ? (
        <>
          <FieldLabel>Link to the scorecard page</FieldLabel>
          <Field placeholder="https://" value={url} onChangeText={setUrl} onSubmitEditing={addFromLink} autoCapitalize="none" autoCorrect={false} keyboardType="url" />
          <Text style={styles.hint}>18Birdies, Golfify and most clubs' own scorecard pages work.</Text>
        </>
      ) : (
        <>
          <FieldLabel>Course name</FieldLabel>
          <Field value={name} onChangeText={setName} onSubmitEditing={addByHand} maxLength={120} />
          <FieldLabel>Holes</FieldLabel>
          <Segment options={[{ key: 18, label: '18 holes' }, { key: 9, label: '9 holes' }]} value={holeCount} onChange={setHoleCount} />
          <Text style={styles.hint}>Next you'll enter the par and stroke index of each hole.</Text>
        </>
      )}
      <ErrorText>{error}</ErrorText>
    </Dialog>
  );
}

const styles = StyleSheet.create({
  past: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 54,
    borderBottomWidth: 1,
    borderBottomColor: colors.hairline,
  },
  pastName: {
    fontSize: 15,
    fontWeight: '600',
    color: colors.ink,
  },
  pastMeta: {
    fontSize: 13,
    color: colors.muted,
    marginTop: 1,
  },
  hint: {
    fontSize: 13,
    lineHeight: 19,
    color: colors.muted,
    marginTop: 8,
  },
});
