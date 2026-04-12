import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Swipeable } from 'react-native-gesture-handler';

import { AppScreen } from '@/components/app-screen';
import { useRosterProfile } from '@/components/roster-profile-context';
import { useSession } from '@/components/session-context';
import { CircularScoreRing } from '@/components/ui/circular-score-ring';
import { FloatingLoop } from '@/components/ui/floating-loop';
import { Reveal } from '@/components/ui/reveal';
import { ScalePressable } from '@/components/ui/scale-pressable';
import { rosterFeatures } from '@/constants/mock-data';
import { Fonts, Palette } from '@/constants/theme';
import { PickedDeviceImage, pickImagesFromDevice } from '@/utils/device-gallery';
import { useResponsiveMetrics } from '@/utils/responsive';
import {
  requestRosterAnalysis,
  RosterAnalysisResult,
} from '@/utils/roster-analysis';
import { buildRosterProfileDetail } from '@/utils/roster-profile';
import {
  deleteRosterPerson,
  getLatestRosterRun,
  PersistedRosterPerson,
  PersistedRosterRun,
  saveRosterRun,
} from '@/utils/roster-service';
import { Image } from 'expo-image';

const ANALYSIS_STEPS = [
  { key: 'upload', label: 'העלאה', progress: 16, status: 'מעלה צילומי מסך...' },
  { key: 'process', label: 'עיבוד', progress: 46, status: 'מעבד את צילומי המסך שלך...' },
  { key: 'analyze', label: 'ניתוח', progress: 74, status: 'מנתח את הסגנון שלך...' },
  { key: 'score', label: 'ציון', progress: 100, status: 'מחשב את ציון הריז שלך...' },
] as const;

type AnalysisStepKey = (typeof ANALYSIS_STEPS)[number]['key'];

export default function RosterScreen() {
  const router = useRouter();
  const { user } = useSession();
  const { clearLatestRosterProfile, setLatestRosterProfile } = useRosterProfile();
  const ui = useResponsiveMetrics();
  const styles = getStyles(ui.scale, ui.vertical);
  const analysisRunIdRef = useRef(0);
  const [selectedScreenshots, setSelectedScreenshots] = useState<PickedDeviceImage[]>([]);
  const [resultItems, setResultItems] = useState<PersistedRosterPerson[]>([]);
  const [analysisStep, setAnalysisStep] = useState<AnalysisStepKey | null>(null);
  const [analysisProgress, setAnalysisProgress] = useState(0);
  const [analysisResult, setAnalysisResult] = useState<RosterAnalysisResult | null>(null);
  const [analysisError, setAnalysisError] = useState<string | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [isLoadingStoredRun, setIsLoadingStoredRun] = useState(true);
  const [deletingPersonId, setDeletingPersonId] = useState<string | null>(null);
  const thumbnailItems = useMemo(() => selectedScreenshots, [selectedScreenshots]);
  const currentStepIndex = Math.max(
    0,
    ANALYSIS_STEPS.findIndex((step) => step.key === analysisStep)
  );

  const applyPersistedRun = useCallback(
    (run: PersistedRosterRun | null) => {
      if (!run || !run.people.length) {
        setAnalysisResult(null);
        setResultItems([]);
        setSelectedScreenshots([]);
        clearLatestRosterProfile();
        return;
      }

      const nextScreenshots = run.people.map((person) => person.screenshot);
      const nextAnalysis: RosterAnalysisResult = {
        ...run.analysis,
        people: run.people.map((person) => ({
          imageIndex: person.orderIndex + 1,
          id: person.id,
          insight: person.insight,
          name: person.name,
        })),
      };

      setAnalysisResult(nextAnalysis);
      setResultItems(run.people);
      setSelectedScreenshots(nextScreenshots);
      setLatestRosterProfile({
        analysis: nextAnalysis,
        detail: run.detail,
        screenshots: nextScreenshots,
      });
    },
    [clearLatestRosterProfile, setLatestRosterProfile]
  );

  useEffect(() => {
    return () => {
      analysisRunIdRef.current += 1;
    };
  }, []);

  useEffect(() => {
    let isMounted = true;

    async function loadLatestRoster() {
      if (!user?.id) {
        applyPersistedRun(null);
        setIsLoadingStoredRun(false);
        return;
      }

      setIsLoadingStoredRun(true);

      try {
        const latestRun = await getLatestRosterRun(user.id);

        if (!isMounted) {
          return;
        }

        applyPersistedRun(latestRun);
        setAnalysisError(null);
      } catch {
        if (!isMounted) {
          return;
        }

        applyPersistedRun(null);
        setAnalysisError('לא ניתן לטעון את הרוסטר השמור כרגע.');
      } finally {
        if (isMounted) {
          setIsLoadingStoredRun(false);
        }
      }
    }

    void loadLatestRoster();

    return () => {
      isMounted = false;
    };
  }, [applyPersistedRun, user?.id]);

  const runRosterAnalysis = useCallback(
    async (pickedImages: PickedDeviceImage[]) => {
      const runId = analysisRunIdRef.current + 1;
      analysisRunIdRef.current = runId;

      setSelectedScreenshots(pickedImages);
      setAnalysisResult(null);
      setAnalysisError(null);
      setIsAnalyzing(true);
      setAnalysisStep('upload');
      setAnalysisProgress(ANALYSIS_STEPS[0].progress);

      const analysisPromise = requestRosterAnalysis({
        screenshots: pickedImages,
        userName: user?.name || 'שם',
      });

      await delay(760);
      if (analysisRunIdRef.current !== runId) {
        return;
      }

      setAnalysisStep('process');
      setAnalysisProgress(ANALYSIS_STEPS[1].progress);

      await delay(840);
      if (analysisRunIdRef.current !== runId) {
        return;
      }

      setAnalysisStep('analyze');
      setAnalysisProgress(ANALYSIS_STEPS[2].progress);

      try {
        const result = await analysisPromise;
        if (analysisRunIdRef.current !== runId) {
          return;
        }

        setAnalysisStep('score');
        setAnalysisProgress(ANALYSIS_STEPS[3].progress);

        await delay(720);
        if (analysisRunIdRef.current !== runId) {
          return;
        }

        const detail = buildRosterProfileDetail(result, pickedImages);

        if (user?.id) {
          const savedRun = await saveRosterRun({
            analysis: result,
            detail,
            screenshots: pickedImages,
            userId: user.id,
          });

          if (analysisRunIdRef.current !== runId) {
            return;
          }

          applyPersistedRun(savedRun);
        } else {
          const fallbackPeople = pickedImages.map((image, index) => ({
            id: result.people[index]?.id ?? image.id,
            insight: result.people[index]?.insight ?? '',
            name: result.people[index]?.name ?? `אדם ${index + 1}`,
            orderIndex: index,
            screenshot: {
              ...image,
              storagePath: image.id,
            },
          }));

          applyPersistedRun({
            analysis: result,
            createdAt: new Date().toISOString(),
            detail,
            id: 'local-roster-run',
            people: fallbackPeople,
            updatedAt: new Date().toISOString(),
          });
        }

        setIsAnalyzing(false);
      } catch {
        if (analysisRunIdRef.current !== runId) {
          return;
        }

        setIsAnalyzing(false);
        setAnalysisStep(null);
        setAnalysisProgress(0);
        setAnalysisError('לא ניתן לשמור את ניתוח הרוסטר כרגע.');
      }
    },
    [applyPersistedRun, user?.id, user?.name]
  );

  const handlePickScreenshots = useCallback(async () => {
    const pickedImages = await pickImagesFromDevice({
      includeBase64: true,
      maxSelection: 10,
      quality: 0.72,
    });

    if (!pickedImages?.length) {
      return;
    }

    void runRosterAnalysis(pickedImages);
  }, [runRosterAnalysis]);

  async function handleShare() {
    if (!analysisResult) {
      return;
    }

    try {
      await Share.share({
        message: `ציון הריז שלי ב-Chatmen הוא ${analysisResult.score}. ${analysisResult.archetype}. ${analysisResult.summary}`,
      });
    } catch {
      Alert.alert('צאטמן', 'לא ניתן לפתוח את חלון השיתוף.');
    }
  }

  function handleOpenFullProfile() {
    if (!analysisResult) {
      return;
    }

    const nextScreenshots = resultItems.length
      ? resultItems.map((item) => item.screenshot)
      : selectedScreenshots;

    setLatestRosterProfile({
      analysis: analysisResult,
      detail: buildRosterProfileDetail(analysisResult, nextScreenshots),
      screenshots: nextScreenshots,
    });
    router.push('/roster-profile');
  }

  const handleDeletePerson = useCallback(
    async (personId: string) => {
      if (!analysisResult) {
        return;
      }

      const previousItems = resultItems;
      const nextItems = previousItems.filter((item) => item.id !== personId);
      const nextScreenshots = nextItems.map((item) => item.screenshot);
      const nextAnalysis =
        nextItems.length > 0
          ? {
              ...analysisResult,
              people: nextItems.map((item) => ({
                imageIndex: item.orderIndex + 1,
                id: item.id,
                insight: item.insight,
                name: item.name,
              })),
            }
          : null;

      setDeletingPersonId(personId);
      setResultItems(nextItems);
      setSelectedScreenshots(nextScreenshots);
      setAnalysisResult(nextAnalysis);

      if (nextAnalysis) {
        setLatestRosterProfile({
          analysis: nextAnalysis,
          detail: buildRosterProfileDetail(nextAnalysis, nextScreenshots),
          screenshots: nextScreenshots,
        });
      } else {
        clearLatestRosterProfile();
      }

      try {
        if (user?.id) {
          await deleteRosterPerson(personId, user.id);
        }
      } catch {
        setResultItems(previousItems);
        setSelectedScreenshots(previousItems.map((item) => item.screenshot));
        setAnalysisResult(analysisResult);
        setLatestRosterProfile({
          analysis: analysisResult,
          detail: buildRosterProfileDetail(
            analysisResult,
            previousItems.map((item) => item.screenshot)
          ),
          screenshots: previousItems.map((item) => item.screenshot),
        });
        Alert.alert('צאטמן', 'לא ניתן למחוק את פריט הרוסטר כרגע.');
      } finally {
        setDeletingPersonId(null);
      }
    },
    [
      analysisResult,
      clearLatestRosterProfile,
      resultItems,
      setLatestRosterProfile,
      user?.id,
    ]
  );

  return (
    <AppScreen contentStyle={styles.screenContent}>
      <Text style={styles.pageTitle}>רוסטר</Text>
      <Text style={styles.pageSubtitle}>ניתוח השיחות שלך</Text>

      {analysisError ? <Text style={styles.errorText}>{analysisError}</Text> : null}

      {isAnalyzing ? (
        <Reveal delay={80} duration={360} from="bottom">
          <View style={styles.progressCard}>
            <View style={styles.progressSpinnerWrap}>
              <ActivityIndicator color={Palette.accent} size="small" />
            </View>

            <Text style={styles.progressTitle}>
              {ANALYSIS_STEPS[currentStepIndex]?.status || ANALYSIS_STEPS[0].status}
            </Text>

            <View style={styles.progressTrack}>
              <View style={[styles.progressFill, { width: `${analysisProgress}%` }]} />
            </View>

            <View style={styles.progressMetaRow}>
              {ANALYSIS_STEPS.map((step, index) => {
                const isComplete = index < currentStepIndex;
                const isCurrent = index === currentStepIndex;

                return (
                  <View key={step.key} style={styles.progressMetaItem}>
                    <View
                      style={[
                        styles.progressDot,
                        isComplete && styles.progressDotComplete,
                        isCurrent && styles.progressDotCurrent,
                      ]}
                    />
                    <Text
                      style={[
                        styles.progressMetaLabel,
                        isComplete && styles.progressMetaLabelComplete,
                        isCurrent && styles.progressMetaLabelCurrent,
                      ]}>
                      {step.label}
                    </Text>
                  </View>
                );
              })}
            </View>

            {currentStepIndex >= 1 ? (
              <View style={styles.progressRosterBlock}>
                <Text style={styles.progressRosterText}>מנתח ({thumbnailItems.length})</Text>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.progressRosterRow}>
                  {thumbnailItems.map((image, index) => (
                    <View key={image.id} style={styles.progressRosterChip}>
                      <Image
                        source={{ uri: image.uri }}
                        contentFit="cover"
                        style={styles.progressRosterThumb}
                      />
                      <Text style={styles.progressRosterChipLabel}>{`אדם ${index + 1}`}</Text>
                      <View style={styles.progressRosterCheck}>
                        <MaterialIcons name="check" size={ui.scale(12)} color={Palette.text} />
                      </View>
                    </View>
                  ))}
                </ScrollView>
              </View>
            ) : null}
          </View>
        </Reveal>
      ) : analysisResult ? (
        <View style={styles.resultWrap}>
          <Reveal delay={80} duration={360} from="bottom">
            <ScalePressable onPress={handlePickScreenshots} style={styles.addMoreButton}>
              <MaterialIcons name="add-photo-alternate" size={ui.scale(22)} color={Palette.accent} />
              <Text style={styles.addMoreButtonText}>הוספת צילומי מסך</Text>
            </ScalePressable>
          </Reveal>

          <Reveal delay={130} duration={380} from="bottom">
            <View style={styles.scoreCard}>
              <View style={styles.scoreCardHeader}>
                <Text style={styles.scoreCardTitle}>ציון הריז שלך</Text>
                <ScalePressable onPress={handleShare} style={styles.shareButton}>
                  <MaterialIcons name="share" size={ui.scale(16)} color={Palette.text} />
                  <Text style={styles.shareButtonText}>שיתוף</Text>
                </ScalePressable>
              </View>

              <View style={styles.scoreCardBody}>
                <CircularScoreRing
                  score={analysisResult.score}
                  size={ui.scale(106, 0.9, 1)}
                  stroke={ui.scale(10, 0.92, 1.04)}
                  trend={analysisResult.trend}
                />

                <View style={styles.scoreCopy}>
                  <Text style={styles.scoreArchetype}>{analysisResult.archetype}</Text>
                  <Text style={styles.scoreSummary} numberOfLines={3}>
                    {analysisResult.summary}
                  </Text>
                </View>
              </View>

              <View style={styles.scoreCardDivider} />

              <ScalePressable
                onPress={handleOpenFullProfile}
                style={styles.fullProfileButton}>
                <Text style={styles.fullProfileText}>לצפייה בפרופיל המלא</Text>
                <MaterialIcons name="chevron-left" size={ui.scale(18)} color={Palette.textMuted} />
              </ScalePressable>
            </View>
          </Reveal>

          <View style={styles.personList}>
            {resultItems.map((item, index) => {
              return (
                <Reveal
                  key={item.id}
                  delay={190 + index * 60}
                  duration={380}
                  from="bottom">
                  <SwipeableRosterPersonCard
                    deleting={deletingPersonId === item.id}
                    item={item}
                    onDelete={() => void handleDeletePerson(item.id)}
                    onPress={() =>
                      router.push({
                        pathname: '/roster-person/[personId]',
                        params: { personId: item.id },
                      })
                    }
                    styles={styles}
                    uiScale={ui.scale}
                  />
                </Reveal>
              );
            })}
          </View>
        </View>
      ) : isLoadingStoredRun ? (
        <View style={styles.idleLoadingWrap}>
          <ActivityIndicator color={Palette.accent} size="small" />
        </View>
      ) : (
        <View style={styles.idleWrap}>
          <Reveal delay={40} duration={420} from="bottom">
            <FloatingLoop amplitude={6} duration={3000}>
              <View style={styles.heroIconCircle}>
                <MaterialIcons name="photo-library" size={ui.scale(52)} color={Palette.accent} />
              </View>
            </FloatingLoop>
          </Reveal>

          <Reveal delay={90} duration={360} from="bottom">
            <Text style={styles.idleTitle}>ניתוח השיחות שלך</Text>
          </Reveal>

          <Reveal delay={130} duration={360} from="bottom">
            <Text style={styles.idleSubtitle}>
              העלו צילומי מסך של שיחות כדי לקבל ציון ריז ותובנות מותאמות אישית.
            </Text>
          </Reveal>

          <Reveal delay={190} duration={360} from="bottom" style={styles.primaryButtonReveal}>
            <ScalePressable onPress={handlePickScreenshots} style={styles.primaryButton}>
              <MaterialIcons name="photo-library" size={ui.scale(22)} color={Palette.text} />
              <Text style={styles.primaryButtonText}>בחירת צילומי מסך</Text>
            </ScalePressable>
          </Reveal>

          <Reveal delay={240} duration={360} from="bottom">
            <Text style={styles.helperText}>עד 10 צילומי מסך</Text>
          </Reveal>

          <View style={styles.featureRow}>
            {rosterFeatures.map((feature, index) => (
              <Reveal
                key={feature.label}
                delay={300 + index * 70}
                duration={360}
                from="bottom"
                style={styles.featureSlot}>
                <View style={styles.featureItem}>
                  <View style={styles.featureIconWrap}>
                    <MaterialIcons name={feature.icon} size={ui.scale(24)} color={Palette.accent} />
                  </View>
                  <Text style={styles.featureLabel}>{feature.label}</Text>
                </View>
              </Reveal>
            ))}
          </View>
        </View>
      )}
    </AppScreen>
  );
}

function SwipeableRosterPersonCard({
  deleting,
  item,
  onDelete,
  onPress,
  styles,
  uiScale,
}: {
  deleting: boolean;
  item: PersistedRosterPerson;
  onDelete: () => void;
  onPress: () => void;
  styles: ReturnType<typeof getStyles>;
  uiScale: (size: number, minFactor?: number, maxFactor?: number) => number;
}) {
  const swipeableRef = useRef<Swipeable | null>(null);

  return (
    <Swipeable
      ref={swipeableRef}
      friction={1.8}
      overshootLeft={false}
      leftThreshold={44}
      renderLeftActions={() => (
        <ScalePressable
          disabled={deleting}
          onPress={() => {
            swipeableRef.current?.close();
            onDelete();
          }}
          style={[styles.personDeleteAction, deleting && styles.personDeleteActionDisabled]}>
          {deleting ? (
            <ActivityIndicator color={Palette.text} size="small" />
          ) : (
            <>
              <MaterialIcons name="delete-outline" size={uiScale(24)} color={Palette.text} />
              <Text style={styles.personDeleteActionText}>מחיקה</Text>
            </>
          )}
        </ScalePressable>
      )}>
      <ScalePressable disabled={deleting} onPress={onPress} style={styles.personCard}>
        <Image source={{ uri: item.screenshot.uri }} contentFit="cover" style={styles.personThumb} />
        <View style={styles.personCopy}>
          <Text style={styles.personName}>{item.name}</Text>
          <Text style={styles.personInsight}>{item.insight}</Text>
        </View>
        <MaterialIcons name="chevron-left" size={uiScale(18)} color={Palette.textMuted} />
      </ScalePressable>
    </Swipeable>
  );
}

function delay(ms: number) {
  return new Promise<void>((resolve) => {
    setTimeout(resolve, ms);
  });
}

function getStyles(
  scale: (size: number, minFactor?: number, maxFactor?: number) => number,
  vertical: (size: number, minFactor?: number, maxFactor?: number) => number
) {
  return StyleSheet.create({
    screenContent: {
      paddingBottom: vertical(138, 0.92, 1.06),
    },
    pageTitle: {
      color: Palette.text,
      fontFamily: Fonts.display,
      fontSize: scale(31, 0.84, 1.04),
      lineHeight: scale(36, 0.86, 1.04),
      textAlign: 'right',
    },
    pageSubtitle: {
      marginTop: vertical(6),
      color: Palette.textMuted,
      fontFamily: Fonts.sans,
      fontSize: scale(16, 0.92, 1.02),
      lineHeight: scale(23, 0.94, 1.04),
      textAlign: 'right',
    },
    errorText: {
      marginTop: vertical(12),
      color: Palette.accentStrong,
      fontFamily: Fonts.sans,
      fontSize: scale(13.5, 0.92, 1.02),
      lineHeight: scale(19, 0.92, 1.02),
      textAlign: 'right',
    },
    idleWrap: {
      alignItems: 'center',
      paddingTop: vertical(62, 0.88, 1.02),
      paddingHorizontal: scale(6),
    },
    idleLoadingWrap: {
      paddingTop: vertical(140, 0.9, 1.02),
      alignItems: 'center',
      justifyContent: 'center',
    },
    heroIconCircle: {
      width: scale(122, 0.88, 1),
      height: scale(122, 0.88, 1),
      borderRadius: scale(61, 0.88, 1),
      backgroundColor: Palette.surface,
      alignItems: 'center',
      justifyContent: 'center',
    },
    idleTitle: {
      marginTop: vertical(36, 0.9, 1.02),
      color: Palette.text,
      fontFamily: Fonts.display,
      fontSize: scale(27, 0.88, 1.04),
      lineHeight: scale(32, 0.9, 1.04),
      textAlign: 'center',
    },
    idleSubtitle: {
      marginTop: vertical(14, 0.92, 1.04),
      color: Palette.textMuted,
      fontFamily: Fonts.sans,
      fontSize: scale(16, 0.94, 1.02),
      lineHeight: scale(24, 0.94, 1.06),
      textAlign: 'center',
      maxWidth: scale(336, 0.88, 1),
    },
    primaryButtonReveal: {
      marginTop: vertical(38, 0.92, 1.02),
      width: '100%',
    },
    primaryButton: {
      width: '100%',
      height: scale(70, 0.88, 1),
      borderRadius: scale(18, 0.9, 1),
      backgroundColor: Palette.accent,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: scale(12, 0.88, 1),
    },
    primaryButtonText: {
      color: Palette.text,
      fontFamily: Fonts.display,
      fontSize: scale(18, 0.92, 1.02),
      lineHeight: scale(22, 0.92, 1.02),
      textAlign: 'right',
    },
    helperText: {
      marginTop: vertical(14),
      color: Palette.textMuted,
      fontFamily: Fonts.sans,
      fontSize: scale(14, 0.94, 1.02),
      lineHeight: scale(18, 0.94, 1.02),
      textAlign: 'right',
    },
    featureRow: {
      width: '100%',
      marginTop: vertical(44, 0.9, 1.02),
      flexDirection: 'row',
      justifyContent: 'space-around',
      alignItems: 'flex-start',
    },
    featureSlot: {
      width: scale(86, 0.88, 1),
    },
    featureItem: {
      alignItems: 'center',
      gap: vertical(10, 0.92, 1.02),
    },
    featureIconWrap: {
      width: scale(42),
      height: scale(42),
      borderRadius: scale(21),
      alignItems: 'center',
      justifyContent: 'center',
    },
    featureLabel: {
      color: Palette.textMuted,
      fontFamily: Fonts.sans,
      fontSize: scale(14, 0.94, 1.02),
      lineHeight: scale(18, 0.94, 1.02),
      textAlign: 'center',
    },
    progressCard: {
      marginTop: vertical(56, 0.9, 1.04),
      borderRadius: scale(22, 0.9, 1.02),
      backgroundColor: Palette.surface,
      borderWidth: 1,
      borderColor: Palette.line,
      paddingHorizontal: scale(18, 0.88, 1),
      paddingTop: vertical(22, 0.9, 1.02),
      paddingBottom: vertical(18, 0.9, 1.02),
    },
    progressSpinnerWrap: {
      width: scale(42),
      height: scale(42),
      borderRadius: scale(21),
      alignItems: 'center',
      justifyContent: 'center',
      alignSelf: 'center',
      backgroundColor: '#232326',
    },
    progressTitle: {
      marginTop: vertical(22),
      color: Palette.text,
      fontFamily: Fonts.display,
      fontSize: scale(19, 0.92, 1.02),
      lineHeight: scale(24, 0.92, 1.02),
      textAlign: 'center',
    },
    progressTrack: {
      marginTop: vertical(20),
      width: '100%',
      height: vertical(6, 0.94, 1.02),
      borderRadius: 999,
      backgroundColor: '#353539',
      overflow: 'hidden',
    },
    progressFill: {
      height: '100%',
      borderRadius: 999,
      backgroundColor: Palette.accent,
    },
    progressMetaRow: {
      marginTop: vertical(18),
      flexDirection: 'row',
      justifyContent: 'space-between',
      gap: scale(10, 0.84, 1),
    },
    progressMetaItem: {
      flex: 1,
      alignItems: 'center',
      gap: vertical(8, 0.9, 1.02),
    },
    progressDot: {
      width: scale(10),
      height: scale(10),
      borderRadius: scale(5),
      backgroundColor: '#5A5A5F',
    },
    progressDotComplete: {
      backgroundColor: Palette.success,
    },
    progressDotCurrent: {
      backgroundColor: Palette.accent,
    },
    progressMetaLabel: {
      color: '#6C6C70',
      fontFamily: Fonts.display,
      fontSize: scale(12, 0.88, 1),
      lineHeight: scale(15, 0.88, 1),
      textAlign: 'right',
    },
    progressMetaLabelComplete: {
      color: Palette.success,
    },
    progressMetaLabelCurrent: {
      color: Palette.accent,
    },
    progressRosterBlock: {
      marginTop: vertical(18, 0.92, 1.02),
      gap: vertical(10, 0.92, 1.02),
    },
    progressRosterText: {
      color: Palette.textMuted,
      fontFamily: Fonts.sans,
      fontSize: scale(13.5, 0.92, 1.02),
      lineHeight: scale(18, 0.92, 1.02),
      textAlign: 'right',
    },
    progressRosterRow: {
      gap: scale(10, 0.84, 1),
      paddingRight: scale(8, 0.84, 1),
    },
    progressRosterChip: {
      minWidth: scale(108, 0.84, 1),
      paddingLeft: scale(8, 0.84, 1),
      paddingRight: scale(12, 0.84, 1),
      height: scale(42, 0.88, 1),
      borderRadius: scale(21, 0.88, 1),
      backgroundColor: Palette.surfaceElevated,
      flexDirection: 'row',
      alignItems: 'center',
      gap: scale(8, 0.84, 1),
    },
    progressRosterThumb: {
      width: scale(28, 0.88, 1),
      height: scale(28, 0.88, 1),
      borderRadius: scale(14, 0.88, 1),
      backgroundColor: '#101014',
    },
    progressRosterChipLabel: {
      flex: 1,
      color: Palette.text,
      fontFamily: Fonts.display,
      fontSize: scale(12.5, 0.88, 1),
      lineHeight: scale(15, 0.88, 1),
      textAlign: 'right',
    },
    progressRosterCheck: {
      width: scale(18, 0.88, 1),
      height: scale(18, 0.88, 1),
      borderRadius: scale(9, 0.88, 1),
      backgroundColor: Palette.success,
      alignItems: 'center',
      justifyContent: 'center',
    },
    resultWrap: {
      marginTop: vertical(24, 0.92, 1.02),
      gap: vertical(18, 0.92, 1.02),
    },
    addMoreButton: {
      height: scale(64, 0.9, 1),
      borderRadius: scale(18, 0.9, 1),
      borderWidth: 1,
      borderStyle: 'dashed',
      borderColor: '#3A3A3F',
      backgroundColor: Palette.surface,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: scale(10, 0.88, 1),
    },
    addMoreButtonText: {
      color: Palette.accent,
      fontFamily: Fonts.display,
      fontSize: scale(16, 0.92, 1.02),
      lineHeight: scale(20, 0.92, 1.02),
      textAlign: 'right',
    },
    scoreCard: {
      borderRadius: scale(22, 0.9, 1.02),
      backgroundColor: Palette.surface,
      borderWidth: 1,
      borderColor: Palette.line,
      paddingHorizontal: scale(18, 0.88, 1),
      paddingTop: vertical(18, 0.92, 1.02),
      paddingBottom: vertical(14, 0.92, 1.02),
    },
    scoreCardHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: scale(14, 0.84, 1),
    },
    scoreCardTitle: {
      color: Palette.text,
      fontFamily: Fonts.display,
      fontSize: scale(17.5, 0.92, 1.02),
      lineHeight: scale(22, 0.92, 1.02),
      textAlign: 'right',
    },
    shareButton: {
      height: scale(36, 0.88, 1),
      borderRadius: scale(18, 0.88, 1),
      backgroundColor: '#444448',
      paddingHorizontal: scale(14, 0.88, 1),
      flexDirection: 'row',
      alignItems: 'center',
      gap: scale(8, 0.88, 1),
    },
    shareButtonText: {
      color: Palette.text,
      fontFamily: Fonts.display,
      fontSize: scale(13, 0.9, 1),
      lineHeight: scale(16, 0.9, 1),
      textAlign: 'right',
    },
    scoreCardBody: {
      marginTop: vertical(18, 0.92, 1.02),
      flexDirection: 'row',
      alignItems: 'center',
      gap: scale(16, 0.84, 1),
    },
    scoreCopy: {
      flex: 1,
      minWidth: 0,
      gap: vertical(8, 0.92, 1.02),
    },
    scoreArchetype: {
      color: Palette.text,
      fontFamily: Fonts.display,
      fontSize: scale(21, 0.92, 1.02),
      lineHeight: scale(26, 0.92, 1.02),
      textAlign: 'right',
    },
    scoreSummary: {
      color: Palette.textMuted,
      fontFamily: Fonts.sans,
      fontSize: scale(14, 0.92, 1.02),
      lineHeight: scale(22, 0.92, 1.04),
      textAlign: 'right',
    },
    scoreCardDivider: {
      height: 1,
      backgroundColor: '#313136',
      marginTop: vertical(16, 0.92, 1.02),
    },
    fullProfileButton: {
      marginTop: vertical(10, 0.92, 1.02),
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: scale(4, 0.88, 1),
    },
    fullProfileText: {
      color: Palette.textMuted,
      fontFamily: Fonts.sans,
      fontSize: scale(14.5, 0.92, 1.02),
      lineHeight: scale(18, 0.92, 1.02),
      textAlign: 'right',
    },
    personList: {
      gap: vertical(16, 0.92, 1.02),
    },
    personCard: {
      borderRadius: scale(18, 0.9, 1.02),
      backgroundColor: Palette.surface,
      borderWidth: 1,
      borderColor: Palette.line,
      paddingHorizontal: scale(12, 0.86, 1),
      paddingVertical: vertical(14, 0.92, 1.02),
      flexDirection: 'row',
      alignItems: 'center',
      gap: scale(12, 0.84, 1),
      direction: 'rtl',
    },
    personDeleteAction: {
      width: scale(86, 0.88, 1),
      height: '100%',
      borderRadius: scale(18, 0.9, 1.02),
      backgroundColor: Palette.accent,
      alignItems: 'center',
      justifyContent: 'center',
      gap: vertical(8, 0.92, 1.02),
      marginRight: scale(10, 0.84, 1),
    },
    personDeleteActionDisabled: {
      opacity: 0.72,
    },
    personDeleteActionText: {
      color: Palette.text,
      fontFamily: Fonts.display,
      fontSize: scale(15, 0.92, 1.02),
      lineHeight: scale(18, 0.92, 1.02),
      textAlign: 'right',
    },
    personThumb: {
      width: scale(50, 0.86, 1),
      height: scale(78, 0.86, 1),
      borderRadius: scale(10, 0.86, 1),
      backgroundColor: '#101014',
    },
    personCopy: {
      flex: 1,
      minWidth: 0,
      gap: vertical(6, 0.92, 1.02),
    },
    personName: {
      color: Palette.text,
      fontFamily: Fonts.display,
      fontSize: scale(16, 0.92, 1.02),
      lineHeight: scale(20, 0.92, 1.02),
      textAlign: 'right',
    },
    personInsight: {
      color: '#7A7A80',
      fontFamily: Fonts.sans,
      fontSize: scale(14, 0.92, 1.02),
      lineHeight: scale(18, 0.92, 1.02),
      fontStyle: 'italic',
      textAlign: 'right',
    },
  });
}
