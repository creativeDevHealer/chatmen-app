import { PropsWithChildren, useEffect } from 'react'
import { StyleProp, ViewStyle } from 'react-native'
import Animated, {
  Easing,
  cancelAnimation,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated'

import { useMotionReplayKey } from '@/components/ui/motion-context'

type RevealDirection = 'bottom' | 'top' | 'left' | 'right' | 'none'

type RevealProps = PropsWithChildren<{
  delay?: number
  duration?: number
  distance?: number
  from?: RevealDirection
  scaleFrom?: number
  style?: StyleProp<ViewStyle>
}>

const REVEAL_EASING = Easing.bezier(0.22, 1, 0.36, 1)

export function Reveal({
  children,
  delay = 0,
  duration = 480,
  distance = 14,
  from = 'bottom',
  scaleFrom = 0.985,
  style,
}: RevealProps) {
  const progress = useSharedValue(0)
  const replayKey = useMotionReplayKey()

  useEffect(() => {
    cancelAnimation(progress)
    progress.value = 0
    progress.value = withDelay(
      delay,
      withTiming(1, {
        duration,
        easing: REVEAL_EASING,
      })
    )

    return () => {
      cancelAnimation(progress)
    }
  }, [delay, duration, progress, replayKey])

  const animatedStyle = useAnimatedStyle(() => {
    const translateX =
      from === 'left'
        ? interpolate(progress.value, [0, 1], [-distance, 0])
        : from === 'right'
          ? interpolate(progress.value, [0, 1], [distance, 0])
          : 0

    const translateY =
      from === 'top'
        ? interpolate(progress.value, [0, 1], [-distance, 0])
        : from === 'bottom'
          ? interpolate(progress.value, [0, 1], [distance, 0])
          : 0

    const transform: ({ scale: number } | { translateX: number } | { translateY: number })[] = [
      {
        scale: interpolate(progress.value, [0, 1], [scaleFrom, 1]),
      },
    ]

    if (from === 'left' || from === 'right') {
      transform.unshift({ translateX })
    }

    if (from === 'top' || from === 'bottom') {
      transform.unshift({ translateY })
    }

    return {
      opacity: progress.value,
      transform,
    }
  }, [distance, from, scaleFrom])

  return (
    <Animated.View
      style={[style, animatedStyle]}>
      {children}
    </Animated.View>
  )
}
