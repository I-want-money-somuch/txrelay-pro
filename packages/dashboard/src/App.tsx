import { Routes, Route, Navigate } from 'react-router-dom';
import { useStore } from './store';
import Sidebar from './components/Sidebar';
import Dashboard from './pages/Dashboard';
import Relay from './pages/Relay';
import Plans from './pages/Plans';
import Docs from './pages/Docs';

export default function App() {
  const { apiKey } = useStore();

  if (!apiKey) {
    return (
      <Routes>
        <Route path="*" element={<LoginPage />} />
      </Routes>
    );
  }

  return (
    <div className="app-layout">
      <Sidebar />
      <main className="main-content">
        <Routes>
          <Route path="/" element={<Dashboard />} />
          <Route path="/relay" element={<Relay />} />
          <Route path="/plans" element={<Plans />} />
          <Route path="/docs" element={<Docs />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
    </div>
  );
}

function LoginPage() {
  const { setApiKey, setUser, apiKey } = useStore();
  const [keyInput, setKeyInput] = React.useState('');
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState('');

  // 如果已有 key 就尝试登录
  // 选择注册或输入已有 key

  return (
    <div className="auth-page">
      <div className="auth-card">
        <h1>🚀 欢迎使用 TxRelay Pro</h1>
        <p>高级交易中继服务 —— 输入你的 API Key 以继续</p>

        <div className="api-key-input">
          <input
            type="password"
            placeholder="输入 API Key (txr_...)"
            value={keyInput}
            onChange={(e) => setKeyInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                if (keyInput.startsWith('txr_')) {
                  setApiKey(keyInput);
                  setUser({ userId: 'user', tier: 'free', email: '' });
                } else {
                  setError('无效的 API Key 格式');
                }
              }
            }}
          />
          <button
            className="btn btn-primary"
            onClick={() => {
              if (keyInput.startsWith('txr_')) {
                setApiKey(keyInput);
                setUser({ userId: 'user', tier: 'free', email: '' });
              } else {
                setError('无效的 API Key 格式');
              }
            }}
          >
            登录
          </button>
        </div>

        {error && <p style={{ color: 'var(--red)', marginBottom: 16, fontSize: '0.9rem' }}>{error}</p>}

        <div style={{ textAlign: 'center', marginTop: 24 }}>
          <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem', marginBottom: 12 }}>
            还没有 API Key？
          </p>
          <a href="/api/v1/auth/register" className="btn btn-outline" style={{ display: 'inline-block' }}>
            免费注册
          </a>
        </div>
      </div>
    </div>
  );
}

import React from 'react';
