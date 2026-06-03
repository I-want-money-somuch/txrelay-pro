import { useState } from 'react';
import { useStore } from '../store';

const plans = [
  {
    id: 'free', name: '免费版', price: '$0', period: '永久免费',
    features: ['每日 100 笔交易', '以太坊 & Polygon', '公开 Mempool 中继', '社区支持'],
    highlighted: false,
  },
  {
    id: 'pro', name: '专业版', price: '$49', period: '/月',
    features: ['每日 5,000 笔', '6 条链', '私有中继 & Flashbots', 'MEV 保护', '捆绑(10笔)', '优先 Gas', '4h SLA'],
    highlighted: true,
  },
  {
    id: 'enterprise', name: '企业版', price: '$499', period: '/月',
    features: ['无限交易量', '全部 9+ 链', '私有中继池', '高级 MEV', '捆绑(50笔)', '专属 RPC', '15min SLA'],
    highlighted: false,
  },
];

const paymentMethods = [
  { id: 'stripe', name: 'Visa / Mastercard', icon: '💳', desc: '信用卡/借记卡' },
  { id: 'paypal', name: 'PayPal', icon: '🅿️', desc: '全球 PayPal 支付' },
  { id: 'wechat', name: '微信支付', icon: '💚', desc: '微信扫码支付' },
];

export default function Plans() {
  const { user, apiKey } = useStore();
  const currentTier = user?.tier || 'free';
  const [selectedGateway, setSelectedGateway] = useState('stripe');
  const [checkoutUrl, setCheckoutUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleUpgrade = async (tier: string) => {
    if (tier === currentTier || tier === 'free') return;
    setLoading(true);

    try {
      const res = await fetch('/api/v1/billing/checkout', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({ tier, gateway: selectedGateway }),
      });

      const data = await res.json();
      if (data.checkoutUrl) {
        setCheckoutUrl(data.checkoutUrl);
        // In production: redirect to payment page
        window.open(data.checkoutUrl, '_blank');
      }
    } catch (err) {
      console.error('Checkout error:', err);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div>
      <div className="page-header">
        <h1>💎 套餐升级</h1>
        <p>选择适合你的套餐，支持多种支付方式</p>
      </div>

      {/* Payment method selector */}
      <div className="card" style={{ marginBottom: 24 }}>
        <h3 style={{ marginBottom: 12 }}>💳 支付方式</h3>
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
          {paymentMethods.map((pm) => (
            <button
              key={pm.id}
              className={`btn ${selectedGateway === pm.id ? 'btn-primary' : 'btn-outline'}`}
              onClick={() => setSelectedGateway(pm.id)}
              style={{ display: 'flex', alignItems: 'center', gap: 8 }}
            >
              <span style={{ fontSize: '1.2rem' }}>{pm.icon}</span>
              <div style={{ textAlign: 'left' }}>
                <div style={{ fontWeight: 600 }}>{pm.name}</div>
                <div style={{ fontSize: '0.75rem', opacity: 0.7 }}>{pm.desc}</div>
              </div>
            </button>
          ))}
        </div>
      </div>

      {/* Plan cards */}
      <div className="plans-grid">
        {plans.map((plan) => (
          <div key={plan.id} className={`plan-card ${plan.highlighted ? 'highlighted' : ''}`}>
            <div className="plan-name">{plan.name}</div>
            <div className="plan-price">{plan.price}<span>{plan.period}</span></div>
            <div className="plan-period">
              {plan.id === 'pro' && '年付 $470/年（省 20%）'}
              {plan.id === 'enterprise' && '年付 $4,790/年（省 20%）'}
            </div>

            {plan.id === currentTier ? (
              <button className="btn btn-outline" style={{ width: '100%', marginBottom: 24 }} disabled>
                ✅ 当前套餐
              </button>
            ) : (
              <button
                className={`btn ${plan.highlighted ? 'btn-primary' : 'btn-outline'}`}
                style={{ width: '100%', marginBottom: 24 }}
                onClick={() => handleUpgrade(plan.id)}
                disabled={loading || plan.id === 'free'}
              >
                {loading ? '处理中...' : plan.id === 'free' ? '—' : `用 ${paymentMethods.find(p => p.id === selectedGateway)?.name} 支付`}
              </button>
            )}

            <ul className="plan-features">
              {plan.features.map((f) => <li key={f}>{f}</li>)}
            </ul>
          </div>
        ))}
      </div>

      {/* Staking discount */}
      <div className="card" style={{ marginTop: 32 }}>
        <div className="card-header"><h3>💰 质押折扣</h3></div>
        <p style={{ color: 'var(--text-secondary)', marginBottom: 16 }}>
          质押 ETH 获得手续费折扣：每 1 ETH = 1% 折扣，最高 50%
        </p>
        <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
          <div className="stat-value" style={{ fontSize: '1.5rem' }}>1 ETH</div>
          <div style={{ color: 'var(--text-muted)' }}>=</div>
          <div className="stat-value" style={{ fontSize: '1.5rem', color: 'var(--green)' }}>1% 折扣</div>
        </div>
      </div>

      {checkoutUrl && (
        <div className="card" style={{ marginTop: 24, background: 'var(--bg-secondary)' }}>
          <p style={{ color: 'var(--green)' }}>✅ 支付页面已在新窗口打开</p>
          <a href={checkoutUrl} target="_blank" rel="noopener" className="btn btn-primary" style={{ marginTop: 8 }}>
            重新打开支付页面 →
          </a>
        </div>
      )}
    </div>
  );
}
