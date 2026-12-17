import type { ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon } from './Icon';
import { useTheme } from './theme';
import { CONTENT_MAX_WIDTH, useLayout } from './useLayout';

interface ScreenProps {
  title?: string;
  children?: ReactNode;
  /** false pour les écrans qui gèrent leur propre liste (FlatList…). */
  scroll?: boolean;
  /** Affiche un bouton retour avant le titre. */
  onBack?: () => void;
  /** Boutons à droite du titre. */
  actions?: ReactNode;
}

/**
 * Conteneur d'écran. Sur grand écran web, le contenu est centré
 * avec une largeur max et des marges plus larges.
 */
export function Screen({ title, children, scroll = true, onBack, actions }: ScreenProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { isWide } = useLayout();

  const titleText = title ? (
    <Text
      numberOfLines={1}
      style={[
        theme.typography.title,
        styles.title,
        { color: theme.colors.text },
        isWide && { fontSize: 32 },
      ]}
    >
      {title}
    </Text>
  ) : null;

  const header =
    title || onBack || actions ? (
      <View style={[styles.header, { gap: theme.spacing.sm, marginBottom: theme.spacing.xs }]}>
        {onBack ? (
          <Pressable
            onPress={onBack}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel="Retour"
            style={({ pressed }) => [styles.back, { opacity: pressed ? 0.5 : 1 }]}
          >
            <Icon name="arrow_back_ios_new" size={20} color={theme.colors.primary} />
          </Pressable>
        ) : null}
        {titleText ?? <View style={styles.title} />}
        {actions ? <View style={[styles.header, { gap: theme.spacing.xs }]}>{actions}</View> : null}
      </View>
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

const styles = StyleSheet.create({
  flex: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center' },
  title: { flex: 1 },
  back: { width: 28, height: 36, justifyContent: 'center' },
});
