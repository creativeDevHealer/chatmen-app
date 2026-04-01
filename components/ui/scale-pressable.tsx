import { PropsWithChildren } from 'react'
import {
  GestureResponderEvent,
  Pressable,
  PressableProps,
  StyleProp,
  ViewStyle,
} from 'react-native'
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated'

const AnimatedPressable = Animated.createAnimatedComponent(Pressable)

type ScalePressableProps = PropsWithChildren<
  Omit<PressableProps, 'style'> & {
    style?: StyleProp<ViewStyle>
    scaleTo?: number
  }
>

export function ScalePressable({
  children,
  style,
  scaleTo = 0.97,
  onPressIn,
  onPressOut,
  ...props
}: ScalePressableProps) {
  const scale = useSharedValue(1)

  const animateScale = (toValue: number, duration: number) => {
    cancelAnimation(scale)
    scale.value = withTiming(toValue, {
      duration,
      easing: Easing.bezier(0.22, 1, 0.36, 1),
    })
  }

  const handlePressIn = (event: GestureResponderEvent) => {
    animateScale(scaleTo, 90)
    onPressIn?.(event)
  }

  const handlePressOut = (event: GestureResponderEvent) => {
    animateScale(1, 140)
    onPressOut?.(event)
  }

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }))

  return (
    <AnimatedPressable
      {...props}
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      style={[style, animatedStyle]}>
      {children}
    </AnimatedPressable>
  )
}
