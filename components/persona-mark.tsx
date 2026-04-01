import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { StyleProp, StyleSheet, Text, View, ViewStyle } from 'react-native';

import { PersonaLabel, personas } from '@/constants/mock-data';
import { Palette } from '@/constants/theme';

type PersonaMarkProps = {
  label: PersonaLabel | null;
  size: number;
  iconSize?: number;
  style?: StyleProp<ViewStyle>;
};

export function PersonaMark({ label, size, iconSize, style }: PersonaMarkProps) {
  if (label === null) {
    return (
      <View
        style={[
          styles.autoWrap,
          {
            width: size,
            height: size,
            borderRadius: size / 2,
          },
          style,
        ]}>
        <MaterialIcons name="auto-awesome" size={iconSize ?? size * 0.52} color={Palette.text} />
      </View>
    );
  }

  const persona = personas.find((entry) => entry.label === label);

  if (!persona) {
    return null;
  }

  return (
    <View
      style={[
        styles.personaWrap,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          borderWidth: Math.max(2, size * 0.06),
          borderColor: persona.ring,
        },
        style,
      ]}>
      <Text style={[styles.personaEmoji, { fontSize: iconSize ?? size * 0.44 }]}>{persona.emoji}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  autoWrap: {
    backgroundColor: Palette.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  personaWrap: {
    backgroundColor: '#161619',
    alignItems: 'center',
    justifyContent: 'center',
  },
  personaEmoji: {
    textAlign: 'center',
  },
});
