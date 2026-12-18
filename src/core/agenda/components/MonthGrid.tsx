import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { LocalDate } from '../../dates/local';
import { useTheme, type AccentName } from '../../ui';
import { longDay } from '../format';

const WEEKDAYS = ['L', 'M', 'M', 'J', 'V', 'S', 'D'];

interface MonthGridProps {
  weeks: readonly LocalDate[][];
  /** Mois affiché (« YYYY-MM »), pour griser les jours des mois voisins. */
  month: string;
  today: LocalDate;
  selected: LocalDate;
  /** Couleurs des modules présents chaque jour (pastilles, 3 max). */
  dots: ReadonlyMap<LocalDate, AccentName[]>;
  onSelect: (day: LocalDate) => void;
}

export function MonthGrid({ weeks, month, today, selected, dots, onSelect }: MonthGridProps) {
  const theme = useTheme();
  return (
    <View style={{ gap: 2 }}>
      <View style={styles.week}>
        {WEEKDAYS.map((d, i) => (
          <Text
            key={i}
            style={[theme.typography.caption, styles.head, { color: theme.colors.textMuted }]}
          >
            {d}
          </Text>
        ))}
      </View>
      {weeks.map((week) => (
        <View key={week[0]} style={styles.week}>
          {week.map((day) => {
            const inMonth = day.startsWith(month);
            const isSelected = day === selected;
            const isToday = day === today;
            const colors = dots.get(day) ?? [];
            return (
              <Pressable
                key={day}
                onPress={() => onSelect(day)}
                accessibilityRole="button"
                accessibilityState={{ selected: isSelected }}
                accessibilityLabel={`${longDay(day)}${colors.length ? `, ${colors.length} module(s)` : ''}`}
                style={({ pressed }) => [
                  styles.cell,
                  {
                    borderRadius: theme.radius.sm,
                    backgroundColor: isSelected
                      ? theme.colors.primary
                      : pressed
                        ? theme.colors.surfaceAlt
                        : 'transparent',
                    borderColor:
                      isToday && !isSelected ? theme.accents.yellow.strong : 'transparent',
                  },
                ]}
              >
                <Text
                  style={[
                    theme.typography.body,
                    {
                      color: isSelected
                        ? theme.colors.textInverse
                        : inMonth
                          ? theme.colors.text
                          : theme.colors.textMuted,
                      opacity: inMonth || isSelected ? 1 : 0.5,
                      fontWeight: isToday ? '700' : '400',
                    },
                  ]}
                >
                  {Number(day.slice(8))}
                </Text>
                <View style={[styles.dots, { gap: 3 }]}>
                  {colors.slice(0, 3).map((accent, i) => (
                    <View
                      key={i}
                      style={[
                        styles.dot,
                        {
                          backgroundColor: isSelected
                            ? theme.colors.textInverse
                            : theme.accents[accent].strong,
                        },
                      ]}
                    />
                  ))}
                </View>
              </Pressable>
            );
          })}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  week: { flexDirection: 'row' },
  head: { flex: 1, textAlign: 'center' },
  cell: {
    flex: 1,
    minHeight: 46,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    gap: 2,
  },
  dots: { flexDirection: 'row', height: 6 },
  dot: { width: 6, height: 6, borderRadius: 3 },
});
