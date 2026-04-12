import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { AppScreen } from '@/components/app-screen';
import { usePersona } from '@/components/persona-context';
import { FloatingLoop } from '@/components/ui/floating-loop';
import { Reveal } from '@/components/ui/reveal';
import { ScalePressable } from '@/components/ui/scale-pressable';
import { personaDetails, PersonaLabel, personas } from '@/constants/mock-data';
import { Fonts, Palette } from '@/constants/theme';
import { useResponsiveMetrics } from '@/utils/responsive';

export default function PersonasScreen() {
  const ui = useResponsiveMetrics();
  const styles = getStyles(ui.scale);
  const { activePersonaLabel, setActivePersonaLabel } = usePersona();
  const [selectedPersonaLabel, setSelectedPersonaLabel] = useState<PersonaLabel | null>(null);
  const selectedPersona = personas.find((persona) => persona.label === selectedPersonaLabel) ?? null;
  const selectedPersonaDetail = selectedPersona ? personaDetails[selectedPersona.label] : null;
  const autoSelected = selectedPersona === null;
  const autoIsActive = activePersonaLabel === null;
  const selectedPersonaIsActive =
    selectedPersona !== null && activePersonaLabel === selectedPersona.label;
  const detailCardKey = selectedPersona
    ? `${selectedPersona.label}-${selectedPersonaIsActive ? 'active' : 'preview'}`
    : autoIsActive
      ? 'auto-active'
      : 'auto-preview';
  const detailCard = selectedPersona ? (
    selectedPersonaIsActive ? (
      <View style={[styles.activePersonaCard, { backgroundColor: selectedPersonaDetail?.background }]}>
        <View style={styles.activePersonaHeader}>
          <FloatingLoop amplitude={4} duration={2800}>
            <Text style={styles.previewEmoji}>{selectedPersona.emoji}</Text>
          </FloatingLoop>
          <View style={styles.activePersonaCheck}>
            <MaterialIcons name="check" size={18} color={Palette.text} />
          </View>
        </View>

        <Text style={styles.previewTitle}>{selectedPersona.name}</Text>
        <Text style={styles.currentlyActive}>פעיל כעת</Text>
        <Text style={styles.activePersonaCopy}>{selectedPersonaDetail?.displayDescription}</Text>
      </View>
    ) : (
      <View style={[styles.previewCard, { backgroundColor: selectedPersonaDetail?.background }]}>
        <FloatingLoop amplitude={4} duration={2800}>
          <Text style={styles.previewEmoji}>{selectedPersona.emoji}</Text>
        </FloatingLoop>
        <Text style={styles.previewTitle}>{selectedPersona.name}</Text>

        <ScalePressable
          onPress={() => setActivePersonaLabel(selectedPersona.label)}
          scaleTo={0.97}
          style={styles.makeActiveButton}>
          <Text style={styles.makeActiveButtonText}>הגדרה כפעיל</Text>
        </ScalePressable>

        <Text style={styles.previewDescription}>{selectedPersonaDetail?.displayDescription}</Text>
      </View>
    )
  ) : autoIsActive ? (
    <View style={styles.activeCard}>
      <FloatingLoop amplitude={4} duration={2800}>
        <View style={styles.activeAutoIcon}>
          <MaterialIcons name="auto-awesome" size={48} color={Palette.text} />
          <View style={styles.autoCheck}>
            <MaterialIcons name="check" size={18} color={Palette.text} />
          </View>
        </View>
      </FloatingLoop>

      <View style={styles.activeTitleRow}>
        <Text style={styles.activeTitle}>אוטומטי</Text>
        <View style={styles.defaultBadge}>
          <Text style={styles.defaultBadgeText}>ברירת מחדל</Text>
        </View>
      </View>

      <Text style={styles.currentlyActive}>פעיל כעת</Text>
      <Text style={styles.activeCopy}>
        תנו ל-Chatmen לבחור אוטומטית את הפרסונה המתאימה לכל מצב
      </Text>
    </View>
  ) : (
    <View style={styles.previewCard}>
      <FloatingLoop amplitude={4} duration={2800}>
        <View style={styles.autoPreviewIcon}>
          <MaterialIcons name="auto-awesome" size={48} color={Palette.text} />
        </View>
      </FloatingLoop>

      <View style={styles.activeTitleRow}>
        <Text style={styles.activeTitle}>אוטומטי</Text>
        <View style={styles.defaultBadge}>
          <Text style={styles.defaultBadgeText}>ברירת מחדל</Text>
        </View>
      </View>

      <ScalePressable
        onPress={() => setActivePersonaLabel(null)}
        scaleTo={0.97}
        style={styles.makeActiveButton}>
        <Text style={styles.makeActiveButtonText}>הגדרה כפעיל</Text>
      </ScalePressable>

      <Text style={styles.activeCopy}>
        תנו ל-Chatmen לבחור אוטומטית את הפרסונה המתאימה לכל מצב
      </Text>
    </View>
  );

  return (
    <AppScreen contentStyle={styles.screenContent}>
      <Reveal delay={30} duration={420} from="bottom">
        <Text style={styles.title}>פרסונות</Text>
      </Reveal>
      <Reveal delay={80} duration={420} from="bottom">
        <Text style={styles.subtitle}>בחרו פרסונה שתשמש לתשובות שלכם.</Text>
      </Reveal>

      <Reveal delay={140} duration={420} from="bottom">
        <ScalePressable onPress={() => setSelectedPersonaLabel(null)} style={styles.autoTop}>
          <FloatingLoop amplitude={4} duration={2800}>
            <View style={styles.autoBadgeLarge}>
              <MaterialIcons name="auto-awesome" size={40} color={Palette.text} />
              {autoIsActive ? (
                <View style={styles.autoCheck}>
                  <MaterialIcons name="check" size={18} color={Palette.text} />
                </View>
              ) : null}
              <View style={[styles.autoInfoDot, autoSelected && styles.infoDotSelectedAuto]}>
                <Text style={[styles.autoInfoDotText, autoSelected && styles.infoDotTextSelected]}>
                  {autoSelected ? '!' : 'i'}
                </Text>
              </View>
            </View>
          </FloatingLoop>
          <Text style={styles.autoLabel}>אוטומטי</Text>
        </ScalePressable>
      </Reveal>

      <View style={styles.grid}>
        {personas.map((persona, index) => (
          <Reveal
            key={persona.label}
            delay={180 + index * 26}
            duration={380}
            from="bottom"
            style={styles.personaSlot}>
            <ScalePressable
              onPress={() => setSelectedPersonaLabel(persona.label)}
              style={styles.personaItem}>
              <View style={[styles.personaEmojiWrap, { borderColor: persona.ring }]}>
                <Text style={styles.personaEmoji}>{persona.emoji}</Text>
                {activePersonaLabel === persona.label ? (
                  <View style={styles.personaCheckBadge}>
                    <MaterialIcons name="check" size={12} color={Palette.text} />
                  </View>
                ) : null}
              </View>
              <View
                style={[
                  styles.infoDot,
                  selectedPersonaLabel === persona.label && styles.infoDotSelected,
                ]}>
                <Text
                  style={[
                    styles.infoDotText,
                    selectedPersonaLabel === persona.label && styles.infoDotTextSelected,
                  ]}>
                  {selectedPersonaLabel === persona.label ? '!' : 'i'}
                </Text>
              </View>
              <Text style={styles.personaLabel}>{persona.name}</Text>
            </ScalePressable>
          </Reveal>
        ))}
      </View>

      <Reveal key={detailCardKey} delay={320} duration={420} from="bottom">
        {detailCard}
      </Reveal>
    </AppScreen>
  );
}

function getStyles(scale: (size: number, minFactor?: number, maxFactor?: number) => number) {
  return StyleSheet.create({
    screenContent: {
      paddingBottom: scale(20, 0.9, 1.02),
    },
    title: {
      color: Palette.text,
      fontSize: scale(30, 0.86, 1.08),
      lineHeight: scale(36, 0.88, 1.08),
      fontFamily: Fonts.display,
      textAlign: 'right',
    },
    subtitle: {
      marginTop: scale(10),
      color: Palette.textMuted,
      fontSize: scale(16, 0.94, 1.04),
      lineHeight: scale(23, 0.94, 1.06),
      fontFamily: Fonts.sans,
      maxWidth: scale(310, 0.9, 1),
      textAlign: 'right',
    },
    autoTop: {
      marginTop: scale(18),
      alignItems: 'center',
    },
    autoBadgeLarge: {
      width: scale(62),
      height: scale(62),
      borderRadius: scale(31),
      backgroundColor: Palette.accent,
      alignItems: 'center',
      justifyContent: 'center',
    },
    autoCheck: {
      position: 'absolute',
      right: -1,
      top: -1,
      width: scale(24),
      height: scale(24),
      borderRadius: scale(12),
      backgroundColor: Palette.accent,
      borderWidth: 2,
      borderColor: Palette.background,
      alignItems: 'center',
      justifyContent: 'center',
    },
    autoInfoDot: {
      position: 'absolute',
      left: scale(-1),
      bottom: scale(-1),
      width: scale(16),
      height: scale(16),
      borderRadius: scale(8),
      borderWidth: 1,
      borderColor: '#6A6A70',
      backgroundColor: Palette.surface,
      alignItems: 'center',
      justifyContent: 'center',
    },
    autoInfoDotText: {
      color: Palette.textMuted,
      fontSize: scale(9, 0.96, 1.02),
      fontFamily: Fonts.display,
      textAlign: 'right',
    },
    infoDotSelectedAuto: {
      position: 'absolute',
      left: scale(-1),
      bottom: scale(-1),
      width: scale(16),
      height: scale(16),
      borderRadius: scale(8),
      borderWidth: 1,
      borderColor: Palette.accent,
      backgroundColor: Palette.accent,
      alignItems: 'center',
      justifyContent: 'center',
    },
    autoLabel: {
      marginTop: scale(10),
      color: Palette.text,
      fontSize: scale(15, 0.94, 1.04),
      fontFamily: Fonts.sans,
      textAlign: 'right',
    },
    grid: {
      marginTop: scale(20),
      flexDirection: 'row',
      flexWrap: 'wrap',
    },
    personaSlot: {
      width: '33.333%',
      marginBottom: scale(22),
    },
    personaItem: {
      alignItems: 'center',
    },
    personaEmojiWrap: {
      width: scale(58),
      height: scale(58),
      borderRadius: scale(29),
      borderWidth: 3,
      alignItems: 'center',
      justifyContent: 'center',
    },
    personaCheckBadge: {
      position: 'absolute',
      top: scale(-6),
      right: scale(-8),
      width: scale(24),
      height: scale(24),
      borderRadius: scale(12),
      backgroundColor: Palette.accent,
      borderWidth: 2,
      borderColor: Palette.background,
      alignItems: 'center',
      justifyContent: 'center',
    },
    personaEmoji: {
      fontSize: scale(27, 0.94, 1.04),
    },
    infoDot: {
      position: 'absolute',
      left: scale(22),
      top: scale(42),
      width: scale(16),
      height: scale(16),
      borderRadius: scale(8),
      borderWidth: 1,
      borderColor: '#6A6A70',
      backgroundColor: Palette.surface,
      alignItems: 'center',
      justifyContent: 'center',
    },
    infoDotSelected: {
      backgroundColor: Palette.accent,
      borderColor: Palette.accent,
    },
    infoDotText: {
      color: Palette.textMuted,
      fontSize: scale(9, 0.96, 1.02),
      fontFamily: Fonts.display,
      textAlign: 'right',
    },
    infoDotTextSelected: {
      color: Palette.text,
    },
    personaLabel: {
      marginTop: scale(10),
      color: Palette.text,
      fontSize: scale(15, 0.94, 1.04),
      textAlign: 'center',
      fontFamily: Fonts.sans,
    },
    activeCard: {
      marginTop: scale(8),
      marginBottom: scale(18),
      borderRadius: scale(22),
      backgroundColor: '#351112',
      paddingHorizontal: scale(22),
      paddingTop: scale(30),
      paddingBottom: scale(26),
      alignItems: 'center',
    },
    activeAutoIcon: {
      width: scale(92),
      height: scale(92),
      borderRadius: scale(46),
      backgroundColor: Palette.accent,
      alignItems: 'center',
      justifyContent: 'center',
    },
    autoPreviewIcon: {
      width: scale(92),
      height: scale(92),
      borderRadius: scale(46),
      backgroundColor: Palette.accent,
      alignItems: 'center',
      justifyContent: 'center',
    },
    activePersonaIcon: {
      width: scale(92),
      height: scale(92),
      borderRadius: scale(46),
      borderWidth: 4,
      backgroundColor: Palette.background,
      alignItems: 'center',
      justifyContent: 'center',
    },
    activePersonaEmoji: {
      fontSize: scale(42, 0.94, 1.04),
    },
    previewCard: {
      marginTop: scale(8),
      marginBottom: scale(18),
      borderRadius: scale(22),
      paddingHorizontal: scale(24),
      paddingTop: scale(30),
      paddingBottom: scale(28),
      alignItems: 'center',
    },
    previewEmoji: {
      fontSize: scale(46, 0.94, 1.04),
    },
    previewTitle: {
      marginTop: scale(22),
      color: Palette.text,
      fontSize: scale(22, 0.9, 1.04),
      fontFamily: Fonts.display,
      textAlign: 'right',
    },
    activePersonaCard: {
      marginTop: scale(8),
      marginBottom: scale(18),
      borderRadius: scale(22),
      paddingHorizontal: scale(24),
      paddingTop: scale(26),
      paddingBottom: scale(28),
      alignItems: 'center',
    },
    activePersonaHeader: {
      position: 'relative',
      alignItems: 'center',
      justifyContent: 'center',
      minHeight: scale(62),
    },
    activePersonaCheck: {
      position: 'absolute',
      right: scale(-18),
      top: scale(-6),
      width: scale(36),
      height: scale(36),
      borderRadius: scale(18),
      backgroundColor: Palette.accent,
      borderWidth: 3,
      borderColor: Palette.background,
      alignItems: 'center',
      justifyContent: 'center',
    },
    makeActiveButton: {
      marginTop: scale(24),
      minWidth: scale(146),
      height: scale(48),
      paddingHorizontal: scale(24),
      borderRadius: scale(24),
      backgroundColor: Palette.accent,
      alignItems: 'center',
      justifyContent: 'center',
    },
    makeActiveButtonActive: {
      backgroundColor: '#B63B35',
    },
    makeActiveButtonText: {
      color: Palette.text,
      fontSize: scale(16, 0.94, 1.04),
      fontFamily: Fonts.display,
      textAlign: 'right',
    },
    previewDescription: {
      marginTop: scale(30),
      color: Palette.text,
      fontSize: scale(15, 0.92, 1.02),
      lineHeight: scale(26, 0.92, 1.04),
      textAlign: 'center',
      fontFamily: Fonts.sans,
      maxWidth: scale(320, 0.9, 1),
    },
    activePersonaCopy: {
      marginTop: scale(22),
      color: Palette.text,
      fontSize: scale(15, 0.92, 1.02),
      lineHeight: scale(26, 0.92, 1.04),
      textAlign: 'center',
      fontFamily: Fonts.sans,
      maxWidth: scale(320, 0.9, 1),
    },
    activeTitleRow: {
      marginTop: scale(18),
      flexDirection: 'row',
      alignItems: 'center',
      gap: scale(10),
    },
    activeTitle: {
      color: Palette.text,
      fontSize: scale(26, 0.9, 1.06),
      fontFamily: Fonts.display,
      textAlign: 'right',
    },
    defaultBadge: {
      paddingHorizontal: scale(12),
      paddingVertical: scale(7),
      borderRadius: 999,
      backgroundColor: Palette.accent,
      borderWidth: 2,
      borderColor: Palette.background,
    },
    defaultBadgeText: {
      color: Palette.text,
      fontSize: scale(12, 0.94, 1.04),
      fontFamily: Fonts.display,
      textAlign: 'right',
    },
    currentlyActive: {
      marginTop: scale(26),
      color: Palette.accent,
      fontSize: scale(16, 0.94, 1.04),
      fontFamily: Fonts.display,
      textAlign: 'right',
    },
    activeCopy: {
      marginTop: scale(20),
      color: Palette.text,
      fontSize: scale(17, 0.94, 1.04),
      lineHeight: scale(29, 0.94, 1.06),
      textAlign: 'center',
      fontFamily: Fonts.sans,
      maxWidth: scale(300, 0.9, 1),
    },
  });
}
