import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { useFocusEffect } from '@react-navigation/native';
import { useRouter } from 'expo-router';
import { useCallback, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import Swipeable from 'react-native-gesture-handler/Swipeable';

import { AppScreen } from '@/components/app-screen';
import { useChatIntent } from '@/components/chat-intent-context';
import { usePersona } from '@/components/persona-context';
import { useSession } from '@/components/session-context';
import { FloatingLoop } from '@/components/ui/floating-loop';
import { Reveal } from '@/components/ui/reveal';
import { ScalePressable } from '@/components/ui/scale-pressable';
import { chatActions, chatFilters } from '@/constants/mock-data';
import { Fonts, Palette } from '@/constants/theme';
import {
  ChatThread,
  createChatThreadWithGreeting,
  deleteChatThread,
  formatChatThreadTime,
  listChatThreads,
} from '@/utils/chat-service';
import { pickImagesFromDevice } from '@/utils/device-gallery';
import { useResponsiveMetrics } from '@/utils/responsive';

export default function ChatScreen() {
  const router = useRouter();
  const { setPendingIntent } = useChatIntent();
  const { activePersonaLabel } = usePersona();
  const { user } = useSession();
  const [threads, setThreads] = useState<ChatThread[]>([]);
  const [selectedFilter, setSelectedFilter] = useState<(typeof chatFilters)[number]>('All');
  const [search, setSearch] = useState('');
  const [screenshotCount, setScreenshotCount] = useState(0);
  const [deletingThreadId, setDeletingThreadId] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [hasResolvedInitialLoad, setHasResolvedInitialLoad] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const ui = useResponsiveMetrics();
  const styles = getStyles(ui.scale, ui.vertical, ui.isCompact);
  const filteredThreads = useMemo(
    () => filterThreads(threads, search, selectedFilter),
    [search, selectedFilter, threads]
  );
  const hasHistory = threads.length > 0;
  const isLoadingHistory = !hasResolvedInitialLoad || (isLoading && !hasHistory);

  const loadThreads = useCallback(async () => {
    if (!user) {
      setThreads([]);
      setErrorMessage(null);
      setIsLoading(false);
      setHasResolvedInitialLoad(true);
      return;
    }

    setIsLoading(true);
    setErrorMessage(null);

    try {
      const nextThreads = await listChatThreads(user.id);
      setThreads(nextThreads);
    } catch (error) {
      setErrorMessage(getErrorMessage(error, 'Could not load your chats.'));
    } finally {
      setIsLoading(false);
      setHasResolvedInitialLoad(true);
    }
  }, [user]);

  useFocusEffect(
    useCallback(() => {
      void loadThreads();
    }, [loadThreads])
  );

  async function handlePickScreenshots() {
    if (!user) {
      return;
    }

    const pickedImages = await pickImagesFromDevice({
      includeBase64: true,
      maxSelection: 5,
    });

    if (!pickedImages?.length) {
      return;
    }

    setScreenshotCount(pickedImages.length);
    setErrorMessage(null);

    try {
      const thread = await createChatThreadWithGreeting({
        activePersonaLabel,
        includeGreeting: false,
        source: 'screenshot',
        userId: user.id,
        userName: user.name,
      });

      setPendingIntent(thread.id, {
        attachments: pickedImages,
        autoSend: true,
      });

      setScreenshotCount(0);
      router.push({
        pathname: '/chat/[threadId]',
        params: { threadId: thread.id },
      });
    } catch (error) {
      const message = getErrorMessage(error, 'Could not start screenshot analysis.');
      setErrorMessage(message);
      Alert.alert('Chatmen', message);
    }
  }

  const handleDeleteThread = useCallback(
    async (thread: ChatThread) => {
      if (!user || deletingThreadId) {
        return;
      }

      const previousThreads = threads;
      setDeletingThreadId(thread.id);
      setErrorMessage(null);
      setThreads((current) => current.filter((item) => item.id !== thread.id));

      try {
        await deleteChatThread(thread.id, user.id);
      } catch (error) {
        setThreads(previousThreads);
        const message = getErrorMessage(error, 'Could not delete that chat.');
        setErrorMessage(message);
        Alert.alert('Chatmen', message);
      } finally {
        setDeletingThreadId(null);
      }
    },
    [deletingThreadId, threads, user]
  );

  return (
    <AppScreen scroll={false} contentStyle={styles.screenContent}>
      <View style={styles.fixedSection}>
        <Text style={styles.title}>Chats</Text>
        <Text style={styles.subtitle}>Start fresh or upload a screenshot</Text>

        <View style={styles.actionsRow}>
          {chatActions.map((action) => {
            const actionSubtitle =
              action.id === 'screenshot' && screenshotCount > 0
                ? `${screenshotCount} selected`
                : action.subtitle;

            return (
              <View key={action.title} style={styles.actionSlot}>
                <ScalePressable
                  onPress={() => {
                    if (action.id === 'new-chat') {
                      router.push('/new-chat');
                      return;
                    }

                    void handlePickScreenshots();
                  }}
                  style={styles.actionCard}>
                  <View style={styles.actionIconWrap}>
                    <MaterialIcons name={action.icon} size={22} color={Palette.text} />
                  </View>
                  <View style={styles.actionCopy}>
                    <Text numberOfLines={1} style={styles.actionTitle}>
                      {action.title}
                    </Text>
                    <Text numberOfLines={1} style={styles.actionSubtitle}>
                      {actionSubtitle}
                    </Text>
                  </View>
                </ScalePressable>
              </View>
            );
          })}
        </View>

        {errorMessage ? <Text style={styles.errorText}>{errorMessage}</Text> : null}

        {hasHistory ? (
          <View style={styles.searchFilterRow}>
            <View style={styles.searchBox}>
              <MaterialIcons name="search" size={22} color={Palette.textMuted} />
              <TextInput
                value={search}
                onChangeText={setSearch}
                placeholder="Search chats..."
                placeholderTextColor={Palette.textMuted}
                style={styles.searchInput}
              />
            </View>

            <View style={styles.filterGroup}>
              {chatFilters.map((filter) => {
                const active = filter === selectedFilter;
                return (
                  <ScalePressable
                    key={filter}
                    onPress={() => setSelectedFilter(filter)}
                    scaleTo={0.94}
                    style={[styles.filterPill, active && styles.filterPillActive]}>
                    <Text
                      numberOfLines={1}
                      style={[styles.filterText, active && styles.filterTextActive]}>
                      {filter}
                    </Text>
                  </ScalePressable>
                );
              })}
            </View>
          </View>
        ) : null}
      </View>

      {hasHistory ? (
        <View style={styles.threadScrollWrap}>
          {isLoading ? (
            <View style={styles.threadLoaderWrap}>
              <ActivityIndicator color={Palette.accent} size="small" />
            </View>
          ) : null}
          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.threadScrollContent}>
            {filteredThreads.length ? (
              <View style={styles.threadList}>
                {filteredThreads.map((thread, index) => (
                  <Reveal
                    key={thread.id}
                    delay={300 + index * 60}
                    duration={420}
                    from="bottom">
                    <SwipeableThreadCard
                      deleting={deletingThreadId === thread.id}
                      onDelete={() => void handleDeleteThread(thread)}
                      onPress={() =>
                        router.push({
                          pathname: '/chat/[threadId]',
                          params: { threadId: thread.id },
                        })
                      }
                      styles={styles}
                      thread={thread}
                    />
                  </Reveal>
                ))}
              </View>
            ) : (
              <Text style={styles.emptySearch}>No chats matched that search.</Text>
            )}
          </ScrollView>
        </View>
      ) : isLoadingHistory ? (
        <View style={styles.emptyStateWrap}>
          <View style={styles.emptyLoaderWrap}>
            <ActivityIndicator color={Palette.accent} size="small" />
          </View>
        </View>
      ) : (
        <View style={styles.emptyStateWrap}>
          <Reveal delay={260} duration={460} from="bottom">
            <View style={styles.emptyState}>
              <FloatingLoop amplitude={5} duration={2600}>
                <MaterialIcons
                  name="chat-bubble-outline"
                  size={ui.scale(62, 0.84, 1)}
                  color="#8E8E93"
                  style={styles.emptyIcon}
                />
              </FloatingLoop>
              <Text style={styles.emptyTitle}>No chats yet</Text>
              <Text style={styles.emptySubtitle}>
                Create a new chat or upload a screenshot to get started
              </Text>
            </View>
          </Reveal>
        </View>
      )}
    </AppScreen>
  );
}

function SwipeableThreadCard({
  deleting,
  onDelete,
  onPress,
  styles,
  thread,
}: {
  deleting: boolean;
  onDelete: () => void;
  onPress: () => void;
  styles: ReturnType<typeof getStyles>;
  thread: ChatThread;
}) {
  const swipeableRef = useRef<Swipeable | null>(null);

  return (
    <Swipeable
      ref={swipeableRef}
      friction={1.8}
      overshootRight={false}
      rightThreshold={44}
      renderRightActions={() => (
        <ScalePressable
          disabled={deleting}
          onPress={() => {
            swipeableRef.current?.close();
            onDelete();
          }}
          style={[styles.deleteAction, deleting && styles.deleteActionDisabled]}>
          {deleting ? (
            <ActivityIndicator color={Palette.text} size="small" />
          ) : (
            <>
              <MaterialIcons name="delete-outline" size={24} color={Palette.text} />
              <Text style={styles.deleteActionText}>Delete</Text>
            </>
          )}
        </ScalePressable>
      )}>
      <ScalePressable disabled={deleting} onPress={onPress} style={styles.threadCard}>
        <View style={styles.threadAvatar}>
          <MaterialIcons
            name={thread.source === 'screenshot' ? 'photo-library' : 'chat'}
            size={24}
            color="#9A9AA0"
          />
        </View>

        <View style={styles.threadBody}>
          <View style={styles.threadHeader}>
            <Text style={styles.threadTitle}>{thread.title}</Text>
            <Text style={styles.threadTime}>{formatChatThreadTime(thread.last_message_at)}</Text>
          </View>
          <Text numberOfLines={2} style={styles.threadSubtitle}>
            {thread.last_message_preview || 'New chat'}
          </Text>
        </View>

        <MaterialIcons
          name="chevron-right"
          size={18}
          color={Palette.textMuted}
          style={styles.threadChevron}
        />
      </ScalePressable>
    </Swipeable>
  );
}

function filterThreads(
  threads: ChatThread[],
  search: string,
  filter: (typeof chatFilters)[number]
) {
  const normalizedSearch = search.trim().toLowerCase();

  return threads.filter((thread) => {
    if (filter === 'Person' && thread.source !== 'manual') {
      return false;
    }

    if (filter === 'Other' && thread.source !== 'screenshot') {
      return false;
    }

    if (!normalizedSearch) {
      return true;
    }

    const haystack = `${thread.title} ${thread.last_message_preview ?? ''}`.toLowerCase();
    return haystack.includes(normalizedSearch);
  });
}

function getStyles(
  scale: (size: number, minFactor?: number, maxFactor?: number) => number,
  vertical: (size: number, minFactor?: number, maxFactor?: number) => number,
  isCompact: boolean
) {
  const filterWidth = scale(isCompact ? 152 : 166, 0.78, 1);

  return StyleSheet.create({
    screenContent: {
      flex: 1,
      minHeight: 0,
      paddingBottom: 0,
    },
    fixedSection: {
      flexShrink: 0,
    },
    title: {
      color: Palette.text,
      fontSize: scale(30, 0.8, 1.04),
      lineHeight: scale(36, 0.82, 1.04),
      fontFamily: Fonts.display,
    },
    subtitle: {
      marginTop: vertical(8, 0.88, 1.02),
      color: Palette.textMuted,
      fontSize: scale(16, 0.84, 1.02),
      lineHeight: scale(22, 0.84, 1.04),
      fontFamily: Fonts.sans,
    },
    actionsRow: {
      marginTop: scale(24),
      flexDirection: 'row',
      alignItems: 'stretch',
      gap: scale(12),
    },
    actionSlot: {
      flex: 1,
      minWidth: 0,
    },
    actionCard: {
      width: '100%',
      minHeight: scale(68, 0.82, 1),
      borderRadius: scale(18),
      backgroundColor: Palette.surface,
      borderWidth: 1,
      borderColor: Palette.line,
      paddingHorizontal: scale(12, 0.8, 1),
      paddingVertical: scale(12, 0.8, 1),
      flexDirection: 'row',
      alignItems: 'center',
      gap: scale(10, 0.82, 1),
    },
    actionIconWrap: {
      width: scale(40, 0.8, 1),
      height: scale(40, 0.8, 1),
      borderRadius: scale(13, 0.8, 1),
      backgroundColor: Palette.accent,
      alignItems: 'center',
      justifyContent: 'center',
    },
    actionCopy: {
      flex: 1,
      minWidth: 0,
      gap: scale(2),
    },
    actionTitle: {
      color: Palette.text,
      fontSize: scale(15, 0.84, 1.02),
      fontFamily: Fonts.display,
    },
    actionSubtitle: {
      color: Palette.textMuted,
      fontSize: scale(12.5, 0.8, 1.02),
      fontFamily: Fonts.sans,
    },
    errorText: {
      marginTop: scale(14),
      color: Palette.accentStrong,
      fontSize: scale(13.5, 0.9, 1.02),
      lineHeight: scale(20, 0.9, 1.02),
      fontFamily: Fonts.sans,
    },
    threadLoaderWrap: {
      paddingBottom: scale(14),
      alignItems: 'center',
      justifyContent: 'center',
    },
    searchFilterRow: {
      marginTop: vertical(22, 0.88, 1.02),
      flexDirection: isCompact ? 'column' : 'row',
      gap: scale(12),
    },
    searchBox: {
      flex: 1,
      height: scale(48, 0.84, 1),
      borderRadius: scale(14),
      backgroundColor: Palette.surface,
      borderWidth: 1,
      borderColor: Palette.line,
      flexDirection: 'row',
      alignItems: 'center',
      gap: scale(8, 0.8, 1),
      paddingHorizontal: scale(14, 0.8, 1),
    },
    searchInput: {
      flex: 1,
      color: Palette.text,
      fontSize: scale(15, 0.84, 1.02),
      fontFamily: Fonts.sans,
    },
    filterGroup: {
      width: isCompact ? '100%' : filterWidth,
      height: vertical(48, 0.84, 1),
      borderRadius: scale(14),
      backgroundColor: Palette.surface,
      borderWidth: 1,
      borderColor: Palette.line,
      padding: scale(5, 0.8, 1),
      flexDirection: 'row',
      gap: scale(4, 0.8, 1),
    },
    filterPill: {
      flex: 1,
      minWidth: 0,
      borderRadius: scale(11, 0.8, 1),
      alignItems: 'center',
      justifyContent: 'center',
    },
    filterPillActive: {
      backgroundColor: Palette.surfaceElevated,
    },
    filterText: {
      color: Palette.textMuted,
      fontSize: scale(12.5, 0.78, 1),
      fontFamily: Fonts.display,
    },
    filterTextActive: {
      color: Palette.text,
    },
    threadList: {
      gap: scale(12),
    },
    threadScrollWrap: {
      flex: 1,
      marginTop: scale(22),
      minHeight: 0,
    },
    threadScrollContent: {
      paddingBottom: scale(12),
    },
    threadCard: {
      borderRadius: scale(16),
      backgroundColor: Palette.surface,
      borderWidth: 1,
      borderColor: Palette.line,
      paddingHorizontal: scale(14, 0.84, 1),
      paddingVertical: scale(15, 0.84, 1),
      flexDirection: 'row',
      alignItems: 'center',
      gap: scale(12, 0.84, 1),
    },
    deleteAction: {
      width: scale(86, 0.88, 1),
      borderRadius: scale(16),
      marginLeft: scale(10, 0.84, 1),
      backgroundColor: Palette.accent,
      alignItems: 'center',
      justifyContent: 'center',
      gap: scale(8, 0.84, 1),
    },
    deleteActionDisabled: {
      opacity: 0.82,
    },
    deleteActionText: {
      color: Palette.text,
      fontSize: scale(14, 0.84, 1.02),
      lineHeight: scale(18, 0.84, 1.02),
      fontFamily: Fonts.display,
    },
    threadAvatar: {
      width: scale(48, 0.86, 1),
      height: scale(48, 0.86, 1),
      borderRadius: scale(10, 0.84, 1),
      backgroundColor: '#3A3A3C',
      alignItems: 'center',
      justifyContent: 'center',
    },
    threadBody: {
      flex: 1,
      minWidth: 0,
      gap: scale(3, 0.84, 1),
    },
    threadHeader: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      justifyContent: 'space-between',
      flexWrap: 'wrap',
      gap: scale(8, 0.84, 1),
    },
    threadTitle: {
      color: Palette.text,
      fontSize: scale(16, 0.88, 1.02),
      lineHeight: scale(19, 0.88, 1.02),
      fontFamily: Fonts.display,
      flexShrink: 1,
    },
    threadTime: {
      color: Palette.textMuted,
      fontSize: scale(14, 0.84, 1.02),
      lineHeight: scale(18, 0.84, 1.02),
      fontFamily: Fonts.sans,
    },
    threadSubtitle: {
      color: Palette.textMuted,
      fontSize: scale(13.5, 0.84, 1.02),
      lineHeight: scale(18, 0.84, 1.02),
      fontFamily: Fonts.sans,
    },
    threadChevron: {
      marginLeft: scale(2, 0.8, 1),
    },
    emptySearch: {
      marginTop: scale(24),
      color: Palette.textMuted,
      fontSize: scale(15, 0.9, 1.02),
      lineHeight: scale(22, 0.9, 1.02),
      fontFamily: Fonts.sans,
      textAlign: 'center',
    },
    emptyState: {
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: scale(28, 0.84, 1),
    },
    emptyStateWrap: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
    },
    emptyLoaderWrap: {
      paddingTop: scale(36),
      alignItems: 'center',
      justifyContent: 'center',
    },
    emptyIcon: {
      marginBottom: scale(28, 0.84, 1),
    },
    emptyTitle: {
      color: Palette.text,
      fontSize: scale(20, 0.86, 1.02),
      lineHeight: scale(24, 0.86, 1.02),
      fontFamily: Fonts.display,
      textAlign: 'center',
    },
    emptySubtitle: {
      marginTop: scale(14, 0.84, 1),
      color: Palette.textMuted,
      fontSize: scale(16, 0.82, 1),
      lineHeight: scale(23, 0.82, 1.02),
      fontFamily: Fonts.sans,
      textAlign: 'center',
      maxWidth: scale(230, 0.88, 1),
    },
  });
}

function getErrorMessage(error: unknown, fallback: string) {
  if (error instanceof Error && error.message.trim()) {
    return error.message;
  }

  return fallback;
}
