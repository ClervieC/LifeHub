import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { Chip, Icon, useTheme } from '../../../core/ui';
import { CONTACT_ICONS, CONTACT_LABELS, CONTACT_PLACEHOLDERS, contactWarning } from '../contacts';
import type { ContactInput } from '../model';
import { CONTACT_TYPES, type ContactType } from '../schema';

interface ContactsEditorProps {
  value: ContactInput[];
  onChange: (contacts: ContactInput[]) => void;
}

const KEYBOARD: Record<ContactType, 'default' | 'email-address' | 'phone-pad' | 'url'> = {
  whatsapp: 'phone-pad',
  phone: 'phone-pad',
  email: 'email-address',
  instagram: 'default',
  discord: 'default',
  other: 'url',
};

/** Moyens de contact : une ligne par contact, l'étoile marque le moyen préféré. */
export function ContactsEditor({ value, onChange }: ContactsEditorProps) {
  const theme = useTheme();

  const update = (i: number, patch: Partial<ContactInput>) =>
    onChange(value.map((c, j) => (j === i ? { ...c, ...patch } : c)));
  const setPreferred = (i: number) => onChange(value.map((c, j) => ({ ...c, preferred: j === i })));
  const remove = (i: number) => onChange(value.filter((_, j) => j !== i));
  const add = (type: ContactType) =>
    onChange([...value, { type, value: '', preferred: value.length === 0 }]);

  return (
    <View style={{ gap: theme.spacing.sm }}>
      {value.map((contact, i) => {
        const warning = contactWarning(contact.type, contact.value);
        return (
          <View key={i} style={{ gap: 2 }}>
            <View
              style={[
                styles.row,
                {
                  gap: theme.spacing.sm,
                  backgroundColor: theme.colors.surface,
                  borderColor: theme.colors.border,
                  borderRadius: theme.radius.sm,
                  paddingHorizontal: theme.spacing.sm,
                },
              ]}
            >
              <Icon name={CONTACT_ICONS[contact.type]} size={18} color={theme.colors.textMuted} />
              <TextInput
                value={contact.value}
                onChangeText={(text) => update(i, { value: text })}
                placeholder={`${CONTACT_LABELS[contact.type]} · ${CONTACT_PLACEHOLDERS[contact.type]}`}
                placeholderTextColor={theme.colors.textMuted}
                keyboardType={KEYBOARD[contact.type]}
                autoCapitalize="none"
                autoCorrect={false}
                style={[theme.typography.body, styles.input, { color: theme.colors.text }]}
              />
              <Pressable
                onPress={() => setPreferred(i)}
                hitSlop={6}
                accessibilityRole="button"
                accessibilityLabel="Moyen préféré"
              >
                <Icon
                  name={contact.preferred ? 'star' : 'star_border'}
                  size={20}
                  color={contact.preferred ? theme.colors.warning : theme.colors.textMuted}
                />
              </Pressable>
              <Pressable
                onPress={() => remove(i)}
                hitSlop={6}
                accessibilityRole="button"
                accessibilityLabel="Retirer"
              >
                <Icon name="close" size={18} color={theme.colors.textMuted} />
              </Pressable>
            </View>
            {warning ? (
              <Text style={[theme.typography.caption, { color: theme.colors.warning }]}>
                {warning}
              </Text>
            ) : null}
          </View>
        );
      })}
      <View style={[styles.wrap, { gap: theme.spacing.xs }]}>
        {CONTACT_TYPES.map((type) => (
          <Chip key={type} label={CONTACT_LABELS[type]} icon="add" onPress={() => add(type)} />
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: StyleSheet.hairlineWidth,
    minHeight: 44,
  },
  input: { flex: 1, paddingVertical: 8 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap' },
});
