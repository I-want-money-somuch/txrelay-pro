import { useState } from 'react';
import { useStore } from '../store';

export default function Relay() {
  const { apiKey } = useStore();
  const [chain, setChain] = useState('ethereum');
  const [to, setTo] = useState('');
  const [data, setData] = useState('');
  const [value, setValue] = useState('0');
  const [mevProtect, setMevProtect] = useState(false);
  const [result, setResult] = useState<any>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async () => {
    setLoading(true);
    setResult(null);

    try {
      const res = await fetch('/api/v1/relay', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          chain,
          to,
          data,
          value,
          hints: { mevProtect },
        }),
      });

      const json = await res.json();
      setResult(json);
    } catch (err: any) {
      setResult({ success: false, error: err.message });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div>
      <div className="page-header">
        <h1>⚡ 交易中继</h1>
        <p>提交交易到中继网络，获得最优执行</p>
      </div>

      <div className="card" style={{ maxWidth: 700 }}>
        <div className="card-header">
          <h3>交易参数</h3>
        </div>

        <div className="form-group">
          <label>链</label>
          <select value={chain} onChange={(e) => setChain(e.target.value)}>
            <option value="ethereum">Ethereum (ETH)</option>
            <option value="polygon">Polygon (MATIC)</option>
            <option value="arbitrum">Arbitrum (ETH)</option>
            <option value="optimism">Optimism (ETH)</option>
            <option value="base">Base (ETH)</option>
            <option value="bsc">BSC (BNB)</option>
          </select>
        </div>

        <div className="form-group">
          <label>目标地址 (To)</label>
          <input
            type="text"
            placeholder="0x..."
            value={to}
            onChange={(e) => setTo(e.target.value)}
          />
        </div>

        <div className="form-group">
          <label>Calldata</label>
          <input
            type="text"
            placeholder="0x..."
            value={data}
            onChange={(e) => setData(e.target.value)}
          />
        </div>

        <div className="form-group">
          <label>金额 (ETH)</label>
          <input
            type="text"
            placeholder="0"
            value={value}
            onChange={(e) => setValue(e.target.value)}
          />
        </div>

        <div className="form-group" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <input
            type="checkbox"
            id="mev"
            checked={mevProtect}
            onChange={(e) => setMevProtect(e.target.checked)}
            style={{ width: 'auto' }}
          />
          <label htmlFor="mev" style={{ margin: 0, cursor: 'pointer' }}>
            🛡️ 启用 MEV 保护
          </label>
        </div>

        <button
          className="btn btn-primary"
          onClick={handleSubmit}
          disabled={loading || !to || !data}
          style={{ width: '100%', marginTop: 8 }}
        >
          {loading ? '提交中...' : '🚀 提交交易'}
        </button>

        {result && (
          <div style={{ marginTop: 20, padding: 16, background: 'var(--bg-secondary)', borderRadius: 'var(--radius-sm)' }}>
            {result.success ? (
              <>
                <p style={{ color: 'var(--green)', fontWeight: 600 }}>✅ 交易已提交</p>
                <div className="key-display" style={{ marginTop: 8 }}>
                  {result.txHash}
                </div>
                <p style={{ marginTop: 8, color: 'var(--text-secondary)', fontSize: '0.85rem' }}>
                  中继方式: {result.relayedVia} | 预计入块: {result.estimatedInclusion}s
                </p>
              </>
            ) : (
              <p style={{ color: 'var(--red)' }}>
                ❌ {result.error || result.message || '提交失败'}
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
