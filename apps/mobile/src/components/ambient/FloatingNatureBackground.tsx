import React, { useEffect, useRef, useMemo, useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Animated,
  Dimensions,
  Platform,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Volume2, VolumeX } from 'lucide-react-native';
import { useTheme } from '../../context/ThemeContext';
import Svg, {
  Path,
  Defs,
  LinearGradient as SvgLinearGradient,
  RadialGradient as SvgRadialGradient,
  Stop,
  Rect,
  Line,
  Ellipse,
  Circle,
  G,
} from 'react-native-svg';

const Audio: any = null;

const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get('window');

interface FloatingNatureBackgroundProps {
  children?: React.ReactNode;
  showSoundToggle?: boolean;
  intensity?: 'gentle' | 'vibrant';
}

/**
 * 1. Realistic botanical leaf SVG with gentle organic curve, stem, and natural branching veins
 */
export const LeafSVG = ({ id }: { id: string | number }) => (
  <Svg width="100%" height="100%" viewBox="0 0 28 32">
    <Defs>
      <SvgLinearGradient id={`lg-${id}`} x1="3" y1="2" x2="25" y2="30">
        <Stop offset="0" stopColor="#4ade80" />
        <Stop offset="0.45" stopColor="#22c55e" />
        <Stop offset="1" stopColor="#15803d" />
      </SvgLinearGradient>
      <SvgLinearGradient id={`stem-${id}`} x1="14" y1="2" x2="14" y2="31">
        <Stop offset="0" stopColor="#bbf7d0" stopOpacity="0.8" />
        <Stop offset="1" stopColor="#166534" stopOpacity="0.9" />
      </SvgLinearGradient>
    </Defs>
    {/* Natural asymmetrical leaf body */}
    <Path
      d="M14 2C19.5 5.5 25 12 24.5 19C24 25.5 18 29.5 14 30C10 29.5 4 25.5 3.5 19C3 12 8.5 5.5 14 2Z"
      fill={`url(#lg-${id})`}
    />
    {/* Highlight shine along left leaf blade */}
    <Path
      d="M14 3C10.5 7 5.5 13.5 5 18.5C4.6 22 7.5 25.5 10.5 27.5C8 24.5 7 19.5 9 14.5C10.5 10.5 12.8 5.5 14 3Z"
      fill="rgba(255, 255, 255, 0.18)"
    />
    {/* Central vein / spine */}
    <Path
      d="M14 30C14 22 14.2 11 14 2"
      stroke={`url(#stem-${id})`}
      strokeWidth={1.3}
      strokeLinecap="round"
    />
    {/* Right lateral veins */}
    <Path d="M14 10C17 12 21 13 22.5 14.5" stroke="rgba(255,255,255,0.4)" strokeWidth={0.8} strokeLinecap="round"/>
    <Path d="M14 16C17.5 18 21.5 19.5 22.8 21" stroke="rgba(255,255,255,0.35)" strokeWidth={0.8} strokeLinecap="round"/>
    <Path d="M14 22C16.5 23.5 19 25 20 26.2" stroke="rgba(255,255,255,0.3)" strokeWidth={0.75} strokeLinecap="round"/>
    {/* Left lateral veins */}
    <Path d="M14 12C11 14 7 15 5.5 16.5" stroke="rgba(255,255,255,0.4)" strokeWidth={0.8} strokeLinecap="round"/>
    <Path d="M14 18C10.5 20 6.5 21.5 5.2 23" stroke="rgba(255,255,255,0.35)" strokeWidth={0.8} strokeLinecap="round"/>
    <Path d="M14 24C11.5 25.5 9 27 8 28.2" stroke="rgba(255,255,255,0.3)" strokeWidth={0.75} strokeLinecap="round"/>
  </Svg>
);

/**
 * 2. Flower SVG (Matching Web with rotating petals)
 */
export const FlowerSVG = ({ id }: { id: string | number }) => (
  <Svg width="100%" height="100%" viewBox="0 0 24 24">
    <Defs>
      <SvgRadialGradient id={`lg-${id}`} cx="50%" cy="50%" rx="50%" ry="50%">
        <Stop offset="0" stopColor="#FDE68A" />
        <Stop offset="1" stopColor="#F59E0B" />
      </SvgRadialGradient>
    </Defs>
    <Ellipse cx="12" cy="6" rx="3" ry="4.5" fill="#86EFAC" opacity={0.9} />
    <G transform="rotate(60, 18, 9)">
      <Ellipse cx="18" cy="9" rx="3" ry="4.5" fill="#86EFAC" opacity={0.9} />
    </G>
    <G transform="rotate(120, 18, 15)">
      <Ellipse cx="18" cy="15" rx="3" ry="4.5" fill="#86EFAC" opacity={0.9} />
    </G>
    <G transform="rotate(180, 12, 18)">
      <Ellipse cx="12" cy="18" rx="3" ry="4.5" fill="#86EFAC" opacity={0.9} />
    </G>
    <G transform="rotate(240, 6, 15)">
      <Ellipse cx="6" cy="15" rx="3" ry="4.5" fill="#86EFAC" opacity={0.9} />
    </G>
    <G transform="rotate(300, 6, 9)">
      <Ellipse cx="6" cy="9" rx="3" ry="4.5" fill="#86EFAC" opacity={0.9} />
    </G>
    <Circle cx="12" cy="12" r="4" fill={`url(#lg-${id})`} />
  </Svg>
);

/**
 * 3. Droplet SVG (Pure morning dew droplet)
 */
export const DropletSVG = ({ id }: { id: string | number }) => (
  <Svg width="100%" height="100%" viewBox="0 0 24 24">
    <Defs>
      <SvgLinearGradient id={`lg-${id}`} x1="12" y1="2" x2="12" y2="22">
        <Stop offset="0" stopColor="#A7F3D0" />
        <Stop offset="1" stopColor="#059669" />
      </SvgLinearGradient>
    </Defs>
    <Path
      d="M12 22C16.4183 22 20 18.4183 20 14C20 9 12 2 12 2C12 2 4 9 4 14C4 18.4183 7.58172 22 12 22Z"
      fill={`url(#lg-${id})`}
    />
    <G transform="rotate(-20, 9, 13)">
      <Ellipse cx="9" cy="13" rx="2" ry="3" fill="rgba(255,255,255,0.3)" />
    </G>
  </Svg>
);

const svgTypes = ['leaf', 'leaf', 'flower', 'droplet'];

function renderSVG(type: string, id: string | number) {
  switch (type) {
    case 'flower':
      return <FlowerSVG id={id} />;
    case 'droplet':
      return <DropletSVG id={id} />;
    case 'leaf':
    default:
      return <LeafSVG id={id} />;
  }
}

export default function FloatingNatureBackground({
  children,
}: FloatingNatureBackgroundProps) {
  const { theme } = useTheme();

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <View style={styles.contentWrap}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    position: 'relative',
  },
  calmBase: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  windLineWrap: {
    position: 'absolute',
    left: 0,
    zIndex: 9998,
    elevation: 9998,
  },
  element: {
    position: 'absolute',
    top: 0,
    left: 0,
    zIndex: 0, // Behind content
    elevation: 0,
  },
  leaf: {
    position: 'absolute',
    top: 0,
    left: 0,
    zIndex: 0,
    elevation: 0,
  },
  contentWrap: {
    flex: 1,
    zIndex: 1,
    elevation: 1,
  },
  soundPill: {
    position: 'absolute',
    bottom: 74,
    left: 18,
    zIndex: 998,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(255, 255, 255, 0.92)',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 20,
    borderWidth: 1.2,
    borderColor: 'rgba(187, 247, 208, 0.85)',
    shadowColor: '#16a34a',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.15,
    shadowRadius: 6,
    elevation: 4,
  },
  soundPillText: {
    fontSize: 11,
    fontWeight: '700',
  },
});

