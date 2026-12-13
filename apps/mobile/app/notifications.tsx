import React, { useCallback, useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
  Switch,
  SafeAreaView,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Bell, CheckCheck, ChevronLeft, Settings, Sparkles } from 'lucide-react-native';
import { useAuth } from '../src/context/AuthContext';
import { supabase, isSupabaseConfigured } from '../src/services/supabase/client';
import {
  registerDevicePushToken,
  requestNotificationPermission,
} from '../src/services/notifications/notificationScheduler';

interface AppNotification {
  id: string;
  category: string;
  title: string;
  body: string;
  action_url: string | null;
  read_at: string | null;
  created_at: string;
}

const CATEGORIES = ['all', 'challenge', 'community', 'message', 'medication', 'wallet'];

export default function NotificationCenterScreen() {
  const router = useRouter();
  const { user, isGuest } = useAuth();
  const [items, setItems] = useState<AppNotification[]>([]);
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showPrefs, setShowPrefs] = useState(false);
  const [pushEnabled, setPushEnabled] = useState(true);
  const [quietStart, setQuietStart] = useState('22:00');
  const [quietEnd, setQuietEnd] = useState('07:00');

  const fetchNotifications = useCallback(async () => {
    if (!user || isGuest || !isSupabaseConfigured) {
      setItems([]);
      setLoading(false);
      return;
    }
    setError(null);
    try {
      const [{ data, error: fetchErr }, { data: prefs }] = await Promise.all([
        supabase
          .from('notifications')
          .select('*')
          .eq('user_id', user.id)
          .order('created_at', { ascending: false })
          .limit(50),
        supabase
          .from('notification_preferences')
          .select('*')
          .eq('user_id', user.id)
          .maybeSingle(),
      ]);

      if (fetchErr) throw fetchErr;
      setItems((data || []) as AppNotification[]);
      if (prefs) {
        setPushEnabled(Boolean(prefs.push_enabled));
        setQuietStart(prefs.quiet_hours_start || '22:00');
        setQuietEnd(prefs.quiet_hours_end || '07:00');
      }
    } catch (err: any) {
      setError(err?.message || 'Unable to load notifications.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [user, isGuest]);

  useEffect(() => {
    fetchNotifications();
  }, [fetchNotifications]);

  const handleMarkAllRead = async () => {
    if (!user || isGuest || !isSupabaseConfigured) return;
    try {
      await supabase.rpc('mark_all_notifications_read');
      const now = new Date().toISOString();
      setItems((prev) => prev.map((n) => (n.read_at ? n : { ...n, read_at: now })));
    } catch (err: any) {
      setError(err?.message || 'Failed to mark notifications read.');
    }
  };

  const handleTapNotification = async (item: AppNotification) => {
    if (!item.read_at && user && !isGuest && isSupabaseConfigured) {
      const now = new Date().toISOString();
      setItems((prev) => prev.map((n) => (n.id === item.id ? { ...n, read_at: now } : n)));
      await supabase.from('notifications').update({ read_at: now }).eq('id', item.id);
    }
    if (item.action_url) {
      router.push(item.action_url as any);
    }
  };

  const handleTogglePush = async (next: boolean) => {
    setPushEnabled(next);
    if (next && user && !isGuest) {
      const granted = await requestNotificationPermission();
      if (granted) {
        await registerDevicePushToken(user.id);
      }
    }
    if (user && !isGuest && isSupabaseConfigured) {
      await supabase.from('notification_preferences').upsert({
        user_id: user.id,
        push_enabled: next,
        quiet_hours_start: quietStart,
        quiet_hours_end: quietEnd,
        updated_at: new Date().toISOString(),
      });
    }
  };

  const filtered =
    selectedCategory === 'all'
      ? items
      : items.filter((n) => n.category === selectedCategory);
  const unreadCount = items.filter((n) => !n.read_at).length;

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.iconBtn}>
          <ChevronLeft size={22} color="#0f172a" />
        </TouchableOpacity>
        <View style={styles.headerCenter}>
          <Text style={styles.title}>Notifications</Text>
          {unreadCount > 0 ? <Text style={styles.unreadPill}>{unreadCount} unread</Text> : null}
        </View>
        <View style={styles.headerActions}>
          <TouchableOpacity onPress={handleMarkAllRead} style={styles.iconBtn} accessibilityLabel="Mark all read">
            <CheckCheck size={20} color="#16a34a" />
          </TouchableOpacity>
          <TouchableOpacity onPress={() => setShowPrefs((p) => !p)} style={styles.iconBtn} accessibilityLabel="Notification preferences">
            <Settings size={20} color="#334155" />
          </TouchableOpacity>
        </View>
      </View>

      {showPrefs ? (
        <View style={styles.prefsCard}>
          <View style={styles.prefRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.prefTitle}>Push Notifications</Text>
              <Text style={styles.prefSub}>Medication, challenge updates, and community replies</Text>
            </View>
            <Switch value={pushEnabled} onValueChange={handleTogglePush} trackColor={{ true: '#16a34a' }} />
          </View>
          <Text style={styles.quietText}>Quiet Hours: {quietStart} – {quietEnd}</Text>
        </View>
      ) : null}

      <View style={styles.catBar}>
        {CATEGORIES.map((cat) => (
          <TouchableOpacity
            key={cat}
            style={[styles.catChip, selectedCategory === cat && styles.catChipActive]}
            onPress={() => setSelectedCategory(cat)}
          >
            <Text style={[styles.catText, selectedCategory === cat && styles.catTextActive]}>
              {cat.charAt(0).toUpperCase() + cat.slice(1)}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      {error ? (
        <View style={styles.errorBox}>
          <Text style={styles.errorText}>{error}</Text>
        </View>
      ) : null}

      {loading ? (
        <View style={styles.centerBox}>
          <ActivityIndicator color="#16a34a" />
        </View>
      ) : isGuest || !user ? (
        <View style={styles.centerBox}>
          <Sparkles size={28} color="#64748b" />
          <Text style={styles.emptyTitle}>Sign in for Personalized Notifications</Text>
          <Text style={styles.emptySub}>
            Challenge approvals, community replies, and synced reminders appear here once signed in.
          </Text>
        </View>
      ) : (
        <FlatList
          data={filtered}
          keyExtractor={(item) => item.id}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true);
                fetchNotifications();
              }}
            />
          }
          contentContainerStyle={styles.listContent}
          ListEmptyComponent={
            <View style={styles.centerBox}>
              <Bell size={28} color="#94a3b8" />
              <Text style={styles.emptyTitle}>You’re all caught up</Text>
              <Text style={styles.emptySub}>No notifications in this category yet.</Text>
            </View>
          }
          renderItem={({ item }) => (
            <TouchableOpacity
              style={[styles.notifCard, !item.read_at && styles.notifUnread]}
              onPress={() => handleTapNotification(item)}
            >
              <View style={styles.notifTop}>
                <Text style={styles.notifCat}>{item.category.toUpperCase()}</Text>
                <Text style={styles.notifTime}>
                  {new Date(item.created_at).toLocaleDateString()}
                </Text>
              </View>
              <Text style={styles.notifTitle}>{item.title}</Text>
              <Text style={styles.notifBody}>{item.body}</Text>
            </TouchableOpacity>
          )}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#f8fafc' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 12,
    backgroundColor: '#ffffff',
    borderBottomWidth: 1,
    borderBottomColor: '#e2e8f0',
  },
  iconBtn: { padding: 6 },
  headerCenter: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { fontSize: 17, fontWeight: '700', color: '#0f172a' },
  unreadPill: {
    fontSize: 11,
    fontWeight: '700',
    color: '#15803d',
    backgroundColor: '#dcfce7',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 10,
  },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  prefsCard: {
    backgroundColor: '#ffffff',
    margin: 12,
    padding: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    gap: 8,
  },
  prefRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  prefTitle: { fontSize: 14, fontWeight: '700', color: '#0f172a' },
  prefSub: { fontSize: 12, color: '#64748b' },
  quietText: { fontSize: 12, color: '#475569', fontWeight: '600' },
  catBar: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, paddingHorizontal: 12, paddingVertical: 10 },
  catChip: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 14, backgroundColor: '#e2e8f0' },
  catChipActive: { backgroundColor: '#16a34a' },
  catText: { fontSize: 12, fontWeight: '600', color: '#334155' },
  catTextActive: { color: '#ffffff' },
  errorBox: { margin: 12, padding: 12, borderRadius: 10, backgroundColor: '#fef2f2' },
  errorText: { color: '#dc2626', fontSize: 13 },
  listContent: { padding: 12, gap: 10, flexGrow: 1 },
  centerBox: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32, gap: 8 },
  emptyTitle: { fontSize: 16, fontWeight: '700', color: '#0f172a', textAlign: 'center' },
  emptySub: { fontSize: 13, color: '#64748b', textAlign: 'center', lineHeight: 19 },
  notifCard: {
    backgroundColor: '#ffffff',
    padding: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    gap: 4,
  },
  notifUnread: { borderLeftWidth: 4, borderLeftColor: '#16a34a' },
  notifTop: { flexDirection: 'row', justifyContent: 'space-between' },
  notifCat: { fontSize: 11, fontWeight: '700', color: '#16a34a' },
  notifTime: { fontSize: 11, color: '#94a3b8' },
  notifTitle: { fontSize: 14, fontWeight: '700', color: '#0f172a' },
  notifBody: { fontSize: 13, color: '#475569', lineHeight: 18 },
});
