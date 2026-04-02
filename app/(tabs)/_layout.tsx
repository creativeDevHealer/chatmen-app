import { Tabs } from 'expo-router';
import React from 'react';
import { StyleSheet, View } from 'react-native';

import { HapticTab } from '@/components/haptic-tab';
import { AnimatedTabIcon } from '@/components/ui/animated-tab-icon';
import { Colors, Fonts, Palette } from '@/constants/theme';
import { useResponsiveMetrics } from '@/utils/responsive';

export default function TabLayout() {
  const ui = useResponsiveMetrics();
  const styles = getStyles(ui.scale, ui.vertical, ui.isCompact);

  return (
    <View style={styles.container}>
      <Tabs
        screenOptions={{
          sceneStyle: {
            backgroundColor: Palette.background,
          },
          tabBarActiveTintColor: Colors.dark.tint,
          tabBarInactiveTintColor: Colors.dark.tabIconDefault,
          headerShown: false,
          tabBarHideOnKeyboard: true,
          tabBarButton: HapticTab,
          tabBarStyle: styles.tabBar,
          tabBarLabelStyle: styles.tabBarLabel,
        }}>
        <Tabs.Screen
          name="index"
          options={{
            title: 'Chat',
            tabBarIcon: ({ color, focused }) => (
              <AnimatedTabIcon
                color={color}
                size={ui.scale(23, 0.92, 1.08)}
                focused={focused}
                focusedName="chat-bubble"
                unfocusedName="chat-bubble-outline"
              />
            ),
          }}
        />
        <Tabs.Screen
          name="roster"
          options={{
            title: 'Roster',
            tabBarIcon: ({ color, focused }) => (
              <AnimatedTabIcon
                color={color}
                size={ui.scale(24, 0.92, 1.08)}
                focused={focused}
                focusedName="perm-media"
              />
            ),
          }}
        />
        <Tabs.Screen
          name="keyboard"
          options={{
            title: 'Keyboard',
            tabBarIcon: ({ color, focused }) => (
              <AnimatedTabIcon
                color={color}
                size={ui.scale(24, 0.92, 1.08)}
                focused={focused}
                focusedName="keyboard-alt"
              />
            ),
          }}
        />
        <Tabs.Screen
          name="personas"
          options={{
            title: 'Personas',
            tabBarIcon: ({ color, focused }) => (
              <AnimatedTabIcon
                color={color}
                size={ui.scale(24, 0.92, 1.08)}
                focused={focused}
                focusedName="shield"
              />
            ),
          }}
        />
      </Tabs>
    </View>
  );
}

function getStyles(
  scale: (size: number, minFactor?: number, maxFactor?: number) => number,
  vertical: (size: number, minFactor?: number, maxFactor?: number) => number,
  isCompact: boolean
) {
  return StyleSheet.create({
    container: {
      flex: 1,
    },
    tabBar: {
      height: vertical(isCompact ? 66 : 72, 0.92, 1.04),
      paddingTop: vertical(isCompact ? 6 : 8, 0.92, 1.02),
      paddingBottom: vertical(isCompact ? 6 : 8, 0.92, 1.02),
      borderTopWidth: 1,
      borderColor: Palette.line,
      backgroundColor: Palette.background,
      zIndex: 10,
      elevation: 10,
    },
    tabBarLabel: {
      fontFamily: Fonts.sans,
      fontSize: scale(isCompact ? 10.5 : 11, 0.94, 1.04),
      letterSpacing: 0,
    },
  });
}
