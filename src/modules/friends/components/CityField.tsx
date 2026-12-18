import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Icon, TextField, useTheme } from '../../../core/ui';
import {
  countryName,
  loadCities,
  searchCities,
  toCityRef,
  type City,
  type CityIndex,
} from '../cities';
import type { CityRef } from '../model';

interface CityFieldProps {
  value: CityRef | null;
  onChange: (city: CityRef | null) => void;
  label?: string;
}

export function cityLabel(city: { name: string; country: string; region?: string | null }): string {
  return [city.name, city.region, city.country ? countryName(city.country) : null]
    .filter(Boolean)
    .join(', ');
}

/** Ville actuelle : autocomplétion locale qui remplit lat/lng/fuseau. */
export function CityField({ value, onChange, label = 'Ville actuelle' }: CityFieldProps) {
  const theme = useTheme();
  const [query, setQuery] = useState('');
  const [index, setIndex] = useState<CityIndex | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Liste chargée dès que le formulaire s'ouvre (en cache ensuite).
  useEffect(() => {
    let active = true;
    loadCities().then(
      (loaded) => active && setIndex(loaded),
      (e: unknown) => active && setError(e instanceof Error ? e.message : String(e)),
    );
    return () => {
      active = false;
    };
  }, []);

  const results = index ? searchCities(index, query, 6) : [];

  if (value) {
    return (
      <View style={{ gap: theme.spacing.xs }}>
        <Text style={[theme.typography.caption, { color: theme.colors.textMuted }]}>{label}</Text>
        <View
          style={[
            styles.selected,
            {
              backgroundColor: theme.colors.surface,
              borderColor: theme.colors.border,
              borderRadius: theme.radius.sm,
              paddingHorizontal: theme.spacing.md,
              gap: theme.spacing.sm,
            },
          ]}
        >
          <Icon name="location_on" size={18} color={theme.colors.primary} />
          <View style={styles.flex}>
            <Text style={[theme.typography.body, { color: theme.colors.text }]} numberOfLines={1}>
              {cityLabel(value)}
            </Text>
            {value.timezone ? (
              <Text style={[theme.typography.caption, { color: theme.colors.textMuted }]}>
                {value.timezone}
              </Text>
            ) : null}
          </View>
          <Pressable
            onPress={() => onChange(null)}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Changer de ville"
          >
            <Icon name="close" size={18} color={theme.colors.textMuted} />
          </Pressable>
        </View>
      </View>
    );
  }

  const pick = (city: City) => {
    onChange(toCityRef(city));
    setQuery('');
  };

  return (
    <View style={{ gap: theme.spacing.xs }}>
      <TextField
        label={label}
        value={query}
        onChangeText={setQuery}
        placeholder={index ? 'Lyon, Bucarest, Montréal…' : 'Chargement des villes…'}
        autoCorrect={false}
        error={error ?? undefined}
        hint={
          query.length >= 2 && index && results.length === 0
            ? 'Aucune ville trouvée (villes de plus de 15 000 habitants).'
            : undefined
        }
      />
      {results.length > 0 ? (
        <View
          style={[
            styles.results,
            {
              backgroundColor: theme.colors.surface,
              borderColor: theme.colors.border,
              borderRadius: theme.radius.sm,
            },
          ]}
        >
          {results.map((city, i) => (
            <Pressable
              key={`${city.name}-${city.latitude}-${city.longitude}`}
              onPress={() => pick(city)}
              style={({ pressed }) => [
                styles.result,
                {
                  paddingHorizontal: theme.spacing.md,
                  backgroundColor: pressed ? theme.colors.surfaceAlt : 'transparent',
                  borderBottomColor: theme.colors.border,
                  borderBottomWidth: i === results.length - 1 ? 0 : StyleSheet.hairlineWidth,
                },
              ]}
            >
              <Text style={[theme.typography.body, { color: theme.colors.text }]} numberOfLines={1}>
                {city.name}
              </Text>
              <Text
                style={[theme.typography.caption, { color: theme.colors.textMuted }]}
                numberOfLines={1}
              >
                {[city.region, countryName(city.country)].filter(Boolean).join(', ')}
              </Text>
            </Pressable>
          ))}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  selected: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 48,
    borderWidth: StyleSheet.hairlineWidth,
  },
  results: { borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  result: { paddingVertical: 8, minHeight: 44, justifyContent: 'center' },
});
