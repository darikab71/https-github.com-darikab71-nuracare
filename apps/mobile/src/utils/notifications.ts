/**
 * Attempts to register for Expo push notifications when the optional native module is linked.
 * Returns null cleanly when running in builds without expo-notifications rather than returning a fake token.
 */
export async function registerForPushNotificationsAsync(): Promise<string | null> {
  try {
    // @ts-ignore optional native push dependency
    const Notifications = await import('expo-notifications').catch(() => null);
    if (!Notifications || !Notifications.getPermissionsAsync) {
      return null;
    }
    const { status } = await Notifications.getPermissionsAsync();
    if (status !== 'granted') {
      const req = await Notifications.requestPermissionsAsync();
      if (req.status !== 'granted') return null;
    }
    const tokenRes = await Notifications.getExpoPushTokenAsync?.();
    return tokenRes?.data || null;
  } catch {
    return null;
  }
}

export async function schedulePushNotification(title: string, body: string, secondsDelay = 2): Promise<boolean> {
  try {
    // @ts-ignore optional native push dependency
    const Notifications = await import('expo-notifications').catch(() => null);
    if (!Notifications || !Notifications.scheduleNotificationAsync) {
      return false;
    }
    await Notifications.scheduleNotificationAsync({
      content: { title, body, sound: true },
      trigger: secondsDelay > 0 ? { seconds: secondsDelay } : null,
    });
    return true;
  } catch {
    return false;
  }
}
