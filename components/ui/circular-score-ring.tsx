import { memo, useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Fonts, Palette } from '@/constants/theme';

const DEFAULT_START_ANGLE = -106;

type CircularScoreRingProps = {
  score: number;
  size: number;
  stroke: number;
  trend: string;
  innerColor?: string;
  progressColor?: string;
  startAngle?: number;
  textColor?: string;
  trackColor?: string;
  trendColor?: string;
  trendFontSize?: number;
  valueFontSize?: number;
};

export const CircularScoreRing = memo(function CircularScoreRing({
  score,
  size,
  stroke,
  trend,
  innerColor = Palette.surface,
  progressColor = Palette.accent,
  startAngle = DEFAULT_START_ANGLE,
  textColor = Palette.text,
  trackColor = '#333338',
  trendColor = Palette.accent,
  trendFontSize,
  valueFontSize,
}: CircularScoreRingProps) {
  const safeScore = Math.max(0, Math.min(100, Math.round(score)));
  const innerSize = Math.max(0, size - stroke * 2 - 4);
  const computedValueFontSize = valueFontSize ?? Math.round(size * 0.236);
  const computedTrendFontSize =
    trendFontSize ?? Math.max(11, Math.round(size * 0.103));
  const arcSegments = useMemo(
    () => buildArcSegments({ progress: safeScore, size, startAngle, stroke }),
    [safeScore, size, startAngle, stroke]
  );

  return (
    <View style={[styles.wrap, { width: size, height: size }]}>
      <View
        style={[
          styles.track,
          {
            borderColor: trackColor,
            borderRadius: size / 2,
            borderWidth: stroke,
            height: size,
            width: size,
          },
        ]}
      />
      {arcSegments.map((segment) => (
        <View
          key={segment.key}
          style={[
            styles.segment,
            {
              backgroundColor: progressColor,
              borderRadius: stroke / 2,
              height: stroke,
              left: segment.left,
              top: segment.top,
              transform: [{ rotate: `${segment.rotation}deg` }],
              width: segment.width,
            },
          ]}
        />
      ))}
      <View
        style={[
          styles.inner,
          {
            backgroundColor: innerColor,
            borderRadius: innerSize / 2,
            height: innerSize,
            width: innerSize,
          },
        ]}>
        <Text
          style={[
            styles.value,
            {
              color: textColor,
              fontSize: computedValueFontSize,
              lineHeight: Math.round(computedValueFontSize * 1.12),
            },
          ]}>
          {safeScore}
        </Text>
        <Text
          style={[
            styles.trend,
            {
              color: trendColor,
              fontSize: computedTrendFontSize,
              lineHeight: Math.round(computedTrendFontSize * 1.18),
            },
          ]}>
          {trend}
        </Text>
      </View>
    </View>
  );
});

function buildArcSegments({
  progress,
  size,
  startAngle,
  stroke,
}: {
  progress: number;
  size: number;
  startAngle: number;
  stroke: number;
}) {
  const normalizedSize = Math.max(1, size);
  const normalizedStroke = Math.max(1, stroke);
  const center = normalizedSize / 2;
  const radius = Math.max(0.1, (normalizedSize - normalizedStroke) / 2);
  const circumference = 2 * Math.PI * radius;
  const segmentCount = Math.max(
    56,
    Math.round(circumference / Math.max(3.4, normalizedStroke * 0.42))
  );
  const activeCount = Math.max(0, Math.min(segmentCount, Math.round((progress / 100) * segmentCount)));
  const angleStep = 360 / segmentCount;
  const segmentWidth = Math.max(normalizedStroke * 0.86, circumference / segmentCount + 1.1);
  const centerAngleOffset = angleStep / 2;

  return Array.from({ length: activeCount }, (_, index) => {
    const angle = startAngle + centerAngleOffset + index * angleStep;
    const radians = (angle * Math.PI) / 180;

    return {
      key: `seg-${index}`,
      left: center + radius * Math.cos(radians) - segmentWidth / 2,
      rotation: angle + 90,
      top: center + radius * Math.sin(radians) - normalizedStroke / 2,
      width: segmentWidth,
    };
  });
}

const styles = StyleSheet.create({
  wrap: {
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  track: {
    position: 'absolute',
  },
  segment: {
    position: 'absolute',
  },
  inner: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  value: {
    fontFamily: Fonts.display,
  },
  trend: {
    fontFamily: Fonts.sans,
  },
});
