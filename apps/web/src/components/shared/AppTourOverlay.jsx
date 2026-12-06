import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import * as Icons from 'lucide-react';

export const WEB_TOUR_STORAGE_KEY = 'nuracare_guided_tour_v1_done';

export const WEB_TOUR_STEPS = [
  {
    id: 'home',
    sectionLabel: 'Home',
    title: 'Meet Nura, your interactive companion',
    description:
      'Tap or move your cursor over Nura for a check-in greeting, or start a live consultation straight from Home.',
    page: 'home',
    targetSelector: '[data-tour="tour-avatar"]',
    icon: Icons.Sparkles,
  },
  {
    id: 'theme',
    sectionLabel: 'Appearance & ambience',
    title: 'Switch theme, leaves, and calm audio',
    description:
      'Choose Light or Dark mode, toggle Floating Leaves on or off, and listen to the long calming soundscape whenever you want.',
    page: 'home',
    openSidebar: true,
    targetSelector: '[data-tour="tour-theme"]',
    icon: Icons.Sun,
  },
  {
    id: 'chat',
    sectionLabel: 'Nura AI chat',
    title: 'Ask health questions anytime',
    description:
      'We opened the Chat section for you. Message Nura about symptoms, nutrition, fasting, or recovery in English or Amharic.',
    page: 'chat',
    targetSelector: '[data-tour="tour-chat"]',
    icon: Icons.MessageCircle,
  },
  {
    id: 'checkin',
    sectionLabel: 'Daily check-in',
    title: 'Track energy, sleep, and mood',
    description:
      'Review today’s wellness score alongside 7-day, 30-day, and yearly trends, or retake your check-in in seconds.',
    page: 'checkin',
    targetSelector: '[data-tour="tour-checkin"]',
    icon: Icons.CalendarCheck,
  },
  {
    id: 'medication',
    sectionLabel: 'Medication',
    title: 'Keep daily adherence on track',
    description:
      'Monitor your daily adherence percentage, schedule doses around meals or fasting windows, and manage supplements safely.',
    page: 'medication',
    targetSelector: '[data-tour="tour-medication"]',
    icon: Icons.Pill,
  },
  {
    id: 'lifestyle',
    sectionLabel: 'Lifestyle',
    title: 'Build sustainable daily habits',
    description:
      'Explore athletic nutrition, hydration targets, breathwork resets, and sleep habits matched to your daily rhythm.',
    page: 'lifestyle',
    targetSelector: '[data-tour="tour-lifestyle"]',
    icon: Icons.Zap,
  },
  {
    id: 'community',
    sectionLabel: 'Community',
    title: 'Connect without sacrificing privacy',
    description:
      'Share reflections, join groups, and participate in team habit challenges while keeping private health records sealed.',
    page: 'community',
    targetSelector: '[data-tour="tour-community"]',
    icon: Icons.Users,
  },
  {
    id: 'finish',
    sectionLabel: 'Complete',
    title: 'You are ready to begin',
    description:
      'You have toured every main section of NuraCare. You can replay this guide anytime from Interactive App Tour in the sidebar.',
    page: 'home',
    targetSelector: null,
    isCompletion: true,
    icon: Icons.CheckCircle2,
  },
];

const BACKDROP_COLOR = 'rgba(15, 23, 42, 0.56)';
const SPOTLIGHT_PAD = 10;
const CARD_GAP = 16;
const VIEWPORT_MARGIN = 16;

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function rectsOverlap(a, b) {
  return !(
    a.left + a.width <= b.left ||
    b.left + b.width <= a.left ||
    a.top + a.height <= b.top ||
    b.top + b.height <= a.top
  );
}

function computeAdaptivePosition(targetRect, cardSize, vw, vh) {
  const isSmallViewport = vw < 640;
  const cw = Math.min(cardSize.width || 380, vw - 24);
  const ch = cardSize.height || 230;

  if (isSmallViewport) {
    const mobileWidth = vw - 24;
    const dockTop = targetRect && targetRect.top + targetRect.height > vh - ch - 36;
    return {
      mode: dockTop ? 'mobile-top' : 'mobile-bottom',
      width: mobileWidth,
      left: 12,
      top: dockTop ? 12 : Math.max(12, vh - ch - 12),
    };
  }

  if (!targetRect) {
    return {
      mode: 'center',
      width: cw,
      left: Math.round((vw - cw) / 2),
      top: Math.round((vh - ch) / 2),
    };
  }

  const maxLeft = Math.max(VIEWPORT_MARGIN, vw - cw - VIEWPORT_MARGIN);
  const maxTop = Math.max(VIEWPORT_MARGIN, vh - ch - VIEWPORT_MARGIN);
  const targetCenterX = targetRect.left + targetRect.width / 2;
  const targetCenterY = targetRect.top + targetRect.height / 2;

  const candidates = [
    {
      mode: 'bottom',
      left: clamp(targetCenterX - cw / 2, VIEWPORT_MARGIN, maxLeft),
      top: targetRect.top + targetRect.height + CARD_GAP,
    },
    {
      mode: 'top',
      left: clamp(targetCenterX - cw / 2, VIEWPORT_MARGIN, maxLeft),
      top: targetRect.top - ch - CARD_GAP,
    },
    {
      mode: 'right',
      left: targetRect.left + targetRect.width + CARD_GAP,
      top: clamp(targetCenterY - ch / 2, VIEWPORT_MARGIN, maxTop),
    },
    {
      mode: 'left',
      left: targetRect.left - cw - CARD_GAP,
      top: clamp(targetCenterY - ch / 2, VIEWPORT_MARGIN, maxTop),
    },
  ];

  for (const c of candidates) {
    const fitsViewport =
      c.left >= VIEWPORT_MARGIN &&
      c.left + cw <= vw - VIEWPORT_MARGIN &&
      c.top >= VIEWPORT_MARGIN &&
      c.top + ch <= vh - VIEWPORT_MARGIN;
    if (fitsViewport && !rectsOverlap({ left: c.left, top: c.top, width: cw, height: ch }, targetRect)) {
      return { ...c, width: cw };
    }
  }

  // Clamped best-available placement that minimizes overlap with target
  const spaceAbove = targetRect.top - VIEWPORT_MARGIN;
  const spaceBelow = vh - (targetRect.top + targetRect.height) - VIEWPORT_MARGIN;
  const fallbackTop = spaceBelow >= spaceAbove ? maxTop : VIEWPORT_MARGIN;
  return {
    mode: 'clamped',
    width: cw,
    left: clamp(targetCenterX - cw / 2, VIEWPORT_MARGIN, maxLeft),
    top: fallbackTop,
  };
}

export default function AppTourOverlay({
  isOpen,
  onClose,
  setActivePage,
  setSidebarOpen,
}) {
  const [stepIndex, setStepIndex] = useState(0);
  const [mounted, setMounted] = useState(false);
  const [visible, setVisible] = useState(false);
  const [contentVisible, setContentVisible] = useState(true);
  const [targetRect, setTargetRect] = useState(null);
  const [viewport, setViewport] = useState(() => ({
    width: typeof window !== 'undefined' ? window.innerWidth : 1280,
    height: typeof window !== 'undefined' ? window.innerHeight : 720,
  }));
  const [cardSize, setCardSize] = useState({ width: 392, height: 240 });
  const [reducedMotion, setReducedMotion] = useState(false);

  const cardRef = useRef(null);
  const previousFocusRef = useRef(null);
  const closeTimerRef = useRef(null);
  const stepSwapTimerRef = useRef(null);
  const lastScrolledStepRef = useRef(-1);

  const currentStep = WEB_TOUR_STEPS[stepIndex] || WEB_TOUR_STEPS[0];
  const isLast = stepIndex >= WEB_TOUR_STEPS.length - 1;

  // Track reduced-motion accessibility setting
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReducedMotion(mq.matches);
    const onChange = (e) => setReducedMotion(e.matches);
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, []);

  // Coordinated open / close lifecycle with focus preservation
  useEffect(() => {
    clearTimeout(closeTimerRef.current);
    if (isOpen) {
      previousFocusRef.current = document.activeElement;
      setStepIndex(0);
      setContentVisible(true);
      lastScrolledStepRef.current = -1;
      setMounted(true);
      const raf = requestAnimationFrame(() => {
        requestAnimationFrame(() => setVisible(true));
      });
      return () => cancelAnimationFrame(raf);
    }
    if (mounted) {
      setVisible(false);
      const exitMs = reducedMotion ? 10 : 260;
      closeTimerRef.current = setTimeout(() => {
        setMounted(false);
        setTargetRect(null);
        const prevEl = previousFocusRef.current;
        if (prevEl && typeof prevEl.focus === 'function' && document.contains(prevEl)) {
          prevEl.focus();
        }
      }, exitMs);
    }
    return () => clearTimeout(closeTimerRef.current);
  }, [isOpen, mounted, reducedMotion]);

  // Automatically switch application section without unmounting/hiding main app
  useEffect(() => {
    if (!mounted || !isOpen) return;
    const step = WEB_TOUR_STEPS[stepIndex];
    if (!step) return;
    if (step.page) {
      setActivePage(step.page);
    }
    if (typeof setSidebarOpen === 'function') {
      setSidebarOpen(Boolean(step.openSidebar));
    }
  }, [mounted, isOpen, stepIndex, setActivePage, setSidebarOpen]);

  // Measure target element & keep spotlight locked on scroll / resize / layout transitions
  const measureTarget = useCallback(
    (allowScrollIntoView = false) => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      setViewport((prev) => (prev.width === vw && prev.height === vh ? prev : { width: vw, height: vh }));

      const selector = currentStep?.targetSelector;
      if (!selector) {
        setTargetRect(null);
        return;
      }

      const el = document.querySelector(selector);
      if (!el) {
        setTargetRect(null);
        return;
      }

      const r = el.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) {
        setTargetRect(null);
        return;
      }

      if (allowScrollIntoView && lastScrolledStepRef.current !== stepIndex) {
        const outOfView = r.top < 20 || r.bottom > vh - 20 || r.left < 0 || r.right > vw;
        if (outOfView) {
          lastScrolledStepRef.current = stepIndex;
          el.scrollIntoView({
            behavior: reducedMotion ? 'auto' : 'smooth',
            block: 'center',
            inline: 'nearest',
          });
        }
      }

      const paddedTop = Math.max(4, r.top - SPOTLIGHT_PAD);
      const paddedLeft = Math.max(4, r.left - SPOTLIGHT_PAD);
      const maxWidth = vw - paddedLeft - 4;
      const maxHeight = vh - paddedTop - 4;

      setTargetRect({
        top: paddedTop,
        left: paddedLeft,
        width: Math.min(r.width + SPOTLIGHT_PAD * 2, maxWidth),
        height: Math.min(r.height + SPOTLIGHT_PAD * 2, maxHeight),
      });
    },
    [currentStep, stepIndex, reducedMotion]
  );

  useLayoutEffect(() => {
    if (!mounted || !isOpen) return;

    let rafId;
    let followUpTimer;
    let resizeObs;
    let observedEl = null;

    const runMeasure = (scrollIfNeeded = false) => {
      measureTarget(scrollIfNeeded);
      const selector = currentStep?.targetSelector;
      const nextEl = selector ? document.querySelector(selector) : null;
      if (nextEl && nextEl !== observedEl && typeof ResizeObserver !== 'undefined') {
        resizeObs?.disconnect();
        observedEl = nextEl;
        resizeObs = new ResizeObserver(() => measureTarget(false));
        resizeObs.observe(nextEl);
      }
    };

    rafId = requestAnimationFrame(() => runMeasure(true));
    // Re-measure after sidebar slide or page transition settles without relying on fake UI delays
    followUpTimer = setTimeout(() => runMeasure(true), 340);

    const onScrollOrResize = () => runMeasure(false);
    window.addEventListener('scroll', onScrollOrResize, { capture: true, passive: true });
    window.addEventListener('resize', onScrollOrResize, { passive: true });

    const mutationObs = new MutationObserver(() => runMeasure(false));
    const appRoot = document.querySelector('.main-app');
    if (appRoot) {
      mutationObs.observe(appRoot, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'style'] });
    }

    return () => {
      cancelAnimationFrame(rafId);
      clearTimeout(followUpTimer);
      window.removeEventListener('scroll', onScrollOrResize, { capture: true });
      window.removeEventListener('resize', onScrollOrResize);
      resizeObs?.disconnect();
      mutationObs.disconnect();
    };
  }, [mounted, isOpen, stepIndex, currentStep, measureTarget]);

  // Measure card dimensions for accurate collision-free placement
  useLayoutEffect(() => {
    if (!mounted || !cardRef.current) return;
    const rect = cardRef.current.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      setCardSize((prev) =>
        Math.abs(prev.width - rect.width) < 2 && Math.abs(prev.height - rect.height) < 2
          ? prev
          : { width: rect.width, height: rect.height }
      );
    }
  }, [mounted, stepIndex, viewport.width, viewport.height]);

  const finishTour = useCallback(() => {
    localStorage.setItem(WEB_TOUR_STORAGE_KEY, 'true');
    if (typeof setSidebarOpen === 'function') setSidebarOpen(false);
    setActivePage('home');
    onClose();
  }, [onClose, setActivePage, setSidebarOpen]);

  const goToStep = useCallback(
    (nextIdx) => {
      if (nextIdx === stepIndex) return;
      clearTimeout(stepSwapTimerRef.current);
      if (reducedMotion) {
        setStepIndex(clamp(nextIdx, 0, WEB_TOUR_STEPS.length - 1));
        return;
      }
      setContentVisible(false);
      stepSwapTimerRef.current = setTimeout(() => {
        setStepIndex(clamp(nextIdx, 0, WEB_TOUR_STEPS.length - 1));
        setContentVisible(true);
      }, 150);
    },
    [stepIndex, reducedMotion]
  );

  // Clean keyboard navigation, Escape to close, and Tab focus trapping
  useEffect(() => {
    if (!mounted || !isOpen) return;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        finishTour();
        return;
      }
      if (e.key === 'ArrowRight') {
        if (isLast) finishTour();
        else goToStep(stepIndex + 1);
        return;
      }
      if (e.key === 'ArrowLeft' && stepIndex > 0) {
        goToStep(stepIndex - 1);
        return;
      }
      if (e.key === 'Tab' && cardRef.current) {
        const focusables = cardRef.current.querySelectorAll(
          'button:not([disabled]), [href], input:not([disabled]), [tabindex]:not([tabindex="-1"])'
        );
        if (!focusables.length) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [mounted, isOpen, stepIndex, isLast, goToStep, finishTour]);

  // Focus guide card when opened
  useEffect(() => {
    if (visible && cardRef.current) {
      const btn = cardRef.current.querySelector('button[data-tour-primary="true"]') || cardRef.current;
      btn.focus?.({ preventScroll: true });
    }
  }, [visible]);

  useEffect(() => () => clearTimeout(stepSwapTimerRef.current), []);

  if (!mounted || typeof document === 'undefined') return null;

  const IconComp = currentStep.icon || Icons.Sparkles;
  const placement = computeAdaptivePosition(targetRect, cardSize, viewport.width, viewport.height);
  const dur = reducedMotion ? '0ms' : '320ms';
  const ease = 'cubic-bezier(0.22, 1, 0.36, 1)';
  const progressPct = ((stepIndex + 1) / WEB_TOUR_STEPS.length) * 100;

  return createPortal(
    <div
      aria-hidden={!visible}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 99998,
        pointerEvents: 'none',
      }}
    >
      {/* Background interaction shield (keeps underlying app rendered & visible) */}
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          position: 'fixed',
          inset: 0,
          pointerEvents: 'auto',
          background: targetRect ? 'transparent' : BACKDROP_COLOR,
          opacity: visible ? 1 : 0,
          transition: `opacity ${reducedMotion ? '0ms' : '280ms'} ease, background ${dur} ${ease}`,
        }}
      />

      {/* Spotlight Cutout with Smooth Position & Size Transitions */}
      {targetRect && (
        <div
          aria-hidden="true"
          style={{
            position: 'fixed',
            top: targetRect.top,
            left: targetRect.left,
            width: targetRect.width,
            height: targetRect.height,
            borderRadius: '14px',
            pointerEvents: 'none',
            border: '1.5px solid rgba(34, 197, 94, 0.85)',
            boxShadow: `0 0 0 4px rgba(34, 197, 94, 0.16), 0 0 0 9999px ${BACKDROP_COLOR}`,
            opacity: visible ? 1 : 0,
            transition: `top ${dur} ${ease}, left ${dur} ${ease}, width ${dur} ${ease}, height ${dur} ${ease}, opacity 260ms ease`,
          }}
        />
      )}

      {/* Adaptive Guide Card / Responsive Mobile Sheet */}
      <div
        ref={cardRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="nuracare-tour-title"
        aria-describedby="nuracare-tour-desc"
        tabIndex={-1}
        style={{
          position: 'fixed',
          top: placement.top,
          left: placement.left,
          width: placement.width,
          maxWidth: 'calc(100vw - 24px)',
          zIndex: 100000,
          pointerEvents: 'auto',
          background: 'var(--white)',
          color: 'var(--text)',
          border: '1px solid var(--border)',
          borderRadius: viewport.width < 640 ? '16px' : '14px',
          padding: '18px 20px',
          boxShadow: '0 20px 44px -12px rgba(15, 23, 42, 0.28), 0 2px 8px rgba(15, 23, 42, 0.08)',
          outline: 'none',
          opacity: visible ? 1 : 0,
          transform: visible
            ? 'translate3d(0, 0, 0) scale(1)'
            : `translate3d(0, ${reducedMotion ? 0 : 8}px, 0) scale(${reducedMotion ? 1 : 0.96})`,
          transition: `top ${dur} ${ease}, left ${dur} ${ease}, opacity 280ms ${ease}, transform 320ms ${ease}`,
        }}
      >
        {/* Subtle progress bar */}
        <div
          aria-hidden="true"
          style={{
            height: 3,
            width: '100%',
            borderRadius: 2,
            background: 'var(--border)',
            overflow: 'hidden',
            marginBottom: 14,
          }}
        >
          <div
            style={{
              height: '100%',
              width: `${progressPct}%`,
              background: 'var(--green)',
              transition: `width ${dur} ${ease}`,
            }}
          />
        </div>

        {/* Step Content Transition Container */}
        <div
          style={{
            opacity: contentVisible ? 1 : 0,
            transform: contentVisible
              ? 'translate3d(0, 0, 0)'
              : `translate3d(0, ${reducedMotion ? 0 : 4}px, 0)`,
            transition: `opacity ${reducedMotion ? '0ms' : '180ms'} ease, transform ${reducedMotion ? '0ms' : '180ms'} ease`,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
              <div
                style={{
                  width: 34,
                  height: 34,
                  borderRadius: '10px',
                  background: 'var(--green-light)',
                  color: 'var(--green-dark)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                <IconComp size={18} />
              </div>
              <div style={{ minWidth: 0 }}>
                <div
                  style={{
                    fontSize: 11.5,
                    fontWeight: 600,
                    color: 'var(--text-muted)',
                    letterSpacing: '0.02em',
                  }}
                >
                  {stepIndex + 1} of {WEB_TOUR_STEPS.length} · {currentStep.sectionLabel}
                </div>
                <h3
                  id="nuracare-tour-title"
                  style={{
                    margin: '2px 0 0',
                    fontSize: 16,
                    fontWeight: 700,
                    color: 'var(--text)',
                    lineHeight: 1.3,
                  }}
                >
                  {currentStep.title}
                </h3>
              </div>
            </div>

            <button
              type="button"
              onClick={finishTour}
              aria-label="Close tour"
              style={{
                width: 28,
                height: 28,
                borderRadius: '8px',
                border: '1px solid transparent',
                background: 'transparent',
                color: 'var(--text-muted)',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
                flexShrink: 0,
              }}
            >
              <Icons.X size={16} />
            </button>
          </div>

          <p
            id="nuracare-tour-desc"
            style={{
              margin: '12px 0 16px',
              fontSize: 13.5,
              lineHeight: 1.55,
              color: 'var(--text-muted)',
            }}
          >
            {currentStep.description}
          </p>
        </div>

        {/* Footer Controls */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
            paddingTop: 12,
            borderTop: '1px solid var(--border)',
          }}
        >
          <button
            type="button"
            onClick={finishTour}
            style={{
              padding: '6px 4px',
              border: 'none',
              background: 'transparent',
              color: 'var(--text-muted)',
              fontSize: 12.5,
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            Skip tour
          </button>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            {stepIndex > 0 && (
              <button
                type="button"
                onClick={() => goToStep(stepIndex - 1)}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 5,
                  padding: '8px 12px',
                  borderRadius: '10px',
                  border: '1px solid var(--border)',
                  background: 'var(--bg)',
                  color: 'var(--text)',
                  fontSize: 13,
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                <Icons.ArrowLeft size={14} />
                Back
              </button>
            )}
            <button
              type="button"
              data-tour-primary="true"
              onClick={() => (isLast ? finishTour() : goToStep(stepIndex + 1))}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                padding: '8px 14px',
                borderRadius: '10px',
                border: 'none',
                background: 'var(--green)',
                color: '#ffffff',
                fontSize: 13,
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              <span>{isLast ? 'Done' : 'Continue'}</span>
              {!isLast && <Icons.ArrowRight size={14} />}
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
