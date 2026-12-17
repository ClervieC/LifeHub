import type { ReactNode } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useTheme } from './theme';
import { CONTENT_MAX_WIDTH, useLayout } from './useLayout';

interface ScreenProps {
  title?: string;
  children?: ReactNode;
  /** false pour les écrans qui gèrent leur propre liste (FlatList…). */
  scroll?: boolean;
}

/**
 * Conteneur d'écran. Sur grand écran web, le contenu est centré
 * avec une largeur max et des marges plus larges.
 */
export function Screen({ title, children, scroll = true }: ScreenProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { isWide } = useLayout();

  const header = title ? (
    <Text
      style={[
        theme.typography.title,
        { color: theme.colors.text, marginBottom: theme.spacing.xs },
        isWide && { fontSize: 32 },
      ]}
    >
      {title}
    </Text>
  ) : null;

  const content = {
    paddingTop: insets.top + (isWide ? theme.spacing.xxl : theme.spacing.md),
    paddingHorizontal: isWide ? theme.spacing.xxl : theme.spacing.lg,
    width: '100%' as const,
    maxWidth: isWide ? CONTENT_MAX_WIDTH + theme.spacing.xxl * 2 : undefined,
    alignSelf: 'center' as const,
  };

  if (!scroll) {
    return (
      <View style={[styles.flex, { backgroundColor: theme.colors.background }]}>
        <View style={[styles.flex, content]}>
          {header}
          {children}
        </View>
      </View>
    );
  }

  return (
    <ScrollView
      style={[styles.flex, { backgroundColor: theme.colors.background }]}
      contentContainerStyle={[
        content,
        // L'encoche du bas est gérée par la barre d'onglets.
        { paddingBottom: theme.spacing.xxl, gap: theme.spacing.lg },
      ]}
      keyboardShouldPersistTaps="handled"
    >
      {header}
      {children}
    </ScrollView>
  );
}

const styles = StyleSheet.create({ flex: { flex: 1 } });
