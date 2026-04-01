import { PropsWithChildren, useEffect } from 'react'
import { StyleProp, ViewStyle } from 'react-native'
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated'

type FloatingLoopProps = PropsWithChildren<{
  amplitude?: number
  duration?: number
  delay?: number
  style?: StyleProp<ViewStyle>
}>

const FLOAT_EASING = Easing.inOut(Easing.ease)

export function FloatingLoop({
  children,
  amplitude = 8,
  duration = 3600,
  delay = 0,
  style,
}: FloatingLoopProps) {
  const translateY = useSharedValue(0)

  useEffect(() => {
    cancelAnimation(translateY)
    translateY.value = 0
    translateY.value = withDelay(
      delay,
      withRepeat(
        withSequence(
          withTiming(-amplitude, {
            duration: duration / 2,
            easing: FLOAT_EASING,
          }),
          withTiming(amplitude, {
            duration,
            easing: FLOAT_EASING,
          }),
          withTiming(0, {
            duration: duration / 2,
            easing: FLOAT_EASING,
          })
        ),
        -1,
        false
      )
    )

    return () => {
      cancelAnimation(translateY)
    }
  }, [amplitude, delay, duration, translateY])

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: translateY.value }],
  }))

  return (
    <Animated.View
      style={[style, animatedStyle]}>
      {children}
    </Animated.View>
  )
}
