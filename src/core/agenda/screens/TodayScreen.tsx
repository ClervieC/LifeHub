import { router } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { useAuth } from '../../auth';
import { RestoreBanner } from '../../backup/RestoreBanner';
import { deviceTimeZone, todayIn } from '../../dates/local';
import { useDatabase } from '../../db';
import { eventKind, linkFor, type ModuleDefinition, type QuickAction } from '../../modules/types';
import { scheduleSync } from '../../notifications';
import { parseQuickAdd } from '../../quickAdd/parse';
import { searchAll, type SearchGroup } from '../../search/search';
import {
  Avatar,
  Button,
  Card,
  EmptyState,
  Icon,
  ListItem,
  Screen,
  SearchBar,
  TextField,
  useFocusData,
  useNow,
  useTheme,
  type IconName,
} from '../../ui';
import { loadQuickActions } from '../actions';
import { agendaSections, itemsIn } from '../agenda';
import { AgendaList } from '../components/AgendaList';
import { longDay, shortDay } from '../format';
import { createQuickEvent, loadAgenda } from '../queries';

function greeting(hour: number): string {
  if (hour < 5 || hour >= 18) return 'Bonsoir';
  return 'Bonjour';
}

const SEARCH_ICONS: Record<SearchGroup['kind'], IconName> = {
  person: 'person',
  note: 'sticky_note_2',
  place: 'location_on',
  event: 'event',
};

/** Aujourd'hui : ajout rapide, recherche globale, puis l'agenda par sections. */
export function TodayScreen({ modules }: { modules: readonly ModuleDefinition[] }) {
  const theme = useTheme();
  const { account } = useAuth();
  const { db } = useDatabase();
  const now = useNow(60_000);
  const today = todayIn(deviceTimeZone(), now);
  const sections = useMemo(() => agendaSections(today), [today]);

  const [quick, setQuick] = useState('');
  const [adding, setAdding] = useState(false);
  const [quickError, setQuickError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SearchGroup[] | null>(null);

  const load = useCallback(() => loadAgenda(db, today, sections.at(-1)!.to), [db, today, sections]);
  const { data: items, error, reload } = useFocusData(load);

  const [actions, setActions] = useState<Map<string, QuickAction[]>>(new Map());
  useEffect(() => {
    if (!items) return;
    let active = true;
    void loadQuickActions(db, items, modules, reload).then((a) => active && setActions(a));
    return () => {
      active = false;
    };
  }, [db, items, modules, reload]);

  // Recherche : légèrement différée pendant la frappe.
  useEffect(() => {
    if (!query.trim()) return;
    let active = true;
    const timer = setTimeout(() => {
      void searchAll(db, query).then((r) => active && setResults(r));
    }, 150);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [db, query]);

  const parsed = parseQuickAdd(quick, today);

  async function add() {
    if (!parsed) return;
    setQuickError(null);
    setAdding(true);
    try {
      await createQuickEvent(db, parsed);
      scheduleSync(db);
      setQuick('');
      reload();
    } catch (e) {
      setQuickError(e instanceof Error ? e.message : String(e));
    } finally {
      setAdding(false);
    }
  }

  const firstName = account.name?.split(/\s+/)[0];
  const date = longDay(today);
  const searching = query.trim().length > 0;
  const total = items?.length ?? 0;

  return (
    <Screen title={firstName ? `${greeting(now.getHours())} ${firstName}` : 'Aujourd’hui'}>
      <Text
        style={[
          theme.typography.body,
          { color: theme.accents.yellow.strong, marginTop: -theme.spacing.md, fontWeight: '600' },
        ]}
      >
        {date.charAt(0).toUpperCase() + date.slice(1)}
      </Text>

      <RestoreBanner />

      <View style={{ gap: theme.spacing.xs }}>
        <TextField
          value={quick}
          onChangeText={(t) => {
            setQuick(t);
            setQuickError(null);
          }}
          placeholder="Ajouter… ex. « Dentiste mardi 14h »"
          onSubmitEditing={() => void add()}
          returnKeyType="done"
          error={quickError ?? undefined}
        />
        {parsed ? (
          <View style={[styles.row, { gap: theme.spacing.sm }]}>
            <Icon name="event" size={16} color={theme.colors.textMuted} />
            <Text
              style={[theme.typography.caption, styles.flex, { color: theme.colors.textMuted }]}
            >
              {parsed.title ? `« ${parsed.title} »` : 'Il manque un titre'} ·{' '}
              {parsed.date === today ? 'aujourd’hui' : longDay(parsed.date)}
              {parsed.time ? ` à ${parsed.time}` : ''} · rappel le matin
            </Text>
            <Button
              label="Ajouter"
              size="sm"
              onPress={() => void add()}
              loading={adding}
              disabled={!parsed.title}
            />
          </View>
        ) : null}
      </View>

      <SearchBar value={query} onChangeText={setQuery} placeholder="Rechercher partout…" />

      {error ? <Text style={{ color: theme.colors.danger }}>{error}</Text> : null}

      {searching ? (
        <SearchResults groups={results} modules={modules} query={query} />
      ) : items && total === 0 ? (
        <EmptyState
          icon="wb_sunny"
          accent="yellow"
          title="Rien de prévu"
          message="Rien dans les 30 prochains jours. Ajoute un événement ci-dessus."
        />
      ) : (
        sections.map((section) => {
          // Sections à venir : ni rappels en avance, ni rappels « du jour même ».
          const list = (items ? itemsIn(items, section) : []).filter(
            (i) =>
              section.id === 'today' || (!i.advance && !eventKind(modules, i.event).onlyOnTheDay),
          );
          if (section.id !== 'today' && list.length === 0) return null;
          return (
            <Card
              key={section.id}
              title={
                section.id === 'today'
                  ? section.title
                  : `${section.title} · jusqu’au ${shortDay(section.to)}`
              }
              accent="yellow"
              flush
            >
              {list.length === 0 ? (
                <ListItem title="Rien aujourd’hui." last />
              ) : (
                <AgendaList
                  items={list}
                  modules={modules}
                  showDate={section.id !== 'today'}
                  actions={actions}
                />
              )}
            </Card>
          );
        })
      )}
    </Screen>
  );
}

function SearchResults({
  groups,
  modules,
  query,
}: {
  groups: SearchGroup[] | null;
  modules: readonly ModuleDefinition[];
  query: string;
}) {
  const theme = useTheme();
  if (!groups) return null;
  if (groups.length === 0) {
    return (
      <Text style={[theme.typography.body, { color: theme.colors.textMuted }]}>
        Rien pour « {query.trim()} ».
      </Text>
    );
  }
  return (
    <>
      {groups.map((g) => (
        <Card key={g.kind} title={`${g.title} (${g.results.length})`} accent="yellow" flush>
          {g.results.map((r, i) => {
            const href = r.target ? linkFor(modules, r.target) : null;
            const subtitle =
              r.kind === 'event' && r.subtitle ? shortDay(r.subtitle.slice(0, 10)) : r.subtitle;
            return (
              <ListItem
                key={r.id}
                title={r.title}
                subtitle={subtitle ?? undefined}
                left={
                  r.kind === 'person' ? (
                    <Avatar
                      uri={r.photoUri}
                      initials={r.title
                        .split(' ')
                        .map((w) => w[0])
                        .join('')
                        .slice(0, 2)
                        .toUpperCase()}
                      colorKey={r.title}
                      size={32}
                    />
                  ) : (
                    <Icon name={SEARCH_ICONS[r.kind]} size={20} color={theme.colors.textMuted} />
                  )
                }
                onPress={href ? () => router.push(href) : undefined}
                last={i === g.results.length - 1}
              />
            );
          })}
        </Card>
      ))}
    </>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center' },
});
