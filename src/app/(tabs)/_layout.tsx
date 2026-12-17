import { Pressable, StyleSheet, Text, View } from 'react-native';
import { TabList, TabSlot, TabTrigger, Tabs, type TabTriggerSlotProps } from 'expo-router/ui';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { TABS, type TabDefinition } from '@/core/navigation/tabs';
import { Icon, Logo, useLayout, useTheme } from '@/core/ui';

/**
 * Navigation : barre latérale sur grand écran, barre d'onglets en bas sur mobile.
 * TabList et TabTrigger doivent rester des enfants directs pour que Tabs les détecte.
 */
export default function TabsLayout() {
  const theme = useTheme();
  const { isWide } = useLayout();
  const insets = useSafeAreaInsets();

  const tabList = (
    <TabList
      style={
        isWide
          ? [
              styles.sidebar,
              {
                backgroundColor: theme.colors.surface,
                borderRightColor: theme.colors.border,
                padding: theme.spacing.md,
                paddingTop: insets.top + theme.spacing.md,
                gap: theme.spacing.xs,
              },
            ]
          : [
              styles.bottomBar,
              {
                backgroundColor: theme.colors.surface,
                borderTopColor: theme.colors.border,
                // Barre d'accueil de l'iPhone en mode « écran d'accueil ».
                paddingBottom: Math.max(insets.bottom, 6),
              },
            ]
      }
    >
      {isWide ? (
        <View
          style={[
            styles.brand,
            { gap: theme.spacing.sm, padding: theme.spacing.sm, marginBottom: theme.spacing.sm },
          ]}
        >
          <Logo size={32} />
          <Text style={[theme.typography.heading, { color: theme.colors.text, fontSize: 21 }]}>
            Life Hub
          </Text>
        </View>
      ) : null}
      {TABS.map((tab) => (
        <TabTrigger key={tab.name} name={tab.name} href={tab.href} asChild>
          <TabButton tab={tab} wide={isWide} />
        </TabTrigger>
      ))}
    </TabList>
  );

  return (
    <Tabs
      style={[
        styles.flex,
        { flexDirection: isWide ? 'row' : 'column', backgroundColor: theme.colors.background },
      ]}
    >
      {isWide ? tabList : null}
      <TabSlot style={styles.flex} />
      {isWide ? null : tabList}
    </Tabs>
  );
}

interface TabButtonProps extends Omit<TabTriggerSlotProps, 'ref'> {
  tab: TabDefinition;
  wide: boolean;
}

function TabButton({ tab, wide, isFocused, ...props }: TabButtonProps) {
  const theme = useTheme();
  const tint = theme.accents[tab.accent];
  const color = isFocused ? tint.strong : theme.colors.textMuted;

  if (wide) {
    return (
      <Pressable
        {...props}
        style={({ hovered }) => [
          styles.sideItem,
          {
            gap: theme.spacing.sm,
            paddingHorizontal: theme.spacing.md,
            borderRadius: theme.radius.sm,
            backgroundColor: isFocused
              ? tint.soft
              : hovered
                ? theme.colors.surfaceAlt
                : 'transparent',
          },
        ]}
      >
        <Icon name={tab.icon} size={20} color={color} />
        <Text
          style={[
            isFocused ? theme.typography.bodyStrong : theme.typography.body,
            { color: isFocused ? tint.strong : theme.colors.textMuted },
          ]}
        >
          {tab.label}
        </Text>
      </Pressable>
    );
  }

  return (
    <Pressable {...props} style={[styles.bottomItem, { gap: 2 }]}>
      <View
        style={[
          styles.pill,
          {
            borderRadius: theme.radius.full,
            backgroundColor: isFocused ? tint.soft : 'transparent',
          },
        ]}
      >
        <Icon name={tab.icon} size={22} color={color} />
      </View>
      <Text style={[theme.typography.overline, { color, textTransform: 'none' }]}>{tab.label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  brand: { flexDirection: 'row', alignItems: 'center' },
  sidebar: {
    width: 220,
    flexDirection: 'column',
    justifyContent: 'flex-start',
    alignItems: 'stretch',
    borderRightWidth: StyleSheet.hairlineWidth,
  },
  sideItem: { flexDirection: 'row', alignItems: 'center', minHeight: 38 },
  bottomBar: {
    justifyContent: 'space-around',
    flexDirection: 'row',
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 6,
  },
  bottomItem: { flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: 50 },
  pill: { paddingHorizontal: 16, paddingVertical: 3 },
});
