import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { Inbox, AlertCircle } from 'lucide-react-native';
import { useTheme } from '../../context/ThemeContext';

interface EmptyStateProps {
  title: string;
  description?: string;
  actionLabel?: string;
  onAction?: () => void;
  icon?: React.ComponentType<{ size?: number; color?: string }>;
}

export function EmptyState({
  title,
  description,
  actionLabel,
  onAction,
  icon: IconComponent = Inbox,
}: EmptyStateProps) {
  const { theme } = useTheme();
  return (
    <View style={[styles.container, { backgroundColor: theme.surface, borderColor: theme.border }]}>
      <View style={[styles.iconWrap, { backgroundColor: theme.navActiveBackground }]}>
        <IconComponent size={22} color={theme.accent} />
      </View>
      <Text style={[styles.title, { color: theme.textPrimary }]}>{title}</Text>
      {description ? (
        <Text style={[styles.desc, { color: theme.textSecondary }]}>{description}</Text>
      ) : null}
      {actionLabel && onAction ? (
        <TouchableOpacity style={[styles.actionBtn, { backgroundColor: theme.accentDeep }]} onPress={onAction}>
          <Text style={styles.actionText}>{actionLabel}</Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

interface ErrorStateProps {
  title?: string;
  description: string;
  onRetry?: () => void;
}

export function ErrorState({
  title = 'Unable to load data',
  description,
  onRetry,
}: ErrorStateProps) {
  const { theme } = useTheme();
  return (
    <View style={[styles.errorContainer, { backgroundColor: theme.errorBackground, borderColor: theme.error }]}>
      <AlertCircle size={20} color={theme.error} />
      <View style={{ flex: 1 }}>
        <Text style={[styles.errorTitle, { color: theme.textPrimary }]}>{title}</Text>
        <Text style={[styles.errorDesc, { color: theme.textSecondary }]}>{description}</Text>
        {onRetry ? (
          <TouchableOpacity
            style={[styles.retryBtn, { backgroundColor: theme.surface, borderColor: theme.border }]}
            onPress={onRetry}
          >
            <Text style={[styles.retryText, { color: theme.textPrimary }]}>Retry</Text>
          </TouchableOpacity>
        ) : null}
      </View>
    </View>
  );
}

export function SkeletonBlock({ height = 56 }: { height?: number }) {
  const { theme } = useTheme();
  return <View style={[styles.skeleton, { height, backgroundColor: theme.surfaceElevated, borderColor: theme.borderSubtle }]} />;
}

const styles = StyleSheet.create({
  container: {
    borderWidth: 1,
    borderRadius: 14,
    padding: 24,
    alignItems: 'center',
  },
  iconWrap: {
    width: 44,
    height: 44,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  title: { fontSize: 16, fontWeight: '700', marginBottom: 6, textAlign: 'center' },
  desc: { fontSize: 13, lineHeight: 19, textAlign: 'center', marginBottom: 14 },
  actionBtn: { paddingHorizontal: 16, paddingVertical: 10, borderRadius: 10 },
  actionText: { color: '#ffffff', fontSize: 13, fontWeight: '600' },
  errorContainer: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    borderWidth: 1,
    borderRadius: 14,
    padding: 16,
  },
  errorTitle: { fontSize: 14, fontWeight: '700', marginBottom: 4 },
  errorDesc: { fontSize: 13, lineHeight: 18 },
  retryBtn: {
    alignSelf: 'flex-start',
    marginTop: 10,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 8,
    borderWidth: 1,
  },
  retryText: { fontSize: 12, fontWeight: '600' },
  skeleton: { borderRadius: 12, borderWidth: 1, marginBottom: 10 },
});
