import * as WebBrowser from 'expo-web-browser';
import * as Linking from 'expo-linking';
import { supabase } from '../supabase/client';
import { storage } from '../../storage/mmkv';
import { WalletAccount, WalletTransaction } from '../../types/communityTypes';

const WALLET_KEY = 'nuracare_user_wallet';
const TRANSACTIONS_KEY = 'nuracare_user_transactions';

const API_BASE_URL = process.env.EXPO_PUBLIC_API_URL || 'https://nuracare.pro.et';

export interface PaymentInitResult {
  success: boolean;
  checkoutUrl?: string;
  merchantReference?: string;
  orderId?: string;
  amount?: number;
  currency?: string;
  error?: string;
}

export interface PaymentStatusResult {
  success: boolean;
  status: 'pending' | 'completed' | 'failed' | 'cancelled';
  merchantReference?: string;
  error?: string;
}

export class PaymentGatewayService {
  private getApiUrl(action: string): string {
    return `${API_BASE_URL}/api/payment?action=${action}`;
  }

  private async getAuthToken(): Promise<string | null> {
    const { data: { session } } = await supabase.auth.getSession();
    return session?.access_token || null;
  }

  /**
   * Initializes a Chapa hosted checkout session for Challenge Entry Stake.
   */
  async initiateChallengeCheckout(challengeId: string): Promise<PaymentInitResult> {
    const token = await this.getAuthToken();
    if (!token) return { success: false, error: 'User is not authenticated. Please log in.' };

    const returnUrl = Linking.createURL('/challenge-return');

    try {
      const response = await fetch(this.getApiUrl('challenge-checkout'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ challengeId, returnUrl })
      });

      const data = await response.json();
      if (!response.ok || !data.checkoutUrl) {
        return { success: false, error: data.error || 'Failed to initialize checkout' };
      }

      return {
        success: true,
        checkoutUrl: data.checkoutUrl,
        merchantReference: data.merchantReference,
        orderId: data.orderId,
        amount: data.amount,
        currency: data.currency
      };
    } catch (err: any) {
      return { success: false, error: err.message || 'Network error connecting to payment gateway' };
    }
  }

  /**
   * Initializes a Chapa hosted checkout session for Challenge Wallet Deposit.
   */
  async initiateWalletDeposit(amount: number): Promise<PaymentInitResult> {
    const token = await this.getAuthToken();
    if (!token) return { success: false, error: 'User is not authenticated. Please log in.' };

    const returnUrl = Linking.createURL('/wallet-return');

    try {
      const response = await fetch(this.getApiUrl('wallet-deposit'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ amount, returnUrl })
      });

      const data = await response.json();
      if (!response.ok || !data.checkoutUrl) {
        return { success: false, error: data.error || 'Failed to initialize deposit' };
      }

      return {
        success: true,
        checkoutUrl: data.checkoutUrl,
        merchantReference: data.merchantReference,
        orderId: data.orderId,
        amount: data.amount,
        currency: data.currency
      };
    } catch (err: any) {
      return { success: false, error: err.message || 'Network error connecting to payment gateway' };
    }
  }

  /**
   * Pays challenge stake directly from existing wallet balance via atomic Supabase RPC.
   */
  async payChallengeFromWallet(challengeId: string): Promise<{ success: boolean; error?: string; result?: any }> {
    const token = await this.getAuthToken();
    if (!token) return { success: false, error: 'User is not authenticated. Please log in.' };

    try {
      const response = await fetch(this.getApiUrl('join-from-wallet'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ challengeId })
      });

      const data = await response.json();
      if (!response.ok || !data.success) {
        return { success: false, error: data.error || 'Failed to pay challenge from wallet' };
      }

      await this.syncWallet();
      return { success: true, result: data };
    } catch (err: any) {
      return { success: false, error: err.message || 'Payment execution failed' };
    }
  }

  /**
   * Opens Chapa hosted checkout safely using Expo WebBrowser.
   */
  async openHostedCheckout(checkoutUrl: string): Promise<{ completed: boolean }> {
    try {
      const returnUrl = Linking.createURL('/payment-return');
      const result = await WebBrowser.openAuthSessionAsync(checkoutUrl, returnUrl);
      return { completed: result.type === 'success' || result.type === 'dismiss' };
    } catch (err) {
      // Fallback to Linking.openURL
      await Linking.openURL(checkoutUrl);
      return { completed: true };
    }
  }

  /**
   * Polls payment status from backend until verified or max attempts reached.
   */
  async pollPaymentStatus(merchantReference: string, maxAttempts = 20, intervalMs = 2500): Promise<PaymentStatusResult> {
    const token = await this.getAuthToken();
    if (!token) return { success: false, status: 'failed', error: 'Authentication expired' };

    for (let i = 0; i < maxAttempts; i++) {
      try {
        const response = await fetch(
          `${this.getApiUrl('challenge-payment-status')}&ref=${encodeURIComponent(merchantReference)}`,
          {
            headers: { 'Authorization': `Bearer ${token}` }
          }
        );

        const data = await response.json();
        if (data.status === 'completed') {
          await this.syncWallet();
          return { success: true, status: 'completed', merchantReference };
        } else if (data.status === 'failed' || data.status === 'cancelled') {
          return { success: false, status: data.status, error: 'Payment was not completed' };
        }
      } catch (err) {
        console.warn('[PaymentGateway] Polling status check error:', err);
      }
      await new Promise(r => setTimeout(r, intervalMs));
    }

    return {
      success: false,
      status: 'pending',
      error: 'Payment verification is still pending on the network.'
    };
  }

  /**
   * Synchronizes wallet accounts & transactions from Supabase into local MMKV storage.
   */
  async syncWallet(userId?: string): Promise<WalletAccount | null> {
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const currentUserId = userId || session?.user?.id;
      if (!currentUserId) return null;

      const { data: walletRow } = await supabase
        .from('wallet_accounts')
        .select('*')
        .eq('user_id', currentUserId)
        .maybeSingle();

      if (walletRow) {
        const mappedWallet: WalletAccount = {
          userId: walletRow.user_id,
          currency: walletRow.currency || 'ETB',
          withdrawableBalance: parseFloat(walletRow.withdrawable_balance || 0),
          challengeWinnings: parseFloat(walletRow.challenge_winnings || 0),
          creatorRewards: parseFloat(walletRow.creator_rewards || 0),
          pendingRewards: parseFloat(walletRow.pending_rewards || 0),
          nuraPoints: parseInt(walletRow.nura_points || 250),
          xp: parseInt(walletRow.xp || 0),
          updatedAt: walletRow.updated_at || new Date().toISOString()
        };
        storage.set(WALLET_KEY, JSON.stringify(mappedWallet));
        return mappedWallet;
      }
    } catch (err) {
      console.warn('[PaymentGateway] Wallet sync failed:', err);
    }
    return null;
  }
}

export const paymentGateway = new PaymentGatewayService();
