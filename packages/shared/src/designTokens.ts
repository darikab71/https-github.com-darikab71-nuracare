/**
 * NuraCare Unified Design System Tokens
 * Canonical source of truth for colors, typography, spacing, radius, shadows, and status cues
 * shared across Mobile (React Native) and Web (React / CSS-in-JS).
 */

export const NuraTokens = {
  colors: {
    brand: {
      primary: '#15803d',       // Forest Green 700 (primary actions)
      primaryDark: '#166534',   // Deep Forest 800
      primaryDeep: '#14532d',   // Pine Deep 900
      primaryAccent: '#16a34a', // Emerald 600 (muted accent)
      primaryLight: '#ecfdf5',  // Mint Wash
      primaryGlow: 'rgba(21, 128, 61, 0.12)',
      leafAccent: '#10b981',
    },
    neutral: {
      black: '#0b100f',
      dark: '#111827',
      gray800: '#1f2937',
      gray700: '#374151',
      gray600: '#4b5563',
      gray500: '#64748b',
      gray400: '#94a3b8',
      gray300: '#cbd5e1',
      gray200: '#e2e8f0',
      gray100: '#f1f5f9',
      gray50: '#f8fafc',
      warmWhite: '#faf9f6',
      white: '#ffffff',
    },
    surface: {
      lightBg: '#f8fafc',
      lightCard: '#ffffff',
      lightElevated: '#f1f5f9',
      darkBg: '#0b100f',
      darkCard: '#111817',
      darkElevated: '#17201e',
      darkModal: '#1d2825',
      borderLight: '#e2e8f0',
      borderDark: '#26332f',
    },
    urgency: {
      low: '#15803d',
      mid: '#d97706',
      high: '#dc2626',
    },
    categories: {
      nutrition: '#15803d',
      fitness: '#0284c7',
      sleep: '#4f46e5',
      habits: '#d97706',
      mental: '#9333ea',
      digital: '#6d28d9',
      hydration: '#0891b2',
    },
  },
  radius: {
    xs: 4,
    sm: 8,
    md: 10,
    lg: 14,
    xl: 18,
    xxl: 24,
    full: 9999,
  },
  spacing: {
    xs: 4,
    sm: 8,
    md: 12,
    lg: 16,
    xl: 20,
    xxl: 24,
    xxxl: 32,
    huge: 48,
  },
  elevation: {
    card: {
      shadowColor: '#0f172a',
      shadowOffset: { width: 0, height: 1 },
      shadowOpacity: 0.04,
      shadowRadius: 4,
      elevation: 1,
    },
    hover: {
      shadowColor: '#0f172a',
      shadowOffset: { width: 0, height: 4 },
      shadowOpacity: 0.08,
      shadowRadius: 12,
      elevation: 3,
    },
    modal: {
      shadowColor: '#000000',
      shadowOffset: { width: 0, height: 12 },
      shadowOpacity: 0.2,
      shadowRadius: 24,
      elevation: 8,
    },
  },
  typography: {
    fontFamilies: {
      sans: 'Inter, system-ui, -apple-system, sans-serif',
      display: 'Outfit, Inter, system-ui, sans-serif',
      serif: 'Georgia, Cambria, serif',
    },
    sizes: {
      xs: 11,
      sm: 13,
      base: 15,
      md: 16,
      lg: 18,
      xl: 20,
      xxl: 24,
      display: 32,
    },
    weights: {
      regular: '400',
      medium: '500',
      semibold: '600',
      bold: '700',
    },
    lineHeights: {
      tight: 1.2,
      normal: 1.5,
      relaxed: 1.65,
    },
  },
  breakpoints: {
    mobile: 640,
    tablet: 1024,
    desktop: 1280,
  },
} as const;

export type NuraTokensType = typeof NuraTokens;
