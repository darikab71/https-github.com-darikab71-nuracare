import React, { useEffect, useRef, useState, useCallback } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Animated,
  Easing,
  Platform,
  AccessibilityInfo,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  Sparkles,
  MessageCircle,
  CalendarCheck,
  Pill,
  Heart,
  Users,
  Sun,
  CheckCircle2,
  ArrowRight,
  ArrowLeft,
  X,
} from 'lucide-react-native';
import { useTour, TourTargetRect } from '../../context/TourContext';
import { useTheme } from '../../context/ThemeContext';

const STEP_ICON_MAP: Record<string, any> = {
  home: Sparkles,
  theme: Sun,
  chat: MessageCircle,
  checkups: CalendarCheck,
  medication: Pill,
  lifestyle: Heart,
  community: Users,
  finish: CheckCircle2,
};

const BACKDROP_BG = 'rgba(15, 23, 42, 0.56)';
const SPOTLIGHT_PAD = 8;

export default function AppTourOverlay() {
  const {
    tourActive,
    stepIndex,
    totalSteps,
    currentStep,
    layoutTick,
    nextStep,
    prevStep,
    skipTour,
    measureTarget,
  } = useTour();
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const { width: vw, height: vh } = useWindowDimensions();

  const [rendered, setRendered] = useState(false);
  const [targetRect, setTargetRect] = useState<TourTargetRect | null>(null);
  const [cardHeight, setCardHeight] = useState(215);
  const [reduceMotion, setReduceMotion] = useState(false);

  const fadeAnim = useRef(new Animated.Value(0)).current;
  const cardScaleAnim = useRef(new Animated.Value(0.96)).current;
  const contentFadeAnim = useRef(new Animated.Value(1)).current;

  const spotTopAnim = useRef(new Animated.Value(120)).current;
  const spotLeftAnim = useRef(new Animated.Value(24)).current;
  const spotWidthAnim = useRef(new Animated.Value(260)).current;
  const spotHeightAnim = useRef(new Animated.Value(140)).current;
  const hasSpotInitialized = useRef(false);

  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => setReduceMotion(Boolean(enabled)))
      .catch(() => {});
    const sub = AccessibilityInfo.addEventListener?.('reduceMotionChanged', (enabled) => {
      setReduceMotion(Boolean(enabled));
    });
    return () => {
      sub?.remove?.();
    };
  }, []);

  // Coordinated open & close fade/scale animation
  useEffect(() => {
    if (tourActive) {
      setRendered(true);
      const dur = reduceMotion ? 0 : 280;
      Animated.parallel([
        Animated.timing(fadeAnim, {
          toValue: 1,
          duration: dur,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: false,
        }),
        Animated.timing(cardScaleAnim, {
          toValue: 1,
          duration: dur,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: false,
        }),
      ]).start();
    } else if (rendered) {
      hasSpotInitialized.current = false;
      const dur = reduceMotion ? 0 : 220;
      Animated.parallel([
        Animated.timing(fadeAnim, {
          toValue: 0,
          duration: dur,
          easing: Easing.in(Easing.cubic),
          useNativeDriver: false,
        }),
        Animated.timing(cardScaleAnim, {
          toValue: reduceMotion ? 1 : 0.96,
          duration: dur,
          easing: Easing.in(Easing.cubic),
          useNativeDriver: false,
        }),
      ]).start(({ finished }) => {
        if (finished) {
          setRendered(false);
          setTargetRect(null);
        }
      });
    }
  }, [tourActive, rendered, reduceMotion, fadeAnim, cardScaleAnim]);

  // Measure target rect and smoothly glide spotlight cutout
  const syncMeasurement = useCallback(async () => {
    if (!tourActive) return;
    if (!currentStep?.targetId) {
      setTargetRect(null);
      return;
    }

    const raw = await measureTarget(currentStep.targetId);
    if (!raw) {
      setTargetRect(null);
      return;
    }

    const top = Math.max(4, raw.top - SPOTLIGHT_PAD);
    const left = Math.max(4, raw.left - SPOTLIGHT_PAD);
    const width = Math.min(raw.width + SPOTLIGHT_PAD * 2, Math.max(24, vw - left - 4));
    const height = Math.min(raw.height + SPOTLIGHT_PAD * 2, Math.max(24, vh - top - 4));
    const padded: TourTargetRect = { top, left, width, height };
    setTargetRect(padded);

    const dur = reduceMotion || !hasSpotInitialized.current ? 0 : 320;
    hasSpotInitialized.current = true;
    Animated.parallel([
      Animated.timing(spotTopAnim, {
        toValue: padded.top,
        duration: dur,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: false,
      }),
      Animated.timing(spotLeftAnim, {
        toValue: padded.left,
        duration: dur,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: false,
      }),
      Animated.timing(spotWidthAnim, {
        toValue: padded.width,
        duration: dur,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: false,
      }),
      Animated.timing(spotHeightAnim, {
        toValue: padded.height,
        duration: dur,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: false,
      }),
    ]).start();
  }, [
    tourActive,
    currentStep,
    measureTarget,
    vw,
    vh,
    reduceMotion,
    spotTopAnim,
    spotLeftAnim,
    spotWidthAnim,
    spotHeightAnim,
  ]);

  useEffect(() => {
    if (!tourActive) return;
    let cancelled = false;
    let attempts = 0;

    const run = async () => {
      if (cancelled) return;
      await syncMeasurement();
      attempts += 1;
      if (!cancelled && attempts < 6 && currentStep?.targetId) {
        requestAnimationFrame(run);
      }
    };

    const raf = requestAnimationFrame(run);
    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
    };
  }, [tourActive, stepIndex, layoutTick, vw, vh, syncMeasurement, currentStep?.targetId]);

  // Subtle crossfade of step text when advancing
  useEffect(() => {
    if (!tourActive || reduceMotion) return;
    contentFadeAnim.setValue(0.35);
    Animated.timing(contentFadeAnim, {
      toValue: 1,
      duration: 240,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    }).start();
  }, [stepIndex, tourActive, reduceMotion, contentFadeAnim]);

  // Escape & arrow keyboard support on web
  useEffect(() => {
    if (!tourActive || Platform.OS !== 'web' || typeof window === 'undefined') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        skipTour();
      } else if (e.key === 'ArrowRight') {
        nextStep();
      } else if (e.key === 'ArrowLeft' && stepIndex > 0) {
        prevStep();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [tourActive, stepIndex, skipTour, nextStep, prevStep]);

  if (!rendered) return null;

  const IconComp = STEP_ICON_MAP[currentStep.id] || Sparkles;
  const isLast = stepIndex >= totalSteps - 1;
  const isCompletion = Boolean(currentStep.isCompletion);
  const progressPct = `${((stepIndex + 1) / totalSteps) * 100}%`;

  // Adaptive non-overlapping placement (bottom by default; top if target occupies bottom; center on completion)
  const targetNearBottom = Boolean(
    targetRect && targetRect.top + targetRect.height > vh - cardHeight - Math.max(insets.bottom, 16) - 32
  );

  const dockStyle = isCompletion
    ? { justifyContent: 'center' as const, paddingVertical: 20 }
    : targetNearBottom
      ? { justifyContent: 'flex-start' as const, paddingTop: Math.max(insets.top, 14) + 12 }
      : { justifyContent: 'flex-end' as const, paddingBottom: Math.max(insets.bottom, 14) + 12 };

  return (
    <Animated.View
      pointerEvents="auto"
      accessibilityViewIsModal={true}
      style={[styles.overlayRoot, { opacity: fadeAnim }]}
    >
      {/* Translucent Backdrop with Smooth 4-Rect Spotlight Cutout */}
      {targetRect ? (
        <View pointerEvents="auto" style={styles.backdropContainer}>
          {/* Top scrim */}
          <Animated.View
            style={[
              styles.scrimPiece,
              { top: 0, left: 0, right: 0, height: spotTopAnim },
            ]}
          />
          {/* Left scrim */}
          <Animated.View
            style={[
              styles.scrimPiece,
              {
                top: spotTopAnim,
                left: 0,
                width: spotLeftAnim,
                height: spotHeightAnim,
              },
            ]}
          />
          {/* Right scrim */}
          <Animated.View
            style={[
              styles.scrimPiece,
              {
                top: spotTopAnim,
                left: Animated.add(spotLeftAnim, spotWidthAnim),
                right: 0,
                height: spotHeightAnim,
              },
            ]}
          />
          {/* Bottom scrim */}
          <Animated.View
            style={[
              styles.scrimPiece,
              {
                top: Animated.add(spotTopAnim, spotHeightAnim),
                left: 0,
                right: 0,
                bottom: 0,
              },
            ]}
          />
          {/* Subtle glowing spotlight ring */}
          <Animated.View
            pointerEvents="none"
            style={[
              styles.spotlightRing,
              {
                top: spotTopAnim,
                left: spotLeftAnim,
                width: spotWidthAnim,
                height: spotHeightAnim,
                borderColor: theme.accent,
              },
            ]}
          />
        </View>
      ) : (
        <View style={[styles.fullDimBackdrop, { backgroundColor: BACKDROP_BG }]} />
      )}

      {/* Adaptive Card Container */}
      <View pointerEvents="box-none" style={[styles.cardPositionWrap, dockStyle]}>
        <Animated.View
          onLayout={(e) => {
            const h = e.nativeEvent.layout.height;
            if (h > 0 && Math.abs(h - cardHeight) > 4) setCardHeight(h);
          }}
          style={[
            styles.card,
            {
              backgroundColor: theme.surfaceModal,
              borderColor: theme.border,
              transform: [{ scale: cardScaleAnim }],
            },
          ]}
        >
          {/* Thin top progress track */}
          <View style={[styles.progressTrack, { backgroundColor: theme.borderSubtle }]}>
            <View style={[styles.progressFill, { backgroundColor: theme.accent, width: progressPct as any }]} />
          </View>

          <Animated.View style={{ opacity: contentFadeAnim }}>
            <View style={styles.headerRow}>
              <View style={styles.headerLeft}>
                <View
                  style={[
                    styles.iconBox,
                    { backgroundColor: theme.accentGlow, borderColor: theme.accent + '40' },
                  ]}
                >
                  <IconComp size={18} color={theme.accent} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.stepMeta, { color: theme.textSecondary }]}>
                    {stepIndex + 1} of {totalSteps} · {currentStep.sectionLabel}
                  </Text>
                  <Text style={[styles.title, { color: theme.textPrimary }]} numberOfLines={2}>
                    {currentStep.title}
                  </Text>
                </View>
              </View>

              <TouchableOpacity
                onPress={skipTour}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                style={styles.closeBtn}
                accessibilityRole="button"
                accessibilityLabel="Close product tour"
              >
                <X size={17} color={theme.textSecondary} />
              </TouchableOpacity>
            </View>

            <Text style={[styles.desc, { color: theme.textSecondary }]}>
              {currentStep.description}
            </Text>
          </Animated.View>

          {/* Footer Controls */}
          <View style={[styles.footerRow, { borderTopColor: theme.borderSubtle }]}>
            <TouchableOpacity
              onPress={skipTour}
              activeOpacity={0.75}
              accessibilityRole="button"
              accessibilityLabel="Skip tour"
              style={styles.skipBtn}
            >
              <Text style={[styles.skipText, { color: theme.textSecondary }]}>Skip tour</Text>
            </TouchableOpacity>

            <View style={styles.navGroup}>
              {stepIndex > 0 && (
                <TouchableOpacity
                  onPress={prevStep}
                  activeOpacity={0.8}
                  accessibilityRole="button"
                  accessibilityLabel="Previous step"
                  style={[
                    styles.backBtn,
                    { backgroundColor: theme.surfaceElevated, borderColor: theme.border },
                  ]}
                >
                  <ArrowLeft size={15} color={theme.textPrimary} />
                  <Text style={[styles.backBtnText, { color: theme.textPrimary }]}>Back</Text>
                </TouchableOpacity>
              )}

              <TouchableOpacity
                onPress={nextStep}
                activeOpacity={0.85}
                accessibilityRole="button"
                accessibilityLabel={isLast ? 'Finish tour' : 'Continue to next step'}
                style={[styles.nextBtn, { backgroundColor: theme.accent }]}
              >
                <Text style={styles.nextBtnText}>{isLast ? 'Done' : 'Continue'}</Text>
                {!isLast && <ArrowRight size={15} color="#ffffff" />}
              </TouchableOpacity>
            </View>
          </View>
        </Animated.View>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  overlayRoot: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 99999,
    elevation: 99999,
  },
  backdropContainer: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  scrimPiece: {
    position: 'absolute',
    backgroundColor: BACKDROP_BG,
  },
  fullDimBackdrop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  spotlightRing: {
    position: 'absolute',
    borderRadius: 14,
    borderWidth: 2,
    backgroundColor: 'transparent',
    shadowColor: '#22c55e',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.35,
    shadowRadius: 10,
  },
  cardPositionWrap: {
    flex: 1,
    paddingHorizontal: 14,
    alignItems: 'center',
  },
  card: {
    width: '100%',
    maxWidth: 440,
    borderRadius: 16,
    borderWidth: 1,
    padding: 18,
    shadowColor: '#0f172a',
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.24,
    shadowRadius: 24,
    elevation: 14,
  },
  progressTrack: {
    height: 3,
    width: '100%',
    borderRadius: 2,
    overflow: 'hidden',
    marginBottom: 14,
  },
  progressFill: {
    height: '100%',
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 10,
  },
  headerLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  iconBox: {
    width: 36,
    height: 36,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepMeta: {
    fontSize: 11.5,
    fontWeight: '600',
  },
  title: {
    fontSize: 16,
    fontWeight: '700',
    marginTop: 2,
    lineHeight: 21,
  },
  closeBtn: {
    padding: 4,
    borderRadius: 8,
  },
  desc: {
    fontSize: 13.5,
    lineHeight: 20,
    marginTop: 10,
    marginBottom: 16,
  },
  footerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 12,
    borderTopWidth: 1,
    gap: 10,
  },
  skipBtn: {
    paddingVertical: 6,
    paddingHorizontal: 2,
  },
  skipText: {
    fontSize: 13,
    fontWeight: '600',
  },
  navGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  backBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
  },
  backBtnText: {
    fontSize: 13,
    fontWeight: '600',
  },
  nextBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 10,
  },
  nextBtnText: {
    color: '#ffffff',
    fontSize: 13,
    fontWeight: '600',
  },
});
