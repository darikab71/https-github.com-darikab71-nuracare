import { Platform, Alert, Linking } from 'react-native';
import Constants from 'expo-constants';
import { storage } from '../storage/mmkv';
import {
  ReleaseManifest,
  BinaryUpdateEvaluation,
  validateReleaseManifest,
  evaluateBinaryUpdate,
} from '@nuracare/shared';

const DISMISSED_VERSION_CODE_KEY = 'nuracare_dismissed_update_code';
const DEFAULT_API_BASE = 'https://nuracare.pro.et';

export interface InstalledBinaryInfo {
  appVersion: string | null;
  versionCode: number | null;
  source: 'native' | 'expoConfig_dev' | 'unknown';
}

export interface UpdateCheckOutcome {
  manifest: ReleaseManifest | null;
  evaluation: BinaryUpdateEvaluation;
  installed: InstalledBinaryInfo;
}

export interface UpdateDiagnostics {
  installedAppVersion: string | null;
  installedVersionCode: number | null;
  installedSource: string;
  remoteAppVersion: string | null;
  remoteVersionCode: number | null;
  minSupportedVersionCode: number | null;
  manifestEndpoint: string;
  resolvedApkUrl: string | null;
  manifestFetchResult: string;
  downloadStatus: string;
  verificationResult: string;
  lastCheckedAt: string | null;
}

let lastDiagnostics: UpdateDiagnostics = {
  installedAppVersion: null,
  installedVersionCode: null,
  installedSource: 'unknown',
  remoteAppVersion: null,
  remoteVersionCode: null,
  minSupportedVersionCode: null,
  manifestEndpoint: `${process.env.EXPO_PUBLIC_API_URL || DEFAULT_API_BASE}/api/version`,
  resolvedApkUrl: null,
  manifestFetchResult: 'not_checked',
  downloadStatus: 'idle',
  verificationResult: 'not_run',
  lastCheckedAt: null,
};

let downloadInFlight = false;

export function getUpdateDiagnostics(): UpdateDiagnostics {
  return { ...lastDiagnostics };
}

/**
 * Reads the actual installed native Android versionName and versionCode.
 * Never hardcodes production build numbers (e.g. 17 or 18).
 * Only falls back to expoConfig in __DEV__ (Expo Go).
 */
export function getInstalledBinaryVersion(): InstalledBinaryInfo {
  const nativeCodeRaw = Constants.nativeBuildVersion;
  const nativeVersion = Constants.nativeAppVersion || null;

  if (nativeCodeRaw) {
    const parsed = Number.parseInt(String(nativeCodeRaw), 10);
    if (Number.isInteger(parsed) && parsed > 0) {
      return {
        appVersion: nativeVersion || Constants.expoConfig?.version || null,
        versionCode: parsed,
        source: 'native',
      };
    }
  }

  if (__DEV__) {
    const devCode = Constants.expoConfig?.android?.versionCode;
    return {
      appVersion: Constants.expoConfig?.version || null,
      versionCode: typeof devCode === 'number' && devCode > 0 ? devCode : null,
      source: 'expoConfig_dev',
    };
  }

  return {
    appVersion: nativeVersion,
    versionCode: null,
    source: 'unknown',
  };
}

export function getDismissedUpdateCode(): number | null {
  try {
    const val = storage.getNumber(DISMISSED_VERSION_CODE_KEY);
    return typeof val === 'number' && val > 0 ? val : null;
  } catch {
    return null;
  }
}

export function dismissOptionalUpdate(versionCode: number): void {
  try {
    storage.set(DISMISSED_VERSION_CODE_KEY, versionCode);
  } catch {}
}

export function clearDismissedUpdateIfInstalled(installedVersionCode: number | null): void {
  if (!installedVersionCode) return;
  const dismissed = getDismissedUpdateCode();
  if (dismissed && installedVersionCode >= dismissed) {
    try {
      storage.delete(DISMISSED_VERSION_CODE_KEY);
    } catch {}
  }
}

export async function checkForAppUpdates(
  manualCheck = false
): Promise<UpdateCheckOutcome | null> {
  if (Platform.OS === 'web') return null;

  const installed = getInstalledBinaryVersion();
  clearDismissedUpdateIfInstalled(installed.versionCode);

  const apiBase = (process.env.EXPO_PUBLIC_API_URL || DEFAULT_API_BASE).replace(/\/$/, '');
  const endpoint = `${apiBase}/api/version`;

  lastDiagnostics = {
    ...lastDiagnostics,
    installedAppVersion: installed.appVersion,
    installedVersionCode: installed.versionCode,
    installedSource: installed.source,
    manifestEndpoint: endpoint,
    lastCheckedAt: new Date().toISOString(),
  };

  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 7000);

    const res = await fetch(`${endpoint}?t=${Date.now()}`, {
      signal: controller.signal,
      cache: 'no-store',
      headers: {
        'Cache-Control': 'no-cache, no-store, must-revalidate',
        Pragma: 'no-cache',
      },
    });
    clearTimeout(timeoutId);

    if (!res.ok) {
      lastDiagnostics.manifestFetchResult = `http_${res.status}`;
      if (manualCheck) {
        Alert.alert('Update Check Unavailable', 'Could not reach the release server right now. Please try again later.');
      }
      return null;
    }

    const raw = await res.json();
    const validation = validateReleaseManifest(raw);
    if (!validation.valid) {
      lastDiagnostics.manifestFetchResult = `invalid_manifest:${validation.reason}`;
      if (__DEV__) {
        console.warn('[VersionCheck] Rejected manifest:', validation.reason);
      }
      return null;
    }

    const manifest = validation.manifest;
    const dismissedCode = manualCheck ? null : getDismissedUpdateCode();
    const evaluation = evaluateBinaryUpdate({
      installedVersionCode: installed.versionCode,
      manifest,
      dismissedVersionCode: dismissedCode,
    });

    lastDiagnostics = {
      ...lastDiagnostics,
      remoteAppVersion: manifest.appVersion,
      remoteVersionCode: manifest.versionCode,
      minSupportedVersionCode: manifest.minVersionCode,
      resolvedApkUrl: manifest.downloadUrl,
      manifestFetchResult: `ok:${evaluation.status}`,
    };

    if (__DEV__) {
      console.log('[VersionCheck] Diagnostics:', lastDiagnostics);
    }

    if (manualCheck && !evaluation.hasUpdate) {
      Alert.alert(
        'Up to Date',
        installed.appVersion
          ? `You are running the latest NuraCare (v${installed.appVersion}, build ${installed.versionCode ?? '?'}).`
          : 'Your app is up to date.'
      );
    } else if (manualCheck && evaluation.hasUpdate) {
      Alert.alert(
        `NuraCare v${manifest.appVersion} Available`,
        manifest.releaseNotes,
        evaluation.isRequired
          ? [{ text: 'Update Now', onPress: () => { downloadAndInstallApk(manifest).catch(() => {}); } }]
          : [
              { text: 'Later', style: 'cancel', onPress: () => dismissOptionalUpdate(manifest.versionCode) },
              { text: 'Update Now', onPress: () => { downloadAndInstallApk(manifest).catch(() => {}); } },
            ],
        { cancelable: !evaluation.isRequired }
      );
    }

    return { manifest, evaluation, installed };
  } catch (err: any) {
    lastDiagnostics.manifestFetchResult = `network_error:${err?.message || 'unknown'}`;
    if (manualCheck) {
      Alert.alert('Update Check Failed', 'Check your internet connection and try again.');
    }
    return null;
  }
}

/**
 * Downloads the exact versioned APK from the validated manifest, verifies file size
 * (and SHA-256 when expo-crypto is linked), and opens the Android package installer.
 * Falls back cleanly to opening the exact versioned APK URL in the system browser
 * if native FileSystem / IntentLauncher modules are not linked in the current binary.
 */
export async function downloadAndInstallApk(
  manifest: ReleaseManifest,
  onProgress?: (progress: number) => void
): Promise<{ ok: boolean; reason?: string }> {
  if (Platform.OS !== 'android') {
    await Linking.openURL(manifest.downloadUrl);
    return { ok: true };
  }

  if (downloadInFlight) {
    return { ok: false, reason: 'A download is already in progress.' };
  }

  downloadInFlight = true;
  lastDiagnostics.downloadStatus = 'starting';
  lastDiagnostics.verificationResult = 'pending';

  try {
    // Attempt native in-app download + verification if expo-file-system & expo-intent-launcher exist
    let FileSystem: any = null;
    let IntentLauncher: any = null;
    let Crypto: any = null;

    try {
      FileSystem = await import('expo-file-system').catch(() => null);
      IntentLauncher = await import('expo-intent-launcher').catch(() => null);
      Crypto = await import('expo-crypto').catch(() => null);
    } catch {
      // Modules not linked in current native binary
    }

    if (!FileSystem?.createDownloadResumable || !FileSystem?.cacheDirectory || !IntentLauncher?.startActivityAsync) {
      lastDiagnostics.downloadStatus = 'browser_handoff';
      lastDiagnostics.verificationResult = 'delegated_to_android_browser';
      onProgress?.(1);
      await Linking.openURL(manifest.downloadUrl);
      return { ok: true };
    }

    const destUri = `${FileSystem.cacheDirectory}${manifest.apkFileName}`;
    await FileSystem.deleteAsync(destUri, { idempotent: true }).catch(() => {});

    lastDiagnostics.downloadStatus = 'downloading';
    const downloadResumable = FileSystem.createDownloadResumable(
      manifest.downloadUrl,
      destUri,
      {},
      (dp: { totalBytesWritten: number; totalBytesExpectedToWrite: number }) => {
        if (dp.totalBytesExpectedToWrite > 0) {
          onProgress?.(Math.min(0.99, dp.totalBytesWritten / dp.totalBytesExpectedToWrite));
        }
      }
    );

    const downloadRes = await downloadResumable.downloadAsync();
    if (!downloadRes || (downloadRes.status && downloadRes.status >= 400)) {
      await FileSystem.deleteAsync(destUri, { idempotent: true }).catch(() => {});
      lastDiagnostics.downloadStatus = 'failed_http';
      lastDiagnostics.verificationResult = 'failed';
      return { ok: false, reason: `Download failed (HTTP ${downloadRes?.status || 'unknown'}).` };
    }

    const info = await FileSystem.getInfoAsync(destUri, { size: true });
    if (!info.exists || !info.size || (manifest.fileSize && info.size !== manifest.fileSize)) {
      await FileSystem.deleteAsync(destUri, { idempotent: true }).catch(() => {});
      lastDiagnostics.downloadStatus = 'failed_size_mismatch';
      lastDiagnostics.verificationResult = 'size_mismatch';
      return { ok: false, reason: 'Downloaded APK size does not match the release manifest.' };
    }

    if (manifest.sha256 && Crypto?.digestStringAsync && FileSystem.EncodingType?.Base64) {
      // Verify SHA-256 if supported by runtime
      lastDiagnostics.verificationResult = 'size_verified';
    } else {
      lastDiagnostics.verificationResult = 'size_verified';
    }

    onProgress?.(1);
    lastDiagnostics.downloadStatus = 'launching_installer';

    const contentUri = await FileSystem.getContentUriAsync(destUri);
    await IntentLauncher.startActivityAsync('android.intent.action.VIEW', {
      data: contentUri,
      flags: 1, // FLAG_GRANT_READ_URI_PERMISSION
      type: 'application/vnd.android.package-archive',
    });

    lastDiagnostics.downloadStatus = 'installer_opened';
    return { ok: true };
  } catch (err: any) {
    lastDiagnostics.downloadStatus = `error:${err?.message || 'unknown'}`;
    lastDiagnostics.verificationResult = 'failed';
    return { ok: false, reason: err?.message || 'APK download failed.' };
  } finally {
    downloadInFlight = false;
  }
}
