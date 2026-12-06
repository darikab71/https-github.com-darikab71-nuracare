import React, { useState, useMemo } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, SafeAreaView } from 'react-native';
import { useTheme } from '../../context/ThemeContext';
import { ArrowLeft } from 'lucide-react-native';
import { getDigitalUsage, getAppLimits, getDigitalSettings } from '../../storage/digitalWellbeingStorage';
import { computeDigitalBalanceScore } from '../../lib/digitalWellnessEngine';
import { ScreenTimeCard } from './ScreenTimeCard';
import { DigitalBalanceCard } from './DigitalBalanceCard';
import { NuraCoachCard } from './NuraCoachCard';
import { QuickActionsBar } from './QuickActionsBar';
import { CategoryBreakdownCard } from './CategoryBreakdownCard';
import { FocusModePanel } from './FocusModePanel';
import { SleepModePanel } from './SleepModePanel';
import { LimitsManager } from './LimitsManager';
import { InsightsPanel } from './InsightsPanel';
import { ScreenTimeAnalyticsPanel } from './ScreenTimeAnalyticsPanel';
import { AppUsageTrackingPanel } from './AppUsageTrackingPanel';
import { RuleBuilderPanel } from './RuleBuilderPanel';
import { ConnectedDevicesPanel } from './ConnectedDevicesPanel';

interface DigitalWellbeingScreenProps {
  onBack: () => void;
}

const TABS = ['Overview', 'Screen Time', 'Apps', 'Limits', 'Focus', 'Sleep', 'Rules', 'Insights', 'Devices', 'Nura Coach'];

export const DigitalWellbeingScreen: React.FC<DigitalWellbeingScreenProps> = ({ onBack }) => {
  const { theme } = useTheme();
  const [activeTab, setActiveTab] = useState('Overview');

  const usage = useMemo(() => getDigitalUsage(), []);
  const appLimits = useMemo(() => getAppLimits(), []);
  const settings = useMemo(() => getDigitalSettings(), []);
  const balanceResult = useMemo(() => computeDigitalBalanceScore(usage, appLimits), [usage, appLimits]);

  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good Morning' : hour < 17 ? 'Good Afternoon' : 'Good Evening';
  const balanceScore = balanceResult.score;
  const breakdown = {
    focus: Math.min(30, Math.round((usage.categories.work + usage.categories.education) / 3)),
    healthy: Math.max(0, 20 - Math.round(usage.lateNightMinutes / 5)),
    breaks: Math.max(5, 20 - Math.round(usage.appOpensCount / 8)),
    sleep: settings.sleepModeEnabled ? 15 : 5,
    distraction: -Math.min(25, Math.round(usage.socialMediaMinutes / 10)),
  };
  const categoryData = [
    { category: 'Social', minutes: usage.categories.social, color: '#FF6B6B' },
    { category: 'Video', minutes: usage.categories.entertainment, color: '#9B51E0' },
    { category: 'Work', minutes: usage.categories.work, color: '#2D9CDB' },
    { category: 'Education', minutes: usage.categories.education, color: '#27AE60' },
  ];

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.background }]}>
      {/* Header */}
      <View style={[styles.header, { borderBottomColor: theme.border }]}>
        <TouchableOpacity onPress={onBack} style={styles.backButton}>
          <ArrowLeft size={24} color={theme.textPrimary} />
        </TouchableOpacity>
        <Text style={[styles.headerTitle, { color: theme.textPrimary }]}>Digital Wellbeing</Text>
        <View style={{ width: 24 }} />
      </View>

      {/* Tabs */}
      <View style={[styles.tabsContainer, { backgroundColor: theme.navBackground }]}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabsScroll}>
          {TABS.map((tab) => {
            const isActive = activeTab === tab;
            return (
              <TouchableOpacity
                key={tab}
                style={[
                  styles.tab,
                  isActive && { backgroundColor: theme.navActive }
                ]}
                onPress={() => setActiveTab(tab)}
              >
                <Text style={[
                  styles.tabText,
                  { color: isActive ? theme.surface : theme.navInactive },
                  isActive && styles.tabTextActive
                ]}>
                  {tab}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      {/* Content */}
      {activeTab === 'Overview' && (
        <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
          <Text style={[styles.greeting, { color: theme.textPrimary }]}>{greeting}</Text>
          
          <DigitalBalanceCard score={balanceScore} breakdown={breakdown} />
          
          <ScreenTimeCard 
            totalMinutes={usage.totalScreenMinutes}
            trendMinutes={usage.totalScreenMinutes - usage.yesterdayScreenMinutes}
            dailyTargetMinutes={240}
          />

          <View style={styles.row}>
            <View style={[styles.halfCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
              <Text style={[styles.halfCardTitle, { color: theme.textSecondary }]}>Work & Study</Text>
              <Text style={[styles.halfCardValue, { color: theme.textPrimary }]}>
                {Math.floor((usage.categories.work + usage.categories.education) / 60)}h {(usage.categories.work + usage.categories.education) % 60}m
              </Text>
            </View>
            <View style={[styles.halfCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
              <Text style={[styles.halfCardTitle, { color: theme.textSecondary }]}>Top App</Text>
              <Text style={[styles.halfCardValue, { color: theme.textPrimary }]} numberOfLines={1}>
                {usage.topApps?.[0]?.name || 'None recorded'}
              </Text>
            </View>
          </View>

          <NuraCoachCard 
            message={balanceResult.opportunities[0] || 'Your digital rhythm looks balanced today.'}
            primaryActionLabel="Start Focus Mode"
            secondaryActionLabel="Not Now"
            onPrimaryAction={() => setActiveTab('Focus')}
            onSecondaryAction={() => {}}
          />

          <QuickActionsBar onSelectAction={(id) => {
            if (id === 'focus') setActiveTab('Focus');
            else if (id === 'limit' || id === 'block') setActiveTab('Limits');
            else if (id === 'sleep') setActiveTab('Sleep');
            else if (id === 'insights') setActiveTab('Insights');
          }} />

          <CategoryBreakdownCard 
            data={categoryData} 
            totalMinutes={usage.totalScreenMinutes}
          />

          <View style={[styles.statusCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            <Text style={[styles.statusTitle, { color: theme.textPrimary }]}>Current Status</Text>
            <View style={styles.statusRow}>
              <Text style={[styles.statusLabel, { color: theme.textSecondary }]}>Strict Mode</Text>
              <Text style={[styles.statusValue, { color: settings.strictModeEnabled ? theme.accent : theme.textDisabled }]}>
                {settings.strictModeEnabled ? 'ON' : 'OFF'}
              </Text>
            </View>
            <View style={styles.statusRow}>
              <Text style={[styles.statusLabel, { color: theme.textSecondary }]}>Sleep Mode</Text>
              <Text style={[styles.statusValue, { color: settings.sleepModeEnabled ? theme.accent : theme.textDisabled }]}>
                {settings.sleepModeEnabled ? 'ON' : 'OFF'}
              </Text>
            </View>
          </View>
        </ScrollView>
      )}

      {activeTab === 'Screen Time' && <ScreenTimeAnalyticsPanel />}
      {activeTab === 'Apps' && <AppUsageTrackingPanel />}
      {activeTab === 'Limits' && <LimitsManager />}
      {activeTab === 'Focus' && <FocusModePanel />}
      {activeTab === 'Sleep' && <SleepModePanel />}
      {activeTab === 'Rules' && <RuleBuilderPanel />}
      {activeTab === 'Insights' && <InsightsPanel />}
      {activeTab === 'Devices' && <ConnectedDevicesPanel />}
      {activeTab === 'Nura Coach' && <InsightsPanel />}
    </SafeAreaView>
  );
};

export default DigitalWellbeingScreen;

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
  },
  backButton: {
    padding: 4,
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '700',
  },
  tabsContainer: {
    paddingVertical: 8,
  },
  tabsScroll: {
    paddingHorizontal: 16,
    gap: 8,
  },
  tab: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
  },
  tabText: {
    fontSize: 14,
    fontWeight: '500',
  },
  tabTextActive: {
    fontWeight: '700',
  },
  content: {
    padding: 16,
    paddingBottom: 40,
  },
  greeting: {
    fontSize: 24,
    fontWeight: '800',
    marginBottom: 20,
  },
  row: {
    flexDirection: 'row',
    gap: 12,
    marginBottom: 12,
  },
  halfCard: {
    flex: 1,
    padding: 16,
    borderRadius: 20,
    borderWidth: 1,
  },
  halfCardTitle: {
    fontSize: 13,
    fontWeight: '600',
    marginBottom: 8,
  },
  halfCardValue: {
    fontSize: 18,
    fontWeight: '700',
  },
  statusCard: {
    padding: 16,
    borderRadius: 20,
    borderWidth: 1,
    gap: 12,
  },
  statusTitle: {
    fontSize: 15,
    fontWeight: '700',
    marginBottom: 4,
  },
  statusRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  statusLabel: {
    fontSize: 14,
    fontWeight: '500',
  },
  statusValue: {
    fontSize: 14,
    fontWeight: '700',
  },
});
