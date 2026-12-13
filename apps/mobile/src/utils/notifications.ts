import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import {
  registerDevicePushToken,
  requestNotificationPermission,
} from '../services/notifications/notificationScheduler';

export async function registerForPushNotificationsAsync(userId?: string): Promise<string | null> {
  if (userId) {
    return registerDevicePushToken(userId);
  }
  const granted = await requestNotificationPermission();
  return granted ? 'permission-granted' : null;
}

export async function schedulePushNotification(
  title: string,
  body: string,
  secondsDelay = 2,
  data?: Record<string, unknown>
): Promise<string | null> {
  const granted = await requestNotificationPermission();
  if (!granted) return null;

  return Notifications.scheduleNotificationAsync({
    content: {
      title,
      body,
      sound: 'default',
      data: data || {},
    },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
      seconds: Math.max(1, secondsDelay),
      channelId: Platform.OS === 'android' ? 'reminders' : undefined,
    },
  });
}
