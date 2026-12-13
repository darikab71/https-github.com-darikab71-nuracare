import { Tabs, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { TouchableOpacity, View, Text } from 'react-native';
import { Home, CalendarCheck, Pill, Heart, Users, Bell } from 'lucide-react-native';
import { useAuth } from '../../src/context/AuthContext';
import { supabase, isSupabaseConfigured } from '../../src/services/supabase/client';

function HeaderNotificationBell() {
  const router = useRouter();
  const { user, isGuest } = useAuth();
  const [unreadCount, setUnreadCount] = useState(0);

  useEffect(() => {
    if (!user?.id || isGuest || !isSupabaseConfigured) {
      setUnreadCount(0);
      return;
    }

    let mounted = true;
    supabase
      .from('notifications')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', user.id)
      .is('read_at', null)
      .then(({ count }) => {
        if (mounted && typeof count === 'number') setUnreadCount(count);
      });

    const channel = supabase
      .channel(`notif-badge-${user.id}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'notifications', filter: `user_id=eq.${user.id}` },
        () => {
          supabase
            .from('notifications')
            .select('id', { count: 'exact', head: true })
            .eq('user_id', user.id)
            .is('read_at', null)
            .then(({ count }) => {
              if (mounted && typeof count === 'number') setUnreadCount(count);
            });
        }
      )
      .subscribe();

    return () => {
      mounted = false;
      supabase.removeChannel(channel);
    };
  }, [user?.id, isGuest]);

  return (
    <TouchableOpacity
      onPress={() => router.push('/notifications')}
      style={{ marginRight: 14, padding: 4 }}
      accessibilityLabel="Open notifications"
    >
      <Bell size={21} color="#0f172a" />
      {unreadCount > 0 ? (
        <View
          style={{
            position: 'absolute',
            top: 0,
            right: 0,
            minWidth: 16,
            height: 16,
            borderRadius: 8,
            backgroundColor: '#dc2626',
            alignItems: 'center',
            justifyContent: 'center',
            paddingHorizontal: 3,
          }}
        >
          <Text style={{ color: '#ffffff', fontSize: 10, fontWeight: '700' }}>
            {unreadCount > 99 ? '99+' : unreadCount}
          </Text>
        </View>
      ) : null}
    </TouchableOpacity>
  );
}

export default function TabLayout() {
  return (
    <Tabs
      screenOptions={{
        tabBarActiveTintColor: '#16a34a',
        tabBarInactiveTintColor: '#64748b',
        tabBarStyle: {
          backgroundColor: '#ffffff',
          borderTopColor: '#e2e8f0',
          height: 62,
          paddingBottom: 8,
          paddingTop: 6,
        },
        tabBarLabelStyle: {
          fontSize: 11,
          fontWeight: '600',
        },
        headerShown: true,
        headerStyle: {
          backgroundColor: '#ffffff',
        },
        headerTitleStyle: {
          color: '#0f172a',
          fontWeight: '700',
        },
        headerRight: () => <HeaderNotificationBell />,
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Home',
          tabBarLabel: 'Home',
          tabBarIcon: ({ color, size }) => <Home size={size || 22} color={color} />,
        }}
      />
      <Tabs.Screen
        name="checkups"
        options={{
          title: 'Daily Checkup',
          tabBarLabel: 'Checkups',
          tabBarIcon: ({ color, size }) => <CalendarCheck size={size || 22} color={color} />,
        }}
      />
      <Tabs.Screen
        name="medication"
        options={{
          title: 'Medication',
          tabBarLabel: 'Medication',
          tabBarIcon: ({ color, size }) => <Pill size={size || 22} color={color} />,
        }}
      />
      <Tabs.Screen
        name="lifestyle"
        options={{
          title: 'Lifestyle',
          tabBarLabel: 'Lifestyle',
          tabBarIcon: ({ color, size }) => <Heart size={size || 22} color={color} />,
        }}
      />
      <Tabs.Screen
        name="community"
        options={{
          title: 'Community',
          tabBarLabel: 'Community',
          tabBarIcon: ({ color, size }) => <Users size={size || 22} color={color} />,
        }}
      />
      {/* Hide wellness from tabs if accessed via legacy route */}
      <Tabs.Screen
        name="wellness"
        options={{
          href: null,
        }}
      />
    </Tabs>
  );
}
