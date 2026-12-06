# NuraCare Product Design System

## 1. Visual Identity & Color Tokens

Canonical tokens are defined in `apps/mobile/src/shared/designTokens.ts` (`NuraTokens`) and mirrored in CSS custom properties in `apps/web/src/styles/index.css`.

### Brand & Semantic Palette
| Token | Light Mode | Dark Mode | Usage |
|---|---|---|---|
| Primary Green (`--green` / `brand.primary`) | `#15803d` | `#3DAE63` | Primary buttons, active indicators, brand highlights |
| Primary Accent (`--green-accent`) | `#16a34a` | `#54C878` | Focus rings, interactive progress accents |
| Deep Forest (`--green-dark` / `brand.primaryDeep`) | `#14532D` | `#8BE3A3` | Headings, high-contrast emerald badges |
| Light Surface Tint (`--green-light`) | `#ECFDF5` | `rgba(84, 200, 120, 0.12)` | Subtle positive callouts & pills |
| Canvas Background (`--bg`) | `#F8FAFC` | `#0B100F` | App scaffold background |
| Card Surface (`--white`) | `#FFFFFF` | `#111817` | Elevated cards and panels |
| Elevated Surface (`--surface-subtle`) | `#F1F5F9` | `#17201E` | Nested containers, inputs, segmented tabs |
| Border (`--border`) | `#E2E8F0` | `#26332F` | 1px hairline card and modal dividers |
| Text Primary (`--text`) | `#0F172A` | `#F3F7F5` | Headings and primary body text |
| Text Muted (`--text-muted`) | `#475569` | `#B8C4BF` | Secondary labels and descriptions |

### Domain & Urgency Palette
- **Urgency:** Low `#15803d`, Medium `#d97706`, High `#dc2626`
- **Categories:** Nutrition `#15803d`, Fitness `#0284c7`, Sleep `#4f46e5`, Habits `#d97706`, Mental `#9333ea`, Digital `#6d28d9`, Hydration `#0891b2`

## 2. Typography, Spacing & Elevation

- **Web Font Stack:** `Outfit` (`--font-head`) for display headers, `Inter` (`--font`) for UI and clinical/financial copy.
- **Spacing Scale:** `4 / 8 / 12 / 16 / 20 / 24 / 32 / 48` (`xs` through `huge` in `NuraTokens.spacing`).
- **Corner Radii:** `xs: 4`, `sm: 8`, `md: 10`, `lg: 14`, `xl: 18`, `xxl: 24`, `full: 9999`.
- **Elevation:** Restrained low-opacity shadows (`0 1px 3px rgba(15, 23, 42, 0.04)` on web cards; `elevation: 1–3` on mobile) paired with crisp 1px borders.

## 3. Component Primitives & Iconography

- **Web (`apps/web/src/components/ui/DesignSystem.jsx`):** `Button`, `Card`, `Badge`, `EmptyState`, `ErrorState`, `LoadingSkeleton`.
- **Mobile (`apps/mobile/src/components/ui/StateViews.tsx`):** `EmptyState`, `ErrorState`, `SkeletonBlock`.
- **Iconography:** All product-owned UI surfaces strictly use vector icons from `lucide-react` (web) and `lucide-react-native` (mobile) rather than decorative emojis.
- **Accessibility & Motion:** `FloatingLeaves` (web) and `FloatingNatureBackground` (mobile) minimize distracting ambient animations, and global styles support light/dark contrast pairs.
