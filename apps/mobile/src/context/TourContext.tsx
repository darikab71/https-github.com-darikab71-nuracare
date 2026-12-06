import React, { createContext, useContext, useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { router } from 'expo-router';
import { storage } from '../storage/mmkv';
import { useTheme } from './ThemeContext';

export const TOUR_STORAGE_KEY = 'nuracare_guided_tour_v1_done';

export interface TourStep {
  id: string;
  sectionLabel: string;
  title: string;
  description: string;
  funFact: string;
  accentColor: string;
  route: string;
  opensThemeModal?: boolean;
}

export const MOBILE_TOUR_STEPS: TourStep[] = [
  {
    id: 'home',
    sectionLabel: 'Home & 3D Companion',
    title: 'Meet Nura, Your Daily Guide!',
    description:
      'Tap your interactive 3D companion anytime for quick motivation, and check your Wellness, Burnout, and Digital Balance rings right underneath.',
    funFact: 'Pro tip: Tap Nura on Home for a playful bounce and daily wellness quote!',
    accentColor: '#16a34a',
    route: '/(tabs)',
  },
  {
    id: 'theme',
    sectionLabel: 'Theme, Leaves & Calm Sound',
    title: 'Customize Your Sanctuary!',
    description:
      'Switch between Light Mode and Dark Mode, toggle Floating Leaves ON or OFF, and turn on our soothing nature soundscape right inside this Theme menu.',
    funFact: 'Try tapping Leaves or Water Sound live while previewing!',
    accentColor: '#059669',
    route: '/(tabs)',
    opensThemeModal: true,
  },
  {
    id: 'chat',
    sectionLabel: 'Chat with Nura',
    title: 'Your 24/7 Wellness Partner!',
    description:
      'We opened the Chat section for you! Ask Nura about symptoms, herbs, fasting-friendly nutrition, or sleep anytime in English, Amharic, or Oromiffa.',
    funFact: 'Nura checks safety red-flags automatically for peace of mind.',
    accentColor: '#0d9488',
    route: '/chat',
  },
  {
    id: 'checkups',
    sectionLabel: 'Daily Checkups',
    title: 'Quick 20-Second Check-Ins!',
    description:
      'Here is your Daily Checkup hub. Track mood, energy, hydration, and symptoms daily so Nura catches fatigue and burnout early.',
    funFact: 'Consistent check-ins unlock smart insights on Home!',
    accentColor: '#2563eb',
    route: '/(tabs)/checkups',
  },
  {
    id: 'medication',
    sectionLabel: 'Medication Schedule',
    title: 'Never Miss a Dose!',
    description:
      'Welcome to Medication! Organize prescriptions, supplements, and exact dosage timing with circadian-safe reminders.',
    funFact: 'Tap any medication card to mark doses taken in one tap.',
    accentColor: '#7c3aed',
    route: '/(tabs)/medication',
  },
  {
    id: 'lifestyle',
    sectionLabel: 'Lifestyle & Natural Remedies',
    title: 'Balance Mind, Fast & Body!',
    description:
      'Explore Ethiopian & global herbs, guided breathwork resets, sleep habits, and digital wellbeing tools tailored to your fasting calendar.',
    funFact: 'Great for mid-day mental resets or evening wind-downs!',
    accentColor: '#d97706',
    route: '/(tabs)/lifestyle',
  },
  {
    id: 'community',
    sectionLabel: 'Community & Challenges',
    title: 'Thrive Together, Stay Private!',
    description:
      'Here is the Community tab! Join streak challenges and supportive wellness circles—your private medical logs always remain sealed on your device.',
    funFact: 'You control privacy settings down to the smallest detail.',
    accentColor: '#db2777',
    route: '/(tabs)/community',
  },
  {
    id: 'finish',
    sectionLabel: 'All Set!',
    title: "You're Ready to Explore!",
    description:
      'That covers every corner of NuraCare! Have fun exploring at your own pace—you can always replay this interactive tour from Profile.',
    funFact: 'Deep breath in, smile out—welcome to your calm sanctuary!',
    accentColor: '#16a34a',
    route: '/(tabs)',
  },
];

interface TourContextType {
  tourActive: boolean;
  stepIndex: number;
  totalSteps: number;
  currentStep: TourStep;
  autoPlay: boolean;
  hasSeenTour: boolean;
  startTour: (fromBeginning?: boolean) => void;
  maybeStartFirstVisitTour: () => void;
  nextStep: () => void;
  prevStep: () => void;
  skipTour: () => void;
  toggleAutoPlay: () => void;
}

const TourContext = createContext<TourContextType>({
  tourActive: false,
  stepIndex: 0,
  totalSteps: MOBILE_TOUR_STEPS.length,
  currentStep: MOBILE_TOUR_STEPS[0],
  autoPlay: true,
  hasSeenTour: false,
  startTour: () => {},
  maybeStartFirstVisitTour: () => {},
  nextStep: () => {},
  prevStep: () => {},
  skipTour: () => {},
  toggleAutoPlay: () => {},
});

export const TOUR_AUTO_INTERVAL_MS = 6000;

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
  const [autoPlay, setAutoPlay] = useState(true);
  const lastNavigatedStep = useRef<number>(-1);

  const navigateToStepTarget = useCallback(
    (idx: number) => {
      const step = MOBILE_TOUR_STEPS[idx];
      if (!step) return;
      try {
        if (step.opensThemeModal) {
          router.replace('/(tabs)' as any);
          setTimeout(() => setThemeModalOpen(true), 120);
        } else {
          setThemeModalOpen(false);
          if (step.route === '/chat') {
            router.push('/chat' as any);
          } else {
            router.replace(step.route as any);
          }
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
      setStepIndex(startIdx);
      setAutoPlay(true);
      setTourActive(true);
    },
    [stepIndex]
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
    setAutoPlay(false);
    setStepIndex((prev) => Math.max(0, prev - 1));
  }, []);

  const skipTour = useCallback(() => {
    finishAndClose();
  }, [finishAndClose]);

  const toggleAutoPlay = useCallback(() => {
    setAutoPlay((prev) => !prev);
  }, []);

  // Automatically open each section when step changes
  useEffect(() => {
    if (!tourActive) return;
    if (lastNavigatedStep.current === stepIndex) return;
    lastNavigatedStep.current = stepIndex;
    navigateToStepTarget(stepIndex);
  }, [tourActive, stepIndex, navigateToStepTarget]);

  // Auto-advance timer when Auto-Play is active
  useEffect(() => {
    if (!tourActive || !autoPlay) return;
    if (stepIndex >= MOBILE_TOUR_STEPS.length - 1) return;
    const timer = setTimeout(() => {
      nextStep();
    }, TOUR_AUTO_INTERVAL_MS);
    return () => clearTimeout(timer);
  }, [tourActive, autoPlay, stepIndex, nextStep]);

  const currentStep = MOBILE_TOUR_STEPS[stepIndex] || MOBILE_TOUR_STEPS[0];

  const value = useMemo(
    () => ({
      tourActive,
      stepIndex,
      totalSteps: MOBILE_TOUR_STEPS.length,
      currentStep,
      autoPlay,
      hasSeenTour,
      startTour,
      maybeStartFirstVisitTour,
      nextStep,
      prevStep,
      skipTour,
      toggleAutoPlay,
    }),
    [
      tourActive,
      stepIndex,
      currentStep,
      autoPlay,
      hasSeenTour,
      startTour,
      maybeStartFirstVisitTour,
      nextStep,
      prevStep,
      skipTour,
      toggleAutoPlay,
    ]
  );

  return <TourContext.Provider value={value}>{children}</TourContext.Provider>;
};

export const useTour = () => useContext(TourContext);
