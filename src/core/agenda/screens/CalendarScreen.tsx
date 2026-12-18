import { useCallback, useEffect, useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { deviceTimeZone, todayIn, type LocalDate } from '../../dates/local';
import { useDatabase } from '../../db';
import { moduleOf, type ModuleDefinition, type QuickAction } from '../../modules/types';
import {
  Button,
  Card,
  Chip,
  ListItem,
  Screen,
  useFocusData,
  useLayout,
  useNow,
  useTheme,
  type AccentName,
} from '../../ui';
import { loadQuickActions } from '../actions';
import { monthGrid, shiftMonth, type AgendaItem } from '../agenda';
import { AgendaList } from '../components/AgendaList';
import { MonthGrid } from '../components/MonthGrid';
import { longDay, monthTitle } from '../format';
import { loadAgenda } from '../queries';

/** Calendrier mensuel + agenda du jour choisi, filtrable par module. */
export function CalendarScreen({ modules }: { modules: readonly ModuleDefinition[] }) {
  const theme = useTheme();
  const { isWide } = useLayout();
  const { db } = useDatabase();
  const now = useNow(60_000);
  const today = todayIn(deviceTimeZone(), now);

  const [month, setMonth] = useState(() => `${today.slice(0, 7)}-01`);
  const [selected, setSelected] = useState<LocalDate>(today);
  /** Modules masqués (vide = tout afficher). */
  const [hidden, setHidden] = useState<ReadonlySet<string>>(new Set());

  const weeks = useMemo(() => monthGrid(month), [month]);
  const load = useCallback(() => loadAgenda(db, weeks[0]![0]!, weeks.at(-1)!.at(-1)!), [db, weeks]);
  const { data, error, reload } = useFocusData(load);

  // Rappels en avance exclus ici : le calendrier montre les événements eux-mêmes.
  const all = useMemo(() => (data ?? []).filter((i) => !i.advance), [data]);
  const visible = useMemo(
    () => all.filter((i) => !hidden.has(moduleOf(modules, i.event.sourceModule).id)),
    [all, hidden, modules],
  );
  const presentModules = useMemo(() => {
    const ids = new Set(all.map((i) => moduleOf(modules, i.event.sourceModule).id));
    return [...ids].map((id) => moduleOf(modules, id));
  }, [all, modules]);

  const dots = useMemo(() => {
    const map = new Map<LocalDate, AccentName[]>();
    for (const item of visible) {
      const accent = moduleOf(modules, item.event.sourceModule).accent;
      const list = map.get(item.date) ?? [];
      if (!list.includes(accent)) list.push(accent);
      map.set(item.date, list);
    }
    return map;
  }, [visible, modules]);

  const dayItems: AgendaItem[] = visible.filter((i) => i.date === selected);

  const [actions, setActions] = useState<Map<string, QuickAction[]>>(new Map());
  useEffect(() => {
    let active = true;
    void loadQuickActions(db, visible, modules, reload).then((a) => active && setActions(a));
    return () => {
      active = false;
    };
  }, [db, visible, modules, reload]);

  const goMonth = (delta: number) => {
    const next = shiftMonth(month, delta);
    setMonth(next);
    setSelected(next.slice(0, 7) === today.slice(0, 7) ? today : next);
  };
  const toggle = (id: string) =>
    setHidden((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const grid = (
    <Card flush>
      <View style={{ padding: theme.spacing.sm, gap: theme.spacing.sm }}>
        <View style={[styles.row, { gap: theme.spacing.xs }]}>
          <Button label="‹" size="sm" variant="ghost" onPress={() => goMonth(-1)} />
          <Text
            style={[
              theme.typography.heading,
              styles.flex,
              styles.center,
              { color: theme.colors.text },
            ]}
          >
            {monthTitle(month)}
          </Text>
          <Button label="›" size="sm" variant="ghost" onPress={() => goMonth(1)} />
        </View>
        <MonthGrid
          weeks={weeks}
          month={month.slice(0, 7)}
          today={today}
          selected={selected}
          dots={dots}
          onSelect={setSelected}
        />
      </View>
    </Card>
  );

  const day = (
    <Card title={longDay(selected)} accent="yellow" flush>
      {dayItems.length === 0 ? (
        <ListItem title="Rien ce jour-là." last />
      ) : (
        <AgendaList items={dayItems} modules={modules} actions={actions} />
      )}
    </Card>
  );

  return (
    <Screen
      title="Calendrier"
      actions={
        selected !== today || month.slice(0, 7) !== today.slice(0, 7) ? (
          <Button
            label="Aujourd’hui"
            size="sm"
            variant="ghost"
            onPress={() => {
              setMonth(`${today.slice(0, 7)}-01`);
              setSelected(today);
            }}
          />
        ) : null
      }
    >
      {presentModules.length > 1 ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: theme.spacing.xs }}
        >
          {presentModules.map((m) => (
            <Chip
              key={m.id}
              label={m.name}
              icon={m.icon}
              accent={m.accent}
              selected={!hidden.has(m.id)}
              onPress={() => toggle(m.id)}
            />
          ))}
        </ScrollView>
      ) : null}
      {error ? <Text style={{ color: theme.colors.danger }}>{error}</Text> : null}
      {isWide ? (
        <View style={[styles.columns, { gap: theme.spacing.lg }]}>
          <View style={styles.flex}>{grid}</View>
          <View style={styles.flex}>{day}</View>
        </View>
      ) : (
        <>
          {grid}
          {day}
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { textAlign: 'center' },
  row: { flexDirection: 'row', alignItems: 'center' },
  columns: { flexDirection: 'row', alignItems: 'flex-start' },
});
