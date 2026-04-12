import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { Image } from 'expo-image';
import { Stack, useRouter } from 'expo-router';
import { useEffect } from 'react';
import { ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { useRosterProfile } from '@/components/roster-profile-context';
import { Reveal } from '@/components/ui/reveal';
import { CircularScoreRing } from '@/components/ui/circular-score-ring';
import { ScalePressable } from '@/components/ui/scale-pressable';
import { Fonts, Palette } from '@/constants/theme';
import { useResponsiveMetrics } from '@/utils/responsive';

export default function RosterProfileScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const ui = useResponsiveMetrics();
  const { latestRosterProfile } = useRosterProfile();
  const styles = getStyles(ui.scale, ui.vertical);

  useEffect(() => {
    if (!latestRosterProfile) {
      router.back();
    }
  }, [latestRosterProfile, router]);

  if (!latestRosterProfile) {
    return null;
  }

  const { analysis, detail, screenshots } = latestRosterProfile;
  const analyzedCount = Math.max(1, screenshots.length || analysis.people.length || 1);
  const thumbWidth = ui.scale(104, 0.82, 1);

  async function handleShare() {
    try {
      await Share.share({
        message: `פרופיל הריז שלי ב-Chatmen: ${analysis.score} - ${analysis.archetype}. ${analysis.summary}`,
      });
    } catch {}
  }

  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
        <View style={styles.screen}>
          <View style={styles.header}>
            <ScalePressable onPress={() => router.back()} scaleTo={0.9} style={styles.headerButton}>
              <MaterialIcons name="close" size={ui.scale(28)} color={Palette.text} />
            </ScalePressable>
            <Text style={styles.headerTitle}>פרופיל הריז שלך</Text>
            <View style={styles.headerSpacer} />
          </View>

          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={[
              styles.scrollContent,
              {
                paddingBottom: Math.max(
                  ui.vertical(148, 0.92, 1.06),
                  insets.bottom + ui.vertical(120, 0.92, 1.06)
                ),
              },
            ]}>
            <Reveal delay={40} duration={320} from="bottom">
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.thumbnailRow}>
                {screenshots.map((image) => (
                  <Image
                    key={image.id}
                    source={{ uri: image.uri }}
                    contentFit="cover"
                    style={[styles.thumbnail, { width: thumbWidth }]}
                  />
                ))}
              </ScrollView>
            </Reveal>

            <Reveal delay={80} duration={320} from="bottom">
              <View style={styles.dataCard}>
                <View style={styles.dataHeader}>
                  <View style={styles.dataTitleRow}>
                    <MaterialIcons name="insert-chart-outlined" size={ui.scale(20)} color="#B8B8BE" />
                    <Text style={styles.dataTitle}>איסוף נתונים</Text>
                  </View>
                  <Text style={styles.dataCount}>{`${analyzedCount} שיחות`}</Text>
                </View>
                <View style={styles.dataTrackRow}>
                  {Array.from({ length: 5 }).map((_, index) => {
                    const active = index < Math.min(5, Math.max(1, analyzedCount));
                    return (
                      <View
                        key={`data-seg-${index + 1}`}
                        style={[styles.dataSegment, active && styles.dataSegmentActive]}
                      />
                    );
                  })}
                </View>
                <Text style={styles.dataUnlockText}>
                  {analyzedCount < 5 ? `${5 - analyzedCount} נוספים לפתיחה 🔍` : 'הפרופיל נפתח'}
                </Text>
              </View>
            </Reveal>

            <Reveal delay={120} duration={340} from="bottom">
              <View style={styles.primaryCard}>
                <View style={styles.primaryTopRow}>
                  <CircularScoreRing
                    score={analysis.score}
                    trend={analysis.trend}
                    size={ui.scale(122, 0.88, 1)}
                    stroke={ui.scale(10, 0.9, 1.04)}
                  />

                  <View style={styles.primaryTopCopy}>
                    <Text style={styles.primaryArchetype}>{analysis.archetype}</Text>
                    <Text style={styles.primaryHint}>{detail.hint}</Text>
                  </View>
                </View>

                <View style={styles.cardDivider} />

                <Text style={styles.primaryParagraph}>{detail.summaryParagraph}</Text>

                <View style={styles.sectionDivider} />

                <View style={styles.subsectionTitleRow}>
                  <MaterialIcons name="auto-awesome" size={ui.scale(18)} color={Palette.yellow} />
                  <Text style={styles.subsectionTitle}>הווייב הכללי</Text>
                </View>
                <Text style={styles.subsectionBody}>{detail.overallVibe}</Text>
              </View>
            </Reveal>

            <Reveal delay={150} duration={340} from="bottom">
              <View style={styles.statsCard}>
                <StatColumn label="נותחו" value={analyzedCount} styles={styles} valueColor={Palette.text} />
                <View style={styles.statDivider} />
                <StatColumn label="חזק" value={detail.hotCount} styles={styles} valueColor={Palette.success} />
                <View style={styles.statDivider} />
                <StatColumn label="דורש שיפור" value={detail.needsWorkCount} styles={styles} valueColor={Palette.gold} />
              </View>
            </Reveal>

            <Reveal delay={180} duration={340} from="bottom">
              <View style={styles.roastCard}>
                <View style={styles.sectionHeaderRow}>
                  <View style={styles.sectionHeaderLeft}>
                    <Text style={styles.roastIcon}>🔥</Text>
                    <Text style={styles.roastTitle}>הביקורת</Text>
                  </View>
                  <View style={styles.tagPill}>
                    <Text style={styles.tagPillText}>בדיקה כנה</Text>
                  </View>
                </View>
                <Text style={styles.roastBody}>{`"${detail.roast}"`}</Text>
              </View>
            </Reveal>

            <Reveal delay={210} duration={340} from="bottom">
              <View style={styles.prophecyCard}>
                <View style={styles.sectionHeaderLeft}>
                  <Text style={styles.prophecyIcon}>🔮</Text>
                  <Text style={styles.prophecyTitle}>נבואת הדייטינג</Text>
                </View>
                <Text style={styles.prophecyBody}>{`"${detail.prophecy}"`}</Text>
                <View style={styles.prophecyMetaRow}>
                  <View style={styles.prophecyMetaLeft}>
                    <MaterialIcons name="calendar-month" size={ui.scale(16)} color="#B6A7D8" />
                    <Text style={styles.prophecyMetaText}>{detail.monthLabel}</Text>
                  </View>
                  <View style={styles.prophecyPill}>
                    <Text style={styles.prophecyPillText}>סבירות גבוהה</Text>
                  </View>
                </View>
              </View>
            </Reveal>

            <Reveal delay={240} duration={340} from="bottom">
              <View style={styles.techniqueCard}>
                <Text style={styles.bigSectionTitle}>הטכניקה שלך</Text>
                <TechniqueBlock accent="green" card={detail.strongest} icon="star-border" styles={styles} uiScale={ui.scale} />
                <TechniqueBlock accent="amber" card={detail.roomToGrow} icon="query-stats" styles={styles} uiScale={ui.scale} />
              </View>
            </Reveal>

            <Reveal delay={270} duration={340} from="bottom">
              <View style={styles.focusCard}>
                <Text style={styles.focusTitle}>כדאי להתמקד בזה</Text>
                <Text style={styles.focusBody}>{detail.focus}</Text>
              </View>
            </Reveal>

            <Reveal delay={300} duration={340} from="bottom">
              <View style={styles.quickTipsSection}>
                <View style={styles.quickTipsHeader}>
                  <MaterialIcons name="emoji-objects" size={ui.scale(18)} color={Palette.yellow} />
                  <Text style={styles.bigSectionTitle}>טיפים מהירים</Text>
                </View>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.quickTipsRow}>
                  {detail.quickTips.map((tip) => (
                    <View key={tip.title} style={styles.tipCard}>
                      <Text style={styles.tipTitle}>{tip.title}</Text>
                      <Text style={styles.tipBody}>{tip.body}</Text>
                    </View>
                  ))}
                </ScrollView>
              </View>
            </Reveal>

            <Reveal delay={330} duration={340} from="bottom">
              <BulletSection title="נקודות חוזק" items={detail.superpowers} icon="local-fire-department" iconColor={Palette.accent} styles={styles} uiScale={ui.scale} />
            </Reveal>

            <Reveal delay={360} duration={340} from="bottom">
              <BulletSection title="נקודות עיוורון" items={detail.blindSpots} icon="warning-amber" iconColor={Palette.gold} styles={styles} uiScale={ui.scale} />
            </Reveal>

            <Reveal delay={390} duration={340} from="bottom">
              <View style={styles.compatibilityCard}>
                <Text style={styles.bigSectionTitle}>התאמה וצמיחה</Text>
                <View style={styles.compatibilityRow}>
                  <View style={[styles.compatibilityIconWrap, styles.compatibilityHeartWrap]}>
                    <MaterialIcons name="favorite" size={ui.scale(22)} color="#FF5C60" />
                  </View>
                  <View style={styles.compatibilityCopy}>
                    <Text style={styles.compatibilityLabelRed}>ההתאמה הטובה ביותר</Text>
                    <Text style={styles.compatibilityBody}>{detail.bestMatch}</Text>
                  </View>
                </View>
                <View style={styles.cardDivider} />
                <View style={styles.compatibilityRow}>
                  <View style={[styles.compatibilityIconWrap, styles.compatibilityGrowthWrap]}>
                    <MaterialIcons name="show-chart" size={ui.scale(22)} color={Palette.success} />
                  </View>
                  <View style={styles.compatibilityCopy}>
                    <Text style={styles.compatibilityLabelGreen}>מסלול צמיחה</Text>
                    <Text style={styles.compatibilityBody}>{detail.growthPath}</Text>
                  </View>
                </View>
              </View>
            </Reveal>
          </ScrollView>

          <View style={[styles.shareBarWrap, { bottom: Math.max(ui.vertical(16, 0.92, 1.04), insets.bottom + ui.vertical(8, 0.92, 1.04)) }]}>
            <View style={styles.shareBar}>
              <View style={styles.shareBarCopy}>
                <Text style={styles.shareBarTitle}>שלחו לחבר/ה</Text>
                <Text style={styles.shareBarSubtitle}>אתגרו אותם לעקוף את הציון שלכם</Text>
              </View>
              <ScalePressable onPress={handleShare} scaleTo={0.92} style={styles.shareFab}>
                <MaterialIcons name="ios-share" size={ui.scale(21)} color={Palette.text} />
              </ScalePressable>
            </View>
          </View>
        </View>
      </SafeAreaView>
    </>
  );
}

function StatColumn({
  label,
  styles,
  value,
  valueColor,
}: {
  label: string;
  styles: ReturnType<typeof getStyles>;
  value: number;
  valueColor: string;
}) {
  return (
    <View style={styles.statColumn}>
      <Text style={[styles.statValue, { color: valueColor }]}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

function TechniqueBlock({
  accent,
  card,
  icon,
  styles,
  uiScale,
}: {
  accent: 'amber' | 'green';
  card: { description: string; title: string };
  icon: keyof typeof MaterialIcons.glyphMap;
  styles: ReturnType<typeof getStyles>;
  uiScale: (size: number, minFactor?: number, maxFactor?: number) => number;
}) {
  return (
    <View
      style={[
        styles.techniqueBlock,
        accent === 'green' ? styles.techniqueBlockGreen : styles.techniqueBlockAmber,
      ]}>
      <View
        style={[
          styles.techniqueIconWrap,
          accent === 'green' ? styles.techniqueIconWrapGreen : styles.techniqueIconWrapAmber,
        ]}>
        <MaterialIcons
          name={icon}
          size={uiScale(20)}
          color={accent === 'green' ? Palette.success : Palette.gold}
        />
      </View>
      <View style={styles.techniqueCopy}>
        <Text
          style={[
            styles.techniqueLabel,
            accent === 'green' ? styles.techniqueLabelGreen : styles.techniqueLabelAmber,
          ]}>
          {card.title}
        </Text>
        <Text style={styles.techniqueBody}>{card.description}</Text>
      </View>
    </View>
  );
}

function BulletSection({
  icon,
  iconColor,
  items,
  styles,
  title,
  uiScale,
}: {
  icon: keyof typeof MaterialIcons.glyphMap;
  iconColor: string;
  items: string[];
  styles: ReturnType<typeof getStyles>;
  title: string;
  uiScale: (size: number, minFactor?: number, maxFactor?: number) => number;
}) {
  return (
    <View style={styles.listCard}>
      <Text style={styles.bigSectionTitle}>{title}</Text>
      <View style={styles.listWrap}>
        {items.map((item) => (
          <View key={item} style={styles.listRow}>
            <MaterialIcons name={icon} size={uiScale(18)} color={iconColor} />
            <Text style={styles.listText}>{item}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

function getStyles(
  scale: (size: number, minFactor?: number, maxFactor?: number) => number,
  vertical: (size: number, minFactor?: number, maxFactor?: number) => number
) {
  return StyleSheet.create({
    safeArea: {
      flex: 1,
      backgroundColor: Palette.background,
    },
    screen: {
      flex: 1,
      backgroundColor: Palette.background,
    },
    header: {
      height: vertical(56, 0.94, 1.02),
      borderBottomWidth: 1,
      borderBottomColor: Palette.line,
      paddingHorizontal: scale(14, 0.88, 1),
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    headerButton: {
      width: scale(36, 0.88, 1),
      height: scale(36, 0.88, 1),
      alignItems: 'center',
      justifyContent: 'center',
    },
    headerTitle: {
      color: Palette.text,
      fontFamily: Fonts.display,
      fontSize: scale(18.5, 0.92, 1.02),
      lineHeight: scale(22, 0.92, 1.02),
      textAlign: 'right',
    },
    headerSpacer: {
      width: scale(36, 0.88, 1),
      height: scale(36, 0.88, 1),
    },
    scrollContent: {
      paddingHorizontal: scale(20, 0.88, 1),
      paddingTop: vertical(18, 0.92, 1.02),
      gap: vertical(18, 0.92, 1.02),
    },
    thumbnailRow: {
      flexDirection: 'row',
      gap: scale(10, 0.84, 1),
    },
    thumbnail: {
      height: vertical(152, 0.88, 1),
      borderRadius: scale(16, 0.88, 1),
      backgroundColor: Palette.surface,
    },
    dataCard: {
      borderRadius: scale(16, 0.9, 1.02),
      backgroundColor: Palette.surface,
      borderWidth: 1,
      borderColor: Palette.line,
      paddingHorizontal: scale(14, 0.88, 1),
      paddingVertical: vertical(14, 0.92, 1.02),
      gap: vertical(10, 0.92, 1.02),
    },
    dataHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: scale(12, 0.84, 1),
    },
    dataTitleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: scale(8, 0.84, 1),
    },
    dataTitle: {
      color: '#B8B8BE',
      fontFamily: Fonts.display,
      fontSize: scale(15, 0.92, 1.02),
      lineHeight: scale(18, 0.92, 1.02),
      textAlign: 'right',
    },
    dataCount: {
      color: Palette.textMuted,
      fontFamily: Fonts.sans,
      fontSize: scale(13.5, 0.92, 1.02),
      lineHeight: scale(17, 0.92, 1.02),
      textAlign: 'right',
    },
    dataTrackRow: {
      flexDirection: 'row',
      gap: scale(8, 0.84, 1),
    },
    dataSegment: {
      flex: 1,
      height: vertical(6, 0.94, 1.02),
      borderRadius: 999,
      backgroundColor: '#45454A',
    },
    dataSegmentActive: {
      backgroundColor: '#8F8F95',
    },
    dataUnlockText: {
      color: Palette.textMuted,
      fontFamily: Fonts.sans,
      fontSize: scale(13.5, 0.92, 1.02),
      lineHeight: scale(17, 0.92, 1.02),
      textAlign: 'right',
    },
    primaryCard: {
      borderRadius: scale(22, 0.9, 1.02),
      backgroundColor: Palette.surface,
      borderWidth: 1,
      borderColor: '#4B2020',
      paddingHorizontal: scale(18, 0.88, 1),
      paddingVertical: vertical(18, 0.92, 1.02),
    },
    primaryTopRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: scale(18, 0.84, 1),
    },
    primaryTopCopy: {
      flex: 1,
      minWidth: 0,
      gap: vertical(6, 0.92, 1.02),
    },
    primaryArchetype: {
      color: Palette.text,
      fontFamily: Fonts.display,
      fontSize: scale(18.5, 0.92, 1.02),
      lineHeight: scale(23, 0.92, 1.02),
      textAlign: 'right',
    },
    primaryHint: {
      color: '#A6A6AB',
      fontFamily: Fonts.sans,
      fontSize: scale(15, 0.92, 1.02),
      lineHeight: scale(19, 0.92, 1.02),
      fontStyle: 'italic',
      textAlign: 'right',
    },
    cardDivider: {
      marginTop: vertical(16, 0.92, 1.02),
      height: 1,
      backgroundColor: '#35353A',
    },
    primaryParagraph: {
      marginTop: vertical(16, 0.92, 1.02),
      color: Palette.text,
      fontFamily: Fonts.sans,
      fontSize: scale(16, 0.94, 1.02),
      lineHeight: scale(24, 0.94, 1.04),
      textAlign: 'right',
    },
    sectionDivider: {
      marginTop: vertical(16, 0.92, 1.02),
      height: 1,
      backgroundColor: '#35353A',
    },
    subsectionTitleRow: {
      marginTop: vertical(16, 0.92, 1.02),
      flexDirection: 'row',
      alignItems: 'center',
      gap: scale(8, 0.84, 1),
    },
    subsectionTitle: {
      color: '#B8B8BE',
      fontFamily: Fonts.display,
      fontSize: scale(15, 0.92, 1.02),
      lineHeight: scale(18, 0.92, 1.02),
      textAlign: 'right',
    },
    subsectionBody: {
      marginTop: vertical(10, 0.92, 1.02),
      color: Palette.text,
      fontFamily: Fonts.display,
      fontSize: scale(16, 0.92, 1.02),
      lineHeight: scale(25, 0.94, 1.04),
      textAlign: 'right',
    },
    statsCard: {
      borderRadius: scale(18, 0.9, 1.02),
      backgroundColor: Palette.surface,
      borderWidth: 1,
      borderColor: Palette.line,
      paddingHorizontal: scale(18, 0.88, 1),
      paddingVertical: vertical(18, 0.92, 1.02),
      flexDirection: 'row',
      alignItems: 'center',
    },
    statColumn: {
      flex: 1,
      alignItems: 'center',
      gap: vertical(6, 0.92, 1.02),
    },
    statValue: {
      fontFamily: Fonts.display,
      fontSize: scale(25, 0.92, 1.02),
      lineHeight: scale(30, 0.92, 1.02),
      textAlign: 'right',
    },
    statLabel: {
      color: '#9B9BA1',
      fontFamily: Fonts.sans,
      fontSize: scale(13.5, 0.92, 1.02),
      lineHeight: scale(17, 0.92, 1.02),
      textAlign: 'center',
    },
    statDivider: {
      width: 1,
      alignSelf: 'stretch',
      backgroundColor: '#313136',
    },
    roastCard: {
      borderRadius: scale(18, 0.9, 1.02),
      backgroundColor: Palette.surface,
      borderWidth: 1,
      borderColor: '#FF9D00',
      paddingHorizontal: scale(18, 0.88, 1),
      paddingVertical: vertical(18, 0.92, 1.02),
      gap: vertical(14, 0.92, 1.02),
    },
    sectionHeaderRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: scale(12, 0.84, 1),
    },
    sectionHeaderLeft: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: scale(10, 0.84, 1),
      flex: 1,
    },
    roastIcon: {
      fontSize: scale(26, 0.92, 1.02),
    },
    roastTitle: {
      color: Palette.text,
      fontFamily: Fonts.display,
      fontSize: scale(21, 0.92, 1.02),
      lineHeight: scale(26, 0.92, 1.02),
      textAlign: 'right',
    },
    tagPill: {
      height: scale(32, 0.88, 1),
      borderRadius: scale(16, 0.88, 1),
      backgroundColor: '#4A3310',
      paddingHorizontal: scale(14, 0.88, 1),
      alignItems: 'center',
      justifyContent: 'center',
    },
    tagPillText: {
      color: '#FFB11C',
      fontFamily: Fonts.display,
      fontSize: scale(13, 0.9, 1),
      lineHeight: scale(16, 0.9, 1),
      textAlign: 'right',
    },
    roastBody: {
      color: '#FFB11C',
      fontFamily: Fonts.display,
      fontSize: scale(16, 0.92, 1.02),
      lineHeight: scale(28, 0.94, 1.04),
      textAlign: 'right',
    },
    prophecyCard: {
      borderRadius: scale(18, 0.9, 1.02),
      backgroundColor: '#3C1B6D',
      borderWidth: 1,
      borderColor: '#7C5CFF',
      paddingHorizontal: scale(18, 0.88, 1),
      paddingVertical: vertical(18, 0.92, 1.02),
      gap: vertical(14, 0.92, 1.02),
    },
    prophecyIcon: {
      fontSize: scale(24, 0.92, 1.02),
    },
    prophecyTitle: {
      color: Palette.text,
      fontFamily: Fonts.display,
      fontSize: scale(21, 0.92, 1.02),
      lineHeight: scale(26, 0.92, 1.02),
      textAlign: 'right',
    },
    prophecyBody: {
      color: Palette.text,
      fontFamily: Fonts.display,
      fontSize: scale(16, 0.92, 1.02),
      lineHeight: scale(28, 0.94, 1.04),
      textAlign: 'right',
    },
    prophecyMetaRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: scale(12, 0.84, 1),
    },
    prophecyMetaLeft: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: scale(8, 0.84, 1),
    },
    prophecyMetaText: {
      color: '#B6A7D8',
      fontFamily: Fonts.sans,
      fontSize: scale(14, 0.92, 1.02),
      lineHeight: scale(18, 0.92, 1.02),
      textAlign: 'right',
    },
    prophecyPill: {
      height: scale(30, 0.88, 1),
      borderRadius: scale(15, 0.88, 1),
      backgroundColor: '#5B3207',
      paddingHorizontal: scale(14, 0.88, 1),
      alignItems: 'center',
      justifyContent: 'center',
    },
    prophecyPillText: {
      color: '#FFB11C',
      fontFamily: Fonts.display,
      fontSize: scale(13, 0.9, 1),
      lineHeight: scale(16, 0.9, 1),
      textAlign: 'right',
    },
    techniqueCard: {
      borderRadius: scale(18, 0.9, 1.02),
      backgroundColor: Palette.surface,
      borderWidth: 1,
      borderColor: Palette.line,
      paddingHorizontal: scale(18, 0.88, 1),
      paddingVertical: vertical(18, 0.92, 1.02),
      gap: vertical(14, 0.92, 1.02),
    },
    bigSectionTitle: {
      color: Palette.text,
      fontFamily: Fonts.display,
      fontSize: scale(22, 0.92, 1.02),
      lineHeight: scale(28, 0.92, 1.02),
      textAlign: 'right',
    },
    techniqueBlock: {
      borderRadius: scale(16, 0.9, 1.02),
      paddingHorizontal: scale(16, 0.88, 1),
      paddingVertical: vertical(16, 0.92, 1.02),
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: scale(14, 0.84, 1),
    },
    techniqueBlockGreen: {
      backgroundColor: '#1D2B23',
      borderWidth: 1,
      borderColor: '#234A33',
    },
    techniqueBlockAmber: {
      backgroundColor: '#382B1F',
      borderWidth: 1,
      borderColor: '#7A5612',
    },
    techniqueIconWrap: {
      width: scale(44, 0.88, 1),
      height: scale(44, 0.88, 1),
      borderRadius: scale(12, 0.88, 1),
      alignItems: 'center',
      justifyContent: 'center',
    },
    techniqueIconWrapGreen: {
      backgroundColor: '#1D4C2C',
    },
    techniqueIconWrapAmber: {
      backgroundColor: '#5A3E16',
    },
    techniqueCopy: {
      flex: 1,
      minWidth: 0,
      gap: vertical(8, 0.92, 1.02),
    },
    techniqueLabel: {
      fontFamily: Fonts.display,
      fontSize: scale(13, 0.9, 1),
      lineHeight: scale(16, 0.9, 1),
      letterSpacing: 1.1,
      textTransform: 'uppercase',
      textAlign: 'right',
    },
    techniqueLabelGreen: {
      color: '#9BC79B',
    },
    techniqueLabelAmber: {
      color: '#E0B161',
    },
    techniqueBody: {
      color: Palette.text,
      fontFamily: Fonts.sans,
      fontSize: scale(15.5, 0.92, 1.02),
      lineHeight: scale(24, 0.94, 1.04),
      textAlign: 'right',
    },
    focusCard: {
      borderRadius: scale(18, 0.9, 1.02),
      backgroundColor: '#23090B',
      borderWidth: 1,
      borderColor: '#5A1014',
      paddingHorizontal: scale(18, 0.88, 1),
      paddingVertical: vertical(18, 0.92, 1.02),
      gap: vertical(14, 0.92, 1.02),
    },
    focusTitle: {
      color: Palette.text,
      fontFamily: Fonts.display,
      fontSize: scale(21, 0.92, 1.02),
      lineHeight: scale(26, 0.92, 1.02),
      textAlign: 'right',
    },
    focusBody: {
      color: Palette.text,
      fontFamily: Fonts.display,
      fontSize: scale(16, 0.92, 1.02),
      lineHeight: scale(28, 0.94, 1.04),
      textAlign: 'right',
    },
    quickTipsSection: {
      gap: vertical(14, 0.92, 1.02),
    },
    quickTipsHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: scale(10, 0.84, 1),
    },
    quickTipsRow: {
      gap: scale(12, 0.84, 1),
      paddingRight: scale(30, 0.84, 1),
    },
    tipCard: {
      width: scale(310, 0.84, 1),
      borderRadius: scale(18, 0.9, 1.02),
      backgroundColor: Palette.surface,
      borderWidth: 1,
      borderColor: Palette.line,
      paddingHorizontal: scale(18, 0.88, 1),
      paddingVertical: vertical(18, 0.92, 1.02),
      gap: vertical(12, 0.92, 1.02),
    },
    tipTitle: {
      color: Palette.accent,
      fontFamily: Fonts.display,
      fontSize: scale(14, 0.92, 1.02),
      lineHeight: scale(18, 0.92, 1.02),
      textAlign: 'right',
    },
    tipBody: {
      color: Palette.text,
      fontFamily: Fonts.sans,
      fontSize: scale(15.5, 0.92, 1.02),
      lineHeight: scale(25, 0.94, 1.04),
      textAlign: 'right',
    },
    listCard: {
      borderRadius: scale(18, 0.9, 1.02),
      backgroundColor: Palette.surface,
      borderWidth: 1,
      borderColor: Palette.line,
      paddingHorizontal: scale(18, 0.88, 1),
      paddingVertical: vertical(18, 0.92, 1.02),
      gap: vertical(14, 0.92, 1.02),
    },
    listWrap: {
      gap: vertical(12, 0.92, 1.02),
    },
    listRow: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: scale(12, 0.84, 1),
    },
    listText: {
      flex: 1,
      color: Palette.text,
      fontFamily: Fonts.sans,
      fontSize: scale(15.5, 0.92, 1.02),
      lineHeight: scale(25, 0.94, 1.04),
      textAlign: 'right',
    },
    compatibilityCard: {
      borderRadius: scale(18, 0.9, 1.02),
      backgroundColor: Palette.surface,
      borderWidth: 1,
      borderColor: Palette.line,
      paddingHorizontal: scale(18, 0.88, 1),
      paddingVertical: vertical(18, 0.92, 1.02),
      gap: vertical(16, 0.92, 1.02),
    },
    compatibilityRow: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: scale(14, 0.84, 1),
    },
    compatibilityIconWrap: {
      width: scale(52, 0.88, 1),
      height: scale(52, 0.88, 1),
      borderRadius: scale(14, 0.88, 1),
      alignItems: 'center',
      justifyContent: 'center',
    },
    compatibilityHeartWrap: {
      backgroundColor: '#3F2228',
    },
    compatibilityGrowthWrap: {
      backgroundColor: '#203528',
    },
    compatibilityCopy: {
      flex: 1,
      minWidth: 0,
      gap: vertical(8, 0.92, 1.02),
    },
    compatibilityLabelRed: {
      color: '#FF6B74',
      fontFamily: Fonts.display,
      fontSize: scale(13, 0.9, 1),
      lineHeight: scale(16, 0.9, 1),
      letterSpacing: 1.1,
      textAlign: 'right',
    },
    compatibilityLabelGreen: {
      color: Palette.success,
      fontFamily: Fonts.display,
      fontSize: scale(13, 0.9, 1),
      lineHeight: scale(16, 0.9, 1),
      letterSpacing: 1.1,
      textAlign: 'right',
    },
    compatibilityBody: {
      color: Palette.text,
      fontFamily: Fonts.sans,
      fontSize: scale(15.5, 0.92, 1.02),
      lineHeight: scale(25, 0.94, 1.04),
      textAlign: 'right',
    },
    shareBarWrap: {
      position: 'absolute',
      left: scale(20, 0.88, 1),
      right: scale(20, 0.88, 1),
    },
    shareBar: {
      borderRadius: scale(18, 0.9, 1.02),
      backgroundColor: Palette.surface,
      borderWidth: 1,
      borderColor: Palette.line,
      paddingHorizontal: scale(20, 0.88, 1),
      paddingVertical: vertical(18, 0.92, 1.02),
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: scale(16, 0.84, 1),
    },
    shareBarCopy: {
      flex: 1,
      minWidth: 0,
      gap: vertical(6, 0.92, 1.02),
    },
    shareBarTitle: {
      color: Palette.text,
      fontFamily: Fonts.display,
      fontSize: scale(17, 0.92, 1.02),
      lineHeight: scale(21, 0.92, 1.02),
      textAlign: 'right',
    },
    shareBarSubtitle: {
      color: Palette.textMuted,
      fontFamily: Fonts.sans,
      fontSize: scale(14.5, 0.92, 1.02),
      lineHeight: scale(18, 0.92, 1.02),
      textAlign: 'right',
    },
    shareFab: {
      width: scale(48, 0.88, 1),
      height: scale(48, 0.88, 1),
      borderRadius: scale(24, 0.88, 1),
      backgroundColor: Palette.accent,
      alignItems: 'center',
      justifyContent: 'center',
      flexShrink: 0,
    },
  });
}
