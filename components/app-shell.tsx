import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { useRouter } from 'expo-router';
import { createContext, PropsWithChildren, useContext, useEffect, useState } from 'react';
import { Keyboard, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

import { useSession } from '@/components/session-context';
import { Reveal } from '@/components/ui/reveal';
import { ScalePressable } from '@/components/ui/scale-pressable';
import { drawerBottomLinks, drawerTopLinks } from '@/constants/mock-data';
import { Fonts, Palette } from '@/constants/theme';
import { useResponsiveMetrics } from '@/utils/responsive';

type AppShellContextValue = {
  openMenu: () => void;
};

const AppShellContext = createContext<AppShellContextValue | null>(null);

export function AppShellProvider({ children }: PropsWithChildren) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [drawerMounted, setDrawerMounted] = useState(false);
  const { signOut, user } = useSession();
  const router = useRouter();
  const ui = useResponsiveMetrics();
  const drawerWidth = Math.min(ui.width * 0.78, ui.scale(336, 0.88, 1));
  const drawerHiddenOffset = -(drawerWidth + ui.scale(28, 0.88, 1.02));
  const styles = getStyles(drawerWidth, ui.scale);
  const drawerProgress = useSharedValue(0);
  const profileName = user?.name?.trim() || 'אורח/ת';
  const profileInitial = profileName.charAt(0).toUpperCase() || 'G';
  const openMenu = () => {
    Keyboard.dismiss();

    requestAnimationFrame(() => {
      setMenuOpen(true);
    });
  };

  const handleDrawerLinkPress = async (label: string) => {
    setMenuOpen(false);

    if (label === 'חשבון') {
      router.push('/account');
      return;
    }

    if (label === 'התנתקות') {
      await signOut();
    }
  };

  useEffect(() => {
    drawerProgress.value = withTiming(menuOpen ? 1 : 0, {
      duration: menuOpen ? 320 : 240,
      easing: Easing.bezier(0.22, 1, 0.36, 1),
    });
  }, [drawerProgress, menuOpen]);

  useEffect(() => {
    if (menuOpen) {
      setDrawerMounted(true);
      return;
    }

    const timeout = setTimeout(() => {
      setDrawerMounted(false);
    }, 240);

    return () => {
      clearTimeout(timeout);
    };
  }, [menuOpen]);

  const backdropAnimatedStyle = useAnimatedStyle(() => ({
    opacity: drawerProgress.value,
  }));

  const panelAnimatedStyle = useAnimatedStyle(() => ({
    transform: [
      {
        translateX: interpolate(drawerProgress.value, [0, 1], [drawerHiddenOffset, 0]),
      },
    ],
  }), [drawerHiddenOffset]);

  return (
    <AppShellContext.Provider value={{ openMenu }}>
      <View style={styles.shellRoot}>
        {children}
        {drawerMounted ? (
          <View pointerEvents="box-none" style={styles.drawerLayer}>
            <View pointerEvents="box-none" style={styles.drawerOverlay}>
              <Animated.View
                pointerEvents={menuOpen ? 'auto' : 'none'}
                style={[styles.drawerBackdrop, backdropAnimatedStyle]}>
                <Pressable
                  style={styles.drawerBackdropPressable}
                  onPress={() => setMenuOpen(false)}
                />
              </Animated.View>
              <Animated.View
                pointerEvents={menuOpen ? 'auto' : 'none'}
                style={[styles.drawerPanel, panelAnimatedStyle]}>
                <View key={menuOpen ? 'menu-open' : 'menu-closed'} style={styles.drawerTop}>
                  <Reveal delay={30} duration={360} from="right">
                    <View style={styles.profileRow}>
                      <View style={styles.profileAvatar}>
                        <Text style={styles.profileAvatarText}>{profileInitial}</Text>
                      </View>
                      <Text style={styles.profileName}>{profileName}</Text>
                    </View>
                  </Reveal>

                  <View style={styles.drawerLinks}>
                    {drawerTopLinks.map((link, index) => (
                      <Reveal
                        key={`${menuOpen ? 'open' : 'closed'}-${link.label}`}
                        delay={80 + index * 45}
                        duration={360}
                        from="right">
                        <ScalePressable
                          onPress={() => {
                            void handleDrawerLinkPress(link.label);
                          }}
                          scaleTo={0.98}
                          style={styles.drawerLink}>
                          <MaterialIcons
                            name={link.icon}
                            size={ui.scale(24)}
                            color={link.highlight ? Palette.accent : Palette.textMuted}
                          />
                          <Text
                            style={[
                              styles.drawerLinkText,
                              link.highlight && styles.drawerLinkTextHighlight,
                            ]}>
                            {link.label}
                          </Text>
                        </ScalePressable>
                      </Reveal>
                    ))}
                  </View>
                </View>

                <View style={styles.drawerBottom}>
                  {drawerBottomLinks.map((link, index) => (
                    <Reveal
                      key={`${menuOpen ? 'open' : 'closed'}-${link.label}`}
                        delay={220 + index * 45}
                        duration={360}
                        from="right">
                      <ScalePressable
                        onPress={() => {
                          void handleDrawerLinkPress(link.label);
                        }}
                        scaleTo={0.98}
                        style={styles.drawerLink}>
                        <MaterialIcons
                          name={link.icon}
                          size={ui.scale(24)}
                          color={link.highlight ? Palette.accent : Palette.textMuted}
                        />
                        <Text
                          style={[
                            styles.drawerLinkText,
                            link.highlight && styles.drawerLinkTextHighlight,
                          ]}>
                          {link.label}
                        </Text>
                      </ScalePressable>
                    </Reveal>
                  ))}
                </View>
              </Animated.View>
            </View>
          </View>
        ) : null}
      </View>
    </AppShellContext.Provider>
  );
}

export function useAppShell() {
  const context = useContext(AppShellContext);

  if (!context) {
    throw new Error('useAppShell must be used inside AppShellProvider');
  }

  return context;
}

function getStyles(
  drawerWidth: number,
  scale: (size: number, minFactor?: number, maxFactor?: number) => number
) {
  return StyleSheet.create({
    shellRoot: {
      flex: 1,
    },
    drawerLayer: {
      ...StyleSheet.absoluteFillObject,
      zIndex: 200,
      elevation: 200,
      direction: 'ltr',
    },
    drawerOverlay: {
      ...StyleSheet.absoluteFillObject,
    },
    drawerBackdrop: {
      ...StyleSheet.absoluteFillObject,
      backgroundColor: 'rgba(0,0,0,0.42)',
    },
    drawerBackdropPressable: {
      ...StyleSheet.absoluteFillObject,
    },
    drawerPanel: {
      position: 'absolute',
      top: 0,
      bottom: 0,
      left: 0,
      width: drawerWidth,
      direction: 'rtl',
      backgroundColor: Palette.surface,
      paddingHorizontal: scale(24),
      paddingTop: scale(44),
      paddingBottom: scale(34),
      justifyContent: 'space-between',
    },
    drawerTop: {
      gap: scale(44),
    },
    profileRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: scale(16),
      minWidth: 0,
    },
    profileAvatar: {
      width: scale(46),
      height: scale(46),
      borderRadius: scale(23),
      backgroundColor: '#3A3A3C',
      alignItems: 'center',
      justifyContent: 'center',
    },
    profileAvatarText: {
      color: Palette.text,
      fontSize: scale(18),
      fontFamily: Fonts.display,
    },
    profileName: {
      color: Palette.text,
      fontSize: scale(22),
      fontFamily: Fonts.display,
      lineHeight: scale(28, 0.94, 1.04),
      flex: 1,
      minWidth: 0,
      paddingLeft: scale(8),
      textAlign: 'left',
    },
    drawerLinks: {
      gap: scale(28),
    },
    drawerBottom: {
      gap: scale(28),
    },
    drawerLink: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: scale(18),
      width: '100%',
      minWidth: 0,
    },
    drawerLinkText: {
      color: Palette.text,
      fontSize: scale(17),
      fontFamily: Fonts.display,
      lineHeight: scale(22, 0.94, 1.04),
      flex: 1,
      minWidth: 0,
      paddingLeft: scale(8),
      includeFontPadding: false,
      textAlign: 'left',
    },
    drawerLinkTextHighlight: {
      color: Palette.accent,
    },
  });
}
