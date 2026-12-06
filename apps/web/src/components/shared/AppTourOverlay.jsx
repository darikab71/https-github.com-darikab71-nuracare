import React, { useEffect, useState } from 'react';
import * as Icons from 'lucide-react';

export const WEB_TOUR_STORAGE_KEY = 'nuracare_guided_tour_v1_done';

export const WEB_TOUR_STEPS = [
  {
    id: 'home',
    sectionLabel: 'Home & 3D Nura',
    title: 'Welcome to NuraCare!',
    description:
      'Meet your interactive 3D companion Nura right here on Home! Click or hover Nura anytime for encouragement and live wellness tips.',
    funFact: 'Nura turns to follow your cursor and bounces when tapped!',
    accent: '#16a34a',
    page: 'home',
    icon: Icons.Sparkles,
  },
  {
    id: 'theme',
    sectionLabel: 'Theme, Leaves & Calm Sound',
    title: 'Customize Your Atmosphere!',
    description:
      'In the Theme panel you have Light & Dark mode buttons plus Floating Leaves (ON/OFF) and our long Calming Soundscape (ON/OFF)!',
    funFact: 'Try clicking Light, Dark, Leaves, or Water anytime in the sidebar.',
    accent: '#059669',
    page: 'home',
    openSidebar: true,
    icon: Icons.Sun,
  },
  {
    id: 'chat',
    sectionLabel: 'Chat with Nura',
    title: 'Ask Nura Anything 24/7!',
    description:
      'We automatically opened the Chat section! Get clear wellness triage, herb knowledge, and personalized nutrition advice anytime.',
    funFact: 'Supports English & Amharic with clinical safety red-flag detection.',
    accent: '#0d9488',
    page: 'chat',
    icon: Icons.MessageCircle,
  },
  {
    id: 'checkin',
    sectionLabel: 'Daily Check-In',
    title: 'Log How You Feel Today!',
    description:
      'Now showing Daily Check-in! Track energy, sleep, hydration, and symptoms in 20 seconds to power your burnout resilience score.',
    funFact: 'Daily streaks build smart long-term health insights automatically.',
    accent: '#2563eb',
    page: 'checkin',
    icon: Icons.CalendarCheck,
  },
  {
    id: 'medication',
    sectionLabel: 'Medication Schedule',
    title: 'Track Meds & Supplements!',
    description:
      'Automatically opened Medication! Keep doses, vitamins, and timing aligned cleanly with your fasting window.',
    funFact: 'All personal medication logs stay private and encrypted.',
    accent: '#7c3aed',
    page: 'medication',
    icon: Icons.Pill,
  },
  {
    id: 'lifestyle',
    sectionLabel: 'Lifestyle & Natural Remedies',
    title: 'Holistic Habits & Breathwork!',
    description:
      'Welcome to Lifestyle! Discover Ethiopian superfoods, gentle breath resets, sleep guidance, and mindful digital habits.',
    funFact: 'Built to match your cultural diet and circadian rhythm.',
    accent: '#d97706',
    page: 'lifestyle',
    icon: Icons.Zap,
  },
  {
    id: 'community',
    sectionLabel: 'Community & Challenges',
    title: 'Grow Stronger Together!',
    description:
      'Here is Community! Join uplifting habit challenges and group check-ins without exposing private medical details.',
    funFact: 'Team accountability makes healthy streaks 3x easier to keep!',
    accent: '#db2777',
    page: 'community',
    icon: Icons.Users,
  },
  {
    id: 'finish',
    sectionLabel: 'All Set!',
    title: 'Ready to Explore!',
    description:
      'You have seen every major section of NuraCare! Click Lets Go to jump back Home—you can replay this tour anytime in the sidebar.',
    funFact: 'Wishing you calm, energy, and vibrant health!',
    accent: '#16a34a',
    page: 'home',
    icon: Icons.Award,
  },
];

export default function AppTourOverlay({
  isOpen,
  onClose,
  setActivePage,
  setSidebarOpen,
}) {
  const [stepIndex, setStepIndex] = useState(0);
  const [autoPlay, setAutoPlay] = useState(true);

  const currentStep = WEB_TOUR_STEPS[stepIndex] || WEB_TOUR_STEPS[0];
  const isLast = stepIndex >= WEB_TOUR_STEPS.length - 1;

  useEffect(() => {
    if (!isOpen) {
      setStepIndex(0);
      setAutoPlay(true);
      return;
    }
    const step = WEB_TOUR_STEPS[stepIndex];
    if (!step) return;
    if (step.page) {
      setActivePage(step.page);
    }
    if (typeof setSidebarOpen === 'function') {
      setSidebarOpen(Boolean(step.openSidebar));
    }
  }, [isOpen, stepIndex, setActivePage, setSidebarOpen]);

  useEffect(() => {
    if (!isOpen || !autoPlay || isLast) return;
    const t = setTimeout(() => {
      setStepIndex((prev) => Math.min(WEB_TOUR_STEPS.length - 1, prev + 1));
    }, 5800);
    return () => clearTimeout(t);
  }, [isOpen, autoPlay, stepIndex, isLast]);

  if (!isOpen) return null;

  const IconComp = currentStep.icon || Icons.Sparkles;

  const handleSkipOrFinish = () => {
    localStorage.setItem(WEB_TOUR_STORAGE_KEY, 'true');
    if (typeof setSidebarOpen === 'function') setSidebarOpen(false);
    setActivePage('home');
    onClose();
  };

  return (
    <div
      style={{
        position: 'fixed',
        bottom: 20,
        right: 20,
        left: 20,
        margin: '0 auto',
        maxWidth: 460,
        zIndex: 99999,
        background: 'var(--white)',
        border: `2px solid ${currentStep.accent}`,
        borderRadius: 20,
        padding: 16,
        boxShadow: '0 18px 45px rgba(0, 0, 0, 0.22)',
        animation: 'fadeIn 0.25s ease-out',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flex: 1 }}>
          <div
            style={{
              width: 40,
              height: 40,
              borderRadius: '50%',
              background: `${currentStep.accent}20`,
              border: `1.5px solid ${currentStep.accent}`,
              color: currentStep.accent,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <IconComp size={19} />
          </div>
          <div>
            <div style={{ fontSize: 11, fontWeight: 800, color: currentStep.accent, letterSpacing: '0.4px' }}>
              TOUR {stepIndex + 1} OF {WEB_TOUR_STEPS.length} • {currentStep.sectionLabel.toUpperCase()}
            </div>
            <div style={{ fontSize: 16, fontWeight: 800, color: 'var(--text)' }}>{currentStep.title}</div>
          </div>
        </div>
        <button
          type="button"
          onClick={handleSkipOrFinish}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 4,
            padding: '5px 10px',
            borderRadius: 10,
            border: '1px solid var(--border)',
            background: 'var(--bg)',
            color: 'var(--text-muted)',
            fontSize: 12,
            fontWeight: 700,
            cursor: 'pointer',
          }}
        >
          Skip <Icons.X size={13} />
        </button>
      </div>

      <p style={{ margin: '10px 0 8px', fontSize: 13.5, lineHeight: 1.5, color: 'var(--text-muted)' }}>
        {currentStep.description}
      </p>

      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 6,
          padding: '7px 10px',
          borderRadius: 10,
          background: 'var(--green-light)',
          color: 'var(--green-dark)',
          fontSize: 12,
          fontWeight: 600,
          marginBottom: 10,
        }}
      >
        <Icons.Sparkles size={13} style={{ flexShrink: 0 }} />
        <span>{currentStep.funFact}</span>
      </div>

      <div style={{ display: 'flex', justifyContent: 'center', gap: 5, marginBottom: 10 }}>
        {WEB_TOUR_STEPS.map((s, i) => (
          <div
            key={s.id}
            style={{
              height: 6,
              width: i === stepIndex ? 18 : 6,
              borderRadius: 3,
              background: i === stepIndex ? currentStep.accent : 'var(--border)',
              transition: 'all 0.2s ease',
            }}
          />
        ))}
      </div>

      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <button
          type="button"
          onClick={() => setAutoPlay((p) => !p)}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 5,
            padding: '7px 10px',
            borderRadius: 10,
            border: '1px solid var(--border)',
            background: 'var(--bg)',
            color: 'var(--text)',
            fontSize: 12,
            fontWeight: 700,
            cursor: 'pointer',
          }}
        >
          {autoPlay ? <Icons.Pause size={13} /> : <Icons.Play size={13} />}
          <span>{autoPlay ? 'Auto ON' : 'Paused'}</span>
        </button>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          {stepIndex > 0 && (
            <button
              type="button"
              onClick={() => {
                setAutoPlay(false);
                setStepIndex((p) => Math.max(0, p - 1));
              }}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 4,
                padding: '7px 12px',
                borderRadius: 10,
                border: '1px solid var(--border)',
                background: 'var(--bg)',
                color: 'var(--text)',
                fontSize: 12.5,
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              <Icons.ArrowLeft size={14} /> Back
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              if (isLast) {
                handleSkipOrFinish();
              } else {
                setStepIndex((p) => Math.min(WEB_TOUR_STEPS.length - 1, p + 1));
              }
            }}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 5,
              padding: '7px 14px',
              borderRadius: 10,
              border: 'none',
              background: currentStep.accent,
              color: '#ffffff',
              fontSize: 12.5,
              fontWeight: 800,
              cursor: 'pointer',
            }}
          >
            {isLast ? "Let's Go!" : 'Next'} <Icons.ArrowRight size={14} />
          </button>
        </div>
      </div>
    </div>
  );
}
