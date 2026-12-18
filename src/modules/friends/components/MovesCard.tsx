import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Button, Card, Chip, TextField, useTheme } from '../../../core/ui';
import { confirmAction } from '../actions';
import { countryName } from '../cities';
import { formatMoveDate, moveDateInput, parseMoveDate } from '../distance';
import type { CityRef } from '../model';
import type { MoveEntry } from '../queries';
import { CityField } from './CityField';

interface MovesCardProps {
  moves: readonly MoveEntry[];
  onAdd: (city: CityRef, movedOn: string | null) => Promise<void>;
  onDate: (move: MoveEntry, movedOn: string | null) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}

/**
 * Frise des déménagements. La ville actuelle se change dans le formulaire (le changement
 * est noté ici automatiquement) ; ici on date les étapes et on ajoute les villes passées.
 */
export function MovesCard({ moves, onAdd, onDate, onDelete }: MovesCardProps) {
  const theme = useTheme();
  const [editing, setEditing] = useState<string | null>(null);
  const [dateText, setDateText] = useState('');
  const [adding, setAdding] = useState(false);
  const [newCity, setNewCity] = useState<CityRef | null>(null);
  const [error, setError] = useState<string | null>(null);

  const parse = (): string | null | undefined => {
    const value = parseMoveDate(dateText);
    if (value === 'invalid') {
      setError('Date illisible : AAAA ou MM/AAAA.');
      return undefined;
    }
    setError(null);
    return value;
  };

  const reset = () => {
    setEditing(null);
    setAdding(false);
    setNewCity(null);
    setDateText('');
    setError(null);
  };

  const dateField = (
    <TextField
      label="Arrivée"
      value={dateText}
      onChangeText={setDateText}
      placeholder="2019 ou 09/2019"
      error={error ?? undefined}
      autoCorrect={false}
    />
  );

  return (
    <Card title="Déménagements" accent="coral">
      <View style={{ gap: theme.spacing.md }}>
        {moves.length === 0 ? (
          <Text style={[theme.typography.body, { color: theme.colors.textMuted }]}>
            Pas encore de ville.
          </Text>
        ) : null}
        <View>
          {moves.map((m, i) => {
            const isLast = i === moves.length - 1;
            const key = m.id ?? `current-${m.placeId}`;
            return (
              <View key={key} style={[styles.step, { gap: theme.spacing.md }]}>
                <View style={styles.rail}>
                  <View
                    style={[
                      styles.dot,
                      {
                        backgroundColor: m.current
                          ? theme.accents.coral.strong
                          : theme.colors.surface,
                        borderColor: theme.accents.coral.strong,
                      },
                    ]}
                  />
                  {!isLast ? (
                    <View style={[styles.line, { backgroundColor: theme.accents.coral.soft }]} />
                  ) : null}
                </View>
                <View
                  style={[styles.flex, { paddingBottom: isLast ? 0 : theme.spacing.md, gap: 4 }]}
                >
                  <Pressable
                    onPress={() => {
                      reset();
                      setEditing(key);
                      setDateText(moveDateInput(m.movedOn));
                    }}
                    accessibilityRole="button"
                    accessibilityLabel={`Modifier la date d’arrivée à ${m.city}`}
                  >
                    <View style={[styles.head, { gap: theme.spacing.sm }]}>
                      <Text
                        style={[
                          theme.typography.body,
                          { color: theme.colors.text, fontWeight: '600' },
                        ]}
                      >
                        {m.city}
                        {m.country ? (
                          <Text style={{ color: theme.colors.textMuted, fontWeight: '400' }}>
                            , {countryName(m.country)}
                          </Text>
                        ) : null}
                      </Text>
                      {m.current ? <Chip label="actuelle" accent="coral" /> : null}
                    </View>
                    <Text style={[theme.typography.caption, { color: theme.colors.textMuted }]}>
                      {m.movedOn ? `Arrivée : ${formatMoveDate(m.movedOn)}` : 'Date inconnue'}
                    </Text>
                  </Pressable>
                  {editing === key ? (
                    <View style={{ gap: theme.spacing.sm, marginTop: theme.spacing.xs }}>
                      {dateField}
                      <View style={[styles.head, { gap: theme.spacing.sm }]}>
                        <Button
                          label="Enregistrer"
                          size="sm"
                          onPress={() => {
                            const value = parse();
                            if (value !== undefined) void onDate(m, value).then(reset);
                          }}
                        />
                        {m.id && !m.current ? (
                          <Button
                            label="Retirer"
                            size="sm"
                            variant="danger"
                            onPress={() => {
                              if (confirmAction(`Retirer ${m.city} de la frise ?`))
                                void onDelete(m.id!).then(reset);
                            }}
                          />
                        ) : null}
                        <Button label="Annuler" size="sm" variant="ghost" onPress={reset} />
                      </View>
                    </View>
                  ) : null}
                </View>
              </View>
            );
          })}
        </View>

        {adding ? (
          <View style={{ gap: theme.spacing.sm }}>
            <CityField label="Ville passée" value={newCity} onChange={setNewCity} />
            {dateField}
            <View style={[styles.head, { gap: theme.spacing.sm }]}>
              <Button
                label="Ajouter"
                size="sm"
                disabled={!newCity}
                onPress={() => {
                  const value = parse();
                  if (newCity && value !== undefined) void onAdd(newCity, value).then(reset);
                }}
              />
              <Button label="Annuler" size="sm" variant="ghost" onPress={reset} />
            </View>
          </View>
        ) : (
          <Button
            label="Ajouter une ville passée"
            size="sm"
            variant="ghost"
            onPress={() => {
              reset();
              setAdding(true);
            }}
          />
        )}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  step: { flexDirection: 'row' },
  rail: { width: 14, alignItems: 'center' },
  dot: { width: 14, height: 14, borderRadius: 7, borderWidth: 2, marginTop: 4 },
  line: { width: 2, flex: 1, marginTop: 2 },
  head: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap' },
});
