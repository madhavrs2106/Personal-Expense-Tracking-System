import React from 'react';

export default function MetricCard({ title, amount, icon: Icon, color, subtitle, badge, prefix = '₹', onClick }) {
  const interactive = typeof onClick === 'function';

  return (
    <div
      className={`glass-card${interactive ? ' metric-card-interactive' : ''}`}
      style={{ position: 'relative', overflow: 'hidden' }}
      onClick={onClick}
      role={interactive ? 'button' : undefined}
      tabIndex={interactive ? 0 : undefined}
      aria-label={interactive ? `${title} — click to open` : undefined}
      onKeyDown={interactive ? (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onClick();
        }
      } : undefined}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '12px' }}>
        <span style={{ fontSize: '13px', fontWeight: '500', color: 'var(--text-muted)' }}>{title}</span>
        {Icon && (
          <div style={{
            background: `${color}20`,
            padding: '10px',
            borderRadius: '12px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center'
          }}>
            <Icon size={20} color={color} />
          </div>
        )}
      </div>

      <div className="metric-value" style={{ fontSize: '26px', fontWeight: '700', color: 'var(--text-main)', marginBottom: '6px' }}>
        {prefix}{typeof amount === 'number' ? amount.toLocaleString('en-IN') : '0'}
      </div>

      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        {subtitle && <span style={{ fontSize: '12px', color: 'var(--text-dim)' }}>{subtitle}</span>}
        {badge && <span className={`badge badge-${badge.type}`}>{badge.text}</span>}
      </div>
    </div>
  );
}
