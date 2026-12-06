import React, { useEffect, useRef } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Animated,
  Easing,
  Platform,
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
  Award,
  ArrowRight,
  ArrowLeft,
  Play,
  Pause,
  X,
} from 'lucide-react-native';
import { useTour, TOUR_AUTO_INTERVAL_MS } from '../../context/TourContext';
import { useTheme } from '../../context/ThemeContext';

const STEP_ICON_MAP: Record<string, any> = {
  home: Sparkles,
  theme: Sun,
  chat: MessageCircle,
  checkups: CalendarCheck,
  medication: Pill,
  lifestyle: Heart,
  community: Users,
  finish: Award,
};

interface TourCardBodyProps {
  compact?: boolean;
}

export function TourCardBody({ compact = false }: TourCardBodyProps) {
  const {
    stepIndex,
    totalSteps,
    currentStep,
    autoPlay,
    nextStep,
    prevStep,
    skipTour,
    toggleAutoPlay,
  } = useTour();
  const { theme, isDark } = useTheme();

  const bounceAnim = useRef(new Animated.Value(0)).current;
  const cardPopAnim = useRef(new Animated.Value(0.92)).current;
  const progressAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(bounceAnim, {
          toValue: -5,
          duration: 750,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: Platform.OS !== 'web',
        }),
        Animated.timing(bounceAnim, {
          toValue: 0,
          duration: 750,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: Platform.OS !== 'web',
        }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [bounceAnim]);

  useEffect(() => {
    cardPopAnim.setValue(0.92);
    Animated.spring(cardPopAnim, {
      toValue: 1,
      friction: 6,
      tension: 65,
      useNativeDriver: Platform.OS !== 'web',
    }).start();
  }, [stepIndex, cardPopAnim]);

  useEffect(() => {
    progressAnim.stopAnimation();
    progressAnim.setValue(0);
    if (!autoPlay || stepIndex >= totalSteps - 1) return;
    Animated.timing(progressAnim, {
      toValue: 1,
      duration: TOUR_AUTO_INTERVAL_MS,
      easing: Easing.linear,
      useNativeDriver: false,
    }).start();
  }, [stepIndex, autoPlay, totalSteps, progressAnim]);

  const IconComp = STEP_ICON_MAP[currentStep.id] || Sparkles;
  const isLast = stepIndex >= totalSteps - 1;
  const progressWidth = progressAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ['0%', '100%'],
  });

  return (
    <Animated.View
      style={[
        styles.card,
        compact && styles.cardCompact,
        {
          backgroundColor: theme.surfaceModal,
          borderColor: currentStep.accentColor,
          transform: [{ scale: cardPopAnim }],
        },
      ]}
    >
      {/* Animated Countdown Bar */}
      {autoPlay && !isLast && (
        <View style={[styles.autoBarTrack, { backgroundColor: theme.borderSubtle }]}>
          <Animated.View
            style={[
              styles.autoBarFill,
              { backgroundColor: currentStep.accentColor, width: progressWidth },
            ]}
          />
        </View>
      )}

      {/* Header Row: Mascot + Step Pill + Skip */}
      <View style={styles.headerRow}>
        <View style={styles.headerLeft}>
          <Animated.View
            style={[
              styles.mascotCircle,
              {
                backgroundColor: currentStep.accentColor + '22',
                borderColor: currentStep.accentColor,
                transform: [{ translateY: bounceAnim }],
              },
            ]}
          >
            <IconComp size={18} color={currentStep.accentColor} />
          </Animated.View>
          <View style={{ flex: 1 }}>
            <Text style={[styles.stepMeta, { color: currentStep.accentColor }]}>
              TOUR {stepIndex + 1} OF {totalSteps} • {currentStep.sectionLabel.toUpperCase()}
            </Text>
            <Text style={[styles.title, { color: theme.textPrimary }]} numberOfLines={2}>
              {currentStep.title}
            </Text>
          </View>
        </View>

        <TouchableOpacity
          onPress={skipTour}
          style={[styles.skipBtn, { backgroundColor: theme.surfaceElevated, borderColor: theme.borderSubtle }]}
          activeOpacity={0.75}
          accessibilityLabel="Skip Interactive Tour"
        >
          <Text style={[styles.skipText, { color: theme.textSecondary }]}>Skip</Text>
          <X size={13} color={theme.textSecondary} />
        </TouchableOpacity>
      </View>

      {/* Fun Description */}
      <Text style={[styles.desc, { color: theme.textSecondary }]}>{currentStep.description}</Text>

      {/* Tip Pill */}
      {!compact && (
        <View
          style={[
            styles.tipBox,
            {
              backgroundColor: isDark ? theme.surfaceElevated : '#f0fdf4',
              borderColor: currentStep.accentColor + '40',
            },
          ]}
        >
          <Sparkles size={13} color={currentStep.accentColor} />
          <Text style={[styles.tipText, { color: theme.textPrimary }]}>{currentStep.funFact}</Text>
        </View>
      )}

      {/* Progress Dots */}
      <View style={styles.dotsRow}>
        {Array.from({ length: totalSteps }).map((_, i) => (
          <View
            key={i}
            style={[
              styles.dot,
              {
                width: i === stepIndex ? 18 : 6,
                backgroundColor: i === stepIndex ? currentStep.accentColor : theme.border,
              },
            ]}
          />
        ))}
      </View>

      {/* Action Buttons */}
      <View style={styles.actionsRow}>
        <TouchableOpacity
          onPress={toggleAutoPlay}
          style={[styles.autoBtn, { backgroundColor: theme.surfaceElevated, borderColor: theme.borderSubtle }]}
          activeOpacity={0.8}
        >
          {autoPlay ? (
            <Pause size={13} color={theme.accent} />
          ) : (
            <Play size={13} color={theme.accent} />
          )}
          <Text style={[styles.autoBtnText, { color: theme.textPrimary }]}>
            {autoPlay ? 'Auto ON' : 'Paused'}
          </Text>
        </TouchableOpacity>

        <View style={styles.navBtns}>
          {stepIndex > 0 && (
            <TouchableOpacity
              onPress={prevStep}
              style={[styles.backBtn, { backgroundColor: theme.surfaceElevated, borderColor: theme.borderSubtle }]}
              activeOpacity={0.8}
            >
              <ArrowLeft size={15} color={theme.textPrimary} />
              <Text style={[styles.backBtnText, { color: theme.textPrimary }]}>Back</Text>
            </TouchableOpacity>
          )}

          <TouchableOpacity
            onPress={nextStep}
            style={[styles.nextBtn, { backgroundColor: currentStep.accentColor }]}
            activeOpacity={0.85}
          >
            <Text style={styles.nextBtnText}>{isLast ? "Let's Go!" : 'Next'}</Text>
            <ArrowRight size={15} color="#ffffff" />
          </TouchableOpacity>
        </View>
      </View>
    </Animated.View>
  );
}

export default function AppTourOverlay() {
  const { tourActive, currentStep } = useTour();
  const insets = useSafeAreaInsets();

  // When Theme modal is open on Step 2, ThemeSelectorModal renders TourCardBody directly inside the modal
  if (!tourActive || currentStep?.opensThemeModal) {
    return null;
  }

  return (
    <View pointerEvents="box-none" style={styles.overlayRoot}>
      <View
        pointerEvents="box-none"
        style={[styles.dockWrap, { paddingBottom: Math.max(insets.bottom, 12) + 6 }]}
      >
        <TourCardBody />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  overlayRoot: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    justifyContent: 'flex-end',
    zIndex: 99999,
    elevation: 99999,
  },
  dockWrap: {
    paddingHorizontal: 14,
    width: '100%',
    alignItems: 'center',
  },
  card: {
    width: '100%',
    maxWidth: 460,
    borderRadius: 20,
    borderWidth: 1.5,
    padding: 14,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.25,
    shadowRadius: 16,
    elevation: 12,
    overflow: 'hidden',
  },
  cardCompact: {
    padding: 12,
    marginBottom: 8,
    borderRadius: 16,
  },
  autoBarTrack: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 3.5,
  },
  autoBarFill: {
    height: '100%',
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 10,
    marginTop: 2,
  },
  headerLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  mascotCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepMeta: {
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  title: {
    fontSize: 15.5,
    fontWeight: '800',
    marginTop: 1,
  },
  skipBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 12,
    borderWidth: 1,
  },
  skipText: {
    fontSize: 12,
    fontWeight: '700',
  },
  desc: {
    fontSize: 13,
    lineHeight: 18.5,
    marginTop: 8,
  },
  tipBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 10,
    borderWidth: 1,
    marginTop: 8,
  },
  tipText: {
    flex: 1,
    fontSize: 11.5,
    fontWeight: '600',
  },
  dotsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    marginTop: 10,
    marginBottom: 10,
  },
  dot: {
    height: 6,
    borderRadius: 3,
  },
  actionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  autoBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
  },
  autoBtnText: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  navBtns: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  backBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
  },
  backBtnText: {
    fontSize: 12.5,
    fontWeight: '700',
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
    fontSize: 12.5,
    fontWeight: '800',
  },
});
