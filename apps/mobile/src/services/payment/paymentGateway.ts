import * as WebBrowser from 'expo-web-browser';
import * as Linking from 'expo-linking';
import { supabase } from '../supabase/client';
import { storage } from '../../storage/mmkv';
import { WalletAccount, WalletTransaction } from '../../types/communityTypes';

const WALLET_KEY = 'nuracare_user_wallet';
const TRANSACTIONS_KEY = 'nuracare_user_transactions';

const API_BASE_URL = process.env.EXPO_PUBLIC_API_URL || 'https://nuracare.pro.et';

export interface ChapaBank {
  id: number | string;
  name: string;
  acct_length?: number;
  is_active?: boolean;
  currency?: string;
}

export interface PaymentCapabilities {
  gateway: 'chapa';
  configured: boolean;
  mode: 'test' | 'live' | 'unconfigured';
  complianceApproved: boolean;
  paymentsAvailable: boolean;
  transfersEnabled: boolean;
  currency: string;
}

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
   * Initializes a Chapa hosted checkout session for NuraCare Subscription.
   */
  async initiateSubscriptionCheckout(planId: 'plus' | 'premium'): Promise<PaymentInitResult> {
    const token = await this.getAuthToken();
    if (!token) return { success: false, error: 'User is not authenticated. Please log in.' };

    const returnUrl = Linking.createURL('/subscription-return');

    try {
      const response = await fetch(this.getApiUrl('chapa-checkout'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ planId, returnUrl })
      });

      const data = await response.json();
      if (!response.ok || !data.checkoutUrl) {
        return { success: false, error: data.error || 'Failed to initialize subscription checkout' };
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
   * Requests an outward bank withdrawal via Chapa Transfers API.
   */
  async requestWithdrawal(params: {
    amount: number;
    bankCode: string;
    bankName: string;
    accountNumber: string;
    accountName: string;
  }): Promise<{ success: boolean; status?: string; reference?: string; error?: string }> {
    const token = await this.getAuthToken();
    if (!token) return { success: false, error: 'User is not authenticated. Please log in.' };

    try {
      const response = await fetch(this.getApiUrl('wallet-withdraw'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify(params)
      });

      const data = await response.json();
      if (!response.ok || !data.success) {
        return { success: false, error: data.error || 'Withdrawal request could not be processed' };
      }

      await this.syncWallet();
      return { success: true, status: data.status, reference: data.reference };
    } catch (err: any) {
      return { success: false, error: err.message || 'Network error requesting withdrawal' };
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
   * Queries gateway capabilities & compliance gate state.
   */
  async getCapabilities(): Promise<PaymentCapabilities | null> {
    try {
      const response = await fetch(this.getApiUrl('capabilities'));
      if (!response.ok) return null;
      return await response.json();
    } catch {
      return null;
    }
  }

  /**
   * Lists Chapa-supported transfer banks/wallets from GET /v1/banks.
   */
  async getSupportedBanks(): Promise<ChapaBank[]> {
    try {
      const response = await fetch(this.getApiUrl('chapa-banks'));
      if (!response.ok) return [];
      const data = await response.json();
      const list = Array.isArray(data?.data) ? data.data : Array.isArray(data) ? data : [];
      return list.filter((b: any) => b && (b.is_active === undefined || b.is_active));
    } catch {
      return [];
    }
  }

  /**
   * Permanently deletes the authenticated user's account and health records via server endpoint.
   */
  async deleteAccount(): Promise<{ success: boolean; error?: string }> {
    const token = await this.getAuthToken();
    if (!token) {
      return { success: false, error: 'You must be signed in to permanently delete a cloud account.' };
    }

    try {
      const response = await fetch(`${API_BASE_URL}/api/delete-account`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`,
        },
      });
      const data = await response.json();
      if (!response.ok || !data.success) {
        return { success: false, error: data.error || 'Server account deletion failed' };
      }
      storage.delete(WALLET_KEY);
      storage.delete(TRANSACTIONS_KEY);
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err.message || 'Network error deleting account' };
    }
  }

  /**
   * Fetches the user's transaction history from Supabase.
   */
  async getTransactionHistory(limit: number = 50): Promise<WalletTransaction[]> {
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session?.user?.id) return [];

      const { data, error } = await supabase
        .from('wallet_transactions')
        .select('*')
        .eq('user_id', session.user.id)
        .order('created_at', { ascending: false })
        .limit(limit);

      if (error) {
        console.warn('[PaymentGateway] Failed to fetch transaction history:', error.message);
        return [];
      }

      const mapTxType = (t: string): WalletTransaction['type'] => {
        if (t === 'prize_payout' || t === 'payout') return 'payout';
        if (t === 'stake_entry' || t === 'entry_fee') return 'entry_fee';
        if (t === 'deposit' || t === 'creator_reward' || t === 'points_credit' || t === 'refund' || t === 'withdrawal') {
          return t;
        }
        return 'points_credit';
      };

      const mapped: WalletTransaction[] = (data || []).map((row: any) => ({
        id: row.id,
        userId: row.user_id || session.user.id,
        type: mapTxType(row.type),
        amount: parseFloat(row.amount || 0),
        currency: row.currency || 'ETB',
        challengeId: row.challenge_id || undefined,
        status: row.status || 'completed',
        referenceId: row.reference_id || row.id,
        notes: row.notes || undefined,
        createdAt: row.created_at || new Date().toISOString(),
      }));

      storage.set(TRANSACTIONS_KEY, JSON.stringify(mapped));
      return mapped;
    } catch (err) {
      console.warn('[PaymentGateway] Transaction history fetch failed:', err);
      const cached = storage.getString(TRANSACTIONS_KEY);
      return cached ? JSON.parse(cached) : [];
    }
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
