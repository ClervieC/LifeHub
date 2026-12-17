import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import type { ColorValue } from 'react-native';

/** Nom d'une icône Material Symbols (https://fonts.google.com/icons). */
export type IconName = NonNullable<Exclude<SymbolViewProps['name'], string>['web']>;

interface IconProps {
  name: IconName;
  size?: number;
  color?: ColorValue;
}

export function Icon({ name, size = 20, color }: IconProps) {
  return <SymbolView name={{ web: name, android: name }} size={size} tintColor={color} />;
}
