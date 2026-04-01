import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { Dispatch, SetStateAction, useEffect, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { ScalePressable } from '@/components/ui/scale-pressable';
import { Fonts, Palette } from '@/constants/theme';
import { useResponsiveMetrics } from '@/utils/responsive';

type GalleryPickerSheetProps = {
  visible: boolean;
  selectedIds: string[];
  onClose: () => void;
  onConfirm: (selectedIds: string[]) => void;
  maxSelection?: number;
};

type GalleryTab = 'Photos' | 'Albums';

type GalleryItem = {
  id: string;
  type: 'soft' | 'deep' | 'brand';
  topColor?: string;
  bottomColor?: string;
  accentColor?: string;
};

const AnimatedView = Animated.createAnimatedComponent(View);
const GALLERY_ACCENT = '#00897B';

const GALLERY_ITEMS: GalleryItem[] = [
  { id: 'mint-1', type: 'soft', topColor: '#B8FBE6', bottomColor: '#83E3C7' },
  { id: 'mint-2', type: 'soft', topColor: '#B7E9F0', bottomColor: '#97D8E2' },
  { id: 'mint-3', type: 'soft', topColor: '#ADEDEE', bottomColor: '#86D9DA' },
  { id: 'mint-4', type: 'soft', topColor: '#A7D7C0', bottomColor: '#9ED4AA' },
  { id: 'deep-1', type: 'deep', topColor: '#081229', bottomColor: '#12254A', accentColor: '#36456D' },
  { id: 'deep-2', type: 'deep', topColor: '#0A1227', bottomColor: '#132244', accentColor: '#304265' },
  { id: 'brand-1', type: 'brand' },
] as const;

export function GalleryPickerSheet({
  visible,
  selectedIds,
  onClose,
  onConfirm,
  maxSelection = 5,
}: GalleryPickerSheetProps) {
  const ui = useResponsiveMetrics();
  const styles = getStyles(ui.width, ui.scale, ui.vertical);
  const progress = useRef(new Animated.Value(0)).current;
  const [mounted, setMounted] = useState(visible);
  const [draftSelectedIds, setDraftSelectedIds] = useState<string[]>(selectedIds);
  const [activeTab, setActiveTab] = useState<GalleryTab>('Photos');
  const [showSelectedOnly, setShowSelectedOnly] = useState(false);

  useEffect(() => {
    if (visible) {
      setMounted(true);
      setDraftSelectedIds(selectedIds);
      setActiveTab('Photos');
      setShowSelectedOnly(false);
      progress.setValue(0);

      Animated.timing(progress, {
        toValue: 1,
        duration: 320,
        easing: Easing.bezier(0.22, 1, 0.36, 1),
        useNativeDriver: true,
      }).start();

      return;
    }

    if (!mounted) {
      return;
    }

    Animated.timing(progress, {
      toValue: 0,
      duration: 220,
      easing: Easing.bezier(0.4, 0, 1, 1),
      useNativeDriver: true,
    }).start(({ finished }) => {
      if (finished) {
        setMounted(false);
      }
    });
  }, [mounted, progress, selectedIds, visible]);

  if (!mounted) {
    return null;
  }

  const backdropOpacity = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [0, 0.44],
  });
  const sheetTranslateY = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [ui.vertical(520, 0.88, 1.02), 0],
  });

  const visibleItems = showSelectedOnly
    ? GALLERY_ITEMS.filter((item) => draftSelectedIds.includes(item.id))
    : GALLERY_ITEMS;
  const visibleRows = chunkItems(visibleItems, 3);

  return (
    <Modal
      transparent
      animationType="none"
      navigationBarTranslucent
      presentationStyle="overFullScreen"
      statusBarTranslucent
      onRequestClose={onClose}
      visible>
      <View style={styles.modalRoot}>
        <AnimatedView pointerEvents="none" style={[styles.backdrop, { opacity: backdropOpacity }]} />
        <Pressable onPress={onClose} style={styles.backdropPressable} />

        <AnimatedView style={[styles.sheet, { transform: [{ translateY: sheetTranslateY }] }]}>
          <View style={styles.handle} />

          <Text style={styles.permissionText}>This app can only access the photos you select</Text>

          <View style={styles.toolbar}>
            <ScalePressable onPress={onClose} scaleTo={0.9} style={styles.closeButton}>
              <MaterialIcons name="close" size={ui.scale(27)} color="#27272A" />
            </ScalePressable>

            <View style={styles.segmentedControl}>
              {(['Photos', 'Albums'] as const).map((tab) => {
                const active = activeTab === tab;

                return (
                  <ScalePressable
                    key={tab}
                    onPress={() => setActiveTab(tab)}
                    scaleTo={0.97}
                    style={[styles.segmentItem, active && styles.segmentItemActive]}>
                    <Text style={[styles.segmentText, active && styles.segmentTextActive]}>{tab}</Text>
                  </ScalePressable>
                );
              })}
            </View>

            <View style={styles.toolbarSpacer} />
          </View>

          <Text style={styles.sectionLabel}>Recent</Text>

          <ScrollView
            style={styles.gridScroll}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={[
              styles.gridContent,
              draftSelectedIds.length > 0 && styles.gridContentWithFooter,
            ]}>
            <View style={styles.grid}>
              {visibleRows.map((row, rowIndex) => (
                <View key={`row-${rowIndex}`} style={styles.gridRow}>
                  {row.map((item) => {
                    const selected = draftSelectedIds.includes(item.id);
                    const limitReached = !selected && draftSelectedIds.length >= maxSelection;

                    return (
                      <ScalePressable
                        key={item.id}
                        disabled={limitReached}
                        onPress={() => toggleSelection(item.id, maxSelection, setDraftSelectedIds)}
                        scaleTo={0.985}
                        style={[styles.tile, limitReached && styles.tileDisabled]}>
                        <GalleryTile item={item} />
                        <View style={[styles.tileIndicator, selected && styles.tileIndicatorSelected]}>
                          {selected ? (
                            <MaterialIcons name="check" size={ui.scale(16)} color={Palette.text} />
                          ) : null}
                        </View>
                      </ScalePressable>
                    );
                  })}
                  {row.length < 3
                    ? Array.from({ length: 3 - row.length }).map((_, emptyIndex) => (
                        <View
                          key={`empty-${rowIndex}-${emptyIndex}`}
                          style={styles.tilePlaceholder}
                        />
                      ))
                    : null}
                </View>
              ))}
            </View>
          </ScrollView>

          {draftSelectedIds.length > 0 ? (
            <View style={styles.footer}>
              <ScalePressable
                onPress={() => setShowSelectedOnly((current) => !current)}
                scaleTo={0.98}
                style={styles.viewSelectedButton}>
                <MaterialIcons
                  name={showSelectedOnly ? 'grid-view' : 'image'}
                  size={ui.scale(22)}
                  color={GALLERY_ACCENT}
                />
                <Text style={styles.viewSelectedText}>
                  {showSelectedOnly ? 'View all' : 'View selected'}
                </Text>
              </ScalePressable>

              <ScalePressable
                onPress={() => handleConfirm(draftSelectedIds, onConfirm, onClose)}
                scaleTo={0.98}
                style={styles.addButton}>
                <Text style={styles.addButtonText}>{`Add (${draftSelectedIds.length})`}</Text>
              </ScalePressable>
            </View>
          ) : null}
        </AnimatedView>
      </View>
    </Modal>
  );
}

function GalleryTile({ item }: { item: GalleryItem }) {
  if (item.type === 'brand') {
    return (
      <View style={stylesForTile.brandTile}>
        <View style={stylesForTile.brandCircle}>
          <View style={stylesForTile.brandMark}>
            <View style={stylesForTile.brandMain} />
            <View style={stylesForTile.brandCut} />
          </View>
        </View>
      </View>
    );
  }

  if (item.type === 'deep') {
    return (
      <View style={[stylesForTile.artBase, { backgroundColor: item.bottomColor }]}>
        <View style={[stylesForTile.deepGlowTop, { backgroundColor: item.topColor }]} />
        <View style={[stylesForTile.deepBlobPrimary, { backgroundColor: item.accentColor }]} />
        <View style={[stylesForTile.deepBlobSecondary, { backgroundColor: item.topColor }]} />
        <View style={[stylesForTile.deepSweep, { backgroundColor: item.accentColor }]} />
        <View style={[stylesForTile.deepMist, { backgroundColor: item.topColor }]} />
      </View>
    );
  }

  return (
    <View style={[stylesForTile.artBase, { backgroundColor: item.bottomColor }]}>
      <View style={[stylesForTile.softGlowTop, { backgroundColor: item.topColor }]} />
      <View style={[stylesForTile.softGlowBottom, { backgroundColor: item.bottomColor }]} />
      <View style={[stylesForTile.softBlobLeft, { backgroundColor: item.topColor }]} />
      <View style={[stylesForTile.softBlobRight, { backgroundColor: item.bottomColor }]} />
      <View style={[stylesForTile.softMist, { backgroundColor: item.topColor }]} />
    </View>
  );
}

function toggleSelection(
  id: string,
  maxSelection: number,
  setDraftSelectedIds: Dispatch<SetStateAction<string[]>>
) {
  setDraftSelectedIds((current) => {
    if (current.includes(id)) {
      return current.filter((entry) => entry !== id);
    }

    if (current.length >= maxSelection) {
      return current;
    }

    return [...current, id];
  });
}

function handleConfirm(
  selectedIds: string[],
  onConfirm: (selectedIds: string[]) => void,
  onClose: () => void
) {
  onConfirm(selectedIds);
  onClose();
}

function getStyles(
  width: number,
  scale: (size: number, minFactor?: number, maxFactor?: number) => number,
  vertical: (size: number, minFactor?: number, maxFactor?: number) => number
) {
  const tileGap = scale(3, 0.94, 1.02);
  const sheetPadding = scale(20, 0.94, 1.02);
  const tileSize = (width - sheetPadding * 2 - tileGap * 2) / 3;

  return StyleSheet.create({
    modalRoot: {
      flex: 1,
      justifyContent: 'flex-end',
      backgroundColor: 'transparent',
    },
    backdropPressable: {
      ...StyleSheet.absoluteFillObject,
    },
    backdrop: {
      ...StyleSheet.absoluteFillObject,
      backgroundColor: '#000000',
    },
    sheet: {
      height: '96%',
      borderTopLeftRadius: scale(34),
      borderTopRightRadius: scale(34),
      backgroundColor: '#F5F5F2',
      paddingTop: vertical(18),
      paddingHorizontal: sheetPadding,
    },
    handle: {
      alignSelf: 'center',
      width: scale(42),
      height: vertical(5, 0.92, 1.02),
      borderRadius: 999,
      backgroundColor: '#CFD0D4',
    },
    permissionText: {
      marginTop: vertical(28),
      color: '#333338',
      fontSize: scale(14, 0.94, 1.02),
      lineHeight: scale(20, 0.94, 1.02),
      textAlign: 'center',
      fontFamily: Fonts.sans,
    },
    toolbar: {
      marginTop: vertical(24),
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    closeButton: {
      width: scale(30),
      height: scale(30),
      alignItems: 'center',
      justifyContent: 'center',
    },
    segmentedControl: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: scale(10),
    },
    segmentItem: {
      minWidth: scale(100, 0.92, 1.02),
      height: vertical(40, 0.92, 1.02),
      borderRadius: 999,
      alignItems: 'center',
      justifyContent: 'center',
    },
    segmentItemActive: {
      backgroundColor: '#DCE8FA',
    },
    segmentText: {
      color: '#67676C',
      fontSize: scale(17, 0.94, 1.02),
      fontFamily: Fonts.display,
    },
    segmentTextActive: {
      color: '#215FC5',
    },
    toolbarSpacer: {
      width: scale(30),
      height: scale(30),
    },
    sectionLabel: {
      marginTop: vertical(28),
      marginBottom: vertical(24),
      color: '#1F1F22',
      fontSize: scale(17, 0.94, 1.02),
      fontFamily: Fonts.display,
    },
    gridContent: {
      width: '100%',
      paddingBottom: vertical(28, 0.92, 1.02),
    },
    gridContentWithFooter: {
      paddingBottom: vertical(120, 0.92, 1.02),
    },
    gridScroll: {
      width: '100%',
      alignSelf: 'stretch',
    },
    grid: {
      width: '100%',
      gap: tileGap,
    },
    gridRow: {
      width: '100%',
      flexDirection: 'row',
      justifyContent: 'space-between',
    },
    tile: {
      width: tileSize,
      height: tileSize,
      overflow: 'hidden',
      backgroundColor: '#D6D7DA',
    },
    tilePlaceholder: {
      width: tileSize,
      height: tileSize,
      opacity: 0,
    },
    tileDisabled: {
      opacity: 0.68,
    },
    tileIndicator: {
      position: 'absolute',
      left: scale(10),
      top: scale(10),
      width: scale(24, 0.94, 1.02),
      height: scale(24, 0.94, 1.02),
      borderRadius: scale(12, 0.94, 1.02),
      borderWidth: 2,
      borderColor: Palette.text,
      backgroundColor: 'transparent',
      alignItems: 'center',
      justifyContent: 'center',
    },
    tileIndicatorSelected: {
      borderColor: GALLERY_ACCENT,
      backgroundColor: GALLERY_ACCENT,
    },
    footer: {
      position: 'absolute',
      left: 0,
      right: 0,
      bottom: 0,
      borderTopWidth: 1,
      borderTopColor: '#E0E1E4',
      backgroundColor: '#F5F5F2',
      paddingHorizontal: sheetPadding,
      paddingTop: vertical(14),
      paddingBottom: vertical(10),
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    viewSelectedButton: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: scale(10),
      paddingVertical: vertical(8, 0.92, 1.02),
    },
    viewSelectedText: {
      color: GALLERY_ACCENT,
      fontSize: scale(16, 0.94, 1.02),
      fontFamily: Fonts.display,
    },
    addButton: {
      minWidth: scale(108, 0.94, 1.02),
      height: vertical(50, 0.94, 1.02),
      borderRadius: scale(6, 0.94, 1.02),
      backgroundColor: GALLERY_ACCENT,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: scale(18),
    },
    addButtonText: {
      color: Palette.text,
      fontSize: scale(16, 0.94, 1.02),
      fontFamily: Fonts.display,
    },
  });
}

function chunkItems<T>(items: T[], size: number) {
  const rows: T[][] = [];

  for (let index = 0; index < items.length; index += size) {
    rows.push(items.slice(index, index + size));
  }

  return rows;
}

const stylesForTile = StyleSheet.create({
  artBase: {
    flex: 1,
    overflow: 'hidden',
  },
  softGlowTop: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    height: '46%',
    opacity: 0.96,
  },
  softGlowBottom: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: '44%',
    opacity: 0.82,
  },
  softBlobLeft: {
    position: 'absolute',
    width: '76%',
    height: '54%',
    left: '-16%',
    top: '20%',
    borderRadius: 999,
    opacity: 0.26,
    transform: [{ rotate: '-18deg' }],
  },
  softBlobRight: {
    position: 'absolute',
    width: '64%',
    height: '44%',
    right: '-14%',
    bottom: '12%',
    borderRadius: 999,
    opacity: 0.18,
    transform: [{ rotate: '26deg' }],
  },
  softMist: {
    position: 'absolute',
    width: '84%',
    height: '26%',
    left: '6%',
    top: '34%',
    borderRadius: 999,
    opacity: 0.16,
  },
  deepGlowTop: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    height: '48%',
    opacity: 0.28,
  },
  deepBlobPrimary: {
    position: 'absolute',
    width: '94%',
    height: '64%',
    left: '-24%',
    top: '12%',
    borderRadius: 999,
    opacity: 0.32,
    transform: [{ rotate: '-22deg' }],
  },
  deepBlobSecondary: {
    position: 'absolute',
    width: '68%',
    height: '56%',
    right: '-12%',
    top: '16%',
    borderRadius: 999,
    opacity: 0.22,
    transform: [{ rotate: '28deg' }],
  },
  deepSweep: {
    position: 'absolute',
    width: '124%',
    height: '34%',
    left: '-20%',
    bottom: '12%',
    borderRadius: 999,
    opacity: 0.14,
    transform: [{ rotate: '18deg' }],
  },
  deepMist: {
    position: 'absolute',
    width: '66%',
    height: '28%',
    right: '6%',
    bottom: '10%',
    borderRadius: 999,
    opacity: 0.14,
  },
  brandTile: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandCircle: {
    width: '72%',
    aspectRatio: 1,
    borderRadius: 999,
    backgroundColor: '#111111',
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandMark: {
    width: '48%',
    aspectRatio: 1.2,
    position: 'relative',
  },
  brandMain: {
    width: '100%',
    height: '78%',
    borderRadius: 14,
    backgroundColor: '#FF453A',
  },
  brandCut: {
    position: 'absolute',
    right: '8%',
    top: '18%',
    width: '56%',
    height: '40%',
    borderRadius: 10,
    backgroundColor: '#F0D7D4',
    transform: [{ rotate: '-18deg' }],
  },
});
