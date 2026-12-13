export interface ReleaseManifest {
  platform: 'android';
  channel: 'production' | 'preview';
  appVersion: string;
  versionCode: number;
  minVersionCode: number;
  forceUpdate: boolean;
  releaseDate: string;
  releaseNotes: string;
  apkFileName: string;
  downloadUrl: string;
  sha256?: string;
  fileSize?: number;
}

export type ManifestValidationResult =
  | { valid: true; manifest: ReleaseManifest }
  | { valid: false; reason: string };

export type BinaryUpdateStatus =
  | 'up_to_date'
  | 'optional_update'
  | 'optional_dismissed'
  | 'required_update'
  | 'invalid_manifest'
  | 'unknown_installed_version';

export interface BinaryUpdateEvaluation {
  status: BinaryUpdateStatus;
  hasUpdate: boolean;
  isRequired: boolean;
  isOptional: boolean;
  installedVersionCode: number | null;
  remoteVersionCode: number | null;
  reason: string;
}

export function validateReleaseManifest(raw: unknown): ManifestValidationResult {
  if (!raw || typeof raw !== 'object') {
    return { valid: false, reason: 'Manifest payload is empty or not an object.' };
  }

  const m = raw as Record<string, unknown>;
  const platform = m.platform ?? 'android';
  if (platform !== 'android') {
    return { valid: false, reason: `Unsupported platform: ${String(platform)}` };
  }

  const channel = m.channel ?? 'production';
  if (channel !== 'production') {
    return { valid: false, reason: `Non-production channel rejected: ${String(channel)}` };
  }

  if (typeof m.appVersion !== 'string' || !/^\d+\.\d+\.\d+(-[a-zA-Z0-9.]+)?$/.test(m.appVersion.trim())) {
    return { valid: false, reason: 'Manifest appVersion is missing or invalid.' };
  }

  if (typeof m.versionCode !== 'number' || !Number.isInteger(m.versionCode) || m.versionCode <= 0) {
    return { valid: false, reason: 'Manifest versionCode must be a positive integer.' };
  }

  const minVersionCode = m.minVersionCode ?? 1;
  if (typeof minVersionCode !== 'number' || !Number.isInteger(minVersionCode) || minVersionCode < 1) {
    return { valid: false, reason: 'Manifest minVersionCode must be a positive integer.' };
  }

  if (minVersionCode > m.versionCode) {
    return { valid: false, reason: 'Manifest minVersionCode cannot exceed versionCode.' };
  }

  if (typeof m.downloadUrl !== 'string' || !m.downloadUrl.startsWith('https://')) {
    return { valid: false, reason: 'Manifest downloadUrl must be a valid HTTPS URL.' };
  }

  if (m.sha256 !== undefined && m.sha256 !== null && m.sha256 !== '') {
    if (typeof m.sha256 !== 'string' || !/^[a-fA-F0-9]{64}$/.test(m.sha256)) {
      return { valid: false, reason: 'Manifest sha256 must be a 64-character hex digest.' };
    }
  }

  if (m.fileSize !== undefined && m.fileSize !== null) {
    if (typeof m.fileSize !== 'number' || !Number.isFinite(m.fileSize) || m.fileSize <= 0) {
      return { valid: false, reason: 'Manifest fileSize must be a positive number.' };
    }
  }

  return {
    valid: true,
    manifest: {
      platform: 'android',
      channel: 'production',
      appVersion: m.appVersion.trim(),
      versionCode: m.versionCode,
      minVersionCode,
      forceUpdate: Boolean(m.forceUpdate),
      releaseDate: typeof m.releaseDate === 'string' ? m.releaseDate : '',
      releaseNotes:
        typeof m.releaseNotes === 'string' && m.releaseNotes.trim()
          ? m.releaseNotes.trim()
          : 'Performance improvements and bug fixes.',
      apkFileName:
        typeof m.apkFileName === 'string' && m.apkFileName.trim()
          ? m.apkFileName.trim()
          : `NuraCare-v${m.appVersion.trim()}.apk`,
      downloadUrl: m.downloadUrl.trim(),
      sha256: typeof m.sha256 === 'string' && m.sha256 ? m.sha256.toLowerCase() : undefined,
      fileSize: typeof m.fileSize === 'number' ? m.fileSize : undefined,
    },
  };
}

export function evaluateBinaryUpdate(params: {
  installedVersionCode: number | null;
  manifest: ReleaseManifest | null;
  dismissedVersionCode?: number | null;
}): BinaryUpdateEvaluation {
  const { installedVersionCode, manifest, dismissedVersionCode } = params;

  if (!manifest) {
    return {
      status: 'invalid_manifest',
      hasUpdate: false,
      isRequired: false,
      isOptional: false,
      installedVersionCode,
      remoteVersionCode: null,
      reason: 'Remote release manifest is invalid or unavailable.',
    };
  }

  if (
    installedVersionCode === null ||
    typeof installedVersionCode !== 'number' ||
    !Number.isInteger(installedVersionCode) ||
    installedVersionCode <= 0
  ) {
    return {
      status: 'unknown_installed_version',
      hasUpdate: false,
      isRequired: false,
      isOptional: false,
      installedVersionCode: null,
      remoteVersionCode: manifest.versionCode,
      reason: 'Installed native versionCode could not be determined.',
    };
  }

  if (installedVersionCode < manifest.minVersionCode) {
    return {
      status: 'required_update',
      hasUpdate: true,
      isRequired: true,
      isOptional: false,
      installedVersionCode,
      remoteVersionCode: manifest.versionCode,
      reason: `Installed versionCode ${installedVersionCode} is below minimum supported ${manifest.minVersionCode}.`,
    };
  }

  if (installedVersionCode >= manifest.versionCode) {
    return {
      status: 'up_to_date',
      hasUpdate: false,
      isRequired: false,
      isOptional: false,
      installedVersionCode,
      remoteVersionCode: manifest.versionCode,
      reason:
        installedVersionCode === manifest.versionCode
          ? `Installed versionCode ${installedVersionCode} matches latest release.`
          : `Installed versionCode ${installedVersionCode} is newer than remote ${manifest.versionCode}; no downgrade offered.`,
    };
  }

  if (manifest.forceUpdate) {
    return {
      status: 'required_update',
      hasUpdate: true,
      isRequired: true,
      isOptional: false,
      installedVersionCode,
      remoteVersionCode: manifest.versionCode,
      reason: `Mandatory update to versionCode ${manifest.versionCode} (${manifest.appVersion}).`,
    };
  }

  if (dismissedVersionCode === manifest.versionCode) {
    return {
      status: 'optional_dismissed',
      hasUpdate: true,
      isRequired: false,
      isOptional: true,
      installedVersionCode,
      remoteVersionCode: manifest.versionCode,
      reason: `Optional update ${manifest.versionCode} was previously dismissed by user.`,
    };
  }

  return {
    status: 'optional_update',
    hasUpdate: true,
    isRequired: false,
    isOptional: true,
    installedVersionCode,
    remoteVersionCode: manifest.versionCode,
    reason: `Newer release available: ${manifest.appVersion} (code ${manifest.versionCode}).`,
  };
}
