import { useWindowDimensions } from 'react-native';

const BASE_WIDTH = 430;
const BASE_HEIGHT = 932;

export function useResponsiveMetrics() {
  const { width, height } = useWindowDimensions();
  const shortSide = Math.min(width, height);
  const longSide = Math.max(width, height);
  const widthRatio = shortSide / BASE_WIDTH;
  const heightRatio = longSide / BASE_HEIGHT;
  const isCompact = shortSide < 390;

  const scale = (size: number, minFactor = 0.8, maxFactor = 1.08) =>
    clamp(size * widthRatio, size * minFactor, size * maxFactor);

  const vertical = (size: number, minFactor = 0.86, maxFactor = 1.08) =>
    clamp(size * heightRatio, size * minFactor, size * maxFactor);

  return {
    width,
    height,
    shortSide,
    isCompact,
    scale,
    vertical,
  };
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}
