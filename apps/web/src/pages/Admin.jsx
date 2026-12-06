import React, { useState, useEffect } from 'react';
import {
  ShieldAlert,
  Server,
  Zap,
  Activity,
  Layers,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  Bell,
  Cpu,
  Lock,
} from 'lucide-react';

export default function AdminDashboard({ onBack }) {
  const [loading, setLoading] = useState(false);
  const [adminSecret, setAdminSecret] = useState('');
  const [liveConnected, setLiveConnected] = useState(false);
  const [maintenanceMode, setMaintenanceMode] = useState(false);
  const [maintenanceNotice, setMaintenanceNotice] = useState('NuraCare scheduled maintenance in progress.');
  const [featureFlags, setFeatureFlags] = useState({
    community: true,
    nura_chat: true,
    nura_voice: false,
    lifestyle_content: true,
    mental_wellness: true,
    wearable_sync: true,
    media_uploads: true,
    offline_ai_cache: true,
  });
  const [systemStats, setSystemStats] = useState({
    aiRouter: 'Unverified (Connect Admin Key)',
    paymentsGateway: 'Unverified',
    totalIngestedEvents: '—',
    totalCommunityPosts: '—',
    platformVersion: '—',
  });
  const [toastMsg, setToastMsg] = useState(null);

  const showNotification = (msg) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(null), 3000);
  };

  const fetchLiveStats = async () => {
    if (!adminSecret.trim()) {
      showNotification('Enter your NuraCare admin key to query live platform telemetry.');
      return;
    }
    setLoading(true);
    try {
      const res = await fetch('/api/admin', {
        headers: { 'x-admin-secret': adminSecret.trim() },
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Unauthorized');
      }
      setSystemStats({
        aiRouter: data.activeServices?.aiRouter || 'Operational',
        paymentsGateway: data.activeServices?.paymentsGateway || 'Configured',
        totalIngestedEvents: data.metrics?.totalIngestedEvents ?? 0,
        totalCommunityPosts: data.metrics?.totalCommunityPosts ?? 0,
        platformVersion: data.platformVersion || '1.0.13',
      });
      setLiveConnected(true);
      showNotification('Live platform telemetry synced from /api/admin.');
    } catch (err) {
      setLiveConnected(false);
      showNotification(`Telemetry sync failed: ${err.message}`);
    } finally {
      setLoading(false);
    }
  };

  const handleToggleFlag = (key) => {
    const nextVal = !featureFlags[key];
    setFeatureFlags((prev) => ({ ...prev, [key]: nextVal }));
    showNotification(`Session preview flag "${key}" set to ${nextVal ? 'ENABLED' : 'DISABLED'} (deploy remote-config.json to persist globally)`);
  };

  const handleToggleMaintenance = () => {
    const nextState = !maintenanceMode;
    setMaintenanceMode(nextState);
    showNotification(
      nextState
        ? 'Maintenance preview toggled ON (local preview only).'
        : 'Maintenance preview toggled OFF.'
    );
  };

  return (
    <div style={{ padding: '32px 24px', maxWidth: '1100px', margin: '0 auto', fontFamily: 'var(--font)' }}>
      {/* Toast Alert */}
      {toastMsg && (
        <div
          style={{
            position: 'fixed',
            top: 24,
            right: 24,
            background: '#14532d',
            color: '#ffffff',
            padding: '12px 20px',
            borderRadius: 12,
            boxShadow: '0 8px 24px rgba(0,0,0,0.2)',
            zIndex: 99999,
            fontWeight: 600,
            fontSize: 13,
          }}
        >
          {toastMsg}
        </div>
      )}

      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 28 }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div style={{ padding: 8, background: '#dcfce7', borderRadius: 10, color: '#16a34a' }}>
              <Server size={24} />
            </div>
            <h1 style={{ margin: 0, fontSize: 24, fontWeight: 800, color: 'var(--text)' }}>
              NuraCare Platform Control Center
            </h1>
          </div>
          <p style={{ margin: '6px 0 0', color: 'var(--text-muted)', fontSize: 14 }}>
            Centralized runtime configuration, live feature rollout, and platform telemetry.
          </p>
        </div>

        {onBack && (
          <button className="btn-outline-sm" onClick={onBack} style={{ cursor: 'pointer' }}>
            ← Return to App
          </button>
        )}
      </div>

      {/* Admin Telemetry Auth Bar */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', background: 'var(--card-bg, #ffffff)', border: '1px solid var(--border)', borderRadius: 16, padding: '14px 18px', marginBottom: 20 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: 'var(--text-muted)' }}>
          <Lock size={16} color={liveConnected ? '#16a34a' : '#f59e0b'} />
          <span>{liveConnected ? 'Connected to live /api/admin telemetry.' : 'Enter your NURACARE_ADMIN_SECRET to load live backend metrics.'}</span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <input
            type="password"
            value={adminSecret}
            onChange={(e) => setAdminSecret(e.target.value)}
            placeholder="Admin Secret Key"
            style={{ padding: '8px 12px', borderRadius: 10, border: '1px solid var(--border)', fontSize: 13 }}
          />
          <button
            onClick={fetchLiveStats}
            disabled={loading}
            style={{ padding: '8px 14px', borderRadius: 10, border: 'none', background: '#16a34a', color: '#fff', fontWeight: 700, fontSize: 13, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 6 }}
          >
            <RefreshCw size={14} /> {loading ? 'Syncing...' : 'Sync Telemetry'}
          </button>
        </div>
      </div>

      {/* Health Overview Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 16, marginBottom: 28 }}>
        <div style={{ background: 'var(--card-bg, #ffffff)', padding: 18, borderRadius: 16, border: '1px solid var(--border)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#16a34a', marginBottom: 8 }}>
            <Activity size={18} />
            <span style={{ fontSize: 12, fontWeight: 700, textTransform: 'uppercase' }}>AI & Payment Services</span>
          </div>
          <div style={{ fontSize: 18, fontWeight: 800 }}>{liveConnected ? 'Operational' : 'Unverified'}</div>
          <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 4 }}>{systemStats.aiRouter}</div>
        </div>

        <div style={{ background: 'var(--card-bg, #ffffff)', padding: 18, borderRadius: 16, border: '1px solid var(--border)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#0284c7', marginBottom: 8 }}>
            <Zap size={18} />
            <span style={{ fontSize: 12, fontWeight: 700, textTransform: 'uppercase' }}>Platform Metrics</span>
          </div>
          <div style={{ fontSize: 18, fontWeight: 800 }}>{systemStats.totalIngestedEvents} Events</div>
          <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 4 }}>Community Posts: {systemStats.totalCommunityPosts}</div>
        </div>

        <div style={{ background: 'var(--card-bg, #ffffff)', padding: 18, borderRadius: 16, border: '1px solid var(--border)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#6366f1', marginBottom: 8 }}>
            <Layers size={18} />
            <span style={{ fontSize: 12, fontWeight: 700, textTransform: 'uppercase' }}>Active Version</span>
          </div>
          <div style={{ fontSize: 18, fontWeight: 800 }}>{systemStats.platformVersion}</div>
          <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 4 }}>Chapa: {systemStats.paymentsGateway}</div>
        </div>

        <div style={{ background: 'var(--card-bg, #ffffff)', padding: 18, borderRadius: 16, border: '1px solid var(--border)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: maintenanceMode ? '#dc2626' : '#16a34a', marginBottom: 8 }}>
            <ShieldAlert size={18} />
            <span style={{ fontSize: 12, fontWeight: 700, textTransform: 'uppercase' }}>Preview State</span>
          </div>
          <div style={{ fontSize: 18, fontWeight: 800, color: maintenanceMode ? '#dc2626' : '#16a34a' }}>
            {maintenanceMode ? 'MAINTENANCE PREVIEW' : 'ONLINE'}
          </div>
          <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 4 }}>
            {maintenanceMode ? 'Local session lock preview' : 'Normal client delivery'}
          </div>
        </div>
      </div>

      {/* Emergency Kill Switch & Maintenance Mode */}
      <div
        style={{
          background: maintenanceMode ? '#fef2f2' : 'var(--card-bg, #ffffff)',
          border: `1.5px solid ${maintenanceMode ? '#f87171' : 'var(--border)'}`,
          borderRadius: 20,
          padding: 24,
          marginBottom: 28,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap' }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: maintenanceMode ? '#dc2626' : 'var(--text)' }}>
              <AlertTriangle size={20} color={maintenanceMode ? '#dc2626' : '#f59e0b'} />
              <h3 style={{ margin: 0, fontSize: 18, fontWeight: 800 }}>Emergency Maintenance Switch</h3>
            </div>
            <p style={{ margin: '8px 0 16px', color: 'var(--text-muted)', fontSize: 14, maxWidth: '650px', lineHeight: 1.5 }}>
              Activating maintenance mode immediately instructs both Mobile and Web clients to display the full-screen
              maintenance lock screen on their next ping cycle (~15-30s).
            </p>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <input
                type="text"
                value={maintenanceNotice}
                onChange={(e) => setMaintenanceNotice(e.target.value)}
                placeholder="Custom downtime message..."
                style={{
                  padding: '10px 14px',
                  borderRadius: 10,
                  border: '1px solid var(--border)',
                  minWidth: '320px',
                  fontSize: 13,
                }}
              />
            </div>
          </div>

          <button
            onClick={handleToggleMaintenance}
            style={{
              padding: '12px 24px',
              borderRadius: 12,
              background: maintenanceMode ? '#16a34a' : '#dc2626',
              color: '#ffffff',
              border: 'none',
              fontWeight: 800,
              fontSize: 14,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              boxShadow: '0 4px 14px rgba(0,0,0,0.15)',
            }}
          >
            {maintenanceMode ? 'Deactivate Maintenance (Go Live)' : 'Activate Maintenance Mode'}
          </button>
        </div>
      </div>

      {/* Centralized Feature Flags */}
      <div style={{ background: 'var(--card-bg, #ffffff)', border: '1px solid var(--border)', borderRadius: 20, padding: 24, marginBottom: 28 }}>
        <h3 style={{ margin: '0 0 6px', fontSize: 18, fontWeight: 800, color: 'var(--text)' }}>
          Runtime Feature Toggles (Zero Binary Rebuild)
        </h3>
        <p style={{ margin: '0 0 20px', color: 'var(--text-muted)', fontSize: 14 }}>
          Local preview toggles for QA. Global rollout flags are served from <code>/api/config</code> via <code>remote-config.json</code>.
        </p>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 14 }}>
          {Object.entries(featureFlags).map(([key, isEnabled]) => (
            <div
              key={key}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '14px 18px',
                borderRadius: 14,
                background: isEnabled ? 'rgba(22, 163, 74, 0.05)' : 'var(--bg, #f8fafc)',
                border: `1px solid ${isEnabled ? 'rgba(22, 163, 74, 0.3)' : 'var(--border)'}`,
              }}
            >
              <div>
                <div style={{ fontWeight: 700, fontSize: 14, textTransform: 'capitalize' }}>
                  {key.replace(/_/g, ' ')}
                </div>
                <div style={{ fontSize: 11, color: isEnabled ? '#16a34a' : 'var(--text-muted)' }}>
                  {isEnabled ? '● Enabled (session preview)' : '○ Disabled (session preview)'}
                </div>
              </div>

              <button
                onClick={() => handleToggleFlag(key)}
                style={{
                  background: isEnabled ? '#16a34a' : '#9ca3af',
                  color: '#ffffff',
                  border: 'none',
                  padding: '6px 14px',
                  borderRadius: 10,
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                {isEnabled ? 'Enabled' : 'Disabled'}
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
