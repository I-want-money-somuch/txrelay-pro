import { useEffect, useState } from 'react';
import { useStore } from '../store';

interface Stats {
  tier: string;
  totalTx: number;
  successfulTx: number;
  todayRemaining: number | string;
}

export default function Dashboard() {
  const { apiKey, user } = useStore();
  const [stats, setStats] = useState<Stats | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch('/api/v1/auth/usage', {
      headers: { Authorization: `Bearer ${apiKey}` },
    })
      .then((r) => r.json())
      .then(setStats)
      .finally(() => setLoading(false));
  }, [apiKey]);

  if (loading) {
    return (
      <div className="page-header">
        <p style={{ color: 'var(--text-muted)' }}>加载中...</p>
      </div>
    );
  }

  return (
    <div>
      <div className="page-header">
        <h1>📊 仪表盘</h1>
        <p>欢迎回来！以下是你的交易概览</p>
      </div>

      <div className="stats-grid">
        <div className="card">
          <div className="card-header">
            <h3>套餐等级</h3>
            <span className={`tier-badge ${user?.tier || 'free'}`}>
              {user?.tier?.toUpperCase() || 'FREE'}
            </span>
          </div>
          <div className="stat-value">
            {user?.tier === 'free' ? '免费版' : user?.tier === 'pro' ? '专业版' : '企业版'}
          </div>
          <div className="stat-label">当前订阅</div>
        </div>

        <div className="card">
          <div className="card-header">
            <h3>今日交易</h3>
          </div>
          <div className="stat-value">{stats?.totalTx ?? 0}</div>
          <div className="stat-label">成功: {stats?.successfulTx ?? 0}</div>
        </div>

        <div className="card">
          <div className="card-header">
            <h3>今日剩余</h3>
          </div>
          <div className="stat-value">
            {stats?.todayRemaining === '无限' || stats?.todayRemaining === Infinity
              ? '∞'
              : stats?.todayRemaining ?? 0}
          </div>
          <div className="stat-label">笔交易可用</div>
        </div>

        <div className="card">
          <div className="card-header">
            <h3>MEV 保护</h3>
          </div>
          <div className="stat-value" style={{ color: user?.tier !== 'free' ? 'var(--green)' : 'var(--text-muted)' }}>
            {user?.tier !== 'free' ? '✅ 已启用' : '🔒 升级解锁'}
          </div>
          <div className="stat-label">防抢跑 & 防三明治</div>
        </div>
      </div>

      <div className="grid-2">
        <div className="card">
          <div className="card-header">
            <h3>最近交易</h3>
          </div>
          <table className="data-table">
            <thead>
              <tr>
                <th>TxHash</th>
                <th>状态</th>
                <th>链</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td colSpan={3} style={{ color: 'var(--text-muted)', textAlign: 'center', padding: '40px 0' }}>
                  暂无交易记录。使用 CLI 或 API 开始中继！
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <div className="card">
          <div className="card-header">
            <h3>快捷操作</h3>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <a href="/relay" className="btn btn-primary" style={{ justifyContent: 'center' }}>
              ⚡ 提交交易
            </a>
            <a href="/plans" className="btn btn-outline" style={{ justifyContent: 'center' }}>
              💎 升级套餐
            </a>
            <a href="/docs" className="btn btn-outline" style={{ justifyContent: 'center' }}>
              📖 查看文档
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}
