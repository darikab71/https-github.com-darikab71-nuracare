import React from 'react';
import * as Icons from 'lucide-react';

export function Button({
  children,
  variant = 'primary',
  size = 'md',
  loading = false,
  disabled = false,
  className = '',
  style = {},
  ...props
}) {
  const variants = {
    primary: {
      background: 'var(--green)',
      color: '#ffffff',
      border: '1px solid transparent',
    },
    secondary: {
      background: 'var(--surface-subtle)',
      color: 'var(--text)',
      border: '1px solid var(--border)',
    },
    outline: {
      background: 'transparent',
      color: 'var(--green)',
      border: '1px solid var(--green)',
    },
    danger: {
      background: '#dc2626',
      color: '#ffffff',
      border: '1px solid transparent',
    },
    ghost: {
      background: 'transparent',
      color: 'var(--text-muted)',
      border: '1px solid transparent',
    },
  };

  const paddings = {
    sm: '7px 12px',
    md: '11px 18px',
    lg: '14px 24px',
  };

  const baseStyle = {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    padding: paddings[size] || paddings.md,
    borderRadius: 'var(--radius-sm)',
    fontFamily: 'var(--font)',
    fontSize: size === 'sm' ? 13 : 14,
    fontWeight: 600,
    cursor: disabled || loading ? 'not-allowed' : 'pointer',
    opacity: disabled || loading ? 0.6 : 1,
    transition: 'background 0.15s ease, border-color 0.15s ease, opacity 0.15s ease',
    ...variants[variant],
    ...style,
  };

  return (
    <button
      disabled={disabled || loading}
      className={className}
      style={baseStyle}
      {...props}
    >
      {loading && <Icons.Loader2 size={16} className="spin" />}
      {children}
    </button>
  );
}

export function Card({ children, elevated = false, style = {}, className = '', ...props }) {
  return (
    <div
      className={className}
      style={{
        background: 'var(--white)',
        border: '1px solid var(--border)',
        borderRadius: 'var(--radius)',
        padding: 20,
        boxShadow: elevated ? 'var(--shadow-md)' : 'var(--shadow)',
        ...style,
      }}
      {...props}
    >
      {children}
    </div>
  );
}

export function Badge({ children, tone = 'neutral', style = {} }) {
  const tones = {
    neutral: { bg: 'var(--surface-subtle)', fg: 'var(--text-muted)' },
    success: { bg: 'var(--green-light)', fg: 'var(--green-dark)' },
    warning: { bg: 'rgba(217, 119, 6, 0.12)', fg: '#b45309' },
    error: { bg: 'rgba(220, 38, 38, 0.12)', fg: '#b91c1c' },
    info: { bg: 'rgba(2, 132, 199, 0.12)', fg: '#0369a1' },
  };
  const palette = tones[tone] || tones.neutral;
  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 4,
        padding: '3px 9px',
        borderRadius: 999,
        background: palette.bg,
        color: palette.fg,
        fontSize: 11,
        fontWeight: 600,
        letterSpacing: '0.02em',
        ...style,
      }}
    >
      {children}
    </span>
  );
}

export function EmptyState({ icon: Icon = Icons.Inbox, title, description, actionLabel, onAction }) {
  return (
    <div
      style={{
        textAlign: 'center',
        padding: '40px 20px',
        background: 'var(--white)',
        border: '1px solid var(--border)',
        borderRadius: 'var(--radius)',
      }}
    >
      <div
        style={{
          width: 48,
          height: 48,
          borderRadius: 12,
          background: 'var(--green-light)',
          color: 'var(--green-dark)',
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          marginBottom: 14,
        }}
      >
        <Icon size={22} />
      </div>
      <div style={{ fontSize: 16, fontWeight: 700, color: 'var(--text)', marginBottom: 6 }}>{title}</div>
      {description && (
        <div style={{ fontSize: 13.5, color: 'var(--text-muted)', maxWidth: 420, margin: '0 auto 18px', lineHeight: 1.55 }}>
          {description}
        </div>
      )}
      {actionLabel && onAction && (
        <Button onClick={onAction} size="sm">
          {actionLabel}
        </Button>
      )}
    </div>
  );
}

export function ErrorState({ title = 'Unable to load content', description, onRetry }) {
  return (
    <div
      style={{
        padding: 20,
        background: 'rgba(220, 38, 38, 0.06)',
        border: '1px solid rgba(220, 38, 38, 0.25)',
        borderRadius: 'var(--radius)',
        display: 'flex',
        alignItems: 'flex-start',
        gap: 14,
      }}
    >
      <Icons.AlertCircle size={20} color="#dc2626" style={{ flexShrink: 0, marginTop: 2 }} />
      <div style={{ flex: 1 }}>
        <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--text)', marginBottom: 4 }}>{title}</div>
        {description && <div style={{ fontSize: 13, color: 'var(--text-muted)', lineHeight: 1.5 }}>{description}</div>}
        {onRetry && (
          <Button variant="secondary" size="sm" onClick={onRetry} style={{ marginTop: 12 }}>
            Retry
          </Button>
        )}
      </div>
    </div>
  );
}

export function LoadingSkeleton({ rows = 3 }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {Array.from({ length: rows }).map((_, i) => (
        <div
          key={i}
          className="skeleton-block"
          style={{ height: i === 0 ? 72 : 52, width: '100%', borderRadius: 'var(--radius-sm)' }}
        />
      ))}
    </div>
  );
}
