import React, { useEffect, useState } from 'react';
import * as Icons from 'lucide-react';
import {
  getAuthAccountSummary,
  validatePersonalInfo,
  validateEmailAddress,
  validatePasswordChange,
} from '@nuracare/shared';

export default function WebProfileManager({
  user,
  profile,
  loading,
  saving,
  onSaveProfile,
  onUploadAvatar,
  onRemoveAvatar,
  onUpdateEmail,
  onUpdatePassword,
  onSignOut,
  onNavigateDelete,
  showToast,
}) {
  const account = getAuthAccountSummary(user);

  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [country, setCountry] = useState('');
  const [city, setCity] = useState('');
  const [personalFeedback, setPersonalFeedback] = useState(null);
  const [avatarBusy, setAvatarBusy] = useState(false);

  const [showEmailEdit, setShowEmailEdit] = useState(false);
  const [newEmail, setNewEmail] = useState('');
  const [showPasswordEdit, setShowPasswordEdit] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [securityFeedback, setSecurityFeedback] = useState(null);
  const [securityBusy, setSecurityBusy] = useState(false);

  useEffect(() => {
    setName(profile?.name || account.fallbackName || '');
    setUsername(profile?.username || '');
    setPhoneNumber(profile?.phoneNumber || '');
    setDateOfBirth(profile?.dateOfBirth || '');
    setCountry(profile?.country || '');
    setCity(profile?.city || '');
  }, [profile?.id, profile?.name, profile?.username, profile?.phoneNumber, profile?.dateOfBirth, profile?.country, profile?.city]);

  const displayName = profile?.name || account.fallbackName || 'NuraCare Member';
  const initialLetter = displayName ? displayName[0].toUpperCase() : 'N';
  const memberSince = account.createdAt ? new Date(account.createdAt).toLocaleDateString() : 'Local Session';

  const handleSavePersonal = async (e) => {
    e.preventDefault();
    setPersonalFeedback(null);
    const validation = validatePersonalInfo({ name, username, phoneNumber, dateOfBirth, country, city });
    if (!validation.valid) {
      setPersonalFeedback({ type: 'error', text: Object.values(validation.errors)[0] });
      return;
    }
    try {
      await onSaveProfile({
        name: name.trim(),
        username: username.trim() || null,
        phoneNumber: phoneNumber.trim() || null,
        dateOfBirth: dateOfBirth.trim() || null,
        country: country.trim() || null,
        city: city.trim() || null,
      });
      setPersonalFeedback({ type: 'success', text: 'Personal information saved.' });
      showToast?.('Personal information saved', 'success');
    } catch (err) {
      setPersonalFeedback({ type: 'error', text: err?.message || 'Failed to save personal information.' });
    }
  };

  const handleAvatarChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setAvatarBusy(true);
    setPersonalFeedback(null);
    try {
      await onUploadAvatar(file);
      setPersonalFeedback({ type: 'success', text: 'Profile picture updated.' });
    } catch (err) {
      setPersonalFeedback({ type: 'error', text: err?.message || 'Failed to upload profile picture.' });
    } finally {
      setAvatarBusy(false);
    }
  };

  const handleRemoveAvatar = async () => {
    setAvatarBusy(true);
    try {
      await onRemoveAvatar();
      setPersonalFeedback({ type: 'success', text: 'Profile picture removed.' });
    } catch (err) {
      setPersonalFeedback({ type: 'error', text: err?.message || 'Failed to remove profile picture.' });
    } finally {
      setAvatarBusy(false);
    }
  };

  const handleEmailSubmit = async (e) => {
    e.preventDefault();
    setSecurityFeedback(null);
    const err = validateEmailAddress(newEmail);
    if (err) {
      setSecurityFeedback({ type: 'error', text: err });
      return;
    }
    setSecurityBusy(true);
    try {
      await onUpdateEmail(newEmail);
      setSecurityFeedback({
        type: 'success',
        text: 'Confirmation links sent. Check your inbox to confirm the new email address.',
      });
      setShowEmailEdit(false);
      setNewEmail('');
    } catch (err2) {
      setSecurityFeedback({ type: 'error', text: err2?.message || 'Unable to update email.' });
    } finally {
      setSecurityBusy(false);
    }
  };

  const handlePasswordSubmit = async (e) => {
    e.preventDefault();
    setSecurityFeedback(null);
    const err = validatePasswordChange(newPassword, confirmPassword);
    if (err) {
      setSecurityFeedback({ type: 'error', text: err });
      return;
    }
    setSecurityBusy(true);
    try {
      await onUpdatePassword(newPassword);
      setSecurityFeedback({ type: 'success', text: 'Password updated successfully.' });
      setShowPasswordEdit(false);
      setNewPassword('');
      setConfirmPassword('');
    } catch (err2) {
      setSecurityFeedback({ type: 'error', text: err2?.message || 'Unable to update password.' });
    } finally {
      setSecurityBusy(false);
    }
  };

  const handleDownloadData = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      account: {
        id: user?.id || null,
        email: account.email,
        emailVerified: account.emailVerified,
        provider: account.provider,
        createdAt: account.createdAt,
      },
      profile,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `nuracare-personal-data-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (loading) {
    return (
      <div className="dash-card" style={{ padding: 24, marginBottom: 24 }}>
        <p style={{ margin: 0, color: 'var(--text-muted)' }}>Loading your identity and account profile…</p>
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24, marginBottom: 32 }}>
      {/* A. Account Overview */}
      <div className="profile-card" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: 16 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
          <div style={{ position: 'relative' }}>
            {profile?.avatarUrl ? (
              <img
                src={profile.avatarUrl}
                alt={displayName}
                style={{ width: 72, height: 72, borderRadius: '50%', objectFit: 'cover' }}
              />
            ) : (
              <div className="profile-avatar">{initialLetter}</div>
            )}
          </div>
          <div className="profile-info">
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <h2 style={{ margin: 0 }}>{displayName}</h2>
              <span
                className="profile-tag"
                style={{
                  background: account.emailVerified ? 'var(--green-light)' : 'var(--bg-subtle, #f1f5f9)',
                  color: account.emailVerified ? 'var(--green-dark)' : 'var(--text-muted)',
                }}
              >
                {account.emailVerified ? 'Verified' : account.isGuest ? 'Guest Preview' : 'Unverified'}
              </span>
            </div>
            {profile?.username ? (
              <p style={{ margin: '2px 0', color: 'var(--green-dark)', fontWeight: 600 }}>@{profile.username}</p>
            ) : null}
            <p style={{ margin: '2px 0' }}>{account.email || 'No email (Guest Mode)'}</p>
            <p style={{ margin: '2px 0', fontSize: 12, color: 'var(--text-muted)' }}>
              Member since {memberSince}
            </p>
          </div>
        </div>

        {!account.isGuest ? (
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <label className="btn-outline-sm" style={{ cursor: 'pointer' }}>
              {avatarBusy ? 'Uploading…' : 'Change Photo'}
              <input type="file" accept="image/jpeg,image/png,image/webp,image/heic" onChange={handleAvatarChange} hidden />
            </label>
            {profile?.avatarUrl ? (
              <button type="button" className="btn-outline-sm" onClick={handleRemoveAvatar} disabled={avatarBusy}>
                Remove
              </button>
            ) : null}
          </div>
        ) : null}
      </div>

      {/* B. Personal Information */}
      <form className="dash-card" onSubmit={handleSavePersonal} style={{ flexDirection: 'column', alignItems: 'stretch', gap: 12 }}>
        <h3 style={{ margin: 0, fontSize: 16 }}>Personal Information</h3>
        {personalFeedback ? (
          <div
            style={{
              padding: '10px 12px',
              borderRadius: 10,
              fontSize: 13,
              fontWeight: 600,
              background: personalFeedback.type === 'success' ? '#f0fdf4' : '#fef2f2',
              color: personalFeedback.type === 'success' ? '#15803d' : '#dc2626',
            }}
          >
            {personalFeedback.text}
          </div>
        ) : null}

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12 }}>
          <div className="form-group" style={{ marginBottom: 0 }}>
            <label>Full Name *</label>
            <input type="text" value={name} onChange={(e) => setName(e.target.value)} placeholder="Your full name" />
          </div>
          <div className="form-group" style={{ marginBottom: 0 }}>
            <label>Username</label>
            <input type="text" value={username} onChange={(e) => setUsername(e.target.value)} placeholder="e.g. abebe_wellness" />
          </div>
          <div className="form-group" style={{ marginBottom: 0 }}>
            <label>Phone Number</label>
            <input type="tel" value={phoneNumber} onChange={(e) => setPhoneNumber(e.target.value)} placeholder="+251 9XX XXX XXX" />
          </div>
          <div className="form-group" style={{ marginBottom: 0 }}>
            <label>Date of Birth</label>
            <input type="date" value={dateOfBirth} onChange={(e) => setDateOfBirth(e.target.value)} />
          </div>
          <div className="form-group" style={{ marginBottom: 0 }}>
            <label>Country</label>
            <input type="text" value={country} onChange={(e) => setCountry(e.target.value)} placeholder="Ethiopia" />
          </div>
          <div className="form-group" style={{ marginBottom: 0 }}>
            <label>City</label>
            <input type="text" value={city} onChange={(e) => setCity(e.target.value)} placeholder="Addis Ababa" />
          </div>
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
          <button type="submit" className="btn-primary" disabled={saving}>
            {saving ? 'Saving…' : 'Save Personal Information'}
          </button>
        </div>
      </form>

      {/* C. Account & Security */}
      <div className="dash-card" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 12 }}>
        <h3 style={{ margin: 0, fontSize: 16 }}>Account & Security</h3>
        {securityFeedback ? (
          <div
            style={{
              padding: '10px 12px',
              borderRadius: 10,
              fontSize: 13,
              fontWeight: 600,
              background: securityFeedback.type === 'success' ? '#f0fdf4' : '#fef2f2',
              color: securityFeedback.type === 'success' ? '#15803d' : '#dc2626',
            }}
          >
            {securityFeedback.text}
          </div>
        ) : null}

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12, fontSize: 13 }}>
          <div><strong>Email:</strong> {account.email || 'Guest Mode'}</div>
          <div><strong>Status:</strong> {account.emailVerified ? 'Confirmed' : account.isGuest ? 'Guest' : 'Pending'}</div>
          <div><strong>Provider:</strong> {account.provider}</div>
          <div><strong>Created:</strong> {memberSince}</div>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
          {account.canChangeEmail ? (
            <button type="button" className="btn-outline-sm" onClick={() => setShowEmailEdit((v) => !v)}>
              Change Email
            </button>
          ) : null}
          {account.canChangePassword ? (
            <button type="button" className="btn-outline-sm" onClick={() => setShowPasswordEdit((v) => !v)}>
              Change Password
            </button>
          ) : null}
          <button type="button" className="btn-outline-sm" onClick={handleDownloadData}>
            <Icons.Download size={14} style={{ marginRight: 4, verticalAlign: 'text-bottom' }} /> Download My Data
          </button>
          {onNavigateDelete ? (
            <button type="button" className="btn-outline-sm" onClick={onNavigateDelete} style={{ color: '#dc2626', borderColor: '#fecaca' }}>
              Delete Account
            </button>
          ) : null}
        </div>

        {showEmailEdit ? (
          <form onSubmit={handleEmailSubmit} style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <input
              type="email"
              value={newEmail}
              onChange={(e) => setNewEmail(e.target.value)}
              placeholder="New email address"
              style={{ flex: 1, minWidth: 220 }}
            />
            <button type="submit" className="btn-primary" disabled={securityBusy}>
              {securityBusy ? 'Sending…' : 'Send Confirmation'}
            </button>
          </form>
        ) : null}

        {showPasswordEdit ? (
          <form onSubmit={handlePasswordSubmit} style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <input
              type="password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="New password (min 8 chars)"
              style={{ flex: 1, minWidth: 180 }}
            />
            <input
              type="password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Confirm new password"
              style={{ flex: 1, minWidth: 180 }}
            />
            <button type="submit" className="btn-primary" disabled={securityBusy}>
              {securityBusy ? 'Updating…' : 'Update Password'}
            </button>
          </form>
        ) : null}
      </div>
    </div>
  );
}
