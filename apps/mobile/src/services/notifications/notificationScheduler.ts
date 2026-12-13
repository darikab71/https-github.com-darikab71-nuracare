import * as Notifications from 'expo-notifications';
import * as Device from 'expo-device';
import Constants from 'expo-constants';
import { Platform } from 'react-native';
import { storage } from '../../storage/mmkv';
import { supabase, isSupabaseConfigured } from '../supabase/client';

const SCHEDULE_MAP_KEY = 'nuracare_scheduled_notifications_v1';

export type ReminderKind = 'medication' | 'hydration' | 'checkin' | 'routine' | 'challenge';

export interface QuietHoursConfig {
  startHHMM: string; // e.g. '22:00'
  endHHMM: string;   // e.g. '07:00'
}

let handlerInitialized = false;

export function initializeNotificationHandler(): void {
  if (handlerInitialized) return;
  handlerInitialized = true;

  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: true,
    }),
  });
}

export async function ensureAndroidNotificationChannels(): Promise<void> {
  if (Platform.OS !== 'android') return;
  await Notifications.setNotificationChannelAsync('default', {
    name: 'NuraCare Wellness',
    importance: Notifications.AndroidImportance.DEFAULT,
  });
  await Notifications.setNotificationChannelAsync('reminders', {
    name: 'Medication & Daily Reminders',
    importance: Notifications.AndroidImportance.HIGH,
    sound: 'default',
  });
}

export function isWithinQuietHours(hour: number, minute: number, quiet: QuietHoursConfig): boolean {
  const [sh, sm] = quiet.startHHMM.split(':').map(Number);
  const [eh, em] = quiet.endHHMM.split(':').map(Number);
  if ([sh, sm, eh, em].some((n) => !Number.isFinite(n))) return false;

  const target = hour * 60 + minute;
  const start = sh * 60 + sm;
  const end = eh * 60 + em;

  if (start <= end) {
    return target >= start && target < end;
  }
  // Overnight quiet hours (e.g. 22:00 -> 07:00)
  return target >= start || target < end;
}

export async function requestNotificationPermission(): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  await ensureAndroidNotificationChannels();
  const { status: existing } = await Notifications.getPermissionsAsync();
  if (existing === 'granted') return true;
  const { status } = await Notifications.requestPermissionsAsync();
  return status === 'granted';
}

export async function registerDevicePushToken(userId: string): Promise<string | null> {
  if (!userId || userId.startsWith('guest_') || !isSupabaseConfigured) {
    return null;
  }
  if (!Device.isDevice || Platform.OS === 'web') {
    return null;
  }

  const granted = await requestNotificationPermission();
  if (!granted) return null;

  const projectId =
    Constants?.expoConfig?.extra?.eas?.projectId ?? Constants?.easConfig?.projectId;
  if (!projectId) {
    console.warn('Missing EAS projectId for Expo push token registration.');
    return null;
  }

  const tokenResult = await Notifications.getExpoPushTokenAsync({ projectId });
  const expoPushToken = tokenResult.data;

  const { error } = await supabase.from('push_tokens').upsert(
    {
      user_id: userId,
      expo_push_token: expoPushToken,
      platform: Platform.OS === 'ios' ? 'ios' : 'android',
      device_name: Device.modelName || Device.deviceName || 'Mobile Device',
      is_active: true,
      last_seen_at: new Date().toISOString(),
    },
    { onConflict: 'user_id,expo_push_token' }
  );

  if (error) {
    console.warn('Failed to persist push token:', error.message);
  }
  return expoPushToken;
}

export function subscribeToPushTokenRefresh(userId: string): () => void {
  const sub = Notifications.addPushTokenListener(async () => {
    await registerDevicePushToken(userId);
  });
  return () => sub.remove();
}

function loadScheduleMap(): Record<string, string> {
  try {
    const raw = storage.getString(SCHEDULE_MAP_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function saveScheduleMap(map: Record<string, string>): void {
  storage.set(SCHEDULE_MAP_KEY, JSON.stringify(map));
}

export async function cancelScheduledReminder(reminderKey: string): Promise<void> {
  const map = loadScheduleMap();
  const existingId = map[reminderKey];
  if (existingId) {
    await Notifications.cancelScheduledNotificationAsync(existingId).catch(() => {});
    delete map[reminderKey];
    saveScheduleMap(map);
  }
}

export async function scheduleDailyReminder(params: {
  reminderKey: string;
  kind: ReminderKind;
  title: string;
  body: string;
  hour: number;
  minute: number;
  quietHours?: QuietHoursConfig;
  route?: string;
}): Promise<string | null> {
  const { reminderKey, kind, title, body, hour, minute, quietHours, route } = params;
  if (quietHours && isWithinQuietHours(hour, minute, quietHours)) {
    return null;
  }

  const granted = await requestNotificationPermission();
  if (!granted) return null;

  // Prevent duplicates by cancelling any prior schedule under the same key
  await cancelScheduledReminder(reminderKey);

  const identifier = await Notifications.scheduleNotificationAsync({
    content: {
      title,
      body,
      sound: 'default',
      data: { kind, reminderKey, route: route || '/(tabs)' },
    },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.DAILY,
      hour,
      minute,
      channelId: Platform.OS === 'android' ? 'reminders' : undefined,
    },
  });

  const map = loadScheduleMap();
  map[reminderKey] = identifier;
  saveScheduleMap(map);
  return identifier;
}

export const notificationScheduler = {
  async notifyChallengeEvent(params: { title: string; body: string; challengeId?: string }) {
    const granted = await requestNotificationPermission();
    if (!granted) return null;
    return Notifications.scheduleNotificationAsync({
      content: {
        title: params.title,
        body: params.body,
        sound: 'default',
        data: { route: '/(tabs)/community', challengeId: params.challengeId },
      },
      trigger: null,
    });
  },
  async scheduleMedication(item: {
    id: string;
    name: string;
    dosage: string;
    times: string[];
    instructions?: string;
    enabled: boolean;
  }) {
    if (!item.enabled) {
      for (const t of item.times) {
        await cancelScheduledReminder(`med_${item.id}_${t}`);
      }
      return true;
    }
    for (const t of item.times) {
      const [h, m] = t.split(':').map(Number);
      if (Number.isFinite(h) && Number.isFinite(m)) {
        await scheduleDailyReminder({
          reminderKey: `med_${item.id}_${t}`,
          kind: 'medication',
          title: `Medication Reminder: ${item.name}`,
          body: `Time to take ${item.dosage}${item.instructions ? ` • ${item.instructions}` : ''}`,
          hour: h,
          minute: m,
          route: '/(tabs)/medication',
        });
      }
    }
    return true;
  },
};
