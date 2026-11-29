import React, { useState } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, ActivityIndicator } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../src/context/ThemeContext';
import { Check, Star, X, ShieldCheck, AlertCircle } from 'lucide-react-native';
import { paymentGateway } from '../src/services/payment/paymentGateway';

export default function SubscriptionModal() {
  const insets = useSafeAreaInsets();
  const { theme, isDark } = useTheme();
  const [loading, setLoading] = useState(false);
  const [statusMessage, setStatusMessage] = useState<{ type: 'error' | 'info' | 'success'; text: string } | null>(null);

  const handleSubscribe = async () => {
    setLoading(true);
    setStatusMessage({ type: 'info', text: 'Initializing Chapa secure checkout...' });
    try {
      const init = await paymentGateway.initiateSubscriptionCheckout('premium');
      if (!init.success || !init.checkoutUrl) {
        setStatusMessage({ type: 'error', text: init.error || 'Unable to start Chapa checkout. Please sign in first.' });
        setLoading(false);
        return;
      }

      await paymentGateway.openHostedCheckout(init.checkoutUrl);
      setStatusMessage({ type: 'info', text: 'Verifying payment with NuraCare server...' });

      const poll = await paymentGateway.pollPaymentStatus(init.merchantReference || '');
      if (poll.success) {
        setStatusMessage({ type: 'success', text: 'Subscription activated! Your Premium plan is now active.' });
      } else {
        setStatusMessage({ type: 'error', text: poll.error || 'Payment verification is pending or cancelled.' });
      }
    } catch (err: any) {
      setStatusMessage({ type: 'error', text: err.message || 'Subscription checkout failed' });
    } finally {
      setLoading(false);
    }
  };

  return (
    <ScrollView
      style={[styles.container, { backgroundColor: theme.background }]}
      contentContainerStyle={[
        styles.contentContainer,
        {
          paddingTop: Math.max(insets.top, 16) + 8,
          paddingBottom: Math.max(insets.bottom, 16) + 30,
        },
      ]}
      showsVerticalScrollIndicator={false}
    >
      <View style={styles.header}>
        <TouchableOpacity
          onPress={() => router.back()}
          style={[styles.closeBtn, { backgroundColor: theme.surfaceElevated }]}
          activeOpacity={0.7}
        >
          <X size={22} color={theme.textPrimary} />
        </TouchableOpacity>
      </View>

      <View style={styles.hero}>
        <Star size={44} color="#15803d" fill="#15803d" />
        <Text style={[styles.heroTitle, { color: theme.textPrimary }]}>NuraCare Premium</Text>
        <Text style={[styles.heroSubtitle, { color: theme.textSecondary }]}>
          Extended health history, priority triage support, and personalized wellness analytics
        </Text>
      </View>

      <View style={styles.features}>
        {[
          'Unlimited Nura health guidance',
          'Full encrypted health timeline & records',
          'Structured fasting & nutrition coaching',
          'Wearable sync & recovery analytics',
          'Priority support'
        ].map((feat, idx) => (
          <View key={idx} style={styles.featRow}>
            <Check size={20} color="#16a34a" />
            <Text style={[styles.featText, { color: theme.textPrimary }]}>{feat}</Text>
          </View>
        ))}
      </View>

      <View
        style={[
          styles.planCard,
          {
            backgroundColor: isDark ? theme.surface : '#f0fdf4',
            borderColor: theme.accent,
          },
        ]}
      >
        <Text style={[styles.planName, { color: theme.accent }]}>NuraCare Premium</Text>
        <Text style={[styles.planPrice, { color: theme.textPrimary }]}>
          300 ETB<Text style={[styles.planPeriod, { color: theme.textSecondary }]}> / month</Text>
        </Text>
        <Text style={[styles.planDesc, { color: theme.textSecondary }]}>
          Verified server-side via Chapa hosted checkout.
        </Text>
      </View>

      {statusMessage && (
        <View style={{
          flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: 12, marginBottom: 16,
          backgroundColor: statusMessage.type === 'error' ? '#fef2f2' : statusMessage.type === 'success' ? '#f0fdf4' : theme.surfaceElevated,
          borderWidth: 1,
          borderColor: statusMessage.type === 'error' ? '#fca5a5' : statusMessage.type === 'success' ? '#86efac' : theme.borderSubtle,
        }}>
          <AlertCircle size={18} color={statusMessage.type === 'error' ? '#dc2626' : '#16a34a'} />
          <Text style={{ flex: 1, fontSize: 13, color: theme.textPrimary }}>{statusMessage.text}</Text>
        </View>
      )}

      <TouchableOpacity
        style={[styles.payBtn, { backgroundColor: '#14532d', opacity: loading ? 0.7 : 1 }]}
        onPress={handleSubscribe}
        disabled={loading}
        activeOpacity={0.85}
      >
        {loading ? <ActivityIndicator color="#ffffff" size="small" /> : <ShieldCheck size={20} color="#ffffff" />}
        <Text style={styles.payBtnText}>{loading ? 'Connecting to Chapa...' : 'Continue with Chapa (300 ETB)'}</Text>
      </TouchableOpacity>

      <Text style={[styles.disclaimer, { color: theme.textTertiary }]}>
        By subscribing, you agree to our Terms of Service. You can cancel anytime.
      </Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  contentContainer: { paddingHorizontal: 20 },
  header: { alignItems: 'flex-end', paddingBottom: 10 },
  closeBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  hero: { alignItems: 'center', marginVertical: 24 },
  heroTitle: { fontSize: 26, fontWeight: 'bold', marginTop: 14, marginBottom: 8 },
  heroSubtitle: { fontSize: 15, textAlign: 'center', paddingHorizontal: 20 },
  features: { marginBottom: 28 },
  featRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 14 },
  featText: { fontSize: 15, fontWeight: '500' },
  planCard: {
    borderWidth: 2,
    borderRadius: 18,
    padding: 22,
    alignItems: 'center',
    marginBottom: 28,
  },
  planName: { fontSize: 18, fontWeight: '800', marginBottom: 6 },
  planPrice: { fontSize: 32, fontWeight: '900', marginBottom: 8 },
  planPeriod: { fontSize: 16, fontWeight: '500' },
  planDesc: { fontSize: 13, textAlign: 'center' },
  paymentTitle: { fontSize: 16, fontWeight: '700', marginBottom: 14 },
  payBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    height: 52,
    borderRadius: 14,
    marginBottom: 12,
  },
  payBtnText: { color: '#ffffff', fontSize: 16, fontWeight: '700' },
  disclaimer: { fontSize: 12, textAlign: 'center', marginTop: 14 },
});
