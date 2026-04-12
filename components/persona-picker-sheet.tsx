import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { useEffect, useRef, useState } from 'react';
import {
    Animated,
    Easing,
    Modal,
    Pressable,
    ScrollView,
    StyleSheet,
    Text,
    View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PersonaMark } from '@/components/persona-mark';
import { Reveal } from '@/components/ui/reveal';
import { ScalePressable } from '@/components/ui/scale-pressable';
import { PersonaLabel, personaDetails, personas } from '@/constants/mock-data';
import { Fonts, Palette } from '@/constants/theme';
import { useResponsiveMetrics } from '@/utils/responsive';

type PersonaPickerSheetProps = {
  visible: boolean;
  activePersonaLabel: PersonaLabel | null;
  onClose: () => void;
  onSelect: (label: PersonaLabel | null) => void | Promise<void>;
};

const AnimatedView = Animated.createAnimatedComponent(View);

export function PersonaPickerSheet({
  visible,
  activePersonaLabel,
  onClose,
  onSelect,
}: PersonaPickerSheetProps) {
  const ui = useResponsiveMetrics();
  const insets = useSafeAreaInsets();
  const styles = getStyles(ui.scale, ui.vertical, ui.height, insets.bottom);
  const progress = useRef(new Animated.Value(0)).current;
  const [mounted, setMounted] = useState(visible);

  useEffect(() => {
    if (visible) {
      setMounted(true);
      progress.setValue(0);

      Animated.timing(progress, {
        toValue: 1,
        duration: 320,
        easing: Easing.bezier(0.22, 1, 0.36, 1),
        useNativeDriver: true,
      }).start();

      return;
    }

    if (!mounted) {
      return;
    }

    Animated.timing(progress, {
      toValue: 0,
      duration: 220,
      easing: Easing.bezier(0.4, 0, 1, 1),
      useNativeDriver: true,
    }).start(({ finished }) => {
      if (finished) {
        setMounted(false);
      }
    });
  }, [mounted, progress, visible]);

  if (!mounted) {
    return null;
  }

  const backdropOpacity = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [0, 0.48],
  });
  const sheetTranslateY = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [ui.vertical(420, 0.82, 1.02), 0],
  });

  return (
    <Modal
      transparent
      animationType="none"
      navigationBarTranslucent
      presentationStyle="overFullScreen"
      statusBarTranslucent
      onRequestClose={onClose}
      visible>
      <View style={styles.modalRoot}>
        <Pressable onPress={onClose} style={styles.backdropPressable}>
          <AnimatedView style={[styles.backdrop, { opacity: backdropOpacity }]} />
        </Pressable>

        <AnimatedView style={[styles.sheet, { transform: [{ translateY: sheetTranslateY }] }]}>
          <View style={styles.handle} />

          <Reveal delay={30} duration={320} from="bottom">
            <Text style={styles.sheetTitle}>פרסונות</Text>
          </Reveal>

          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.sheetContent}>
            <Reveal delay={70} duration={320} from="bottom">
              <ScalePressable onPress={() => handleSelect(null, onClose, onSelect)} style={styles.row}>
                <PersonaMark label={null} size={ui.scale(38, 0.92, 1.02)} />

                <View style={styles.rowCopy}>
                  <View style={styles.rowTitleLine}>
                    <Text style={styles.rowTitle}>אוטומטי</Text>
                    <View style={styles.defaultBadge}>
                      <Text style={styles.defaultBadgeText}>ברירת מחדל</Text>
                    </View>
                  </View>
                  <Text numberOfLines={2} style={styles.rowDescription}>
                    Chatmen בוחרת את הפרסונה המתאימה לכל מצב
                  </Text>
                </View>

                {activePersonaLabel === null ? (
                  <View style={styles.activeBadge}>
                    <MaterialIcons name="check" size={ui.scale(18)} color={Palette.text} />
                  </View>
                ) : null}
              </ScalePressable>
            </Reveal>

            {personas.map((persona, index) => (
              <Reveal
                key={persona.label}
                delay={110 + index * 20}
                duration={320}
                from="bottom">
                <ScalePressable
                  onPress={() => handleSelect(persona.label, onClose, onSelect)}
                  style={styles.row}>
                  <PersonaMark label={persona.label} size={ui.scale(38, 0.92, 1.02)} />

                  <View style={styles.rowCopy}>
                    <Text style={styles.rowTitle}>{persona.name}</Text>
                    <Text numberOfLines={2} style={styles.rowDescription}>
                      {personaDetails[persona.label].displayDescription}
                    </Text>
                  </View>

                  {activePersonaLabel === persona.label ? (
                    <View style={styles.activeBadge}>
                      <MaterialIcons name="check" size={ui.scale(18)} color={Palette.text} />
                    </View>
                  ) : null}
                </ScalePressable>
              </Reveal>
            ))}
          </ScrollView>
        </AnimatedView>
      </View>
    </Modal>
  );
}

function handleSelect(
  label: PersonaLabel | null,
  onClose: () => void,
  onSelect: (label: PersonaLabel | null) => void | Promise<void>
) {
  void onSelect(label);
  onClose();
}

function getStyles(
  scale: (size: number, minFactor?: number, maxFactor?: number) => number,
  vertical: (size: number, minFactor?: number, maxFactor?: number) => number,
  height: number,
  bottomInset: number
) {
  return StyleSheet.create({
    modalRoot: {
      flex: 1,
      justifyContent: 'flex-end',
      backgroundColor: 'transparent',
    },
    backdropPressable: {
      ...StyleSheet.absoluteFillObject,
      justifyContent: 'flex-end',
    },
    backdrop: {
      ...StyleSheet.absoluteFillObject,
      backgroundColor: '#000000',
    },
    sheet: {
      maxHeight: height * 0.66,
      borderTopLeftRadius: scale(28),
      borderTopRightRadius: scale(28),
      backgroundColor: '#2F2F33',
      paddingTop: vertical(12),
      paddingHorizontal: scale(22),
      paddingBottom: Math.max(bottomInset, vertical(18)),
    },
    handle: {
      alignSelf: 'center',
      width: scale(44),
      height: scale(4),
      borderRadius: 999,
      backgroundColor: '#4A4A4F',
      marginBottom: vertical(18),
    },
    sheetTitle: {
      color: Palette.text,
      fontSize: scale(20, 0.94, 1.04),
      fontFamily: Fonts.display,
      textAlign: 'left',
    },
    sheetContent: {
      paddingTop: vertical(18),
      gap: vertical(8, 0.92, 1.02),
    },
    row: {
      minHeight: vertical(76, 0.9, 1.02),
      flexDirection: 'row-reverse',
      alignItems: 'center',
      gap: scale(14),
      paddingVertical: vertical(10, 0.9, 1.02),
    },
    rowCopy: {
      flex: 1,
      minWidth: 0,
      gap: vertical(4, 0.92, 1.02),
    },
    rowTitleLine: {
      flexDirection: 'row-reverse',
      alignItems: 'center',
      gap: scale(10),
    },
    rowTitle: {
      color: Palette.text,
      fontSize: scale(17, 0.94, 1.04),
      fontFamily: Fonts.display,
    },
    rowDescription: {
      color: Palette.textMuted,
      fontSize: scale(14, 0.92, 1.02),
      lineHeight: scale(21, 0.92, 1.02),
      fontFamily: Fonts.sans,
      textAlign: 'left',
      paddingLeft: scale(14),
    },
    defaultBadge: {
      paddingHorizontal: scale(10),
      paddingVertical: vertical(4, 0.92, 1.02),
      borderRadius: 999,
      backgroundColor: Palette.accent,
    },
    defaultBadgeText: {
      color: Palette.text,
      fontSize: scale(10, 0.94, 1.02),
      fontFamily: Fonts.display,
    },
    activeBadge: {
      width: scale(30, 0.94, 1.02),
      height: scale(30, 0.94, 1.02),
      borderRadius: scale(15, 0.94, 1.02),
      backgroundColor: Palette.accent,
      alignItems: 'center',
      justifyContent: 'center',
      marginRight: scale(10),
    },
  });
}
