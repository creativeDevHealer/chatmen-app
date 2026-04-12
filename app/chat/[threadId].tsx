import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { Image } from 'expo-image';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
    ActivityIndicator,
    Alert,
    Dimensions,
    Keyboard,
    KeyboardAvoidingView,
    Platform,
    ScrollView,
    StyleSheet,
    Text,
    TextInput,
    View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAppShell } from '@/components/app-shell';
import { useChatIntent } from '@/components/chat-intent-context';
import { usePersona } from '@/components/persona-context';
import { PersonaMark } from '@/components/persona-mark';
import { PersonaPickerSheet } from '@/components/persona-picker-sheet';
import { useSession } from '@/components/session-context';
import { Reveal } from '@/components/ui/reveal';
import { ScalePressable } from '@/components/ui/scale-pressable';
import { Fonts, Palette } from '@/constants/theme';
import {
    ChatAttachment,
    ChatMessage,
    ChatThread,
    getChatThread,
    listChatMessages,
    sendChatMessage,
} from '@/utils/chat-service';
import { PickedDeviceImage, pickImagesFromDevice } from '@/utils/device-gallery';
import { useResponsiveMetrics } from '@/utils/responsive';

type SendOverrides = {
  attachments: PickedDeviceImage[];
  text: string;
};

export default function ChatThreadScreen() {
  const router = useRouter();
  const { threadId } = useLocalSearchParams<{ threadId: string }>();
  const { openMenu } = useAppShell();
  const { consumePendingIntent } = useChatIntent();
  const { activePersonaLabel, setActivePersonaLabel } = usePersona();
  const { user } = useSession();
  const insets = useSafeAreaInsets();
  const ui = useResponsiveMetrics();
  const styles = getStyles(ui.scale, ui.vertical);
  const minInputHeight =
    Platform.OS === 'ios' ? ui.vertical(28, 0.94, 1.04) : ui.vertical(22, 0.9, 1.02);
  const maxInputHeight = ui.vertical(104, 0.9, 1.04);
  const scrollRef = useRef<ScrollView | null>(null);
  const processedIntentThreadId = useRef<string | null>(null);
  const [thread, setThread] = useState<ChatThread | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [optimisticMessage, setOptimisticMessage] = useState<ChatMessage | null>(null);
  const [draftText, setDraftText] = useState('');
  const [draftAttachments, setDraftAttachments] = useState<PickedDeviceImage[]>([]);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [inputHeight, setInputHeight] = useState(minInputHeight);
  const [isLoading, setIsLoading] = useState(true);
  const [isKeyboardVisible, setIsKeyboardVisible] = useState(false);
  const [keyboardInset, setKeyboardInset] = useState(0);
  const [isSending, setIsSending] = useState(false);
  const [personaPickerOpen, setPersonaPickerOpen] = useState(false);
  const safeThreadId = typeof threadId === 'string' ? threadId : '';
  const canSend = draftText.trim().length > 0 || draftAttachments.length > 0;
  const headerTitle = thread?.title || "צ'אט חדש";
  const visibleMessages = useMemo(
    () => (optimisticMessage ? [...messages, optimisticMessage] : messages),
    [messages, optimisticMessage]
  );
  const emptyCopy = useMemo(
    () => (!isLoading && !visibleMessages.length ? "הצ'אט הזה ריק כרגע." : null),
    [isLoading, visibleMessages.length]
  );

  const loadConversation = useCallback(async (showLoader = true) => {
    if (!user || !safeThreadId) {
      return;
    }

    if (showLoader) {
      setIsLoading(true);
    }

    setErrorMessage(null);

    try {
      const [nextThread, nextMessages] = await Promise.all([
        getChatThread(safeThreadId, user.id),
        listChatMessages(safeThreadId, user.id),
      ]);

      if (!nextThread) {
        setThread(null);
        setMessages([]);
        setOptimisticMessage(null);
        setErrorMessage("לא נמצא צ'אט כזה.");
        return;
      }

      setThread(nextThread);
      setMessages(nextMessages);
      setOptimisticMessage(null);
    } catch (error) {
      setErrorMessage(getErrorMessage(error, "לא ניתן לטעון את הצ'אט הזה."));
    } finally {
      if (showLoader) {
        setIsLoading(false);
      }
    }
  }, [safeThreadId, user]);

  const handleSend = useCallback(
    async (overrides?: SendOverrides) => {
      if (!user || !thread || isSending) {
        return;
      }

      const textToSend = overrides?.text ?? draftText;
      const attachmentsToSend = overrides?.attachments ?? draftAttachments;
      const personaForMessage = activePersonaLabel;

      if (!textToSend.trim() && attachmentsToSend.length === 0) {
        return;
      }

      const nextOptimisticMessage = createOptimisticUserMessage(
        textToSend,
        attachmentsToSend,
        personaForMessage
      );
      setIsSending(true);
      setErrorMessage(null);
      setOptimisticMessage(nextOptimisticMessage);

      if (!overrides) {
        setDraftText('');
        setDraftAttachments([]);
        setInputHeight(minInputHeight);
      }

      try {
        await sendChatMessage({
          attachments: attachmentsToSend,
          personaLabel: personaForMessage,
          text: textToSend,
          thread,
          userId: user.id,
          userName: user.name,
        });

        await loadConversation(false);
      } catch (error) {
        setOptimisticMessage(null);
        setDraftText(textToSend);
        setDraftAttachments(attachmentsToSend);

        const message = getErrorMessage(error, 'לא ניתן לשלוח את ההודעה הזו.');
        setErrorMessage(message);
        Alert.alert('צאטמן', message);
      } finally {
        setIsSending(false);
      }
    },
    [
      draftAttachments,
      draftText,
      isSending,
      loadConversation,
      minInputHeight,
      activePersonaLabel,
      thread,
      user,
    ]
  );

  useEffect(() => {
    if (!user || !safeThreadId) {
      return;
    }

    void loadConversation();
  }, [loadConversation, safeThreadId, user]);

  useEffect(() => {
    if (!thread || !user || processedIntentThreadId.current === thread.id) {
      return;
    }

    processedIntentThreadId.current = thread.id;
    const pendingIntent = consumePendingIntent(thread.id);

    if (!pendingIntent) {
      return;
    }

    if (pendingIntent.autoSend) {
      void handleSend({
        attachments: pendingIntent.attachments,
        text: pendingIntent.text ?? '',
      });
      return;
    }

    if (pendingIntent.text) {
      setDraftText(pendingIntent.text);
    }

    if (pendingIntent.attachments.length) {
      setDraftAttachments(pendingIntent.attachments.slice(0, 5));
    }
  }, [consumePendingIntent, handleSend, thread, user]);

  useEffect(() => {
    setInputHeight(minInputHeight);
  }, [minInputHeight]);

  useEffect(() => {
    if (Platform.OS === 'ios') {
      const screenHeight = Dimensions.get('window').height;
      const handleFrameChange = (event: {
        endCoordinates: {
          screenY: number;
          height: number;
        };
      }) => {
        const overlap = Math.max(0, screenHeight - event.endCoordinates.screenY - insets.bottom);
        setKeyboardInset(overlap);
        setIsKeyboardVisible(overlap > 0);
      };

      const frameSubscription = Keyboard.addListener('keyboardWillChangeFrame', handleFrameChange);
      const hideSubscription = Keyboard.addListener('keyboardWillHide', () => {
        setKeyboardInset(0);
        setIsKeyboardVisible(false);
      });

      return () => {
        frameSubscription.remove();
        hideSubscription.remove();
      };
    }

    const showSubscription = Keyboard.addListener('keyboardDidShow', () => {
      setIsKeyboardVisible(true);
    });
    const hideSubscription = Keyboard.addListener('keyboardDidHide', () => {
      setIsKeyboardVisible(false);
    });

    return () => {
      showSubscription.remove();
      hideSubscription.remove();
    };
  }, [insets.bottom]);

  useEffect(() => {
    const timer = setTimeout(() => {
      scrollRef.current?.scrollToEnd({ animated: true });
    }, 40);

    return () => clearTimeout(timer);
  }, [draftAttachments.length, isSending, optimisticMessage, visibleMessages]);

  async function handlePickScreenshots() {
    const pickedImages = await pickImagesFromDevice({
      includeBase64: true,
      maxSelection: 5,
    });

    if (!pickedImages?.length) {
      return;
    }

    setDraftAttachments((current) => {
      const remainingSlots = Math.max(0, 5 - current.length);
      const nextAttachments = [...current, ...pickedImages.slice(0, remainingSlots)];

      if (current.length + pickedImages.length > 5) {
        Alert.alert('עד 5 צילומי מסך', 'אפשר לצרף עד 5 צילומי מסך בכל פעם.');
      }

      return nextAttachments;
    });
  }

  function removeDraftAttachment(imageId: string) {
    setDraftAttachments((current) => current.filter((attachment) => attachment.id !== imageId));
  }

  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
        <View style={styles.screen}>
          <View style={styles.header}>
            <Reveal delay={20} duration={320} from="left">
              <View style={styles.headerLeft}>
                <ScalePressable
                  hitSlop={8}
                  onPress={() => router.back()}
                  scaleTo={0.9}
                  style={styles.headerIconButton}>
                  <MaterialIcons name="arrow-forward-ios" size={ui.scale(22)} color={Palette.text} />
                </ScalePressable>
                <Text numberOfLines={1} style={styles.headerTitle}>
                  {headerTitle}
                </Text>
              </View>
            </Reveal>

            <Reveal delay={60} duration={320} from="right">
              <ScalePressable
                hitSlop={8}
                onPress={openMenu}
                scaleTo={0.9}
                style={styles.headerIconButton}>
                <MaterialIcons name="menu" size={ui.scale(28)} color={Palette.text} />
              </ScalePressable>
            </Reveal>
          </View>

          <KeyboardAvoidingView
            style={styles.keyboardAvoiding}
            behavior={Platform.OS === 'android' ? 'height' : undefined}
            keyboardVerticalOffset={0}>
              <View style={styles.historyWrap}>
                <ScrollView
                  ref={scrollRef}
                  style={styles.historyScroll}
                  contentContainerStyle={styles.content}
                  keyboardShouldPersistTaps="handled"
                  showsVerticalScrollIndicator={false}>
                  {isLoading ? (
                    <View style={styles.loaderWrap}>
                      <ActivityIndicator color={Palette.accent} size="small" />
                    </View>
                  ) : null}

                  {!isLoading
                    ? visibleMessages.map((message, index) => (
                        <Reveal
                          key={message.id}
                          delay={Math.min(40 + index * 26, 220)}
                          duration={320}
                          from={message.role === 'assistant' ? 'left' : 'right'}>
                          <MessageBubble message={message} styles={styles} />
                        </Reveal>
                      ))
                    : null}

                  {emptyCopy ? <Text style={styles.emptyCopy}>{emptyCopy}</Text> : null}

                  {isSending ? (
                    <View style={styles.typingRow}>
                      <View style={styles.typingBubble}>
                        <ActivityIndicator color={Palette.accent} size="small" />
                        <Text style={styles.typingText}>Chatmen חושב...</Text>
                      </View>
                    </View>
                  ) : null}
                </ScrollView>
              </View>

              {errorMessage ? <Text style={styles.errorText}>{errorMessage}</Text> : null}

              <View
                style={[
                  styles.composerDock,
                  Platform.OS === 'ios' && keyboardInset > 0 && { marginBottom: keyboardInset },
                  isKeyboardVisible && Platform.OS === 'android' && styles.composerDockKeyboardOpen,
                ]}>
                <ScalePressable onPress={handlePickScreenshots} scaleTo={0.94} style={styles.cameraButton}>
                  <MaterialIcons name="photo-camera" size={ui.scale(23)} color={Palette.accent} />
                  {draftAttachments.length > 0 ? (
                    <View style={styles.cameraBadge}>
                      <Text style={styles.cameraBadgeText}>{draftAttachments.length}</Text>
                    </View>
                  ) : null}
                </ScalePressable>

                <ScalePressable
                  onPress={() => setPersonaPickerOpen(true)}
                  scaleTo={0.94}
                  style={styles.personaButtonWrap}>
                  <View style={styles.personaButton}>
                    <PersonaMark
                      label={activePersonaLabel}
                      size={ui.scale(24, 0.92, 1.02)}
                      iconSize={ui.scale(12, 0.92, 1.02)}
                    />
                    <MaterialIcons
                      name={personaPickerOpen ? 'keyboard-arrow-down' : 'keyboard-arrow-up'}
                      size={ui.scale(16)}
                      color={Palette.accent}
                    />
                  </View>
                </ScalePressable>

                <View style={styles.composerMain}>
                  {draftAttachments.length ? (
                    <ScrollView
                      horizontal
                      showsHorizontalScrollIndicator={false}
                      contentContainerStyle={styles.draftStrip}>
                      {draftAttachments.map((attachment) => (
                        <View key={attachment.id} style={styles.draftThumbWrap}>
                          <Image
                            contentFit="cover"
                            source={{ uri: attachment.uri }}
                            style={styles.draftThumb}
                          />
                          <ScalePressable
                            onPress={() => removeDraftAttachment(attachment.id)}
                            scaleTo={0.9}
                            style={styles.removeAttachmentButton}>
                            <MaterialIcons name="close" size={ui.scale(14)} color={Palette.text} />
                          </ScalePressable>
                        </View>
                      ))}
                    </ScrollView>
                  ) : null}

                  <View style={styles.inputWrap}>
                    <TextInput
                      value={draftText}
                      onChangeText={setDraftText}
                      onContentSizeChange={(event) => {
                        const contentHeight =
                          event.nativeEvent.contentSize.height +
                          (Platform.OS === 'ios' ? ui.vertical(2, 0.9, 1.02) : 0);
                        const nextHeight = Math.min(
                          maxInputHeight,
                          Math.max(minInputHeight, contentHeight)
                        );

                        if (Math.abs(nextHeight - inputHeight) > 1) {
                          setInputHeight(nextHeight);
                        }
                      }}
                      multiline
                      blurOnSubmit={false}
                      placeholder="הקלד/י הודעה"
                      placeholderTextColor={Palette.textMuted}
                      selectionColor={Palette.accent}
                      style={[styles.input, { height: inputHeight }]}
                    />
                    <ScalePressable
                      disabled={!canSend || isSending}
                      onPress={() => void handleSend()}
                      scaleTo={0.9}
                      style={[styles.sendButton, canSend && !isSending && styles.sendButtonActive]}>
                      <MaterialIcons
                        name="north"
                        size={ui.scale(18)}
                        color={canSend && !isSending ? Palette.text : Palette.textMuted}
                      />
                    </ScalePressable>
                  </View>
                </View>
              </View>
          </KeyboardAvoidingView>
        </View>
      </SafeAreaView>
      <PersonaPickerSheet
        visible={personaPickerOpen}
        activePersonaLabel={activePersonaLabel}
        onClose={() => setPersonaPickerOpen(false)}
        onSelect={setActivePersonaLabel}
      />
    </>
  );
}

function MessageBubble({
  message,
  styles,
}: {
  message: ChatMessage;
  styles: ReturnType<typeof getStyles>;
}) {
  const isAssistant = message.role === 'assistant';
  const displayContent = isAssistant ? normalizeAssistantDisplayText(message.content) : message.content;

  return (
    <View style={[styles.messageRow, isAssistant ? styles.messageRowAssistant : styles.messageRowUser]}>
      <View style={[styles.messageBubble, isAssistant ? styles.assistantBubble : styles.userBubble]}>
        {message.attachments.length ? (
          <View style={styles.attachmentGrid}>
            {message.attachments.map((attachment, index) => (
              <AttachmentThumb
                key={`${message.id}-${attachment.path}-${index}`}
                attachment={attachment}
                styles={styles}
              />
            ))}
          </View>
        ) : null}

        {displayContent ? <Text style={styles.messageText}>{displayContent}</Text> : null}
      </View>
    </View>
  );
}

function AttachmentThumb({
  attachment,
  styles,
}: {
  attachment: ChatAttachment;
  styles: ReturnType<typeof getStyles>;
}) {
  if (!attachment.url) {
    return <View style={[styles.attachmentThumb, styles.attachmentThumbFallback]} />;
  }

  return <Image contentFit="cover" source={{ uri: attachment.url }} style={styles.attachmentThumb} />;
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
    },
    keyboardAvoiding: {
      flex: 1,
    },
    header: {
      paddingHorizontal: scale(18),
      paddingTop: vertical(8),
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: scale(16),
    },
    headerLeft: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: scale(6),
      flex: 1,
      minWidth: 0,
    },
    headerIconButton: {
      width: scale(34),
      height: scale(34),
      alignItems: 'center',
      justifyContent: 'center',
    },
    headerTitle: {
      color: Palette.text,
      fontSize: scale(18, 0.92, 1.04),
      fontFamily: Fonts.display,
      flexShrink: 1,
      textAlign: 'left',
    },
    content: {
      flexGrow: 1,
      paddingHorizontal: scale(18),
      paddingTop: vertical(16),
      paddingBottom: vertical(24),
      gap: vertical(12, 0.92, 1.02),
    },
    historyWrap: {
      flex: 1,
    },
    historyScroll: {
      flex: 1,
    },
    loaderWrap: {
      paddingVertical: vertical(32),
      alignItems: 'center',
      justifyContent: 'center',
    },
    messageRow: {
      flexDirection: 'row',
    },
    messageRowAssistant: {
      justifyContent: 'flex-start',
    },
    messageRowUser: {
      justifyContent: 'flex-end',
    },
    messageBubble: {
      maxWidth: '86%',
      borderRadius: scale(22),
      paddingHorizontal: scale(16),
      paddingVertical: vertical(14),
      gap: vertical(10, 0.92, 1.02),
    },
    assistantBubble: {
      backgroundColor: Palette.surface,
      borderWidth: 1,
      borderColor: Palette.line,
      borderTopLeftRadius: scale(8),
    },
    userBubble: {
      backgroundColor: '#221311',
      borderWidth: 1,
      borderColor: '#4C241F',
      borderTopRightRadius: scale(8),
    },
    messageText: {
      color: Palette.text,
      fontSize: scale(16, 0.92, 1.02),
      lineHeight: scale(24, 0.92, 1.04),
      fontFamily: Fonts.sans,
      writingDirection: 'rtl',
    },
    attachmentGrid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: scale(8),
    },
    attachmentThumb: {
      width: scale(110, 0.88, 1),
      height: scale(110, 0.88, 1),
      borderRadius: scale(16),
      backgroundColor: '#101013',
    },
    attachmentThumbFallback: {
      borderWidth: 1,
      borderColor: Palette.line,
    },
    typingRow: {
      flexDirection: 'row',
      justifyContent: 'flex-start',
    },
    typingBubble: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: scale(10),
      backgroundColor: Palette.surface,
      borderWidth: 1,
      borderColor: Palette.line,
      borderRadius: scale(18),
      paddingHorizontal: scale(16),
      paddingVertical: vertical(12),
    },
    typingText: {
      color: Palette.textMuted,
      fontSize: scale(14, 0.92, 1.02),
      fontFamily: Fonts.sans,
    },
    emptyCopy: {
      color: Palette.textMuted,
      fontSize: scale(15, 0.92, 1.02),
      lineHeight: scale(22, 0.92, 1.02),
      fontFamily: Fonts.sans,
      textAlign: 'center',
      paddingTop: vertical(42),
    },
    errorText: {
      color: Palette.accentStrong,
      fontSize: scale(13, 0.92, 1.02),
      fontFamily: Fonts.sans,
      paddingHorizontal: scale(18),
      paddingBottom: vertical(8),
    },
    draftStrip: {
      paddingRight: scale(6),
      gap: scale(10),
    },
    draftThumbWrap: {
      position: 'relative',
    },
    draftThumb: {
      width: scale(58, 0.88, 1),
      height: scale(58, 0.88, 1),
      borderRadius: scale(14),
      backgroundColor: Palette.surface,
    },
    removeAttachmentButton: {
      position: 'absolute',
      top: scale(6),
      right: scale(6),
      width: scale(22),
      height: scale(22),
      borderRadius: scale(11),
      backgroundColor: 'rgba(0,0,0,0.72)',
      alignItems: 'center',
      justifyContent: 'center',
    },
    composerDock: {
      paddingHorizontal: scale(16),
      paddingTop: vertical(8),
      paddingBottom: Platform.OS === 'android' ? vertical(12, 0.9, 1.02) : vertical(10),
      flexDirection: 'row',
      alignItems: 'flex-end',
      gap: scale(10),
    },
    composerDockKeyboardOpen: {
      paddingBottom: vertical(28, 0.92, 1.06),
    },
    cameraButton: {
      width: scale(46, 0.92, 1.02),
      height: scale(46, 0.92, 1.02),
      borderRadius: scale(17, 0.92, 1.02),
      backgroundColor: Palette.surface,
      borderWidth: 1,
      borderColor: Palette.line,
      alignItems: 'center',
      justifyContent: 'center',
      position: 'relative',
    },
    cameraBadge: {
      position: 'absolute',
      right: scale(-4, 0.92, 1.02),
      top: scale(-4, 0.92, 1.02),
      minWidth: scale(18, 0.92, 1.02),
      height: scale(18, 0.92, 1.02),
      borderRadius: scale(9, 0.92, 1.02),
      backgroundColor: '#00897B',
      borderWidth: 2,
      borderColor: Palette.background,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: scale(4, 0.92, 1.02),
    },
    cameraBadgeText: {
      color: Palette.text,
      fontSize: scale(10, 0.94, 1.02),
      fontFamily: Fonts.display,
    },
    personaButtonWrap: {
      alignItems: 'center',
      justifyContent: 'center',
    },
    personaButton: {
      width: scale(56, 0.92, 1.02),
      height: scale(46, 0.92, 1.02),
      borderRadius: scale(23, 0.92, 1.02),
      backgroundColor: Palette.surface,
      borderWidth: 1,
      borderColor: Palette.line,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: scale(4),
    },
    composerMain: {
      flex: 1,
      gap: vertical(8, 0.9, 1.02),
    },
    inputWrap: {
      minHeight: scale(46, 0.92, 1.02),
      borderRadius: scale(23, 0.92, 1.02),
      backgroundColor: Palette.surface,
      borderWidth: 1,
      borderColor: Palette.line,
      flexDirection: 'row',
      alignItems: Platform.OS === 'ios' ? 'center' : 'flex-end',
      paddingLeft: scale(18),
      paddingRight: scale(6),
      paddingTop: Platform.OS === 'ios' ? vertical(2, 0.9, 1.02) : vertical(5, 0.9, 1.02),
      paddingBottom: Platform.OS === 'ios' ? vertical(2, 0.9, 1.02) : vertical(5, 0.9, 1.02),
      gap: scale(8),
    },
    input: {
      flex: 1,
      color: Palette.text,
      fontSize: scale(17, 0.9, 1.02),
      lineHeight: vertical(22, 0.94, 1.04),
      fontFamily: Fonts.sans,
      maxHeight: vertical(104, 0.9, 1.04),
      paddingTop: Platform.OS === 'ios' ? vertical(1, 0.9, 1.02) : vertical(7, 0.9, 1.02),
      paddingBottom: Platform.OS === 'ios' ? vertical(1, 0.9, 1.02) : vertical(7, 0.9, 1.02),
      paddingVertical: 0,
      textAlignVertical: Platform.OS === 'android' ? 'top' : 'center',
      includeFontPadding: false,
      writingDirection: 'rtl',
    },
    sendButton: {
      width: scale(34, 0.92, 1.02),
      height: scale(34, 0.92, 1.02),
      borderRadius: scale(17, 0.92, 1.02),
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: Platform.OS === 'ios' ? 0 : vertical(1, 0.92, 1.02),
    },
    sendButtonActive: {
      backgroundColor: Palette.accent,
    },
  });
}

function getErrorMessage(error: unknown, fallback: string) {
  if (error instanceof Error && error.message.trim()) {
    return error.message;
  }

  return fallback;
}

function normalizeAssistantDisplayText(text: string) {
  return text
    .replace(/\r/g, '')
    .replace(/^#{1,6}\s*/gm, '')
    .replace(/\*\*(.*?)\*\*/g, '$1')
    .replace(/__(.*?)__/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/^\s*[-*]\s+/gm, '• ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function createOptimisticUserMessage(
  text: string,
  attachments: PickedDeviceImage[],
  personaLabel: string | null
): ChatMessage {
  return {
    attachments: attachments.map((attachment) => ({
      fileName: attachment.fileName,
      height: attachment.height,
      mimeType: attachment.mimeType,
      path: `local:${attachment.id}`,
      url: attachment.uri,
      width: attachment.width,
    })),
    content: text.trim(),
    created_at: new Date().toISOString(),
    id: `optimistic-${Date.now()}`,
    persona_label: personaLabel,
    role: 'user',
    thread_id: 'optimistic',
    user_id: 'optimistic',
  };
}
