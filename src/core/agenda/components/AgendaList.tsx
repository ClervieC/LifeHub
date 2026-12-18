import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import {
  eventKind,
  linkForEvent,
  moduleOf,
  type ModuleDefinition,
  type QuickAction,
} from '../../modules/types';
import { Icon, useTheme } from '../../ui';
import { inDaysLabel, recurrenceLabel, type AgendaItem } from '../agenda';
import { shortDay } from '../format';

interface AgendaListProps {
  items: readonly AgendaItem[];
  modules: readonly ModuleDefinition[];
  /** Affiche la date de chaque ligne (sections « semaine », « mois »). */
  showDate?: boolean;
  actions?: ReadonlyMap<string, QuickAction[]>;
}

/** Lignes d'agenda, à poser dans une Card `flush`. */
export function AgendaList({ items, modules, showDate = false, actions }: AgendaListProps) {
  return (
    <>
      {items.map((item, i) => (
        <AgendaRow
          key={item.key}
          item={item}
          modules={modules}
          showDate={showDate}
          actions={actions?.get(item.key) ?? []}
          last={i === items.length - 1}
        />
      ))}
    </>
  );
}

function AgendaRow({
  item,
  modules,
  showDate,
  actions,
  last,
}: {
  item: AgendaItem;
  modules: readonly ModuleDefinition[];
  showDate: boolean;
  actions: QuickAction[];
  last: boolean;
}) {
  const theme = useTheme();
  const module = moduleOf(modules, item.event.sourceModule);
  const kind = eventKind(modules, item.event);
  const tint = theme.accents[module.accent];
  const href = linkForEvent(modules, item.event);

  const details = [
    showDate ? shortDay(item.date) : null,
    item.advance
      ? `${inDaysLabel(item.advance.daysBefore)} · ${shortDay(item.advance.occurrence)}`
      : item.time,
    item.advance ? null : recurrenceLabel(item.event.rrule),
    module.id === 'core' ? null : module.name,
  ].filter(Boolean);

  return (
    <View
      style={[
        styles.row,
        {
          paddingHorizontal: theme.spacing.md,
          paddingVertical: theme.spacing.sm,
          gap: theme.spacing.md,
          borderBottomColor: theme.colors.border,
          borderBottomWidth: last ? 0 : StyleSheet.hairlineWidth,
        },
      ]}
    >
      <Pressable
        onPress={href ? () => router.push(href) : undefined}
        disabled={!href}
        accessibilityRole="button"
        style={({ pressed }) => [
          styles.main,
          { gap: theme.spacing.md, opacity: pressed ? 0.6 : 1 },
        ]}
      >
        <View style={[styles.badge, { backgroundColor: tint.soft }]}>
          <Icon name={kind.icon} size={18} color={tint.strong} />
        </View>
        <View style={styles.flex}>
          <Text
            style={[
              theme.typography.body,
              { color: item.advance ? theme.colors.textMuted : theme.colors.text },
            ]}
            numberOfLines={2}
          >
            {item.event.title}
          </Text>
          {details.length > 0 ? (
            <Text
              style={[theme.typography.caption, { color: theme.colors.textMuted }]}
              numberOfLines={1}
            >
              {details.join(' · ')}
            </Text>
          ) : null}
        </View>
      </Pressable>
      {actions.map((a) => (
        <Pressable
          key={a.label}
          onPress={a.onPress}
          accessibilityRole="button"
          accessibilityLabel={`${a.label} : ${item.event.title}`}
          style={({ pressed }) => [
            styles.action,
            {
              gap: 4,
              paddingHorizontal: theme.spacing.sm,
              borderRadius: theme.radius.full,
              backgroundColor: tint.soft,
              opacity: pressed ? 0.7 : 1,
            },
          ]}
        >
          <Icon name={a.icon} size={16} color={tint.strong} />
          <Text style={[theme.typography.caption, { color: tint.strong, fontWeight: '600' }]}>
            {a.label}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', minHeight: 52 },
  main: { flex: 1, flexDirection: 'row', alignItems: 'center' },
  badge: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  action: { flexDirection: 'row', alignItems: 'center', minHeight: 32 },
});
