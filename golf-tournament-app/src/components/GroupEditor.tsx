import React, { useState } from 'react';
import { View, StyleSheet, TouchableOpacity } from 'react-native';
import Text from './Text';
import { Button, CheckRow, Dialog, ErrorText, Field, FieldLabel, Icon, Choices } from './ui';
import { MATCH_ALLOWANCES } from '../utils/scoring';
import { colors } from '../theme';

type Member = { id: string; name: string };
type SideGameType = 'none' | 'topX' | 'team' | 'match';
// Team or side for each player: 0 = A, 1 = B, -1 = not in the match (match play only)
type Side = 0 | 1 | -1;

export type GroupDraft = { playerIds: string[]; guestPlayers: Member[]; sideGame: any };

type Props = {
  title: string;
  subtitle?: string;
  // Slides up from the bottom instead of opening in the middle
  sheet?: boolean;
  saveLabel: string;
  players: any[]; // everyone in the tournament
  userId?: string;
  initial: GroupDraft;
  // The user can't take themselves off a card they're starting
  keepUser?: boolean;
  // Returns an error to show, or null once it's saved
  onSave: (draft: GroupDraft) => Promise<string | null>;
  onClose: () => void;
};

// Guests have app-made ids; the server only accepts this form
const newGuestId = () => 'guest_' + Math.random().toString(36).slice(2, 8);

const SIDE_GAMES: { key: SideGameType; label: string }[] = [
  { key: 'none', label: 'None' },
  { key: 'topX', label: 'Best scores' },
  { key: 'team', label: 'Teams' },
  { key: 'match', label: 'Match play' },
];

// Who's on a scorecard and its side game, for starting one or changing it later.
// Mount it when it's needed, so it starts from the scorecard as it is.
export default function GroupEditor({ title, subtitle, sheet, saveLabel, players, userId, initial, keepUser, onSave, onClose }: Props) {
  const [playerIds, setPlayerIds] = useState(initial.playerIds);
  const [guests, setGuests] = useState(initial.guestPlayers);
  const [guestName, setGuestName] = useState('');
  const [game, setGame] = useState<SideGameType>(initial.sideGame?.type || 'none');
  const [topX, setTopX] = useState<number>(initial.sideGame?.x || 1);
  const [allowance, setAllowance] = useState<number>(initial.sideGame?.allowance || 100);
  const [sides, setSides] = useState<{ [id: string]: Side }>(() => {
    const assigned = initial.sideGame?.teamAssignments || {};
    // In a match, a player without a side is sitting it out
    return initial.sideGame?.type === 'match'
      ? Object.fromEntries([...initial.playerIds, ...initial.guestPlayers.map(g => g.id)].map(id => [id, assigned[id] ?? -1]))
      : { ...assigned };
  });
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState('');

  const members: Member[] = [
    ...playerIds.map(id => ({ id, name: players.find(p => p.id === id)?.username || 'Player' })),
    ...guests,
  ];
  // Until someone picks, players are split between the two sides in turn
  const sideOf = (id: string, index: number): Side => sides[id] ?? ((index % 2) as Side);

  const addGuest = () => {
    const name = guestName.trim().slice(0, 40);
    if (!name) return;
    setGuests(prev => [...prev, { id: newGuestId(), name }]);
    setGuestName('');
  };

  const save = async () => {
    if (members.length === 0) {
      setError('A scorecard needs at least one player.');
      return;
    }
    const assigned = members.map((member, index) => [member.id, sideOf(member.id, index)] as const);
    if (game === 'match' && (!assigned.some(([, side]) => side === 0) || !assigned.some(([, side]) => side === 1))) {
      setError('Match play needs at least one player on each side.');
      return;
    }
    const sideGame = game === 'topX' ? { type: game, x: topX }
      : game === 'team' ? { type: game, teamAssignments: Object.fromEntries(assigned.map(([id, side]) => [id, side === 1 ? 1 : 0])) }
      : game === 'match' ? { type: game, allowance, teamAssignments: Object.fromEntries(assigned.filter(([, side]) => side !== -1)) }
      : null;
    setIsSaving(true);
    setError('');
    const problem = await onSave({ playerIds, guestPlayers: guests, sideGame });
    if (problem) {
      setError(problem);
      setIsSaving(false);
    }
  };

  return (
    <Dialog
      visible
      sheet={sheet}
      onClose={onClose}
      title={title}
      subtitle={subtitle}
      actions={(
        <>
          <Button variant="cancel" label="Cancel" onPress={onClose} style={{ flex: 1 }} />
          <Button label={isSaving ? 'Saving...' : saveLabel} onPress={save} disabled={isSaving} style={{ flex: 1 }} />
        </>
      )}
    >
      <FieldLabel>Players</FieldLabel>
      {players.map(player => {
        const checked = playerIds.includes(player.id);
        return (
          <CheckRow
            key={player.id}
            label={`${player.username}${player.id === userId ? ' (you)' : ''}`}
            checked={checked}
            disabled={keepUser && player.id === userId}
            onPress={() => setPlayerIds(prev => (checked ? prev.filter(id => id !== player.id) : [...prev, player.id]))}
          />
        );
      })}

      <FieldLabel>Guests</FieldLabel>
      {guests.map(guest => (
        <View key={guest.id} style={styles.guestRow}>
          <Text style={styles.name}>{guest.name}</Text>
          <TouchableOpacity
            style={styles.guestRemove}
            onPress={() => setGuests(prev => prev.filter(g => g.id !== guest.id))}
            accessibilityRole="button"
            accessibilityLabel={`Remove ${guest.name}`}
          >
            <Icon name="x" size={18} color={colors.muted} />
          </TouchableOpacity>
        </View>
      ))}
      <View style={styles.guestAdd}>
        <Field style={{ flex: 1, minWidth: 0 }} placeholder="Guest name" value={guestName} onChangeText={setGuestName} onSubmitEditing={addGuest} maxLength={40} />
        <Button label="Add" onPress={addGuest} disabled={!guestName.trim()} />
      </View>

      <FieldLabel>Side game</FieldLabel>
      <View style={styles.gameGrid}>
        <Choices options={SIDE_GAMES.slice(0, 2)} value={game} onChange={setGame} />
        <Choices options={SIDE_GAMES.slice(2)} value={game} onChange={setGame} />
      </View>

      {game === 'topX' && (
        <>
          <Text style={styles.note}>Adds up the group's best Stableford scores on each hole. How many count?</Text>
          <Choices options={[1, 2, 3].map(x => ({ key: x, label: `Best ${x}` }))} value={topX} onChange={setTopX} />
        </>
      )}
      {game === 'team' && <Text style={styles.note}>Each team's Stableford points are added up on every hole.</Text>}
      {game === 'match' && (
        <>
          <Text style={styles.note}>
            One a side for singles, two for better ball. The lower net score wins the hole. Handicap allowance (90% is usual for better ball):
          </Text>
          <Choices options={MATCH_ALLOWANCES.map(pct => ({ key: pct, label: `${pct}%` }))} value={allowance} onChange={setAllowance} />
        </>
      )}
      {(game === 'team' || game === 'match') && (
        <View style={{ marginTop: 8 }}>
          {members.map((member, index) => (
            <View key={member.id} style={styles.sideRow}>
              <Text style={styles.name} numberOfLines={2}>{member.name}</Text>
              <Choices<Side>
                style={{ width: game === 'match' ? 176 : 116 }}
                options={[{ key: 0, label: 'A' }, { key: 1, label: 'B' }, ...(game === 'match' ? [{ key: -1 as Side, label: 'Out' }] : [])]}
                value={game === 'team' && sideOf(member.id, index) === -1 ? 0 : sideOf(member.id, index)}
                onChange={side => setSides(prev => ({
                  // Fix everyone else where they are now, so changing one player doesn't move the others
                  ...Object.fromEntries(members.map((m, i) => [m.id, sideOf(m.id, i)])),
                  ...prev,
                  [member.id]: side,
                }))}
              />
            </View>
          ))}
        </View>
      )}
      <ErrorText>{error}</ErrorText>
    </Dialog>
  );
}

const styles = StyleSheet.create({
  name: {
    flex: 1,
    fontSize: 15,
    color: colors.ink,
  },
  guestRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 46,
    borderBottomWidth: 1,
    borderBottomColor: colors.hairline,
  },
  guestRemove: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  guestAdd: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 8,
  },
  gameGrid: {
    gap: 8,
  },
  note: {
    fontSize: 13,
    lineHeight: 18,
    color: colors.muted,
    marginTop: 12,
    marginBottom: 8,
  },
  sideRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 54,
  },
});
