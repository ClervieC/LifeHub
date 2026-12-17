import { router, type Href } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Icon, Screen, useTheme, type IconName } from '@/core/ui';
import { MODULE_ACCENTS, type AccentName } from '@/core/ui/theme';

interface ModuleTile {
  name: string;
  description: string;
  icon: IconName;
  accent: AccentName;
  href?: Href;
}

const MODULES: ModuleTile[] = [
  {
    name: 'Amis',
    description: 'Fiches, anniversaires, contacts',
    icon: 'group',
    accent: MODULE_ACCENTS.friends,
    href: '/friends',
  },
  {
    name: 'Famille',
    description: 'Bientôt',
    icon: 'family_restroom',
    accent: MODULE_ACCENTS.family,
  },
  { name: 'Animaux', description: 'Bientôt', icon: 'pets', accent: MODULE_ACCENTS.pets },
  { name: 'Logement', description: 'Bientôt', icon: 'home', accent: MODULE_ACCENTS.home },
];

export default function ModulesScreen() {
  const theme = useTheme();
  return (
    <Screen title="Modules">
      <View style={[styles.grid, { gap: theme.spacing.md }]}>
        {MODULES.map((m) => {
          const tint = theme.accents[m.accent];
          const href = m.href;
          return (
            <Pressable
              key={m.name}
              onPress={href ? () => router.push(href) : undefined}
              disabled={!href}
              accessibilityRole="button"
              style={({ pressed }) => [
                styles.tile,
                {
                  backgroundColor: tint.soft,
                  borderRadius: theme.radius.lg,
                  padding: theme.spacing.lg,
                  gap: theme.spacing.sm,
                  opacity: href ? (pressed ? 0.8 : 1) : 0.55,
                },
              ]}
            >
              <View style={[styles.icon, { backgroundColor: theme.colors.surface }]}>
                <Icon name={m.icon} size={24} color={tint.strong} />
              </View>
              <Text style={[theme.typography.heading, { color: tint.strong }]}>{m.name}</Text>
              <Text style={[theme.typography.caption, { color: theme.colors.textMuted }]}>
                {m.description}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  tile: { flexGrow: 1, flexBasis: 150, minHeight: 140 },
  icon: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
});
