import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Icon, Screen, useTheme } from '@/core/ui';
import { MODULES } from '@/modules/registry';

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
              key={m.id}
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
