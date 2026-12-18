import { Pressable, StyleSheet, Text, View } from 'react-native';

import { diffDays } from '../../../core/dates/local';
import { Card, Icon, useTheme, type IconName } from '../../../core/ui';
import { confirmAction } from '../actions';
import { frequencyLabel, sinceLabel } from '../distance';
import { INTERACTION_KINDS, type FriendInteraction, type InteractionKind } from '../schema';

export const INTERACTION_LABELS: Record<InteractionKind, string> = {
  call: 'Appel',
  message: 'Message',
  meet: 'Vu·e',
};

const INTERACTION_ICONS: Record<InteractionKind, IconName> = {
  call: 'call',
  message: 'chat',
  meet: 'local_cafe',
};

function formatDay(day: string): string {
  const [y, m, d] = day.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('fr-FR', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

interface NewsCardProps {
  interactions: readonly FriendInteraction[];
  everyDays: number | null;
  today: string;
  onLog: (kind: InteractionKind) => void;
  onDelete: (id: string) => void;
}

/** Dernières nouvelles : noter un appel / message / rencontre en un tap, historique court. */
export function NewsCard({ interactions, everyDays, today, onLog, onDelete }: NewsCardProps) {
  const theme = useTheme();
  const last = interactions[0];
  const days = last ? diffDays(last.onDate, today) : null;
  const late = everyDays !== null && (days === null || days > everyDays);
  const summary = [
    last ? `Dernières nouvelles ${sinceLabel(days!)}` : 'Pas encore de nouvelles notées',
    everyDays ? `objectif : ${frequencyLabel(everyDays)}` : null,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <Card title="Dernières nouvelles" accent="coral">
      <View style={{ gap: theme.spacing.md }}>
        <Text
          style={[
            theme.typography.body,
            { color: late ? theme.colors.warning : theme.colors.text },
          ]}
        >
          {summary}
        </Text>
        <View style={[styles.row, { gap: theme.spacing.sm }]}>
          {INTERACTION_KINDS.map((kind) => (
            <Pressable
              key={kind}
              onPress={() => onLog(kind)}
              accessibilityRole="button"
              accessibilityLabel={`Noter : ${INTERACTION_LABELS[kind]} aujourd’hui`}
              style={({ pressed }) => [
                styles.log,
                {
                  gap: 2,
                  borderRadius: theme.radius.md,
                  backgroundColor: theme.accents.coral.soft,
                  opacity: pressed ? 0.75 : 1,
                },
              ]}
            >
              <Icon name={INTERACTION_ICONS[kind]} size={20} color={theme.accents.coral.strong} />
              <Text
                style={[
                  theme.typography.caption,
                  { color: theme.accents.coral.strong, fontWeight: '600' },
                ]}
              >
                {INTERACTION_LABELS[kind]}
              </Text>
            </Pressable>
          ))}
        </View>
        {interactions.slice(0, 5).map((i) => (
          <View key={i.id} style={[styles.row, styles.center, { gap: theme.spacing.sm }]}>
            <Icon name={INTERACTION_ICONS[i.kind]} size={16} color={theme.colors.textMuted} />
            <Text
              style={[theme.typography.caption, styles.flex, { color: theme.colors.textMuted }]}
            >
              {INTERACTION_LABELS[i.kind]} · {formatDay(i.onDate)}
            </Text>
            <Pressable
              onPress={() => confirmAction('Supprimer cette entrée ?') && onDelete(i.id)}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Supprimer"
            >
              <Icon name="close" size={16} color={theme.colors.textMuted} />
            </Pressable>
          </View>
        ))}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { flexDirection: 'row' },
  center: { alignItems: 'center' },
  log: { flex: 1, minHeight: 52, alignItems: 'center', justifyContent: 'center' },
});
