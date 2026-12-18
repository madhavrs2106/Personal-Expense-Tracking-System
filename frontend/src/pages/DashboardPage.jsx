import React, { useState, useEffect, useContext } from 'react';
import API from '../services/api';
import MetricCard from '../components/MetricCard';
import AddTransactionModal from '../components/AddTransactionModal';
import { AuthContext } from '../context/AuthContext';
import {
  TrendingUp, TrendingDown, PiggyBank, AlertTriangle, Plus, Sparkles,
  PieChart as PieIcon, BarChart3, ArrowUpRight, Wallet, CalendarDays,
  RefreshCw, ChevronDown, ChevronUp, Pencil, Check, X
} from 'lucide-react';
import {
  ResponsiveContainer, AreaChart, Area, XAxis, YAxis, Tooltip, CartesianGrid,
  PieChart, Pie, Cell, Sector
} from 'recharts';

const COLORS = ['#6366f1', '#a855f7', '#ec4899', '#f59e0b', '#10b981', '#06b6d4', '#8b5cf6'];
const PERIOD_OPTIONS = [
  { label: '3M', months: 3 },
  { label: '6M', months: 6 },
  { label: '12M', months: 12 },
  { label: 'All', months: null }
];
const BUDGET_FILTERS = [
  { key: 'all', label: 'All' },
  { key: 'track', label: 'On track' },
  { key: 'near', label: 'Near limit' },
  { key: 'over', label: 'Over limit' }
];

const roundPercentage = (spent, limit) => {
  if (!limit || limit <= 0) return 0;
  return Math.round(Math.min((Number(spent) / Number(limit)) * 100, 100) * 10) / 10;
};

const renderActiveSlice = (props) => {
  const { cx, cy, innerRadius, outerRadius, startAngle, endAngle, fill } = props;
  return (
    <Sector
      cx={cx}
      cy={cy}
      innerRadius={innerRadius}
      outerRadius={outerRadius + 8}
      startAngle={startAngle}
      endAngle={endAngle}
      fill={fill}
    />
  );
};

export default function DashboardPage() {
  const { user, navigateTo } = useContext(AuthContext);
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [lastUpdated, setLastUpdated] = useState(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [anomalies, setAnomalies] = useState([]);
  const [showAnomalyDetails, setShowAnomalyDetails] = useState(false);
  const [selectedPeriod, setSelectedPeriod] = useState('All');
  const [selectedMonth, setSelectedMonth] = useState(null);
  const [visibleSeries, setVisibleSeries] = useState({ income: true, expense: true });
  const [hoveredSlice, setHoveredSlice] = useState(null);
  const [pinnedSlice, setPinnedSlice] = useState(null);
  const [budgetFilter, setBudgetFilter] = useState('all');
  const [categoryView, setCategoryView] = useState('month');
  const [editingBudgets, setEditingBudgets] = useState(null);
  const [savingBudgets, setSavingBudgets] = useState(false);
  const [budgetError, setBudgetError] = useState('');

  const fetchDashboard = async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    try {
      const res = await API.get('/dashboard/summary');
      setSummary(res.data);
      const anomRes = await API.get('/ml/anomalies');
      setAnomalies(anomRes.data.items || []);
      setLastUpdated(new Date());
    } catch (err) {
      console.error("Failed to load dashboard summary", err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    fetchDashboard();
  }, []);

  if (loading) {
    return (
      <div className="container" style={{ textAlign: 'center', paddingTop: '80px' }}>
        <Sparkles size={36} className="gradient-text" style={{ animation: 'spin 2s linear infinite' }} />
        <p style={{ marginTop: '12px', color: 'var(--text-muted)' }}>Loading AI Financial Insights...</p>
      </div>
    );
  }

  const allTrends = summary?.monthly_trends || [];
  const periodMonths = PERIOD_OPTIONS.find((p) => p.label === selectedPeriod)?.months;
  const trends = periodMonths ? allTrends.slice(-periodMonths) : allTrends;
  const focusedTrend = trends.find((t) => t.month === selectedMonth)
    || (trends.length > 0 ? trends[trends.length - 1] : null);
  const focusedMonth = focusedTrend?.month;

  // X-axis shows at most 6 vertical ticks/labels, evenly spaced including first and last.
  const trendTicks = (() => {
    if (trends.length <= 6) return trends.map((t) => t.month);
    const step = (trends.length - 1) / 5;
    const indices = new Set();
    for (let i = 0; i < 6; i += 1) indices.add(Math.round(i * step));
    return [...indices].sort((a, b) => a - b).map((i) => trends[i].month);
  })();

  const toggleSeries = (key) => {
    setVisibleSeries((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      if (!next.income && !next.expense) return prev;
      return next;
    });
  };

  const distribution = (
    categoryView === 'average'
      ? summary?.monthly_average_category_distribution
      : categoryView === 'month'
        ? summary?.current_month_category_distribution
        : summary?.category_distribution
  ) || [];
  const totalDistribution = distribution.reduce((sum, item) => sum + Number(item.amount || 0), 0);
  const activeSlice = pinnedSlice !== null ? pinnedSlice : hoveredSlice;
  const activeCategory = activeSlice !== null && distribution[activeSlice] ? distribution[activeSlice] : null;

  const budgetStatus = summary?.budget_status || [];
  const budgetCounts = {
    all: budgetStatus.length,
    track: budgetStatus.filter((b) => b.percentage < 75).length,
    near: budgetStatus.filter((b) => b.percentage >= 75 && b.percentage < 100).length,
    over: budgetStatus.filter((b) => b.percentage >= 100).length
  };
  const visibleBudgets = budgetStatus.filter((b) => {
    if (budgetFilter === 'track') return b.percentage < 75;
    if (budgetFilter === 'near') return b.percentage >= 75 && b.percentage < 100;
    if (budgetFilter === 'over') return b.percentage >= 100;
    return true;
  });

  const scrollToAnomalies = () => {
    if (anomalies.length === 0) return;
    setShowAnomalyDetails(true);
    setTimeout(() => {
      document.getElementById('anomaly-section')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 0);
  };

  const startEditBudgets = () => {
    setBudgetError('');
    const draft = {};
    budgetStatus.forEach((b) => {
      if (b.id !== undefined && b.id !== null) draft[b.id] = String(b.monthly_limit);
    });
    setEditingBudgets(draft);
  };

  const cancelEditBudgets = () => {
    setEditingBudgets(null);
    setBudgetError('');
  };

  const saveBudgets = async () => {
    if (!editingBudgets) return;
    const changed = [];
    for (const b of budgetStatus) {
      if (b.id === undefined || b.id === null) continue;
      const limit = Number(editingBudgets[b.id]);
      if (!Number.isFinite(limit) || limit <= 0) {
        setBudgetError(`Enter a valid monthly limit greater than 0 for ${b.category}.`);
        return;
      }
      if (limit !== Number(b.monthly_limit)) changed.push({ budget: b, limit });
    }

    if (changed.length === 0) {
      setEditingBudgets(null);
      return;
    }

    setSavingBudgets(true);
    setBudgetError('');
    try {
      const results = await Promise.all(
        changed.map(({ budget, limit }) =>
          API.put(`/budgets/${budget.id}`, { monthly_limit: limit }).then((res) => ({
            id: budget.id,
            limit: Number(res.data.monthly_limit)
          }))
        )
      );
      const savedById = Object.fromEntries(results.map((r) => [r.id, r.limit]));
      setSummary((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          budget_status: (prev.budget_status || []).map((item) => {
            if (!(item.id in savedById)) return item;
            const savedLimit = savedById[item.id];
            return {
              ...item,
              monthly_limit: savedLimit,
              percentage: savedLimit > 0 ? roundPercentage(item.spent, savedLimit) : 0
            };
          })
        };
      });
      setEditingBudgets(null);
    } catch (err) {
      console.error('Failed to update budget limits', err);
      setBudgetError('Could not update the budget limits. Please try again.');
    } finally {
      setSavingBudgets(false);
    }
  };

  return (
    <div className="container">
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '24px', flexWrap: 'wrap', gap: '16px' }}>
        <div>
          <h1 style={{ fontSize: '28px', fontWeight: '800' }}>
            Welcome back, <span className="gradient-text">{user?.full_name || 'User'}</span>
          </h1>
          <p style={{ color: 'var(--text-muted)', fontSize: '14px', marginTop: '4px' }}>
            Here is your financial overview and AI-driven expense insights.
          </p>
        </div>
        <div className="page-header-actions" style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
          {lastUpdated && (
            <span style={{ fontSize: '12px', color: 'var(--text-dim)' }}>
              Updated {lastUpdated.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
            </span>
          )}
          <button
            type="button"
            onClick={() => fetchDashboard(true)}
            disabled={refreshing}
            className="btn-secondary"
            title="Refresh dashboard data"
            style={{ opacity: refreshing ? 0.7 : 1 }}
          >
            <RefreshCw size={16} style={{ animation: refreshing ? 'spin 1s linear infinite' : 'none' }} />
            <span>{refreshing ? 'Refreshing...' : 'Refresh'}</span>
          </button>
          <button onClick={() => setIsModalOpen(true)} className="btn-primary">
            <Plus size={18} />
            <span>Add Transaction</span>
          </button>
        </div>
      </div>

      {/* Anomaly Alert Banner if anomalies detected */}
      {anomalies.length > 0 && (
        <div
          id="anomaly-section"
          style={{
            background: 'linear-gradient(135deg, rgba(239, 68, 68, 0.15), rgba(245, 158, 11, 0.15))',
            border: '1px solid rgba(239, 68, 68, 0.4)',
            borderRadius: 'var(--radius-lg)',
            padding: '16px 20px',
            marginBottom: '24px',
            scrollMarginTop: '90px'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
              <AlertTriangle size={24} color="#ef4444" />
              <div>
                <strong style={{ color: '#ef4444', fontSize: '15px' }}>⚠️ Spending Anomaly Detected</strong>
                <div style={{ fontSize: '13px', color: 'var(--text-muted)' }}>
                  {anomalies.length} transaction(s) exceed your normal daily spending threshold. Recent: "{anomalies[0].title}" (₹{Number(anomalies[0].amount).toLocaleString('en-IN')}).
                </div>
              </div>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
              <button
                type="button"
                onClick={() => setShowAnomalyDetails((v) => !v)}
                className="btn-secondary"
                style={{ fontSize: '13px' }}
              >
                {showAnomalyDetails ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                {showAnomalyDetails ? 'Hide Details' : `View Details (${anomalies.length})`}
              </button>
              <button
                type="button"
                onClick={() => navigateTo('ai-hub')}
                className="btn-secondary"
                style={{ fontSize: '13px', border: '1px solid rgba(239, 68, 68, 0.4)' }}
              >
                Review Anomalies <ArrowUpRight size={16} />
              </button>
            </div>
          </div>

          {showAnomalyDetails && (
            <div style={{
              marginTop: '14px',
              paddingTop: '12px',
              borderTop: '1px solid rgba(239, 68, 68, 0.25)',
              display: 'grid',
              gap: '8px'
            }}>
              {anomalies.map((a) => (
                <div
                  key={a.expense_id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '12px',
                    flexWrap: 'wrap',
                    fontSize: '13px',
                    background: 'rgba(0, 0, 0, 0.15)',
                    borderRadius: 'var(--radius-md)',
                    padding: '8px 12px'
                  }}
                >
                  <div>
                    <strong>{a.title}</strong>
                    <span style={{ color: 'var(--text-muted)' }}> · {a.category}</span>
                    {a.date && (
                      <span style={{ color: 'var(--text-dim)' }}>
                        {' '}· {new Date(a.date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}
                      </span>
                    )}
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <strong>₹{Number(a.amount).toLocaleString('en-IN')}</strong>
                    <span className="badge badge-danger">{a.severity || 'Flagged'}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Lifetime Metrics Row */}
      <div className="grid-3" style={{ marginBottom: '24px' }}>
        <MetricCard
          title="Lifetime Income"
          amount={summary?.total_income}
          icon={TrendingUp}
          color="#10b981"
          subtitle="All recorded income"
          badge={{ text: 'Lifetime', type: 'success' }}
          onClick={() => navigateTo('transactions')}
        />
        <MetricCard
          title="Lifetime Expenses"
          amount={summary?.total_expense}
          icon={TrendingDown}
          color="#ef4444"
          subtitle="All recorded expenses"
          badge={{ text: 'Lifetime', type: 'danger' }}
          onClick={() => navigateTo('transactions')}
        />
        <MetricCard
          title="Lifetime Net Savings"
          amount={summary?.net_savings}
          icon={PiggyBank}
          color="#6366f1"
          subtitle={`${summary?.savings_rate}% savings rate`}
          badge={{ text: `${summary?.savings_rate}% Saved`, type: 'info' }}
          onClick={() => navigateTo('ai-hub')}
        />
      </div>

      {/* Monthly Average Metrics Row */}
      <div className="grid-4" style={{ marginBottom: '24px' }}>
        <MetricCard
          title="Monthly Average Income"
          amount={summary?.monthly_average_income}
          icon={Wallet}
          color="#10b981"
          subtitle={`Across ${summary?.active_month_count || 0} active month(s)`}
          badge={{ text: 'Avg / Month', type: 'success' }}
          onClick={() => navigateTo('transactions')}
        />
        <MetricCard
          title="Monthly Average Expenses"
          amount={summary?.monthly_average_expense}
          icon={CalendarDays}
          color="#ef4444"
          subtitle={`Across ${summary?.active_month_count || 0} active month(s)`}
          badge={{ text: 'Avg / Month', type: 'danger' }}
          onClick={() => navigateTo('transactions')}
        />
        <MetricCard
          title="Monthly Average Net Savings"
          amount={summary?.monthly_average_net_savings}
          icon={PiggyBank}
          color="#6366f1"
          subtitle="Average net per active month"
          badge={{ text: 'Avg / Month', type: 'info' }}
          onClick={() => navigateTo('ai-hub')}
        />
        <MetricCard
          title="Spending Anomalies"
          amount={summary?.anomaly_count}
          prefix=""
          icon={AlertTriangle}
          color="#f59e0b"
          subtitle={anomalies.length > 0 ? 'Click to inspect flagged spikes' : 'Flagged spike expenses'}
          badge={{ text: summary?.anomaly_count > 0 ? 'Action Req' : 'Normal', type: summary?.anomaly_count > 0 ? 'warning' : 'success' }}
          onClick={anomalies.length > 0 ? scrollToAnomalies : undefined}
        />
      </div>

      {/* Charts Section */}
      <div className="grid-2" style={{ marginBottom: '24px' }}>
        {/* Income vs Expense Monthly Trend */}
        <div className="glass-card">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '12px', gap: '10px', flexWrap: 'wrap' }}>
            <h3 style={{ fontSize: '16px', fontWeight: '700', display: 'flex', alignItems: 'center', gap: '8px' }}>
              <BarChart3 size={18} color="var(--accent-primary)" />
              Monthly Income vs Expense Trend
            </h3>
            <div style={{ display: 'flex', gap: '4px' }}>
              {PERIOD_OPTIONS.map((opt) => (
                <button
                  key={opt.label}
                  type="button"
                  className={`filter-pill${selectedPeriod === opt.label ? ' active' : ''}`}
                  onClick={() => setSelectedPeriod(opt.label)}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Series toggles */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '8px', flexWrap: 'wrap' }}>
            <button
              type="button"
              className={`filter-pill${visibleSeries.income ? ' active' : ''}`}
              onClick={() => toggleSeries('income')}
              title="Toggle income series"
              style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', opacity: visibleSeries.income ? 1 : 0.55 }}
            >
              <span style={{ width: 8, height: 8, borderRadius: '50%', background: '#10b981' }} />
              Income
            </button>
            <button
              type="button"
              className={`filter-pill${visibleSeries.expense ? ' active' : ''}`}
              onClick={() => toggleSeries('expense')}
              title="Toggle expense series"
              style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', opacity: visibleSeries.expense ? 1 : 0.55 }}
            >
              <span style={{ width: 8, height: 8, borderRadius: '50%', background: '#ef4444' }} />
              Expense
            </button>
            <span style={{ fontSize: '11.5px', color: 'var(--text-dim)' }}>Click a month point or chip to inspect</span>
          </div>

          <div className="chart-box trend-chart-box" style={{ width: '100%', height: '230px' }}>
            {trends.length === 0 ? (
              <div style={{ height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-muted)', fontSize: '13px' }}>
                No monthly activity yet. Add a transaction to see trends.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart
                  data={trends}
                  onClick={(state) => {
                    if (state && state.activeLabel) setSelectedMonth(state.activeLabel);
                  }}
                >
                  <defs>
                    <linearGradient id="colorInc" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#10b981" stopOpacity={0.4}/>
                      <stop offset="95%" stopColor="#10b981" stopOpacity={0}/>
                    </linearGradient>
                    <linearGradient id="colorExp" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#ef4444" stopOpacity={0.4}/>
                      <stop offset="95%" stopColor="#ef4444" stopOpacity={0}/>
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border-color)" />
                  <XAxis
                    dataKey="month"
                    stroke="var(--text-muted)"
                    fontSize={12}
                    ticks={trendTicks}
                    interval={0}
                  />
                  <YAxis stroke="var(--text-muted)" fontSize={12} />
                  <Tooltip
                    contentStyle={{ background: 'var(--bg-primary)', border: '1px solid var(--border-color)', borderRadius: '8px' }}
                    formatter={(val) => [`₹${Number(val).toLocaleString('en-IN')}`]}
                  />
                  <Area
                    type="monotone"
                    dataKey="income"
                    stroke="#10b981"
                    fillOpacity={1}
                    fill="url(#colorInc)"
                    name="Income"
                    hide={!visibleSeries.income}
                    dot={{ r: 3 }}
                    activeDot={{ r: 5 }}
                  />
                  <Area
                    type="monotone"
                    dataKey="expense"
                    stroke="#ef4444"
                    fillOpacity={1}
                    fill="url(#colorExp)"
                    name="Expense"
                    hide={!visibleSeries.expense}
                    dot={{ r: 3 }}
                    activeDot={{ r: 5 }}
                  />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </div>

          {/* Month chips + selected month breakdown */}
          {trends.length > 0 && (
            <>
              <div className="chip-scroll" style={{ display: 'flex', gap: '6px', overflowX: 'auto', paddingBottom: '6px', marginTop: '10px' }}>
                {trends.map((t) => (
                  <button
                    key={t.month}
                    type="button"
                    className={`filter-pill${focusedMonth === t.month ? ' active' : ''}`}
                    onClick={() => setSelectedMonth(t.month)}
                    style={{ whiteSpace: 'nowrap' }}
                  >
                    {t.month}
                  </button>
                ))}
              </div>
              {focusedTrend && (
                <div style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
                  gap: '8px',
                  marginTop: '8px'
                }}>
                  <div style={{ background: 'var(--bg-primary)', border: '1px solid var(--border-color)', borderRadius: 'var(--radius-md)', padding: '8px 10px' }}>
                    <div style={{ fontSize: '11px', color: 'var(--text-dim)' }}>Income · {focusedTrend.month}</div>
                    <div style={{ fontSize: '14px', fontWeight: '700', color: '#10b981' }}>₹{Number(focusedTrend.income).toLocaleString('en-IN')}</div>
                  </div>
                  <div style={{ background: 'var(--bg-primary)', border: '1px solid var(--border-color)', borderRadius: 'var(--radius-md)', padding: '8px 10px' }}>
                    <div style={{ fontSize: '11px', color: 'var(--text-dim)' }}>Expense · {focusedTrend.month}</div>
                    <div style={{ fontSize: '14px', fontWeight: '700', color: '#ef4444' }}>₹{Number(focusedTrend.expense).toLocaleString('en-IN')}</div>
                  </div>
                  <div style={{ background: 'var(--bg-primary)', border: '1px solid var(--border-color)', borderRadius: 'var(--radius-md)', padding: '8px 10px' }}>
                    <div style={{ fontSize: '11px', color: 'var(--text-dim)' }}>Net · {focusedTrend.month}</div>
                    <div style={{
                      fontSize: '14px',
                      fontWeight: '700',
                      color: (focusedTrend.income - focusedTrend.expense) < 0 ? '#ef4444' : '#10b981'
                    }}>
                      ₹{(Number(focusedTrend.income) - Number(focusedTrend.expense)).toLocaleString('en-IN')}
                    </div>
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        {/* Category Distribution */}
        <div className="glass-card">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px', gap: '10px', flexWrap: 'wrap' }}>
            <h3 style={{ fontSize: '16px', fontWeight: '700', display: 'flex', alignItems: 'center', gap: '8px' }}>
              <PieIcon size={18} color="#c084fc" />
              Expense Category Distribution
            </h3>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
              {pinnedSlice !== null && (
                <button
                  type="button"
                  className="filter-pill"
                  onClick={() => setPinnedSlice(null)}
                  title="Clear selected slice"
                >
                  Clear selection
                </button>
              )}
              <select
                className="form-input"
                aria-label="Expense category distribution view"
                value={categoryView}
                onChange={(e) => {
                  setCategoryView(e.target.value);
                  setPinnedSlice(null);
                  setHoveredSlice(null);
                }}
                style={{ width: '160px', padding: '6px 10px', fontSize: '13px' }}
              >
                <option value="month">This Month</option>
                <option value="lifetime">Lifetime</option>
                <option value="average">Monthly Average</option>
              </select>
            </div>
          </div>
          <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginBottom: '10px' }}>
            {categoryView === 'average'
              ? `Average per active month (${summary?.active_month_count || 0} active month(s))`
              : categoryView === 'month'
                ? (summary?.current_month_label || 'This month')
                : 'All recorded expenses'}
          </div>

          {distribution.length === 0 ? (
            <div style={{ height: '260px', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-muted)', fontSize: '13px' }}>
              {categoryView === 'month' ? 'No expenses recorded this month.' : 'No expenses recorded yet.'}
            </div>
          ) : (
            <>
              <div className="chart-box donut-chart-box" style={{ position: 'relative', width: '100%', height: '250px' }}>
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={distribution}
                      cx="50%"
                      cy="50%"
                      innerRadius={64}
                      outerRadius={92}
                      paddingAngle={4}
                      dataKey="amount"
                      nameKey="category"
                      activeIndex={activeSlice !== null ? activeSlice : undefined}
                      activeShape={renderActiveSlice}
                      onMouseEnter={(_, index) => setHoveredSlice(index)}
                      onMouseLeave={() => setHoveredSlice(null)}
                      onClick={(_, index) => setPinnedSlice((prev) => (prev === index ? null : index))}
                      style={{ cursor: 'pointer', outline: 'none' }}
                    >
                      {distribution.map((entry, index) => (
                        <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip
                      contentStyle={{ background: 'var(--bg-primary)', border: '1px solid var(--border-color)', borderRadius: '8px' }}
                      formatter={(val) => [`₹${Number(val).toLocaleString('en-IN')}`]}
                    />
                  </PieChart>
                </ResponsiveContainer>

                {/* Interactive donut center label */}
                <div style={{
                  position: 'absolute',
                  top: '50%',
                  left: '50%',
                  transform: 'translate(-50%, -50%)',
                  width: '116px',
                  textAlign: 'center',
                  pointerEvents: 'none'
                }}>
                  <div style={{ fontSize: '10px', color: 'var(--text-dim)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {activeCategory ? activeCategory.category : (categoryView === 'average' ? 'Monthly Average' : categoryView === 'month' ? 'This Month' : 'Total Spent')}
                  </div>
                  <div style={{ fontSize: '14px', fontWeight: '700', color: 'var(--text-main)', marginTop: '2px' }}>
                    ₹{Number(activeCategory ? activeCategory.amount : totalDistribution).toLocaleString('en-IN')}
                  </div>
                  <div style={{ fontSize: '10px', color: 'var(--text-muted)' }}>
                    {activeCategory
                      ? `${totalDistribution > 0 ? Math.round((Number(activeCategory.amount) / totalDistribution) * 100) : 0}% of total`
                      : `${distribution.length} categories`}
                  </div>
                </div>
              </div>

              {/* Clickable category legend */}
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', justifyContent: 'center', marginTop: '10px' }}>
                {distribution.map((entry, index) => {
                  const isActive = activeSlice === index;
                  return (
                    <button
                      key={entry.category}
                      type="button"
                      onMouseEnter={() => setHoveredSlice(index)}
                      onMouseLeave={() => setHoveredSlice(null)}
                      onClick={() => setPinnedSlice((prev) => (prev === index ? null : index))}
                      className={`filter-pill${isActive ? ' active' : ''}`}
                      style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                    >
                      <span style={{ width: 8, height: 8, borderRadius: '50%', background: COLORS[index % COLORS.length] }} />
                      {entry.category} · ₹{Number(entry.amount).toLocaleString('en-IN')}
                    </button>
                  );
                })}
              </div>
            </>
          )}
        </div>
      </div>

      {/* Budget Progress Bars */}
      <div className="glass-card" style={{ marginBottom: '24px' }}>
        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '12px', marginBottom: '16px', flexWrap: 'wrap' }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: '12px', flexWrap: 'wrap' }}>
              <h3 style={{ fontSize: '16px', fontWeight: '700' }}>
                Monthly Category Budget Progress
              </h3>
              {summary?.budget_month && (
                <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                  {summary.budget_month}
                  {summary.budget_is_current_month === false ? ' · latest activity' : ''}
                </span>
              )}
            </div>
            <p style={{ fontSize: '12px', color: 'var(--text-dim)', marginTop: '4px' }}>
              {editingBudgets !== null
                ? 'Enter your monthly limits below, then click Save Changes.'
                : 'Click Edit Budgets to set your own monthly limit for each category.'}
            </p>
          </div>
          {budgetStatus.length > 0 && (
            <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
              {BUDGET_FILTERS.map((f) => (
                <button
                  key={f.key}
                  type="button"
                  className={`filter-pill${budgetFilter === f.key ? ' active' : ''}`}
                  onClick={() => setBudgetFilter(f.key)}
                >
                  {f.label} ({budgetCounts[f.key]})
                </button>
              ))}
            </div>
          )}
        </div>

        {budgetError && (
          <div style={{
            fontSize: '12.5px',
            color: 'var(--accent-danger)',
            background: 'rgba(239, 68, 68, 0.1)',
            border: '1px solid rgba(239, 68, 68, 0.35)',
            borderRadius: 'var(--radius-md)',
            padding: '8px 12px',
            marginBottom: '12px'
          }}>
            {budgetError}
          </div>
        )}

        {budgetStatus.length === 0 ? (
          <p style={{ fontSize: '13px', color: 'var(--text-muted)' }}>
            No budgets configured yet. Add a category budget to track your monthly spending.
          </p>
        ) : visibleBudgets.length === 0 ? (
          <p style={{ fontSize: '13px', color: 'var(--text-muted)' }}>
            No budget categories match this filter.
          </p>
        ) : (
          <div className="grid-2">
            {visibleBudgets.map((b, idx) => {
              const isEditingMode = editingBudgets !== null;
              return (
                <div key={b.id ?? idx} className="budget-row">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap', fontSize: '13px', marginBottom: '6px' }}>
                    <span style={{ fontWeight: '600' }}>{b.category}</span>
                    {isEditingMode ? (
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <span style={{ color: 'var(--text-muted)', fontSize: '12px' }}>₹</span>
                        <input
                          type="number"
                          min="1"
                          step="100"
                          className="form-input"
                          value={editingBudgets[b.id] ?? ''}
                          onChange={(e) => setEditingBudgets((prev) => ({ ...prev, [b.id]: e.target.value }))}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') saveBudgets();
                            if (e.key === 'Escape') cancelEditBudgets();
                          }}
                          style={{ width: '120px', padding: '4px 8px', fontSize: '13px' }}
                          aria-label={`Monthly limit for ${b.category}`}
                        />
                      </div>
                    ) : (
                      <span style={{ color: b.percentage >= 100 ? 'var(--accent-danger)' : 'var(--text-muted)' }}>
                        ₹{Number(b.spent).toLocaleString('en-IN')} / ₹{Number(b.monthly_limit).toLocaleString('en-IN')} ({b.percentage}%)
                      </span>
                    )}
                  </div>
                  <div style={{ width: '100%', height: '8px', background: 'rgba(0,0,0,0.2)', borderRadius: '4px', overflow: 'hidden' }}>
                    <div style={{
                      width: `${b.percentage}%`,
                      height: '100%',
                      background: b.percentage > 90 ? 'var(--accent-danger)' : 'var(--accent-gradient)',
                      borderRadius: '4px',
                      transition: 'width 0.3s ease'
                    }} />
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {budgetStatus.length > 0 && (
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '16px', flexWrap: 'wrap' }}>
            {editingBudgets === null ? (
              <button
                type="button"
                className="btn-secondary"
                onClick={startEditBudgets}
                aria-label="Edit budget limits"
              >
                <Pencil size={14} />
                Edit Budgets
              </button>
            ) : (
              <>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={cancelEditBudgets}
                  disabled={savingBudgets}
                  aria-label="Cancel editing budget limits"
                >
                  <X size={14} />
                  Cancel
                </button>
                <button
                  type="button"
                  className="btn-primary"
                  onClick={saveBudgets}
                  disabled={savingBudgets}
                  aria-label="Save budget limits"
                >
                  <Check size={14} />
                  {savingBudgets ? 'Saving...' : 'Save Changes'}
                </button>
              </>
            )}
          </div>
        )}
      </div>

      <AddTransactionModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        onRefresh={() => fetchDashboard(true)}
      />
    </div>
  );
}
