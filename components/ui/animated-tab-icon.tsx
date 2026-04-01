import MaterialIcons from '@expo/vector-icons/MaterialIcons'
import { ComponentProps, useEffect } from 'react'
import Animated, {
  Easing,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated'

type IconName = ComponentProps<typeof MaterialIcons>['name']

type AnimatedTabIconProps = {
  color: string
  focused: boolean
  size: number
  focusedName: IconName
  unfocusedName?: IconName
}

export function AnimatedTabIcon({
  color,
  focused,
  size,
  focusedName,
  unfocusedName,
}: AnimatedTabIconProps) {
  const progress = useSharedValue(focused ? 1 : 0)

  useEffect(() => {
    progress.value = withTiming(focused ? 1 : 0, {
      duration: focused ? 220 : 180,
      easing: Easing.bezier(0.22, 1, 0.36, 1),
    })
  }, [focused, progress])

  const animatedStyle = useAnimatedStyle(() => ({
    opacity: interpolate(progress.value, [0, 1], [0.88, 1]),
    transform: [
      { translateY: interpolate(progress.value, [0, 1], [0, -2]) },
      { scale: interpolate(progress.value, [0, 1], [1, 1.12]) },
    ],
  }))

  return (
    <Animated.View
      style={animatedStyle}>
      <MaterialIcons
        color={color}
        size={size}
        name={focused ? focusedName : (unfocusedName ?? focusedName)}
      />
    </Animated.View>
  )
}
