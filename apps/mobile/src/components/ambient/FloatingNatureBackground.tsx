import React, { useEffect, useRef, useMemo } from 'react';
import {
  View,
  StyleSheet,
  Animated,
  Dimensions,
  Platform,
} from 'react-native';
import { useTheme } from '../../context/ThemeContext';
import Svg, {
  Path,
  Defs,
  LinearGradient as SvgLinearGradient,
  RadialGradient as SvgRadialGradient,
  Stop,
  Ellipse,
  Circle,
  G,
} from 'react-native-svg';
import { CALM_SOUNDSCAPE_HTML } from './waterStreamAudio';

let AmbientWebView: any = null;
if (Platform.OS !== 'web') {
  try {
    const RNWebView = require('react-native-webview');
    AmbientWebView = RNWebView?.default || RNWebView?.WebView || RNWebView;
  } catch {
    AmbientWebView = null;
  }
}

const CALM_WATER_WAV_HTML = CALM_SOUNDSCAPE_HTML;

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

const ELEMENT_COUNT = 24;

export default function FloatingNatureBackground({
  children,
  intensity = 'vibrant',
}: FloatingNatureBackgroundProps) {
  const { theme, isDark, floatingLeavesEnabled, calmWaterEnabled } = useTheme();
  const elementCount = intensity === 'gentle' ? 14 : ELEMENT_COUNT;
  const webAudioRef = useRef<any>(null);

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    let ctx: any = null;
    let chimeTimer: any = null;
    let streamSrc: any = null;
    let started = false;

    const cleanup = () => {
      if (chimeTimer) clearInterval(chimeTimer);
      try { if (streamSrc) streamSrc.stop(); } catch {}
      try { if (ctx && ctx.state !== 'closed') ctx.close(); } catch {}
      ctx = null;
      streamSrc = null;
      started = false;
    };

    if (!calmWaterEnabled) {
      cleanup();
      return;
    }

    const initCalmWebAudio = () => {
      if (started) {
        if (ctx && ctx.state === 'suspended') {
          ctx.resume().catch(() => {});
        }
        return;
      }
      try {
        const AudioCtx = (window as any).AudioContext || (window as any).webkitAudioContext;
        if (!AudioCtx) return;
        ctx = new AudioCtx();
        started = true;

        const master = ctx.createGain();
        master.gain.setValueAtTime(0.001, ctx.currentTime);
        master.gain.linearRampToValueAtTime(0.28, ctx.currentTime + 2.2);
        master.connect(ctx.destination);

        const len = ctx.sampleRate * 16;
        const noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
        const out = noiseBuf.getChannelData(0);
        let b0 = 0, b1 = 0, b2 = 0, lp1 = 0, lp2 = 0;
        for (let i = 0; i < len; i++) {
          const white = Math.random() * 2 - 1;
          b0 = 0.99765 * b0 + white * 0.099046;
          b1 = 0.963 * b1 + white * 0.2965164;
          b2 = 0.57 * b2 + white * 1.0526913;
          const pink = (b0 + b1 + b2 + white * 0.1848) * 0.07;
          lp1 += 0.09 * (pink - lp1);
          lp2 += 0.09 * (lp1 - lp2);
          out[i] = lp2 * 1.45;
        }
        const fadeSamples = Math.floor(ctx.sampleRate * 1.5);
        for (let j = 0; j < fadeSamples; j++) {
          const ratio = j / fadeSamples;
          const tailIdx = len - fadeSamples + j;
          out[j] = out[j] * ratio + out[tailIdx] * (1 - ratio);
        }

        streamSrc = ctx.createBufferSource();
        streamSrc.buffer = noiseBuf;
        streamSrc.loop = true;

        const streamFilter = ctx.createBiquadFilter();
        streamFilter.type = 'lowpass';
        streamFilter.frequency.value = 380;
        streamFilter.Q.value = 0.5;

        const swellLfo = ctx.createOscillator();
        const swellDepth = ctx.createGain();
        swellLfo.frequency.value = 0.07;
        swellDepth.gain.value = 110;
        swellLfo.connect(swellDepth);
        swellDepth.connect(streamFilter.frequency);
        swellLfo.start();

        const streamGain = ctx.createGain();
        streamGain.gain.value = 0.68;
        streamSrc.connect(streamFilter);
        streamFilter.connect(streamGain);
        streamGain.connect(master);
        streamSrc.start();

        [174.61, 220.0, 261.63, 329.63].forEach((freq, idx) => {
          const osc = ctx.createOscillator();
          osc.type = 'sine';
          osc.frequency.value = freq;
          const padGain = ctx.createGain();
          padGain.gain.value = idx === 0 ? 0.05 : 0.028;
          const padLfo = ctx.createOscillator();
          const padLfoGain = ctx.createGain();
          padLfo.frequency.value = 0.045 + idx * 0.013;
          padLfoGain.gain.value = 0.02;
          padLfo.connect(padLfoGain);
          padLfoGain.connect(padGain.gain);
          osc.connect(padGain);
          padGain.connect(master);
          osc.start();
          padLfo.start();
        });

        const pentatonic = [523.25, 587.33, 659.25, 440.0, 698.46];
        let chimeIdx = 0;
        chimeTimer = setInterval(() => {
          try {
            if (!ctx || ctx.state !== 'running') return;
            const now = ctx.currentTime;
            const osc = ctx.createOscillator();
            const g = ctx.createGain();
            osc.type = 'sine';
            osc.frequency.value = pentatonic[chimeIdx % pentatonic.length];
            chimeIdx++;
            g.gain.setValueAtTime(0.0001, now);
            g.gain.linearRampToValueAtTime(0.03, now + 0.35);
            g.gain.exponentialRampToValueAtTime(0.0001, now + 4.8);
            osc.connect(g);
            g.connect(master);
            osc.start(now);
            osc.stop(now + 5.0);
          } catch {}
        }, 6500);
      } catch {}
    };

    initCalmWebAudio();
    const unlock = () => initCalmWebAudio();
    window.addEventListener('pointerdown', unlock, { once: true });
    window.addEventListener('keydown', unlock, { once: true });

    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
      cleanup();
    };
  }, [calmWaterEnabled]);

  const elementsConfig = useMemo(() => {
    return Array.from({ length: elementCount }).map((_, i) => {
      const type = svgTypes[i % svgTypes.length];
      const size = 16 + Math.floor(Math.random() * 16);
      const startX = (i / elementCount) * SCREEN_WIDTH + (Math.random() * 24 - 12);
      const driftX = (Math.random() * 70 + 35) * (i % 2 === 0 ? 1 : -1);
      const duration = 12000 + Math.random() * 8000;
      const initialProgress = (i / elementCount) * 0.92 + Math.random() * 0.06;

      return {
        id: `el-${i}`,
        type,
        width: size,
        height: type === 'leaf' ? size * 1.15 : size,
        startX,
        driftX,
        duration,
        initialProgress,
        opacity: (isDark ? 0.28 : 0.42) + Math.random() * 0.22,
      };
    });
  }, [elementCount, isDark]);

  const animatedValues = useRef(
    Array.from({ length: ELEMENT_COUNT }).map((_, i) => ({
      progress: new Animated.Value((i / ELEMENT_COUNT) * 0.92),
    }))
  ).current;

  const windAnim1 = useRef(new Animated.Value(-SCREEN_WIDTH)).current;
  const windAnim2 = useRef(new Animated.Value(-SCREEN_WIDTH * 1.5)).current;
  const windOpacity = useRef(new Animated.Value(0.2)).current;

  useEffect(() => {
    let isMounted = true;
    const useNative = Platform.OS !== 'web';

    elementsConfig.forEach((cfg, idx) => {
      const anim = animatedValues[idx].progress;

      const runFall = (startVal: number) => {
        if (!isMounted) return;
        anim.setValue(startVal);
        const remainingDuration = cfg.duration * (1 - startVal);

        Animated.timing(anim, {
          toValue: 1,
          duration: remainingDuration,
          useNativeDriver: useNative,
        }).start(({ finished }) => {
          if (finished && isMounted) {
            runFall(0);
          }
        });
      };

      runFall(cfg.initialProgress);
    });

    const animateWind = () => {
      if (!isMounted) return;
      windAnim1.setValue(-SCREEN_WIDTH);
      windAnim2.setValue(-SCREEN_WIDTH * 1.5);

      Animated.parallel([
        Animated.timing(windAnim1, {
          toValue: SCREEN_WIDTH * 1.2,
          duration: 9000,
          useNativeDriver: useNative,
        }),
        Animated.timing(windAnim2, {
          toValue: SCREEN_WIDTH * 1.5,
          duration: 12000,
          useNativeDriver: useNative,
        }),
        Animated.sequence([
          Animated.timing(windOpacity, { toValue: 0.4, duration: 4500, useNativeDriver: useNative }),
          Animated.timing(windOpacity, { toValue: 0.1, duration: 4500, useNativeDriver: useNative }),
        ]),
      ]).start(({ finished }) => {
        if (finished && isMounted) animateWind();
      });
    };

    animateWind();

    return () => {
      isMounted = false;
    };
  }, [elementsConfig, animatedValues, windAnim1, windAnim2, windOpacity, floatingLeavesEnabled]);

  return (
    <View style={styles.container}>
      <View style={[styles.calmBase, { backgroundColor: theme.background }]} />

      <View style={styles.contentWrap}>{children}</View>

      {Platform.OS !== 'web' && calmWaterEnabled && AmbientWebView && (
        <View pointerEvents="none" style={{ position: 'absolute', width: 1, height: 1, opacity: 0.01, overflow: 'hidden' }}>
          <AmbientWebView
            originWhitelist={['*']}
            javaScriptEnabled={true}
            mediaPlaybackRequiresUserAction={false}
            allowsInlineMediaPlayback={true}
            mixedContentMode="always"
            source={{ html: CALM_WATER_WAV_HTML }}
            style={{ width: 1, height: 1, backgroundColor: 'transparent' }}
          />
        </View>
      )}

      {floatingLeavesEnabled && (
        <View pointerEvents="none" style={styles.leavesOverlay}>
          <Animated.View
            pointerEvents="none"
            style={[
              styles.windLineWrap,
              {
                top: 110,
                opacity: windOpacity,
                transform: [{ translateX: windAnim1 }],
              },
            ]}
          >
            <Svg width={SCREEN_WIDTH * 1.5} height={60} viewBox="0 0 500 60">
              <Path
                d="M 0 30 Q 120 5 250 30 T 500 30"
                fill="none"
                stroke="rgba(34, 197, 94, 0.2)"
                strokeWidth={2.5}
                strokeLinecap="round"
              />
            </Svg>
          </Animated.View>

          <Animated.View
            pointerEvents="none"
            style={[
              styles.windLineWrap,
              {
                top: 360,
                opacity: windOpacity,
                transform: [{ translateX: windAnim2 }],
              },
            ]}
          >
            <Svg width={SCREEN_WIDTH * 1.8} height={80} viewBox="0 0 600 80">
              <Path
                d="M 0 40 Q 150 70 300 40 T 600 40"
                fill="none"
                stroke="rgba(16, 185, 129, 0.16)"
                strokeWidth={2}
                strokeLinecap="round"
              />
            </Svg>
          </Animated.View>

          {elementsConfig.map((el, idx) => {
            const anim = animatedValues[idx].progress;

            const translateY = anim.interpolate({
              inputRange: [0, 0.5, 1],
              outputRange: [-60, SCREEN_HEIGHT * 0.5, SCREEN_HEIGHT + 60],
            });

            const translateX = anim.interpolate({
              inputRange: [0, 0.5, 1],
              outputRange: [el.startX, el.startX + el.driftX, el.startX + el.driftX * 1.6],
            });

            const rotateZ = anim.interpolate({
              inputRange: [0, 0.5, 1],
              outputRange: ['0deg', '90deg', '180deg'],
            });

            const scale = anim.interpolate({
              inputRange: [0, 0.5, 1],
              outputRange: [0.85, 1.1, 0.9],
            });

            return (
              <Animated.View
                key={el.id}
                pointerEvents="none"
                style={[
                  styles.element,
                  {
                    width: el.width,
                    height: el.height,
                    opacity: el.opacity,
                    transform: [
                      { translateX },
                      { translateY },
                      { rotate: rotateZ },
                      { scale },
                    ],
                  },
                ]}
              >
                {renderSVG(el.type, el.id)}
              </Animated.View>
            );
          })}
        </View>
      )}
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
  leavesOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 2,
    elevation: 2,
    overflow: 'hidden',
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

