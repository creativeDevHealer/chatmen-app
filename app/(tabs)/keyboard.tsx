import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { useFocusEffect } from '@react-navigation/native';
import { useCallback, useMemo, useRef, useState } from 'react';
import {
  I18nManager,
  Image,
  KeyboardAvoidingView,
  Modal,
  PermissionsAndroid,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type ImageSourcePropType,
} from 'react-native';

import { AppScreen } from '@/components/app-screen';
import { Reveal } from '@/components/ui/reveal';
import { ScalePressable } from '@/components/ui/scale-pressable';
import { Fonts, Palette } from '@/constants/theme';
import {
  getChatmenKeyboardStatus,
  openChatmenKeyboardSettings,
  showChatmenKeyboardPicker,
  type ChatmenKeyboardStatus,
} from '@/utils/chatmen-keyboard';
import { useResponsiveMetrics } from '@/utils/responsive';

const chatmenMarkSource = require('../../assets/images/chatmen-mark-transparent.png');
const androidGuideImage1 = require('../../assets/images/android-guide/1.jpg');
const androidGuideImage2 = require('../../assets/images/android-guide/2.jpg');
const androidGuideImage3 = require('../../assets/images/android-guide/3.jpg');
const androidGuideImage4 = require('../../assets/images/android-guide/4.jpg');
const androidGuideImage5 = require('../../assets/images/android-guide/5.jpg');
const iosGuideImage1 = require('../../assets/images/ios-guide/1.png');
const iosGuideImage2 = require('../../assets/images/ios-guide/2.png');
const iosGuideImage3 = require('../../assets/images/ios-guide/3.png');
const iosGuideImage4 = require('../../assets/images/ios-guide/4.png');
const iosGuideImage5 = require('../../assets/images/ios-guide/5.png');
const iosGuideImage6 = require('../../assets/images/ios-guide/6.png');
const iosGuideImage7 = require('../../assets/images/ios-guide/7.png');

type GuideStepPreview =
  | 'ios-settings'
  | 'ios-add'
  | 'ios-access'
  | 'ios-switch';

type GuideTitlePart = {
  text: string;
  direction?: 'rtl' | 'ltr';
};

type GuideStep = {
  id: string;
  titleParts: readonly GuideTitlePart[];
  preview?: GuideStepPreview;
  imageSource?: ImageSourcePropType;
};

const rtlGuideText = (text: string): GuideTitlePart => ({ text, direction: 'rtl' });
const ltrGuideText = (text: string): GuideTitlePart => ({ text, direction: 'ltr' });

const androidGuideSteps: readonly GuideStep[] = [
  {
    id: 'android-open-settings',
    titleParts: [rtlGuideText('לחצו על '), ltrGuideText('System')],
    imageSource: androidGuideImage1,
  },
  {
    id: 'android-open-system',
    titleParts: [rtlGuideText('לחצו על '), ltrGuideText('Languages & input')],
    imageSource: androidGuideImage2,
  },
  {
    id: 'android-open-languages-input',
    titleParts: [rtlGuideText('לחצו על '), ltrGuideText('Virtual keyboard')],
    imageSource: androidGuideImage4,
  },
  {
    id: 'android-open-virtual-keyboard',
    titleParts: [rtlGuideText('לחצו על '), ltrGuideText('Manage keyboards')],
    imageSource: androidGuideImage3,
  },
  {
    id: 'android-enable-chatmen',
    titleParts: [rtlGuideText('הפעילו את '), ltrGuideText('Chatmen')],
    imageSource: androidGuideImage5,
  },
] as const;

const iosGuideSteps: readonly GuideStep[] = [
  {
    id: 'ios-open-general',
    titleParts: [rtlGuideText('לחצו על '), ltrGuideText('General')],
    imageSource: iosGuideImage1,
  },
  {
    id: 'ios-open-keyboard',
    titleParts: [rtlGuideText('לחצו על '), ltrGuideText('Keyboard')],
    imageSource: iosGuideImage2,
  },
  {
    id: 'ios-open-keyboards',
    titleParts: [rtlGuideText('לחצו על '), ltrGuideText('Keyboards')],
    imageSource: iosGuideImage3,
  },
  {
    id: 'ios-add-new-keyboard',
    titleParts: [rtlGuideText('לחצו על '), ltrGuideText('Add New Keyboard...')],
    imageSource: iosGuideImage4,
  },
  {
    id: 'ios-select-chatmen',
    titleParts: [rtlGuideText('בחרו את '), ltrGuideText('chatmen')],
    imageSource: iosGuideImage5,
  },
  {
    id: 'ios-enable-full-access',
    titleParts: [rtlGuideText('הפעילו את '), ltrGuideText('Allow Full Access')],
    imageSource: iosGuideImage6,
  },
  {
    id: 'ios-confirm-full-access',
    titleParts: [rtlGuideText('לחצו על '), ltrGuideText('Allow')],
    imageSource: iosGuideImage7,
  },
] as const;

const initialKeyboardStatus: ChatmenKeyboardStatus = {
  active: false,
  enabled: false,
  fullAccess: false,
  id: null,
  supported: false,
};

export default function KeyboardScreen() {
  const keyboardInputRef = useRef<TextInput>(null);
  const guideScrollRef = useRef<ScrollView>(null);
  const ui = useResponsiveMetrics();
  const isRtlLayout = I18nManager.isRTL;
  const shouldStackStatusActions = ui.isCompact || ui.height < 760;
  const styles = getStyles(ui.scale, ui.vertical, shouldStackStatusActions);
  const [keyboardStatus, setKeyboardStatus] = useState(initialKeyboardStatus);
  const [guideSlideWidth, setGuideSlideWidth] = useState(0);
  const [currentGuideIndex, setCurrentGuideIndex] = useState(0);
  const [fullscreenGuideIndex, setFullscreenGuideIndex] = useState<number | null>(null);
  const guideSteps = Platform.OS === 'ios' ? iosGuideSteps : androidGuideSteps;
  const fullscreenGuideStep =
    fullscreenGuideIndex !== null ? guideSteps[fullscreenGuideIndex] ?? null : null;
  const toPhysicalGuideIndex = useCallback(
    (logicalIndex: number) => {
      const clamped = Math.max(0, Math.min(logicalIndex, guideSteps.length - 1));
      return isRtlLayout ? guideSteps.length - 1 - clamped : clamped;
    },
    [guideSteps.length, isRtlLayout]
  );
  const toLogicalGuideIndex = useCallback(
    (physicalIndex: number) => {
      const clamped = Math.max(0, Math.min(physicalIndex, guideSteps.length - 1));
      return isRtlLayout ? guideSteps.length - 1 - clamped : clamped;
    },
    [guideSteps.length, isRtlLayout]
  );

  const loadKeyboardStatus = useCallback(async () => {
    try {
      const status = await getChatmenKeyboardStatus();
      setKeyboardStatus(status);
    } catch {
      setKeyboardStatus(initialKeyboardStatus);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void loadKeyboardStatus();
    }, [loadKeyboardStatus])
  );

  const statusTitle =
    Platform.OS === 'ios'
      ? !keyboardStatus.enabled
        ? 'עדיין לא אומתה'
        : !keyboardStatus.fullAccess
          ? 'נדרשת גישה מלאה'
          : 'מוכן למעבר'
      : keyboardStatus.enabled
        ? 'פעילה'
        : 'לא פעילה';
  const statusCopy = useMemo(() => {
    if (Platform.OS === 'ios') {
      if (keyboardStatus.enabled && keyboardStatus.fullAccess) {
        return 'המקלדת של Chatmen הופעלה לאחרונה. פתחו שדה טקסט, לחצו והחזיקו את כפתור הגלובוס כדי לעבור בחזרה.';
      }

      if (keyboardStatus.enabled && !keyboardStatus.fullAccess) {
        return 'המקלדת נפתחה פעם אחת, אבל גישה מלאה עדיין כבויה. פתחו את הגדרות iPhone, הפעילו גישה מלאה וחזרו לכאן.';
      }

      return 'ב-iPhone, Chatmen מאומתת אחרי מעבר ראשון במקש הגלובוס. אם כבר הוספתם והפעלתם גישה מלאה, עברו פעם אחת וחזרו לכאן.';
    }

    if (Platform.OS !== 'android') {
      return 'מקלדת Chatmen זמינה רק בבניות Native של iOS ו-Android.';
    }

    if (keyboardStatus.active) {
      return 'מקלדת Chatmen פעילה ומוכנה לשימוש.';
    }

    if (keyboardStatus.enabled) {
      return "Chatmen מופעלת. פתחו שדה טקסט והשתמשו בתפריט 'החלפת מקלדת' כדי לעבור.";
    }

    return 'הפעילו את Chatmen ב: הגדרות > שפה וקלט > מקלדת על המסך.';
  }, [keyboardStatus.active, keyboardStatus.enabled, keyboardStatus.fullAccess]);

  const actionLabel =
    Platform.OS === 'ios'
      ? 'פתיחת הגדרות'
      : keyboardStatus.enabled
        ? 'החלפת מקלדת'
        : 'הפעלת מקלדת';

  const ensureScreenshotPermission = useCallback(async () => {
    if (Platform.OS !== 'android') {
      return;
    }

    const permission =
      Platform.Version >= 33
        ? PermissionsAndroid.PERMISSIONS.READ_MEDIA_IMAGES
        : PermissionsAndroid.PERMISSIONS.READ_EXTERNAL_STORAGE;

    const hasPermission = await PermissionsAndroid.check(permission);
    if (!hasPermission) {
      await PermissionsAndroid.request(permission);
    }
  }, []);

  const handleOpenKeyboard = async () => {
    await ensureScreenshotPermission();
    requestAnimationFrame(() => {
      keyboardInputRef.current?.focus();
    });
  };

  const handlePrimaryAction = async () => {
    try {
      if (Platform.OS === 'ios') {
        await openChatmenKeyboardSettings();
        return;
      }

      if (keyboardStatus.enabled) {
        await showChatmenKeyboardPicker();
        return;
      }

      await openChatmenKeyboardSettings();
    } finally {
      void loadKeyboardStatus();
    }
  };

  const handleSettingsPress = async () => {
    try {
      await openChatmenKeyboardSettings();
    } finally {
      void loadKeyboardStatus();
    }
  };

  const handleGuideDotPress = useCallback(
    (index: number) => {
      const nextIndex = Math.max(0, Math.min(index, guideSteps.length - 1));
      setCurrentGuideIndex(nextIndex);

      if (guideSlideWidth <= 0) {
        return;
      }

      guideScrollRef.current?.scrollTo({
        x: toPhysicalGuideIndex(nextIndex) * guideSlideWidth,
        animated: true,
      });
    },
    [guideSlideWidth, guideSteps.length, toPhysicalGuideIndex]
  );

  const handleGuideImagePress = useCallback(
    (index: number) => {
      const step = guideSteps[index];
      if (!step?.imageSource) {
        return;
      }

      setFullscreenGuideIndex(index);
    },
    [guideSteps]
  );

  const handleCloseGuideImagePreview = useCallback(() => {
    setFullscreenGuideIndex(null);
  }, []);

  const handleFullscreenGuidePrev = useCallback(() => {
    if (fullscreenGuideIndex === null) {
      return;
    }

    setFullscreenGuideIndex((current) => {
      if (current === null) {
        return null;
      }

      return Math.max(0, current - 1);
    });
  }, [fullscreenGuideIndex]);

  const handleFullscreenGuideNext = useCallback(() => {
    if (fullscreenGuideIndex === null) {
      return;
    }

    setFullscreenGuideIndex((current) => {
      if (current === null) {
        return null;
      }

      return Math.min(guideSteps.length - 1, current + 1);
    });
  }, [fullscreenGuideIndex, guideSteps.length]);

  return (
    <AppScreen contentStyle={styles.screenContent} scroll={false}>
      <KeyboardAvoidingView
        style={styles.keyboardAvoiding}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          style={styles.scrollView}
          contentContainerStyle={styles.container}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}>
          <View style={styles.topSection}>
            <Reveal delay={40} duration={380} from="bottom">
              <View style={styles.statusCard}>
                <Text style={styles.statusTitle}>סטטוס מקלדת</Text>

                <View style={styles.statusTopRow}>
                  <View style={styles.statusActions}>
                    <ScalePressable
                      onPress={handlePrimaryAction}
                      scaleTo={0.97}
                      style={styles.usageGuideButton}>
                      <Text style={styles.usageGuideText}>{actionLabel}</Text>
                      <MaterialIcons
                        name="arrow-back"
                        size={ui.scale(13)}
                        color={Palette.accent}
                      />
                    </ScalePressable>

                    <ScalePressable
                      onPress={handleSettingsPress}
                      scaleTo={0.96}
                      style={styles.settingsButton}>
                      <MaterialIcons name="settings" size={ui.scale(14)} color="#7B7B80" />
                    </ScalePressable>
                  </View>

                  <View style={styles.statusEnabledRow}>
                    <View style={[styles.statusDot, !keyboardStatus.enabled && styles.statusDotOff]} />
                    <Text style={styles.statusEnabledText}>{statusTitle}</Text>
                  </View>
                </View>

                <Text style={styles.statusCopy}>{statusCopy}</Text>
              </View>
            </Reveal>

            <Reveal delay={100} duration={400} from="bottom">
              <View style={styles.guideCard}>
                <View style={styles.guideHeader}>
                  <View style={styles.guideHeaderTitleRow}>
                    <Text style={styles.guideTitle}>מדריך הפעלה</Text>
                    <MaterialIcons
                      name="photo-library"
                      size={ui.scale(18)}
                      color={Palette.text}
                      style={styles.guideHeaderIcon}
                    />
                  </View>
                  <Text style={styles.guideIntro}>
                    עקבו אחר התמונות שלב אחר שלב עד שהמקלדת מוכנה לשימוש.
                  </Text>
                </View>

                <View style={styles.guideDivider} />

                <View style={styles.guideCarouselWrap}>
                  <View style={styles.guidePagerTopRow}>
                    <View style={styles.guidePagerLabelRow}>
                      <Text style={styles.guidePagerText}>שלב</Text>
                      <Text style={styles.guidePagerTextNumber}>
                        {`${currentGuideIndex + 1}/${guideSteps.length}`}
                      </Text>
                    </View>
                  </View>

                  <View
                    style={styles.guideCarouselViewport}
                    onLayout={(event) => {
                      const nextWidth = Math.round(event.nativeEvent.layout.width);
                      if (!nextWidth || nextWidth === guideSlideWidth) {
                        return;
                      }

                      setGuideSlideWidth(nextWidth);

                      requestAnimationFrame(() => {
                        guideScrollRef.current?.scrollTo({
                          x: toPhysicalGuideIndex(currentGuideIndex) * nextWidth,
                          animated: false,
                        });
                      });
                    }}>
                    <ScrollView
                      ref={guideScrollRef}
                      horizontal
                      pagingEnabled
                      bounces={false}
                      decelerationRate="fast"
                      nestedScrollEnabled
                      onMomentumScrollEnd={(event) => {
                        if (guideSlideWidth <= 0) {
                          return;
                        }

                        const nextPhysicalIndex = Math.round(
                          event.nativeEvent.contentOffset.x / guideSlideWidth
                        );
                        setCurrentGuideIndex(toLogicalGuideIndex(nextPhysicalIndex));
                      }}
                      showsHorizontalScrollIndicator={false}
                      style={styles.guideCarousel}
                      contentContainerStyle={styles.guideSlidesTrack}>
                      {guideSteps.map((step, index) => (
                        <View
                          key={step.id}
                          style={[
                            styles.guideSlide,
                            guideSlideWidth > 0 ? { width: guideSlideWidth } : null,
                          ]}>
                          <View style={styles.guideStepCard}>
                            <ScalePressable
                              onPress={() => handleGuideImagePress(index)}
                              scaleTo={0.995}
                              style={styles.guidePreviewTapTarget}>
                              <View style={styles.guidePreviewFrame}>
                                <KeyboardGuidePreview step={step} scale={ui.scale} styles={styles} />
                                <View style={styles.guidePreviewExpandBadge}>
                                  <MaterialIcons
                                    name="open-in-full"
                                    size={ui.scale(14)}
                                    color={Palette.text}
                                  />
                                </View>
                              </View>
                            </ScalePressable>

                            <View style={styles.guideStepMeta}>
                              <View style={styles.guideStepBadge}>
                                <Text style={styles.guideStepBadgeText}>{index + 1}</Text>
                              </View>

                              <View style={styles.guideStepTextWrap}>
                                <Text style={styles.guideStepTitle}>
                                  {step.titleParts.map((part, partIndex) => (
                                    <Text
                                      key={`${step.id}-title-${partIndex}`}
                                      style={
                                        part.direction === 'ltr'
                                          ? styles.guideStepTitleLtr
                                          : styles.guideStepTitleRtl
                                      }>
                                      {part.direction === 'ltr'
                                        ? `\u2068${part.text}\u2069`
                                        : part.text}
                                    </Text>
                                  ))}
                                </Text>
                              </View>
                            </View>
                          </View>
                        </View>
                      ))}
                    </ScrollView>
                  </View>

                  <View style={styles.guideDotsRow}>
                    {guideSteps.map((step, index) => (
                      <ScalePressable
                        key={step.id}
                        onPress={() => handleGuideDotPress(index)}
                        scaleTo={0.92}
                        style={[
                          styles.guideDot,
                          index === currentGuideIndex && styles.guideDotActive,
                        ]}
                      />
                    ))}
                  </View>
                </View>
              </View>
            </Reveal>
          </View>

          <View style={styles.bottomSection}>
            <Reveal delay={150} duration={380} from="bottom">
              <ScalePressable
                onPress={handleOpenKeyboard}
                scaleTo={0.985}
                style={styles.openKeyboardButton}>
                <Text style={styles.openKeyboardText}>פתיחת מקלדת</Text>
              </ScalePressable>
            </Reveal>
          </View>
        </ScrollView>

        <TextInput
          ref={keyboardInputRef}
          style={styles.keyboardAnchorInput}
          autoCorrect={false}
          spellCheck={false}
          blurOnSubmit={false}
          returnKeyType="done"
        />

        <Modal
          visible={fullscreenGuideIndex !== null}
          animationType="fade"
          transparent
          statusBarTranslucent
          onRequestClose={handleCloseGuideImagePreview}>
          <View style={styles.guideLightboxRoot}>
            <Pressable style={styles.guideLightboxBackdrop} onPress={handleCloseGuideImagePreview} />

            <View style={styles.guideLightboxContent}>
              <View style={styles.guideLightboxHeader}>
                <ScalePressable
                  onPress={handleCloseGuideImagePreview}
                  scaleTo={0.96}
                  style={styles.guideLightboxCloseButton}>
                  <MaterialIcons name="close" size={ui.scale(20)} color={Palette.text} />
                </ScalePressable>
              </View>

              {fullscreenGuideStep ? (
                <View style={styles.guideLightboxFooter}>
                  {fullscreenGuideStep.imageSource ? (
                    <Image
                      source={fullscreenGuideStep.imageSource}
                      style={styles.guideLightboxImage}
                      resizeMode="contain"
                    />
                  ) : null}

                  <View style={styles.guideLightboxMeta}>
                    <Text style={styles.guideLightboxTitle}>
                      {fullscreenGuideStep.titleParts.map((part, partIndex) => (
                        <Text
                          key={`fullscreen-title-${fullscreenGuideStep.id}-${partIndex}`}
                          style={
                            part.direction === 'ltr'
                              ? styles.guideLightboxTitleLtr
                              : styles.guideLightboxTitleRtl
                          }>
                          {part.direction === 'ltr' ? `\u2068${part.text}\u2069` : part.text}
                        </Text>
                      ))}
                    </Text>

                    <Text style={styles.guideLightboxStepText}>
                      {`${(fullscreenGuideIndex ?? 0) + 1}/${guideSteps.length}`}
                    </Text>
                  </View>

                  <View style={styles.guideLightboxNavRow}>
                    <ScalePressable
                      onPress={handleFullscreenGuideNext}
                      scaleTo={0.97}
                      style={[
                        styles.guideLightboxNavButton,
                        fullscreenGuideIndex === guideSteps.length - 1 &&
                          styles.guideLightboxNavButtonDisabled,
                      ]}
                      disabled={fullscreenGuideIndex === guideSteps.length - 1}>
                      <MaterialIcons
                        name="arrow-back"
                        size={ui.scale(16)}
                        color={
                          fullscreenGuideIndex === guideSteps.length - 1
                            ? '#666973'
                            : Palette.text
                        }
                      />
                      <Text
                        style={[
                          styles.guideLightboxNavText,
                          fullscreenGuideIndex === guideSteps.length - 1 &&
                            styles.guideLightboxNavTextDisabled,
                        ]}>
                        הבא
                      </Text>
                    </ScalePressable>

                    <ScalePressable
                      onPress={handleFullscreenGuidePrev}
                      scaleTo={0.97}
                      style={[
                        styles.guideLightboxNavButton,
                        fullscreenGuideIndex === 0 && styles.guideLightboxNavButtonDisabled,
                      ]}
                      disabled={fullscreenGuideIndex === 0}>
                      <MaterialIcons
                        name="arrow-forward"
                        size={ui.scale(16)}
                        color={fullscreenGuideIndex === 0 ? '#666973' : Palette.text}
                      />
                      <Text
                        style={[
                          styles.guideLightboxNavText,
                          fullscreenGuideIndex === 0 && styles.guideLightboxNavTextDisabled,
                        ]}>
                        הקודם
                      </Text>
                    </ScalePressable>
                  </View>
                </View>
              ) : null}
            </View>
          </View>
        </Modal>
      </KeyboardAvoidingView>
    </AppScreen>
  );
}

function KeyboardGuidePreview({
  step,
  scale,
  styles,
}: {
  step: GuideStep;
  scale: (size: number, minFactor?: number, maxFactor?: number) => number;
  styles: ReturnType<typeof getStyles>;
}) {
  if (step.imageSource) {
    return (
      <Image
        source={step.imageSource}
        style={styles.guidePreviewImage}
        resizeMode="contain"
      />
    );
  }

  const preview = step.preview;
  if (!preview) {
    return null;
  }

  const iconSize = scale(15, 0.92, 1);
  const accentIconSize = scale(18, 0.92, 1);

  switch (preview) {
    case 'ios-settings':
      return (
        <View style={styles.previewPhoneShell}>
          <View style={styles.previewStatusStrip}>
            <View style={styles.previewStatusCapsule} />
            <View style={styles.previewStatusDots}>
              <View style={styles.previewStatusDot} />
              <View style={styles.previewStatusDot} />
            </View>
          </View>

          <View style={styles.previewListStack}>
            <GuidePreviewRow icon="settings" iconSize={iconSize} label="הגדרות" styles={styles} />
            <GuidePreviewRow icon="tune" iconSize={iconSize} label="כללי" styles={styles} />
            <GuidePreviewRow
              icon="keyboard"
              iconSize={iconSize}
              label="מקלדת"
              styles={styles}
              highlighted
            />
          </View>
        </View>
      );

    case 'ios-add':
      return (
        <View style={styles.previewPhoneShell}>
          <Text style={styles.previewSectionLabel}>הוספת מקלדת חדשה</Text>
          <View style={styles.previewListStack}>
            <GuidePreviewRow
              icon="add-circle-outline"
              iconSize={accentIconSize}
              label="הוספת מקלדת חדשה"
              styles={styles}
            />

            <View style={[styles.previewRow, styles.previewRowHighlighted]}>
              <View style={styles.previewRowLead}>
                <Image source={chatmenMarkSource} style={styles.previewLogoMark} resizeMode="contain" />
              </View>
              <Text style={styles.previewRowLabel}>Chatmen Keyboard</Text>
              <MaterialIcons name="check-circle" size={iconSize} color={Palette.accent} />
            </View>
          </View>
        </View>
      );

    case 'ios-access':
      return (
        <View style={styles.previewPhoneShell}>
          <Text style={styles.previewSectionLabel}>Chatmen Keyboard</Text>
          <View style={styles.previewToggleRow}>
            <Text style={styles.previewToggleLabel}>Full Access</Text>
            <MaterialIcons name="toggle-on" size={scale(30, 0.92, 1)} color={Palette.success} />
          </View>
          <View style={styles.previewConfirmationPill}>
            <MaterialIcons name="check-circle" size={iconSize} color={Palette.success} />
            <Text style={styles.previewConfirmationText}>גישה מלאה פעילה</Text>
          </View>
        </View>
      );

    case 'ios-switch':
      return (
        <View style={styles.previewPhoneShell}>
          <View style={styles.previewMessageBubble} />
          <View style={styles.previewMessageBubbleSmall} />
          <View style={styles.previewKeyboardDock}>
            <View style={styles.previewKeyboardRoundKey}>
              <MaterialIcons name="language" size={iconSize} color={Palette.text} />
            </View>
            <View style={styles.previewKeyboardSpace} />
            <View style={styles.previewKeyboardRoundKey}>
              <MaterialIcons name="keyboard-arrow-up" size={iconSize} color={Palette.text} />
            </View>
          </View>
          <View style={styles.previewChatmenChip}>
            <Image source={chatmenMarkSource} style={styles.previewChipLogo} resizeMode="contain" />
            <Text style={styles.previewChatmenChipText}>Chatmen</Text>
          </View>
        </View>
      );

  }
}

function GuidePreviewRow({
  icon,
  iconSize,
  label,
  styles,
  highlighted = false,
}: {
  icon: React.ComponentProps<typeof MaterialIcons>['name'];
  iconSize: number;
  label: string;
  styles: ReturnType<typeof getStyles>;
  highlighted?: boolean;
}) {
  return (
    <View style={[styles.previewRow, highlighted && styles.previewRowHighlighted]}>
      <View style={styles.previewRowLead}>
        <MaterialIcons
          name={icon}
          size={iconSize}
          color={highlighted ? Palette.accent : '#A4A4AA'}
        />
      </View>
      <Text style={[styles.previewRowLabel, highlighted && styles.previewRowLabelHighlighted]}>
        {label}
      </Text>
      <MaterialIcons
        name="chevron-left"
        size={iconSize}
        color={highlighted ? Palette.accent : '#6E6E74'}
      />
    </View>
  );
}

function getStyles(
  scale: (size: number, minFactor?: number, maxFactor?: number) => number,
  vertical: (size: number, minFactor?: number, maxFactor?: number) => number,
  shouldStackStatusActions: boolean
) {
  return StyleSheet.create({
    screenContent: {
      flex: 1,
      paddingBottom: 0,
      minHeight: 0,
    },
    keyboardAvoiding: {
      flex: 1,
    },
    scrollView: {
      flex: 1,
    },
    container: {
      flexGrow: 1,
      justifyContent: 'space-between',
      gap: vertical(18, 0.92, 1.02),
      paddingBottom: vertical(18, 0.9, 1.02),
    },
    topSection: {
      gap: vertical(10, 0.92, 1.02),
    },
    bottomSection: {
      paddingTop: vertical(6, 0.92, 1.02),
    },
    statusCard: {
      borderRadius: scale(16),
      backgroundColor: Palette.surface,
      borderWidth: 1,
      borderColor: Palette.line,
      paddingHorizontal: scale(14, 0.94, 1.02),
      paddingTop: vertical(14, 0.94, 1.02),
      paddingBottom: vertical(12, 0.94, 1.02),
    },
    statusTopRow: {
      marginTop: vertical(12, 0.94, 1.02),
      flexDirection: 'row-reverse',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: scale(shouldStackStatusActions ? 10 : 12),
    },
    statusTitle: {
      color: Palette.text,
      fontSize: scale(15, 0.94, 1.02),
      fontFamily: Fonts.display,
      textAlign: 'left',
      writingDirection: 'rtl',
    },
    statusActions: {
      flexDirection: 'row-reverse',
      alignItems: 'center',
      justifyContent: 'flex-start',
      gap: scale(shouldStackStatusActions ? 6 : 8, 0.94, 1.02),
      flexShrink: 1,
      minWidth: 0,
    },
    settingsButton: {
      width: scale(24, 0.94, 1.02),
      height: scale(24, 0.94, 1.02),
      borderRadius: scale(8, 0.94, 1.02),
      backgroundColor: '#2B2B2F',
      alignItems: 'center',
      justifyContent: 'center',
    },
    usageGuideButton: {
      minHeight: vertical(34, 0.94, 1.02),
      borderRadius: scale(11, 0.94, 1.02),
      backgroundColor: '#4A2526',
      borderWidth: 1,
      borderColor: '#6A3031',
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: scale(4, 0.94, 1.02),
      paddingHorizontal: scale(12, 0.94, 1.02),
      flexShrink: 1,
      maxWidth: '100%',
    },
    usageGuideText: {
      color: Palette.accent,
      fontSize: scale(13, 0.94, 1.02),
      fontFamily: Fonts.display,
      flexShrink: 1,
    },
    statusEnabledRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'flex-start',
      gap: scale(8, 0.94, 1.02),
      flexShrink: 0,
    },
    statusEnabledText: {
      color: Palette.text,
      fontSize: scale(16, 0.94, 1.02),
      fontFamily: Fonts.display,
      textAlign: 'left',
      writingDirection: 'rtl',
    },
    statusDot: {
      width: scale(8, 0.94, 1.02),
      height: scale(8, 0.94, 1.02),
      borderRadius: scale(4, 0.94, 1.02),
      backgroundColor: Palette.success,
      flexShrink: 0,
    },
    statusDotOff: {
      backgroundColor: Palette.accent,
    },
    statusCopy: {
      marginTop: vertical(8, 0.94, 1.02),
      color: Palette.textMuted,
      fontSize: scale(14, 0.94, 1.02),
      lineHeight: scale(20, 0.94, 1.02),
      textAlign: 'left',
      writingDirection: 'rtl',
      fontFamily: Fonts.sans,
    },
    guideCard: {
      borderRadius: scale(16),
      backgroundColor: Palette.surface,
      borderWidth: 1,
      borderColor: Palette.line,
      paddingHorizontal: scale(14, 0.94, 1.02),
      paddingTop: vertical(14, 0.94, 1.02),
      paddingBottom: vertical(14, 0.94, 1.02),
      gap: vertical(14, 0.94, 1.02),
    },
    guideHeader: {
      gap: vertical(6, 0.94, 1.02),
    },
    guideHeaderTitleRow: {
      flexDirection: 'row-reverse',
      alignItems: 'center',
      gap: scale(10, 0.94, 1.02),
      justifyContent: 'flex-end',
    },
    guideHeaderIcon: {
      marginTop: 1.2,
    },
    guideTitle: {
      color: Palette.text,
      fontSize: scale(16, 0.94, 1.02),
      fontFamily: Fonts.display,
      textAlign: 'left',
      writingDirection: 'rtl',
    },
    guideIntro: {
      color: Palette.textMuted,
      fontSize: scale(13.5, 0.94, 1.02),
      lineHeight: scale(19, 0.94, 1.02),
      fontFamily: Fonts.sans,
      textAlign: 'left',
      writingDirection: 'rtl',
    },
    guideDivider: {
      height: 1,
      backgroundColor: Palette.line,
    },
    guideCarouselWrap: {
      gap: vertical(12, 0.94, 1.02),
    },
    guidePagerTopRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'flex-end',
    },
    guidePagerLabelRow: {
      flexDirection: 'row-reverse',
      alignItems: 'center',
      gap: scale(6, 0.94, 1.02),
    },
    guidePagerText: {
      color: Palette.textMuted,
      fontSize: scale(12.5, 0.94, 1.02),
      fontFamily: Fonts.display,
      textAlign: 'left',
      writingDirection: 'rtl',
    },
    guidePagerTextNumber: {
      color: Palette.text,
      fontSize: scale(12.5, 0.94, 1.02),
      fontFamily: Fonts.display,
      minWidth: scale(12, 0.94, 1.02),
      textAlign: 'center',
    },
    guideCarouselViewport: {
      marginHorizontal: -scale(2, 0.94, 1.02),
      overflow: 'hidden',
    },
    guideCarousel: {
      width: '100%',
    },
    guideSlidesTrack: {
      alignItems: 'stretch',
    },
    guideSlide: {
      paddingHorizontal: scale(2, 0.94, 1.02),
    },
    guideStepCard: {
      gap: vertical(12, 0.94, 1.02),
      borderRadius: scale(14, 0.94, 1.02),
      backgroundColor: '#141417',
      borderWidth: 1,
      borderColor: Palette.line,
      padding: scale(12, 0.94, 1.02),
    },
    guidePreviewTapTarget: {
      borderRadius: scale(14, 0.94, 1.02),
    },
    guidePreviewFrame: {
      borderRadius: scale(14, 0.94, 1.02),
      backgroundColor: '#0F1013',
      borderWidth: 1,
      borderColor: '#26262B',
      padding: scale(10, 0.94, 1.02),
      overflow: 'hidden',
    },
    guidePreviewExpandBadge: {
      position: 'absolute',
      top: scale(12, 0.94, 1.02),
      left: scale(12, 0.94, 1.02),
      width: scale(28, 0.94, 1.02),
      height: scale(28, 0.94, 1.02),
      borderRadius: scale(14, 0.94, 1.02),
      backgroundColor: 'rgba(10,12,16,0.82)',
      borderWidth: 1,
      borderColor: 'rgba(255,255,255,0.08)',
      alignItems: 'center',
      justifyContent: 'center',
    },
    guidePreviewImage: {
      width: '100%',
      height: vertical(270, 0.9, 1.02),
      borderRadius: scale(10, 0.94, 1.02),
      backgroundColor: '#0B0C10',
    },
    guideStepMeta: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: scale(10, 0.94, 1.02),
    },
    guideDotsRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: scale(8, 0.94, 1.02),
    },
    guideDot: {
      width: scale(8, 0.94, 1.02),
      height: scale(8, 0.94, 1.02),
      borderRadius: scale(999, 0.94, 1.02),
      backgroundColor: '#4B4B52',
    },
    guideDotActive: {
      width: scale(24, 0.94, 1.02),
      backgroundColor: Palette.accent,
    },
    guideStepBadge: {
      width: scale(28, 0.94, 1.02),
      height: scale(28, 0.94, 1.02),
      borderRadius: scale(14, 0.94, 1.02),
      backgroundColor: 'rgba(255,69,58,0.14)',
      borderWidth: 1,
      borderColor: 'rgba(255,69,58,0.3)',
      alignItems: 'center',
      justifyContent: 'center',
      flexShrink: 0,
    },
    guideStepBadgeText: {
      color: Palette.accent,
      fontSize: scale(13, 0.94, 1.02),
      fontFamily: Fonts.display,
      includeFontPadding: false,
    },
    guideStepTextWrap: {
      flex: 1,
      minWidth: 0,
      justifyContent: 'center',
    },
    guideStepTitle: {
      color: Palette.text,
      fontSize: scale(15, 0.94, 1.02),
      lineHeight: scale(18, 0.94, 1.02),
      fontFamily: Fonts.display,
      textAlign: 'left',
      writingDirection: 'rtl',
      includeFontPadding: false,
    },
    guideStepTitleRtl: {
      writingDirection: 'rtl',
    },
    guideStepTitleLtr: {
      writingDirection: 'ltr',
    },
    guideLightboxRoot: {
      flex: 1,
      backgroundColor: 'rgba(5,6,10,0.94)',
      justifyContent: 'center',
    },
    guideLightboxBackdrop: {
      ...StyleSheet.absoluteFillObject,
    },
    guideLightboxContent: {
      flex: 1,
      paddingTop: vertical(52, 0.94, 1.02),
      paddingBottom: vertical(24, 0.94, 1.02),
      paddingHorizontal: scale(14, 0.94, 1.02),
      justifyContent: 'center',
    },
    guideLightboxHeader: {
      position: 'absolute',
      top: vertical(14, 0.94, 1.02),
      left: scale(14, 0.94, 1.02),
      right: scale(14, 0.94, 1.02),
      flexDirection: 'row',
      justifyContent: 'flex-start',
      zIndex: 2,
    },
    guideLightboxCloseButton: {
      width: scale(38, 0.94, 1.02),
      height: scale(38, 0.94, 1.02),
      borderRadius: scale(19, 0.94, 1.02),
      backgroundColor: 'rgba(18,20,25,0.92)',
      borderWidth: 1,
      borderColor: 'rgba(255,255,255,0.08)',
      alignItems: 'center',
      justifyContent: 'center',
    },
    guideLightboxImage: {
      width: '100%',
      flex: 1,
    },
    guideLightboxFooter: {
      flex: 1,
      alignItems: 'stretch',
      justifyContent: 'center',
      gap: vertical(14, 0.94, 1.02),
    },
    guideLightboxMeta: {
      alignItems: 'center',
      gap: vertical(6, 0.94, 1.02),
    },
    guideLightboxTitle: {
      color: Palette.text,
      fontSize: scale(17, 0.94, 1.02),
      lineHeight: scale(22, 0.94, 1.02),
      fontFamily: Fonts.display,
      textAlign: 'center',
      writingDirection: 'rtl',
    },
    guideLightboxTitleRtl: {
      writingDirection: 'rtl',
    },
    guideLightboxTitleLtr: {
      writingDirection: 'ltr',
    },
    guideLightboxStepText: {
      color: Palette.text,
      fontSize: scale(13, 0.94, 1.02),
      fontFamily: Fonts.display,
      writingDirection: 'ltr',
      alignSelf: 'center',
    },
    guideLightboxNavRow: {
      flexDirection: 'row-reverse',
      alignItems: 'center',
      justifyContent: 'center',
      gap: scale(10, 0.94, 1.02),
    },
    guideLightboxNavButton: {
      minHeight: vertical(40, 0.94, 1.02),
      borderRadius: scale(12, 0.94, 1.02),
      backgroundColor: 'rgba(18,20,25,0.92)',
      borderWidth: 1,
      borderColor: 'rgba(255,255,255,0.08)',
      flexDirection: 'row-reverse',
      alignItems: 'center',
      justifyContent: 'center',
      gap: scale(6, 0.94, 1.02),
      paddingHorizontal: scale(14, 0.94, 1.02),
    },
    guideLightboxNavButtonDisabled: {
      backgroundColor: 'rgba(18,20,25,0.58)',
      borderColor: 'rgba(255,255,255,0.04)',
    },
    guideLightboxNavText: {
      color: Palette.text,
      fontSize: scale(13, 0.94, 1.02),
      fontFamily: Fonts.display,
      writingDirection: 'rtl',
    },
    guideLightboxNavTextDisabled: {
      color: '#666973',
    },
    previewPhoneShell: {
      minHeight: vertical(118, 0.92, 1.02),
      borderRadius: scale(14, 0.94, 1.02),
      backgroundColor: '#0B0C10',
      borderWidth: 1,
      borderColor: '#1C1E24',
      paddingHorizontal: scale(10, 0.94, 1.02),
      paddingTop: vertical(9, 0.92, 1.02),
      paddingBottom: vertical(10, 0.92, 1.02),
      gap: vertical(8, 0.92, 1.02),
    },
    previewStatusStrip: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    previewStatusCapsule: {
      width: scale(38, 0.94, 1.02),
      height: vertical(5, 0.92, 1.02),
      borderRadius: scale(999),
      backgroundColor: '#565A63',
    },
    previewStatusDots: {
      flexDirection: 'row',
      gap: scale(4, 0.94, 1.02),
    },
    previewStatusDot: {
      width: scale(5, 0.94, 1.02),
      height: scale(5, 0.94, 1.02),
      borderRadius: scale(2.5, 0.94, 1.02),
      backgroundColor: '#7B7D85',
    },
    previewListStack: {
      gap: vertical(7, 0.92, 1.02),
    },
    previewSectionLabel: {
      color: '#C9CAD1',
      fontSize: scale(11.5, 0.94, 1.02),
      fontFamily: Fonts.display,
      textAlign: 'left',
      writingDirection: 'rtl',
      alignSelf: 'flex-end',
    },
    previewRow: {
      minHeight: vertical(30, 0.92, 1.02),
      borderRadius: scale(11, 0.94, 1.02),
      backgroundColor: '#151820',
      paddingHorizontal: scale(10, 0.94, 1.02),
      flexDirection: 'row-reverse',
      alignItems: 'center',
      gap: scale(8, 0.94, 1.02),
    },
    previewRowHighlighted: {
      backgroundColor: 'rgba(255,69,58,0.12)',
      borderWidth: 1,
      borderColor: 'rgba(255,69,58,0.28)',
    },
    previewRowLead: {
      width: scale(22, 0.94, 1.02),
      height: scale(22, 0.94, 1.02),
      borderRadius: scale(11, 0.94, 1.02),
      backgroundColor: '#1E222B',
      alignItems: 'center',
      justifyContent: 'center',
      overflow: 'hidden',
      flexShrink: 0,
    },
    previewRowLabel: {
      flex: 1,
      color: '#DADBE2',
      fontSize: scale(12.5, 0.94, 1.02),
      fontFamily: Fonts.sans,
      textAlign: 'left',
      writingDirection: 'rtl',
    },
    previewRowLabelHighlighted: {
      color: Palette.text,
    },
    previewLogoMark: {
      width: scale(14, 0.94, 1.02),
      height: scale(14, 0.94, 1.02),
    },
    previewToggleRow: {
      minHeight: vertical(42, 0.92, 1.02),
      borderRadius: scale(12, 0.94, 1.02),
      backgroundColor: '#161922',
      paddingHorizontal: scale(12, 0.94, 1.02),
      flexDirection: 'row-reverse',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    previewToggleLabel: {
      color: Palette.text,
      fontSize: scale(13, 0.94, 1.02),
      fontFamily: Fonts.display,
    },
    previewConfirmationPill: {
      alignSelf: 'flex-end',
      flexDirection: 'row-reverse',
      alignItems: 'center',
      gap: scale(6, 0.94, 1.02),
      borderRadius: scale(999, 0.94, 1.02),
      backgroundColor: 'rgba(48,209,88,0.14)',
      borderWidth: 1,
      borderColor: 'rgba(48,209,88,0.24)',
      paddingHorizontal: scale(10, 0.94, 1.02),
      paddingVertical: vertical(6, 0.92, 1.02),
    },
    previewConfirmationText: {
      color: Palette.text,
      fontSize: scale(11.5, 0.94, 1.02),
      fontFamily: Fonts.sans,
    },
    previewMessageBubble: {
      width: '82%',
      height: vertical(22, 0.92, 1.02),
      alignSelf: 'flex-end',
      borderRadius: scale(12, 0.94, 1.02),
      backgroundColor: '#1A1D25',
    },
    previewMessageBubbleSmall: {
      width: '58%',
      height: vertical(18, 0.92, 1.02),
      alignSelf: 'flex-end',
      borderRadius: scale(10, 0.94, 1.02),
      backgroundColor: '#14171D',
    },
    previewKeyboardDock: {
      marginTop: 'auto',
      borderRadius: scale(12, 0.94, 1.02),
      backgroundColor: '#13161C',
      paddingHorizontal: scale(10, 0.94, 1.02),
      paddingVertical: vertical(8, 0.92, 1.02),
      flexDirection: 'row-reverse',
      alignItems: 'center',
      gap: scale(8, 0.94, 1.02),
    },
    previewKeyboardRoundKey: {
      width: scale(30, 0.94, 1.02),
      height: scale(30, 0.94, 1.02),
      borderRadius: scale(10, 0.94, 1.02),
      backgroundColor: '#2B2F36',
      alignItems: 'center',
      justifyContent: 'center',
    },
    previewKeyboardSpace: {
      flex: 1,
      height: vertical(28, 0.92, 1.02),
      borderRadius: scale(10, 0.94, 1.02),
      backgroundColor: '#3B3F47',
    },
    previewChatmenChip: {
      alignSelf: 'flex-end',
      marginTop: vertical(8, 0.92, 1.02),
      flexDirection: 'row-reverse',
      alignItems: 'center',
      gap: scale(6, 0.94, 1.02),
      borderRadius: scale(999, 0.94, 1.02),
      backgroundColor: '#4A2526',
      borderWidth: 1,
      borderColor: '#6A3031',
      paddingHorizontal: scale(10, 0.94, 1.02),
      paddingVertical: vertical(6, 0.92, 1.02),
    },
    previewChipLogo: {
      width: scale(14, 0.94, 1.02),
      height: scale(14, 0.94, 1.02),
    },
    previewChatmenChipText: {
      color: Palette.accent,
      fontSize: scale(11.5, 0.94, 1.02),
      fontFamily: Fonts.display,
    },
    previewToggleIdentity: {
      flexDirection: 'row-reverse',
      alignItems: 'center',
      gap: scale(8, 0.94, 1.02),
    },
    previewIdentityLogo: {
      width: scale(18, 0.94, 1.02),
      height: scale(18, 0.94, 1.02),
    },
    previewToggleIdentityText: {
      color: Palette.text,
      fontSize: scale(12.5, 0.94, 1.02),
      fontFamily: Fonts.display,
    },
    openKeyboardButton: {
      minHeight: vertical(54, 0.94, 1.02),
      borderRadius: scale(12, 0.94, 1.02),
      backgroundColor: Palette.accent,
      alignItems: 'center',
      justifyContent: 'center',
    },
    openKeyboardText: {
      color: Palette.text,
      fontSize: scale(18, 0.94, 1.02),
      fontFamily: Fonts.display,
    },
    keyboardAnchorInput: {
      position: 'absolute',
      left: 0,
      bottom: 0,
      width: 1,
      height: 1,
      opacity: 0,
    },
  });
}
