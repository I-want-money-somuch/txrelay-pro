export default function Docs() {
  return (
    <div>
      <div className="page-header">
        <h1>📖 API 文档</h1>
        <p>TxRelay Pro API 快速入门</p>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
        {/* 快速开始 */}
        <div className="card">
          <h3 style={{ marginBottom: 16 }}>🚀 快速开始</h3>
          <p style={{ color: 'var(--text-secondary)', marginBottom: 12 }}>
            所有 API 请求需要 Bearer Token 认证：
          </p>
          <div className="key-display" style={{ marginBottom: 16 }}>
            Authorization: Bearer txr_your_api_key_here
          </div>
          <p style={{ color: 'var(--text-secondary)' }}>
            基础 URL: <code style={{ color: 'var(--accent)' }}>https://api.txrelay.pro/api/v1</code>
          </p>
        </div>

        {/* 端点列表 */}
        <div className="card">
          <h3 style={{ marginBottom: 16 }}>📡 API 端点</h3>

          <div style={{ marginBottom: 24 }}>
            <h4 style={{ color: 'var(--green)', marginBottom: 8 }}>POST /relay</h4>
            <p style={{ color: 'var(--text-secondary)', marginBottom: 12 }}>提交单笔交易</p>
            <pre style={{
              background: 'var(--bg-secondary)',
              padding: 16,
              borderRadius: 'var(--radius-sm)',
              fontSize: '0.85rem',
              overflow: 'auto',
            }}>
{`{
  "chain": "ethereum",
  "to": "0x...",
  "data": "0x...",
  "value": "0.1",
  "hints": {
    "mevProtect": true,
    "fastMode": false,
    "flashbots": true
  }
}`}
            </pre>
          </div>

          <div style={{ marginBottom: 24 }}>
            <h4 style={{ color: 'var(--green)', marginBottom: 8 }}>POST /relay/bundle <span className="tier-badge pro">PRO</span></h4>
            <p style={{ color: 'var(--text-secondary)', marginBottom: 12 }}>提交交易捆绑（原子执行）</p>
            <pre style={{
              background: 'var(--bg-secondary)',
              padding: 16,
              borderRadius: 'var(--radius-sm)',
              fontSize: '0.85rem',
              overflow: 'auto',
            }}>
{`{
  "chain": "ethereum",
  "transactions": [
    { "to": "0x...", "data": "0x...", "value": "0" },
    { "to": "0x...", "data": "0x...", "value": "0" }
  ]
}`}
            </pre>
          </div>

          <div style={{ marginBottom: 24 }}>
            <h4 style={{ color: 'var(--green)', marginBottom: 8 }}>POST /relay/simulate</h4>
            <p style={{ color: 'var(--text-secondary)', marginBottom: 12 }}>模拟交易（Gas 估算 + MEV 检测）</p>
          </div>

          <div style={{ marginBottom: 24 }}>
            <h4 style={{ color: 'var(--green)', marginBottom: 8 }}>GET /relay/status/:txHash</h4>
            <p style={{ color: 'var(--text-secondary)' }}>查询交易状态</p>
          </div>
        </div>

        {/* CLI */}
        <div className="card">
          <h3 style={{ marginBottom: 16 }}>💻 CLI 工具</h3>
          <pre style={{
            background: 'var(--bg-secondary)',
            padding: 16,
            borderRadius: 'var(--radius-sm)',
            fontSize: '0.85rem',
            overflow: 'auto',
          }}>
{`# 安装
npm install -g @txrelay/cli

# 设置 API Key
export TXRELAY_API_KEY=txr_your_key

# 发送交易
txrelay relay send -c ethereum -t 0x... -d 0x... --mev-protect

# 查看套餐
txrelay billing plans

# 升级
txrelay billing upgrade --to pro`}
          </pre>
        </div>
      </div>
    </div>
  );
}
