import React, {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  useMemo,
  useRef,
} from 'react';
import { View, Platform, ViewProps } from 'react-native';
import { router } from 'expo-router';
import { storage } from '../storage/mmkv';
import { useTheme } from './ThemeContext';

export const TOUR_STORAGE_KEY = 'nuracare_guided_tour_v1_done';

export interface TourTargetRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

export interface TourStep {
  id: string;
  sectionLabel: string;
  title: string;
  description: string;
  route: string;
  targetId: string | null;
  isCompletion?: boolean;
}

export const MOBILE_TOUR_STEPS: TourStep[] = [
  {
    id: 'home',
    sectionLabel: 'Home & 3D companion',
    title: 'Meet Nura on Home',
    description:
      'Tap your 3D companion anytime for quick check-in prompts, and glance at your Wellness, Burnout, and Digital Balance scores right below.',
    route: '/(tabs)',
    targetId: 'home',
  },
  {
    id: 'theme',
    sectionLabel: 'Theme, leaves & audio',
    title: 'Customize your atmosphere',
    description:
      'Tap the Theme button in the header to switch between Light and Dark modes, toggle Floating Leaves on or off, and play the calming soundscape.',
    route: '/(tabs)',
    targetId: 'theme',
  },
  {
    id: 'chat',
    sectionLabel: 'Nura AI chat',
    title: 'Ask health questions anytime',
    description:
      'Chat with Nura about symptoms, nutrition, fasting, or recovery in English, Amharic, or Oromiffa using the composer below.',
    route: '/chat',
    targetId: 'chat',
  },
  {
    id: 'checkups',
    sectionLabel: 'Daily checkups',
    title: 'Log mood, energy, and rest',
    description:
      'Switch between Daily Self-Ritual and Clinical Planner to record symptoms in seconds and catch fatigue early.',
    route: '/(tabs)/checkups',
    targetId: 'checkups',
  },
  {
    id: 'medication',
    sectionLabel: 'Medication',
    title: 'Stay on schedule safely',
    description:
      'Organize daily doses, vitamins, and supplements aligned with your meals or fasting routine.',
    route: '/(tabs)/medication',
    targetId: 'medication',
  },
  {
    id: 'lifestyle',
    sectionLabel: 'Lifestyle',
    title: 'Track daily habits and balance',
    description:
      'Explore Ethiopian superfoods, hydration tracking, breathwork resets, and sleep habits tuned to your circadian rhythm.',
    route: '/(tabs)/lifestyle',
    targetId: 'lifestyle',
  },
  {
    id: 'community',
    sectionLabel: 'Community',
    title: 'Join private wellness challenges',
    description:
      'Switch across Discovery, Challenges, Community groups, and Inbox while keeping your private health metrics protected.',
    route: '/(tabs)/community',
    targetId: 'community',
  },
  {
    id: 'finish',
    sectionLabel: 'Complete',
    title: 'You are ready to begin',
    description:
      'You have explored every main section of NuraCare. You can replay this tour anytime from Profile.',
    route: '/(tabs)',
    targetId: null,
    isCompletion: true,
  },
];

type MeasureFn = () => Promise<TourTargetRect | null>;

interface TourContextType {
  tourActive: boolean;
  stepIndex: number;
  totalSteps: number;
  currentStep: TourStep;
  hasSeenTour: boolean;
  layoutTick: number;
  startTour: (fromBeginning?: boolean) => void;
  maybeStartFirstVisitTour: () => void;
  nextStep: () => void;
  prevStep: () => void;
  skipTour: () => void;
  registerTarget: (id: string, measureFn: MeasureFn) => () => void;
  notifyLayout: () => void;
  measureTarget: (id: string | null) => Promise<TourTargetRect | null>;
}

const TourContext = createContext<TourContextType>({
  tourActive: false,
  stepIndex: 0,
  totalSteps: MOBILE_TOUR_STEPS.length,
  currentStep: MOBILE_TOUR_STEPS[0],
  hasSeenTour: false,
  layoutTick: 0,
  startTour: () => {},
  maybeStartFirstVisitTour: () => {},
  nextStep: () => {},
  prevStep: () => {},
  skipTour: () => {},
  registerTarget: () => () => {},
  notifyLayout: () => {},
  measureTarget: async () => null,
});

export const TourProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { setThemeModalOpen } = useTheme();
  const [hasSeenTour, setHasSeenTour] = useState<boolean>(() => {
    try {
      return storage.getString(TOUR_STORAGE_KEY) === 'true';
    } catch {
      return false;
    }
  });
  const [tourActive, setTourActive] = useState(false);
  const [stepIndex, setStepIndex] = useState(0);
  const [layoutTick, setLayoutTick] = useState(0);

  const targetsRef = useRef<Map<string, MeasureFn>>(new Map());
  const lastNavigatedStep = useRef<number>(-1);

  const registerTarget = useCallback((id: string, measureFn: MeasureFn) => {
    targetsRef.current.set(id, measureFn);
    setLayoutTick((t) => t + 1);
    return () => {
      if (targetsRef.current.get(id) === measureFn) {
        targetsRef.current.delete(id);
      }
    };
  }, []);

  const notifyLayout = useCallback(() => {
    setLayoutTick((t) => t + 1);
  }, []);

  const measureTarget = useCallback(async (id: string | null): Promise<TourTargetRect | null> => {
    if (!id) return null;
    const fn = targetsRef.current.get(id);
    if (!fn) return null;
    try {
      return await fn();
    } catch {
      return null;
    }
  }, []);

  const navigateToStepTarget = useCallback(
    (idx: number) => {
      const step = MOBILE_TOUR_STEPS[idx];
      if (!step) return;
      try {
        setThemeModalOpen(false);
        if (step.route === '/chat') {
          router.push('/chat' as any);
        } else {
          router.replace(step.route as any);
        }
      } catch {
        // Non-blocking route fallback
      }
    },
    [setThemeModalOpen]
  );

  const markCompleted = useCallback(() => {
    setHasSeenTour(true);
    try {
      storage.set(TOUR_STORAGE_KEY, 'true');
    } catch {}
  }, []);

  const finishAndClose = useCallback(() => {
    setTourActive(false);
    setThemeModalOpen(false);
    markCompleted();
    lastNavigatedStep.current = -1;
    try {
      router.replace('/(tabs)' as any);
    } catch {}
  }, [markCompleted, setThemeModalOpen]);

  const startTour = useCallback(
    (fromBeginning = true) => {
      const startIdx = fromBeginning ? 0 : stepIndex;
      lastNavigatedStep.current = -1;
      setThemeModalOpen(false);
      setStepIndex(startIdx);
      setTourActive(true);
    },
    [stepIndex, setThemeModalOpen]
  );

  const maybeStartFirstVisitTour = useCallback(() => {
    if (hasSeenTour || tourActive) return;
    try {
      if (storage.getString(TOUR_STORAGE_KEY) === 'true') {
        setHasSeenTour(true);
        return;
      }
    } catch {}
    startTour(true);
  }, [hasSeenTour, tourActive, startTour]);

  const nextStep = useCallback(() => {
    if (stepIndex >= MOBILE_TOUR_STEPS.length - 1) {
      finishAndClose();
      return;
    }
    setStepIndex((prev) => Math.min(MOBILE_TOUR_STEPS.length - 1, prev + 1));
  }, [stepIndex, finishAndClose]);

  const prevStep = useCallback(() => {
    setStepIndex((prev) => Math.max(0, prev - 1));
  }, []);

  const skipTour = useCallback(() => {
    finishAndClose();
  }, [finishAndClose]);

  useEffect(() => {
    if (!tourActive) return;
    if (lastNavigatedStep.current === stepIndex) return;
    lastNavigatedStep.current = stepIndex;
    navigateToStepTarget(stepIndex);
  }, [tourActive, stepIndex, navigateToStepTarget]);

  const currentStep = MOBILE_TOUR_STEPS[stepIndex] || MOBILE_TOUR_STEPS[0];

  const value = useMemo(
    () => ({
      tourActive,
      stepIndex,
      totalSteps: MOBILE_TOUR_STEPS.length,
      currentStep,
      hasSeenTour,
      layoutTick,
      startTour,
      maybeStartFirstVisitTour,
      nextStep,
      prevStep,
      skipTour,
      registerTarget,
      notifyLayout,
      measureTarget,
    }),
    [
      tourActive,
      stepIndex,
      currentStep,
      hasSeenTour,
      layoutTick,
      startTour,
      maybeStartFirstVisitTour,
      nextStep,
      prevStep,
      skipTour,
      registerTarget,
      notifyLayout,
      measureTarget,
    ]
  );

  return <TourContext.Provider value={value}>{children}</TourContext.Provider>;
};

export const useTour = () => useContext(TourContext);

interface TourAnchorProps extends ViewProps {
  tourId: string;
  children: React.ReactNode;
}

/**
 * Wraps a real UI target with `collapsable={false}` so the spotlight overlay
 * measures exact window coordinates reliably on both Android and Web.
 */
export function TourAnchor({ tourId, children, style, ...rest }: TourAnchorProps) {
  const { registerTarget, notifyLayout } = useTour();
  const viewRef = useRef<View | null>(null);

  useEffect(() => {
    const measure: MeasureFn = () =>
      new Promise((resolve) => {
        const node = viewRef.current as any;
        if (!node) {
          resolve(null);
          return;
        }
        if (Platform.OS === 'web' && typeof node.getBoundingClientRect === 'function') {
          const r = node.getBoundingClientRect();
          if (r && r.width > 0 && r.height > 0) {
            resolve({ top: r.top, left: r.left, width: r.width, height: r.height });
          } else {
            resolve(null);
          }
          return;
        }
        if (typeof node.measureInWindow === 'function') {
          node.measureInWindow((x: number, y: number, width: number, height: number) => {
            if (typeof width === 'number' && width > 0 && typeof height === 'number' && height > 0) {
              resolve({ top: y, left: x, width, height });
            } else {
              resolve(null);
            }
          });
          return;
        }
        resolve(null);
      });

    return registerTarget(tourId, measure);
  }, [tourId, registerTarget]);

  return (
    <View
      ref={viewRef}
      collapsable={false}
      onLayout={notifyLayout}
      style={style}
      {...rest}
    >
      {children}
    </View>
  );
}
