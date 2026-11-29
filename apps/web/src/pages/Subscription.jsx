import React, { useState, useEffect } from 'react';
import * as Icons from 'lucide-react';
import { showToast } from '@/lib/utils';
import { supabase } from '@/lib/supabase';

export default function SubscriptionPage({ profile, onBack, onNavigateEnterprise }) {
  const [loading, setLoading] = useState(false);
  const [paymentModal, setPaymentModal] = useState({ isOpen: false, planId: null });
  const [pollingRef, setPollingRef] = useState(null);
  const [paymentStatus, setPaymentStatus] = useState(null); // 'polling' | 'completed' | 'failed'

  // Clean up polling on unmount
  useEffect(() => () => { if (pollingRef) clearTimeout(pollingRef); }, [pollingRef]);

  const handleCheckout = async (planId) => {
    setLoading(true);
    setPaymentStatus(null);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session?.access_token) {
        showToast('Please sign in to subscribe.', 'error');
        return;
      }

      const res = await fetch(`/api/payment?action=chapa-checkout`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${session.access_token}`
        },
        body: JSON.stringify({
          planId,
          returnUrl: window.location.origin + '/subscription-return'
        })
      });

      const data = await res.json();
      if (!res.ok || !data.checkoutUrl) {
        throw new Error(data.error || 'Failed to initialize checkout');
      }

      // Open Chapa hosted checkout
      window.location.href = data.checkoutUrl;
    } catch (e) {
      console.error(e);
      showToast(`Payment failed: ${e.message}`, 'error');
    } finally {
      setLoading(false);
      setPaymentModal({ isOpen: false, planId: null });
    }
  };

  const cardStyle = {
    flex: 1,
    minWidth: 220,
    maxWidth: 280,
    padding: 24,
    display: 'flex',
    flexDirection: 'column',
    border: '1px solid var(--border)',
    borderRadius: 24,
    background: 'var(--bg)',
    height: '100%'
  };

  const activeCardStyle = {
    ...cardStyle,
    border: '2px solid var(--green)',
    background: 'var(--bg)',
    position: 'relative'
  };

  return (
    <div className="page active" style={{ display: 'flex', flexDirection: 'column', height: '100%', overflow: 'auto', padding: 24 }}>
      <div className="page-header" style={{ display: 'flex', alignItems: 'center', gap: 16, flexShrink: 0, marginBottom: 24 }}>
        <button onClick={onBack} style={{ background: 'var(--bg)', border: '1px solid var(--border)', cursor: 'pointer', padding: 8, borderRadius: '50%', color: 'var(--text)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <Icons.ArrowLeft size={20}/>
        </button>
        <div>
          <h1 className="page-title" style={{ margin: 0, fontSize: 24 }}>NuraCare Plans</h1>
          <p className="page-subtitle" style={{ margin: 0, fontSize: 14 }}>Choose the plan that fits your health journey</p>
        </div>
      </div>

      <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', justifyContent: 'center', alignItems: 'stretch' }}>
        {/* Free Plan */}
        <div style={cardStyle}>
          <h3 style={{ margin: '0 0 8px 0', fontSize: 20 }}>Basic</h3>
          <div style={{ marginBottom: 24 }}>
            <span style={{ fontSize: 36, fontWeight: 800 }}>Free</span>
          </div>
          <div style={{ flex: 1, marginBottom: 32 }}>
            {['AI Chat Access', 'Daily Check-ins', 'Local Content'].map((f, j) => (
              <div key={j} style={{ display: 'flex', alignItems: 'flex-start', gap: 12, marginBottom: 12, fontSize: 14 }}>
                <Icons.CheckCircle2 size={18} color="var(--green)" style={{ flexShrink: 0, marginTop: 2 }} /> {f}
              </div>
            ))}
          </div>
          <button style={{ width: '100%', padding: 14, borderRadius: 12, border: 'none', fontWeight: 600, background: 'var(--border)', color: 'var(--text-muted)' }} disabled>
            Current Plan
          </button>
        </div>

        {/* Plus Plan */}
        <div style={cardStyle}>
          <h3 style={{ margin: '0 0 8px 0', fontSize: 20 }}>Plus</h3>
          <div style={{ marginBottom: 24 }}>
            <span style={{ fontSize: 36, fontWeight: 800 }}>150 ETB</span>
            <span style={{ color: 'var(--text-muted)', display: 'block', fontSize: 14 }}>/month</span>
          </div>
          <div style={{ flex: 1, marginBottom: 32 }}>
            {['Unlimited Chat', 'Full Health History', 'Priority Support'].map((f, j) => (
              <div key={j} style={{ display: 'flex', alignItems: 'flex-start', gap: 12, marginBottom: 12, fontSize: 14 }}>
                <Icons.CheckCircle2 size={18} color="var(--green)" style={{ flexShrink: 0, marginTop: 2 }} /> {f}
              </div>
            ))}
          </div>
          <button onClick={() => setPaymentModal({ isOpen: true, planId: 'plus' })} style={{ width: '100%', padding: 14, borderRadius: 12, border: '1px solid var(--green)', fontWeight: 600, cursor: 'pointer', background: 'transparent', color: 'var(--green)', transition: 'all 0.2s' }}>
            Upgrade to Plus
          </button>
        </div>

        {/* Premium Plan */}
        <div style={activeCardStyle}>
          <div style={{ position: 'absolute', top: -12, left: '50%', transform: 'translateX(-50%)', background: 'var(--green)', color: 'white', padding: '4px 16px', borderRadius: 20, fontSize: 12, fontWeight: 'bold', whiteSpace: 'nowrap', zIndex: 10 }}>RECOMMENDED</div>
          <h3 style={{ margin: '0 0 8px 0', fontSize: 20 }}>Premium</h3>
          <div style={{ marginBottom: 24 }}>
            <span style={{ fontSize: 36, fontWeight: 800 }}>300 ETB</span>
            <span style={{ color: 'var(--text-muted)', display: 'block', fontSize: 14 }}>/month</span>
          </div>
          <div style={{ flex: 1, marginBottom: 32 }}>
            {['Unlimited Chat', 'Priority Support', 'Full Health History', 'Dietary Coaching', 'Wearable Sync'].map((f, j) => (
              <div key={j} style={{ display: 'flex', alignItems: 'flex-start', gap: 12, marginBottom: 12, fontSize: 14 }}>
                <Icons.CheckCircle2 size={18} color="var(--green)" style={{ flexShrink: 0, marginTop: 2 }} /> {f}
              </div>
            ))}
          </div>
          <button onClick={() => setPaymentModal({ isOpen: true, planId: 'premium' })} style={{ width: '100%', padding: 14, borderRadius: 12, border: 'none', fontWeight: 600, cursor: 'pointer', background: 'var(--green)', color: 'white', transition: 'all 0.2s' }}>
            Upgrade to Premium
          </button>
        </div>

        {/* Enterprise Plan */}
        <div style={cardStyle}>
          <h3 style={{ margin: '0 0 8px 0', fontSize: 20 }}>Enterprise</h3>
          <div style={{ marginBottom: 24 }}>
            <span style={{ fontSize: 36, fontWeight: 800 }}>Custom</span>
          </div>
          <div style={{ flex: 1, marginBottom: 32 }}>
            {['B2B Portal Access', 'Employee Health Tracking', 'Custom Analytics', 'Dedicated Manager'].map((f, j) => (
              <div key={j} style={{ display: 'flex', alignItems: 'flex-start', gap: 12, marginBottom: 12, fontSize: 14 }}>
                <Icons.CheckCircle2 size={18} color="var(--text-muted)" style={{ flexShrink: 0, marginTop: 2 }} /> {f}
              </div>
            ))}
          </div>
          <button onClick={() => showToast('Enterprise plans require a custom setup. Please contact sales at enterprise@nuracare.com', 'success')} style={{ width: '100%', padding: 14, borderRadius: 12, border: '1px solid var(--text)', fontWeight: 600, cursor: 'pointer', background: 'transparent', color: 'var(--text)' }}>
            Contact Sales
          </button>
        </div>
      </div>

      {/* Payment Modal */}
      {paymentModal.isOpen && (
        <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(0,0,0,0.6)', backdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 9999, padding: 24, animation: 'fadeIn 0.2s ease-out' }}>
          <div style={{ background: 'var(--white)', padding: 32, borderRadius: 24, width: '100%', maxWidth: 420, boxShadow: '0 20px 40px rgba(0,0,0,0.1)', display: 'flex', flexDirection: 'column' }}>
            
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
              <h2 style={{ margin: 0, fontSize: 22, color: 'var(--text)', fontWeight: 700 }}>Select Payment</h2>
              <button onClick={() => !loading && setPaymentModal({ isOpen: false, planId: null })} style={{ background: 'var(--bg)', border: 'none', cursor: 'pointer', borderRadius: '50%', padding: 8, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <Icons.X size={20} color="var(--text-muted)" />
              </button>
            </div>
            
            <p style={{ color: 'var(--text-muted)', marginBottom: 28, lineHeight: 1.6, fontSize: 15 }}>
              You are upgrading to the <strong style={{ color: 'var(--green)' }}>{paymentModal.planId === 'plus' ? 'Plus' : 'Premium'}</strong> plan.
            </p>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              <button 
                onClick={() => handleCheckout(paymentModal.planId)} 
                disabled={loading} 
                style={{ width: '100%', padding: '16px 20px', borderRadius: 16, border: 'none', fontWeight: 600, cursor: loading ? 'not-allowed' : 'pointer', background: 'var(--green)', color: 'white', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 12, fontSize: 16, transition: 'all 0.2s' }}
              >
                {loading ? <Icons.Loader className="spin" size={20} /> : <Icons.CreditCard size={20} />}
                Continue with Chapa
              </button>
              <p style={{ fontSize: 12, color: 'var(--text-muted)', textAlign: 'center', margin: 0 }}>
                You will be redirected to Chapa's secure checkout page.
              </p>
            </div>
            
          </div>
        </div>
      )}
    </div>
  );
}
