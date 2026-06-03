import { NavLink } from 'react-router-dom';
import { useStore } from '../store';

const navItems = [
  { path: '/', label: '仪表盘', icon: '📊' },
  { path: '/relay', label: '交易中继', icon: '⚡' },
  { path: '/plans', label: '套餐升级', icon: '💎' },
  { path: '/docs', label: 'API 文档', icon: '📖' },
];

export default function Sidebar() {
  const { user, logout, apiKey } = useStore();

  return (
    <aside className="sidebar">
      <div className="sidebar-logo">
        ⚡ Tx<span>Relay</span>
      </div>

      <nav className="sidebar-nav">
        {navItems.map((item) => (
          <NavLink
            key={item.path}
            to={item.path}
            end={item.path === '/'}
            className={({ isActive }) => `nav-item${isActive ? ' active' : ''}`}
          >
            <span>{item.icon}</span>
            <span>{item.label}</span>
          </NavLink>
        ))}
      </nav>

      <div className="sidebar-footer">
        {user && (
          <div style={{ marginBottom: 12 }}>
            <div style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginBottom: 4 }}>
              {user.email || user.userId}
            </div>
            <span className={`tier-badge ${user.tier}`}>{user.tier}</span>
          </div>
        )}
        <button className="btn btn-outline" style={{ width: '100%' }} onClick={logout}>
          退出登录
        </button>
      </div>
    </aside>
  );
}
