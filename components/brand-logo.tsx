import { Image } from 'expo-image';
import { ImageStyle, StyleProp, StyleSheet } from 'react-native';

type BrandLogoProps = {
  width: number;
  height: number;
  style?: StyleProp<ImageStyle>;
};

const logoSource = require('../assets/images/chatmen-logo.png');

export function BrandLogo({ width, height, style }: BrandLogoProps) {
  return (
    <Image
      source={logoSource}
      contentFit="contain"
      style={[styles.image, { width, height }, style]}
    />
  );
}

const styles = StyleSheet.create({
  image: {
    alignSelf: 'flex-start',
  },
});
