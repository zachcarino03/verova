import { STORAGE } from '../constants/storage';
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useUser } from '@clerk/clerk-react';
import { fetchAdminStats, fetchAdminUsage } from '../api';

const ADMIN_ID = import.meta.env.VITE_ADMIN_CLERK_USER_ID;

const PERIODS = [
  { key: 'today',   label: 'today' },
  { key: 'last7d',  label: '7 days' },
  { key: 'last30d', label: '30 days' },
  { key: 'allTime', label: 'all time' },
];

const EVENT_LABELS = {
  chat:               'chat',
  document_stream:    'doc generate',
  document_update:    'doc refine',
  document_critique:  'doc critique',
};

export default function AdminDashboard() {
  const { user, isLoaded } = useUser();
  const navigate = useNavigate();

  const [stats, setStats]         = useState(null);
  const [usage, setUsage]         = useState(null);
  const [period, setPeriod]       = useState('last7d');
  const [loading, setLoading]     = useState(true);
  const [error, setError]         = useState(null);
  const [creditBalance, setCreditBalance] = useState(
    () => parseFloat(localStorage.getItem(STORAGE.ADMIN_CREDIT_BALANCE)) || 0
  );
  const [balanceInput, setBalanceInput] = useState(
    () => localStorage.getItem(STORAGE.ADMIN_CREDIT_BALANCE) || ''
  );

  // Guard: redirect if not admin
  useEffect(() => {
    if (!isLoaded) return;
    if (!ADMIN_ID || user?.id !== ADMIN_ID) {
      navigate('/');
    }
  }, [isLoaded, user, navigate]);

  useEffect(() => {
    if (!isLoaded || !ADMIN_ID || user?.id !== ADMIN_ID) return;

    Promise.all([fetchAdminStats(), fetchAdminUsage()])
      .then(([s, u]) => { setStats(s); setUsage(u); })
      .catch(e => setError(e.message))
      .finally(() => setLoading(false));
  }, [isLoaded, user]);

  function handleBalanceChange(e) {
    const raw = e.target.value;
    setBalanceInput(raw);
    const val = parseFloat(raw.replace(',', '.')) || 0;
    setCreditBalance(val);
    localStorage.setItem(STORAGE.ADMIN_CREDIT_BALANCE, raw);
  }

  if (!isLoaded || (isLoaded && (!ADMIN_ID || user?.id !== ADMIN_ID))) return null;

  const allTimeCost    = usage?.allTime?.totalCost ?? 0;
  const remaining      = creditBalance; // input IS the current remaining (from console)
  const estimatedTotal = creditBalance + allTimeCost;
  const pct            = estimatedTotal > 0 ? Math.min(100, (allTimeCost / estimatedTotal) * 100) : 0;
  const barColor       = pct < 50 ? '#4ade80' : pct < 80 ? '#fbbf24' : '#f87171';

  const currentUsage = usage?.[period];

  return (
    <div className="min-h-screen bg-[#0a0a0f] font-body text-[#f0ece4] p-6 md:p-10">
      {/* Header */}
      <div className="flex items-center gap-4 mb-10">
        <button
          onClick={() => navigate('/')}
          className="text-white/40 hover:text-white/70 transition-colors text-sm"
        >
          ← back
        </button>
        <h1 className="font-heading text-xl tracking-tight">admin</h1>
      </div>

      {loading && (
        <p className="text-white/40 text-sm">loading...</p>
      )}
      {error && (
        <p className="text-red-400 text-sm">error: {error}</p>
      )}

      {!loading && !error && (
        <div className="max-w-4xl mx-auto space-y-8">

          {/* Credit balance */}
          <section className="bg-[#141420] border border-white/[0.06] rounded-2xl p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-sm text-white/50 uppercase tracking-widest">anthropic credit balance</h2>
              <a
                href="https://console.anthropic.com/settings/billing"
                target="_blank"
                rel="noopener noreferrer"
                className="text-xs text-amber-400/70 hover:text-amber-400 transition-colors"
              >
                check console ↗
              </a>
            </div>

            <div className="flex items-center gap-3 mb-5">
              <span className="text-white/40 text-sm">$</span>
              <input
                type="text"
                inputMode="decimal"
                value={balanceInput}
                onChange={handleBalanceChange}
                placeholder="enter balance"
                className="bg-white/[0.04] border border-white/[0.08] rounded-xl px-4 py-2 text-sm text-[#f0ece4] placeholder-white/20 outline-none focus:border-amber-400/40 w-40 transition-colors"
              />
              <span className="text-white/30 text-xs">current remaining from console</span>
            </div>

            {/* Progress bar */}
            <div className="mb-3">
              <div className="h-3 bg-white/[0.06] rounded-full overflow-hidden">
                <div
                  className="h-full rounded-full transition-all duration-500"
                  style={{ width: `${pct}%`, backgroundColor: barColor }}
                />
              </div>
            </div>

            <div className="flex justify-between text-xs text-white/50">
              <span>${remaining.toFixed(4)} remaining</span>
              <span>${allTimeCost.toFixed(4)} est. spent</span>
              <span>${estimatedTotal.toFixed(2)} est. original</span>
            </div>
            <p className="text-white/20 text-xs mt-2">est. spent from logged token usage · enter current balance from console</p>
          </section>

          {/* User stats */}
          <section>
            <h2 className="text-sm text-white/50 uppercase tracking-widest mb-4">users</h2>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              {[
                { label: 'total',       value: stats?.users?.total_users },
                { label: 'pro',         value: stats?.users?.pro_users },
                { label: 'free',        value: stats?.users?.free_users },
                { label: 'new this week', value: stats?.users?.signups_last_7d },
              ].map(({ label, value }) => (
                <div key={label} className="bg-[#141420] border border-white/[0.06] rounded-xl p-4">
                  <div className="font-heading text-2xl text-[#f0ece4]">{value ?? '—'}</div>
                  <div className="text-xs text-white/40 mt-1">{label}</div>
                </div>
              ))}
            </div>
          </section>

          {/* Usage breakdown */}
          <section>
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-sm text-white/50 uppercase tracking-widest">usage & cost</h2>
              <div className="flex gap-1">
                {PERIODS.map(({ key, label }) => (
                  <button
                    key={key}
                    onClick={() => setPeriod(key)}
                    className={`px-3 py-1 rounded-full text-xs transition-colors ${
                      period === key
                        ? 'bg-amber-400 text-[#0a0a0f] font-medium'
                        : 'text-white/40 hover:text-white/70'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="bg-[#141420] border border-white/[0.06] rounded-2xl overflow-hidden">
              {!currentUsage || currentUsage.rows.length === 0 ? (
                <p className="text-white/30 text-sm p-6">no usage logged for this period</p>
              ) : (
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-white/[0.06]">
                      <th className="text-left text-white/30 font-normal text-xs px-5 py-3">model</th>
                      <th className="text-left text-white/30 font-normal text-xs px-5 py-3">type</th>
                      <th className="text-right text-white/30 font-normal text-xs px-5 py-3">input tk</th>
                      <th className="text-right text-white/30 font-normal text-xs px-5 py-3">output tk</th>
                      <th className="text-right text-white/30 font-normal text-xs px-5 py-3">calls</th>
                      <th className="text-right text-white/30 font-normal text-xs px-5 py-3">est. cost</th>
                    </tr>
                  </thead>
                  <tbody>
                    {currentUsage.rows.map((row, i) => {
                      const PRICING = {
                        'claude-haiku-4-5-20251001': { input: 0.80 / 1e6, output: 4.00 / 1e6 },
                        'claude-sonnet-4-20250514':  { input: 3.00 / 1e6, output: 15.00 / 1e6 },
                        'claude-sonnet-4-6':         { input: 3.00 / 1e6, output: 15.00 / 1e6 },
                      };
                      const p = PRICING[row.model] || { input: 0, output: 0 };
                      const cost = (parseInt(row.input_tokens) || 0) * p.input
                                 + (parseInt(row.output_tokens) || 0) * p.output;
                      return (
                        <tr key={i} className="border-b border-white/[0.03] hover:bg-white/[0.02] transition-colors">
                          <td className="px-5 py-3 text-white/60 text-xs font-mono">{row.model?.replace('claude-', '')}</td>
                          <td className="px-5 py-3 text-white/60">{EVENT_LABELS[row.event] ?? row.event}</td>
                          <td className="px-5 py-3 text-right text-white/60">{(parseInt(row.input_tokens) || 0).toLocaleString()}</td>
                          <td className="px-5 py-3 text-right text-white/60">{(parseInt(row.output_tokens) || 0).toLocaleString()}</td>
                          <td className="px-5 py-3 text-right text-white/60">{parseInt(row.call_count) || 0}</td>
                          <td className="px-5 py-3 text-right text-amber-400/80">${cost.toFixed(4)}</td>
                        </tr>
                      );
                    })}
                    {/* Totals row */}
                    <tr className="bg-white/[0.02]">
                      <td className="px-5 py-3 text-white/30 text-xs" colSpan={2}>total</td>
                      <td className="px-5 py-3 text-right text-white/60 text-xs">{currentUsage.totalInput.toLocaleString()}</td>
                      <td className="px-5 py-3 text-right text-white/60 text-xs">{currentUsage.totalOutput.toLocaleString()}</td>
                      <td className="px-5 py-3 text-right text-white/60 text-xs">{currentUsage.totalCalls}</td>
                      <td className="px-5 py-3 text-right text-amber-400 text-xs font-medium">${currentUsage.totalCost.toFixed(4)}</td>
                    </tr>
                  </tbody>
                </table>
              )}
            </div>
          </section>

        </div>
      )}
    </div>
  );
}
