import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { Image } from 'expo-image';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { useSession } from '@/components/session-context';
import { CircularScoreRing } from '@/components/ui/circular-score-ring';
import { ScalePressable } from '@/components/ui/scale-pressable';
import { Fonts, Palette } from '@/constants/theme';
import { useResponsiveMetrics } from '@/utils/responsive';
import { getRosterPersonDetail, PersistedRosterPersonDetail } from '@/utils/roster-service';

export default function RosterPersonScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { personId } = useLocalSearchParams<{ personId?: string }>();
  const { user } = useSession();
  const ui = useResponsiveMetrics();
  const styles = getStyles(ui.scale, ui.vertical);
  const [detail, setDetail] = useState<PersistedRosterPersonDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let isMounted = true;

    async function loadDetail() {
      if (!personId || !user?.id) {
        if (isMounted) {
          setError('לא ניתן לטעון את פריט הרוסטר.');
          setIsLoading(false);
        }
        return;
      }

      setIsLoading(true);
      setError(null);

      try {
        const nextDetail = await getRosterPersonDetail(personId, user.id);

        if (!isMounted) {
          return;
        }

        if (!nextDetail) {
          setError('פריט הרוסטר הזה כבר לא קיים.');
          setDetail(null);
        } else {
          setDetail(nextDetail);
        }
      } catch {
        if (isMounted) {
          setError('לא ניתן לטעון את פריט הרוסטר כרגע.');
          setDetail(null);
        }
      } finally {
        if (isMounted) {
          setIsLoading(false);
        }
      }
    }

    void loadDetail();

    return () => {
      isMounted = false;
    };
  }, [personId, user?.id]);

  const sections = useMemo(() => {
    if (!detail) {
      return [];
    }

    const { run } = detail;

    return [
      {
        body: detail.person.insight,
        title: 'התובנה של Chatmen',
      },
      {
        body: run.analysis.summary,
        title: 'תמונה כללית',
      },
      {
        body: run.detail.strongest.description,
        title: run.detail.strongest.title || 'מה עובד טוב',
      },
      {
        body: run.detail.roomToGrow.description,
        title: run.detail.roomToGrow.title || 'מה לשפר',
      },
      {
        body: run.detail.focus,
        title: 'פוקוס להמשך',
      },
    ].filter((section) => section.body.trim());
  }, [detail]);

  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
        <View style={styles.screen}>
          <View style={styles.header}>
            <ScalePressable onPress={() => router.back()} scaleTo={0.92} style={styles.headerButton}>
              <MaterialIcons name="arrow-forward" size={ui.scale(24)} color={Palette.text} />
            </ScalePressable>
            <Text numberOfLines={1} style={styles.headerTitle}>
              פרטי רוסטר
            </Text>
            <View style={styles.headerSpacer} />
          </View>

          {isLoading ? (
            <View style={styles.stateWrap}>
              <ActivityIndicator color={Palette.accent} size="small" />
            </View>
          ) : error || !detail ? (
            <View style={styles.stateWrap}>
              <Text style={styles.stateTitle}>פריט הרוסטר לא זמין</Text>
              <Text style={styles.stateText}>{error || 'לא נמצא פריט כזה.'}</Text>
            </View>
          ) : (
            <>
              <ScrollView
                showsVerticalScrollIndicator={false}
                contentContainerStyle={[
                  styles.scrollContent,
                  {
                    paddingBottom: Math.max(
                      ui.vertical(118, 0.92, 1.06),
                      insets.bottom + ui.vertical(92, 0.92, 1.06)
                    ),
                  },
                ]}>
                <View style={styles.heroCard}>
                  <Image
                    source={{ uri: detail.person.screenshot.uri }}
                    contentFit="contain"
                    style={styles.heroImage}
                  />
                </View>

                <View style={styles.identityCard}>
                  <View style={styles.identityCopy}>
                    <Text style={styles.name}>{detail.person.name}</Text>
                    <Text style={styles.subtitle}>
                      {`תמונה ${detail.person.orderIndex + 1} מתוך ${detail.run.people.length}`}
                    </Text>
                  </View>

                  <CircularScoreRing
                    score={detail.run.analysis.score}
                    size={ui.scale(92, 0.9, 1)}
                    stroke={ui.scale(9, 0.92, 1.02)}
                    trend={detail.run.analysis.trend}
                  />
                </View>

                <View style={styles.metaCard}>
                  <Text style={styles.metaTitle}>{detail.run.analysis.archetype}</Text>
                  <Text style={styles.metaBody}>{detail.run.detail.hint || detail.run.analysis.summary}</Text>
                </View>

                {sections.map((section) => (
                  <View key={section.title} style={styles.sectionCard}>
                    <Text style={styles.sectionTitle}>{section.title}</Text>
                    <Text style={styles.sectionBody}>{section.body}</Text>
                  </View>
                ))}
              </ScrollView>

              <View
                style={[
                  styles.footerBarWrap,
                  {
                    bottom: Math.max(
                      ui.vertical(14, 0.92, 1.04),
                      insets.bottom + ui.vertical(6, 0.92, 1.04)
                    ),
                  },
                ]}>
                <View style={styles.footerBar}>
                  <View style={styles.footerCopy}>
                    <Text style={styles.footerTitle}>חזרה לרוסטר</Text>
                    <Text style={styles.footerText}>
                      אפשר להמשיך לעבור על שאר הניתוחים מהצילומים.
                    </Text>
                  </View>
                  <ScalePressable onPress={() => router.back()} scaleTo={0.92} style={styles.footerFab}>
                    <MaterialIcons name="chevron-left" size={ui.scale(24)} color={Palette.text} />
                  </ScalePressable>
                </View>
              </View>
            </>
          )}
        </View>
      </SafeAreaView>
    </>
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
      paddingHorizontal: scale(14, 0.88, 1),
      borderBottomWidth: 1,
      borderBottomColor: Palette.line,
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
      flex: 1,
      color: Palette.text,
      fontFamily: Fonts.display,
      fontSize: scale(18, 0.92, 1.02),
      lineHeight: scale(22, 0.92, 1.02),
      textAlign: 'center',
    },
    headerSpacer: {
      width: scale(36, 0.88, 1),
      height: scale(36, 0.88, 1),
    },
    stateWrap: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: scale(28, 0.88, 1),
      gap: vertical(10, 0.92, 1.02),
    },
    stateTitle: {
      color: Palette.text,
      fontFamily: Fonts.display,
      fontSize: scale(22, 0.92, 1.02),
      lineHeight: scale(26, 0.92, 1.02),
      textAlign: 'center',
    },
    stateText: {
      color: Palette.textMuted,
      fontFamily: Fonts.sans,
      fontSize: scale(15, 0.92, 1.02),
      lineHeight: scale(22, 0.92, 1.04),
      textAlign: 'center',
    },
    scrollContent: {
      paddingHorizontal: scale(18, 0.88, 1),
      paddingTop: vertical(18, 0.92, 1.02),
      gap: vertical(16, 0.92, 1.02),
    },
    heroCard: {
      borderRadius: scale(24, 0.9, 1.02),
      backgroundColor: Palette.surface,
      borderWidth: 1,
      borderColor: Palette.line,
      overflow: 'hidden',
      minHeight: vertical(280, 0.84, 1),
      alignItems: 'center',
      justifyContent: 'center',
      padding: scale(12, 0.88, 1),
    },
    heroImage: {
      width: '100%',
      height: vertical(320, 0.84, 1),
      borderRadius: scale(16, 0.88, 1),
      backgroundColor: '#151518',
    },
    identityCard: {
      borderRadius: scale(20, 0.9, 1.02),
      backgroundColor: Palette.surface,
      borderWidth: 1,
      borderColor: Palette.line,
      paddingHorizontal: scale(16, 0.88, 1),
      paddingVertical: vertical(16, 0.92, 1.02),
      flexDirection: 'row',
      alignItems: 'center',
      gap: scale(14, 0.84, 1),
    },
    identityCopy: {
      flex: 1,
      minWidth: 0,
      gap: vertical(4, 0.92, 1.02),
    },
    name: {
      color: Palette.text,
      fontFamily: Fonts.display,
      fontSize: scale(24, 0.92, 1.02),
      lineHeight: scale(29, 0.92, 1.02),
      textAlign: 'right',
    },
    subtitle: {
      color: Palette.textMuted,
      fontFamily: Fonts.sans,
      fontSize: scale(14, 0.92, 1.02),
      lineHeight: scale(18, 0.92, 1.02),
      textAlign: 'right',
    },
    metaCard: {
      borderRadius: scale(18, 0.9, 1.02),
      backgroundColor: Palette.surface,
      borderWidth: 1,
      borderColor: '#4B2020',
      paddingHorizontal: scale(16, 0.88, 1),
      paddingVertical: vertical(16, 0.92, 1.02),
      gap: vertical(8, 0.92, 1.02),
    },
    metaTitle: {
      color: Palette.text,
      fontFamily: Fonts.display,
      fontSize: scale(18, 0.92, 1.02),
      lineHeight: scale(22, 0.92, 1.02),
      textAlign: 'right',
    },
    metaBody: {
      color: Palette.textMuted,
      fontFamily: Fonts.sans,
      fontSize: scale(15, 0.92, 1.02),
      lineHeight: scale(22, 0.92, 1.04),
      textAlign: 'right',
    },
    sectionCard: {
      borderRadius: scale(18, 0.9, 1.02),
      backgroundColor: Palette.surface,
      borderWidth: 1,
      borderColor: Palette.line,
      paddingHorizontal: scale(16, 0.88, 1),
      paddingVertical: vertical(16, 0.92, 1.02),
      gap: vertical(8, 0.92, 1.02),
    },
    sectionTitle: {
      color: Palette.text,
      fontFamily: Fonts.display,
      fontSize: scale(17, 0.92, 1.02),
      lineHeight: scale(21, 0.92, 1.02),
      textAlign: 'right',
    },
    sectionBody: {
      color: Palette.textMuted,
      fontFamily: Fonts.sans,
      fontSize: scale(15, 0.92, 1.02),
      lineHeight: scale(23, 0.92, 1.04),
      textAlign: 'right',
    },
    footerBarWrap: {
      position: 'absolute',
      left: scale(16, 0.88, 1),
      right: scale(16, 0.88, 1),
    },
    footerBar: {
      borderRadius: scale(18, 0.9, 1.02),
      backgroundColor: Palette.surface,
      borderWidth: 1,
      borderColor: Palette.line,
      paddingLeft: scale(18, 0.88, 1),
      paddingRight: scale(12, 0.88, 1),
      paddingVertical: vertical(14, 0.92, 1.02),
      flexDirection: 'row',
      alignItems: 'center',
      gap: scale(12, 0.84, 1),
    },
    footerCopy: {
      flex: 1,
      minWidth: 0,
      gap: vertical(4, 0.92, 1.02),
    },
    footerTitle: {
      color: Palette.text,
      fontFamily: Fonts.display,
      fontSize: scale(18, 0.92, 1.02),
      lineHeight: scale(22, 0.92, 1.02),
      textAlign: 'right',
    },
    footerText: {
      color: Palette.textMuted,
      fontFamily: Fonts.sans,
      fontSize: scale(14, 0.92, 1.02),
      lineHeight: scale(18, 0.92, 1.02),
      textAlign: 'right',
    },
    footerFab: {
      width: scale(52, 0.9, 1),
      height: scale(52, 0.9, 1),
      borderRadius: scale(26, 0.9, 1),
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: Palette.accent,
    },
  });
}
