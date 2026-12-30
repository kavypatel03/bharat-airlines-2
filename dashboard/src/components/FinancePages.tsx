import { useState } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { apiUrl } from '../api';

function fmtINR(v: number | undefined): string {
  if (typeof v !== 'number') return '—';
  return '₹' + Math.round(v).toLocaleString('en-IN');
}

export function LoansPage({
  loans,
  apiFetch,
  onRefresh,
  onMessage,
}: {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  loans: any[];
  apiFetch: <T>(path: string, init?: RequestInit) => Promise<T>;
  onRefresh: () => Promise<void>;
  onMessage: (m: string) => void;
}) {
  const [purpose, setPurpose] = useState('Working capital & widebody induction deposit');
  const [amountINR, setAmountINR] = useState('10000000');
  const [tenureMonths, setTenureMonths] = useState('24');
  const [collateralDescription, setCollateralDescription] = useState('Leased aircraft deposit & receivables');
  const [collateralValueINR, setCollateralValueINR] = useState('14000000');
  const [busy, setBusy] = useState(false);
  const [prepayLoanCode, setPrepayLoanCode] = useState<string | null>(null);
  const [prepayAmount, setPrepayAmount] = useState('500000');

  async function applyLoan(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await apiFetch('/finance/loans/apply', {
        method: 'POST',
        body: JSON.stringify({
          purpose,
          amountINR: Number(amountINR),
          tenureMonths: Number(tenureMonths),
          collateralDescription,
          collateralValueINR: Number(collateralValueINR),
        }),
      });
      onMessage('Loan application submitted and scored by the Bank Agent.');
      await onRefresh();
    } catch (err) {
      onMessage((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function acceptOffer(loanCode: string) {
    try {
      await apiFetch(`/finance/loans/${loanCode}/accept`, { method: 'POST' });
      onMessage(`Loan ${loanCode} accepted & disbursed to Cash (1010).`);
      await onRefresh();
    } catch (err) {
      onMessage((err as Error).message);
    }
  }

  async function submitPrepay(loanCode: string) {
    const amount = Number(prepayAmount);
    if (!Number.isFinite(amount) || amount <= 0) {
      onMessage('Enter a positive repayment amount.');
      return;
    }
    try {
      await apiFetch(`/finance/loans/${loanCode}/prepay`, {
        method: 'POST',
        body: JSON.stringify({ amountINR: amount }),
      });
      onMessage(`Prepaid ₹${amount.toLocaleString('en-IN')} on ${loanCode}.`);
      setPrepayLoanCode(null);
      await onRefresh();
    } catch (err) {
      onMessage((err as Error).message);
    }
  }

  return (
    <div style={{ display: 'grid', gap: 14 }}>
      <form onSubmit={applyLoan} style={{ padding: 14, borderRadius: 12, background: 'var(--bg)', border: '1px solid var(--border)', display: 'grid', gap: 10 }}>
        <strong style={{ fontSize: 13 }}>Apply for Airline Loan (Independent Bank Agent Review)</strong>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 8 }}>
          <input className="input" placeholder="Purpose" value={purpose} onChange={(e) => setPurpose(e.target.value)} required />
          <input className="input" type="number" placeholder="Amount (INR)" value={amountINR} onChange={(e) => setAmountINR(e.target.value)} required />
          <input className="input" type="number" placeholder="Tenure (months)" value={tenureMonths} onChange={(e) => setTenureMonths(e.target.value)} required />
          <input className="input" placeholder="Collateral description" value={collateralDescription} onChange={(e) => setCollateralDescription(e.target.value)} required />
          <input className="input" type="number" placeholder="Collateral value (INR)" value={collateralValueINR} onChange={(e) => setCollateralValueINR(e.target.value)} required />
        </div>
        <button className="btn-primary" type="submit" disabled={busy} style={{ width: 'fit-content', fontSize: 12, padding: '7px 14px' }}>
          {busy ? 'Scoring...' : 'Submit to Bank Agent'}
        </button>
      </form>

      {loans.length === 0 ? (
        <p style={{ fontSize: 13, color: 'var(--text-muted)' }}>No loan applications yet.</p>
      ) : (
        loans.map((loan) => (
          <div key={loan.loanCode} style={{ padding: 14, borderRadius: 12, background: 'var(--bg)', border: '1px solid var(--border)', display: 'grid', gap: 8 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
              <div>
                <strong>{loan.loanCode}</strong> · {loan.bankName} — <span style={{ color: 'var(--text-muted)', fontSize: 12 }}>{loan.purpose}</span>
              </div>
              <span className="badge">{loan.status}</span>
            </div>
            <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', fontSize: 12 }}>
              <span>Principal: <strong>{fmtINR(loan.amountINR)}</strong></span>
              <span>Rate: <strong>{loan.annualRatePct}% p.a.</strong></span>
              <span>Tenure: <strong>{loan.tenureMonths} mo</strong></span>
              <span>EMI: <strong>{fmtINR(loan.emiINR)}</strong></span>
              <span>Outstanding: <strong>{fmtINR(loan.outstandingPrincipalINR)}</strong></span>
              <span>Score: <strong>{loan.scoring?.score ?? 0}/100</strong></span>
              {loan.nextEmiDate && <span>Next EMI: <strong>{new Date(loan.nextEmiDate).toISOString().slice(0, 10)}</strong></span>}
              {loan.missedEmis > 0 && <span style={{ color: 'var(--error)' }}>Missed: {loan.missedEmis}</span>}
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {(loan.status === 'APPROVED' || loan.status === 'APPROVED_WITH_HIGHER_RATE') && (
                <button className="btn-primary" style={{ fontSize: 12, padding: '6px 12px' }} onClick={() => void acceptOffer(loan.loanCode)}>
                  Accept Offer &amp; Disburse
                </button>
              )}
              {loan.status === 'ACTIVE' && (
                prepayLoanCode === loan.loanCode ? (
                  <div style={{ display: 'inline-flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                    <input
                      className="input mono"
                      type="number"
                      min="1"
                      style={{ width: 140, padding: '5px 8px', fontSize: 12 }}
                      value={prepayAmount}
                      onChange={(e) => setPrepayAmount(e.target.value)}
                      placeholder="Amount INR"
                    />
                    <button className="btn-primary" style={{ fontSize: 11.5, padding: '5px 10px' }} onClick={() => void submitPrepay(loan.loanCode)}>
                      Confirm Prepay
                    </button>
                    <button className="btn-outline" style={{ fontSize: 11.5, padding: '5px 10px' }} onClick={() => setPrepayLoanCode(null)}>
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button className="btn-outline" style={{ fontSize: 12, padding: '6px 12px' }} onClick={() => { setPrepayAmount('500000'); setPrepayLoanCode(loan.loanCode); }}>
                    Early Repayment
                  </button>
                )
              )}
            </div>
            {(loan.scoring?.reasons ?? []).length > 0 && (
              <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                <strong>Bank notes:</strong> {loan.scoring.reasons.join(' · ')}
              </div>
            )}
            {(loan.repaymentSchedule ?? []).length > 0 && (
              <details>
                <summary style={{ cursor: 'pointer', fontSize: 11, color: 'var(--primary)' }}>
                  View Repayment Schedule ({loan.repaymentSchedule.length} installments)
                </summary>
                <div style={{ overflowX: 'auto', marginTop: 8 }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 11 }}>
                    <thead>
                      <tr style={{ textAlign: 'left', borderBottom: '1px solid var(--border)' }}>
                        <th style={{ padding: 6 }}>#</th>
                        <th style={{ padding: 6 }}>Due Date</th>
                        <th style={{ padding: 6 }}>EMI</th>
                        <th style={{ padding: 6 }}>Interest</th>
                        <th style={{ padding: 6 }}>Principal</th>
                        <th style={{ padding: 6 }}>Balance</th>
                        <th style={{ padding: 6 }}>Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
                      {loan.repaymentSchedule.map((r: any) => (
                        <tr key={r.installmentNumber} style={{ borderBottom: '1px solid var(--border)' }}>
                          <td style={{ padding: 6 }}>{r.installmentNumber}</td>
                          <td style={{ padding: 6 }}>{new Date(r.dueDate).toISOString().slice(0, 10)}</td>
                          <td style={{ padding: 6 }}>{fmtINR(r.emiINR)}</td>
                          <td style={{ padding: 6 }}>{fmtINR(r.interestINR)}</td>
                          <td style={{ padding: 6 }}>{fmtINR(r.principalINR)}</td>
                          <td style={{ padding: 6 }}>{fmtINR(r.balanceAfterINR)}</td>
                          <td style={{ padding: 6 }}>{r.status}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </details>
            )}
          </div>
        ))
      )}
    </div>
  );
}

export function LeasesPage({ data }: { data: { leased?: Array<Record<string, unknown>>; totalMonthlyLeaseINR?: number } }) {
  const leased = data?.leased ?? [];
  return (
    <div style={{ display: 'grid', gap: 12 }}>
      <div style={{ padding: 14, borderRadius: 12, background: 'var(--bg)', border: '1px solid var(--border)', fontSize: 13 }}>
        Total Monthly Lease Commitment: <strong>{fmtINR(data?.totalMonthlyLeaseINR ?? 0)}</strong> ({leased.length} leased aircraft)
      </div>
      {leased.length === 0 ? (
        <p style={{ fontSize: 13, color: 'var(--text-muted)' }}>No leased aircraft inducted yet.</p>
      ) : (
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
            <thead>
              <tr style={{ textAlign: 'left', borderBottom: '2px solid var(--border)' }}>
                <th style={{ padding: 8 }}>Registration</th>
                <th style={{ padding: 8 }}>Model</th>
                <th style={{ padding: 8 }}>Base</th>
                <th style={{ padding: 8 }}>Status</th>
                <th style={{ padding: 8 }}>Monthly Lease</th>
                <th style={{ padding: 8 }}>Maintenance Reserve</th>
              </tr>
            </thead>
            <tbody>
              {leased.map((t) => (
                <tr key={String(t.registration)} style={{ borderBottom: '1px solid var(--border)' }}>
                  <td style={{ padding: 8 }} className="mono">{String(t.registration)}</td>
                  <td style={{ padding: 8 }}>{String(t.modelCode)}</td>
                  <td style={{ padding: 8 }}>{String(t.baseAirportIata)}</td>
                  <td style={{ padding: 8 }}>{String(t.operationalStatus)}</td>
                  <td style={{ padding: 8 }}>{fmtINR(Number(t.monthlyLeaseINR || 0))}</td>
                  <td style={{ padding: 8 }}>{fmtINR(Number(t.maintenanceReserveINR || 0))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export function FinanceHistoryPage({
  token,
  data,
}: {
  token: string;
  data: { entries?: Array<{ entryNumber: number; simDate: string; sourceModule: string; description: string; totalDebitINR: number; totalCreditINR: number }>; totalDebitINR?: number; totalCreditINR?: number };
}) {
  const [search, setSearch] = useState('');
  const [moduleFilter, setModuleFilter] = useState('ALL');
  const entries = (data?.entries ?? []).filter((e) => {
    const matchMod = moduleFilter === 'ALL' || e.sourceModule === moduleFilter;
    const matchSearch = !search.trim() || e.description.toLowerCase().includes(search.toLowerCase());
    return matchMod && matchSearch;
  });

  const modules = ['ALL', ...Array.from(new Set((data?.entries ?? []).map((e) => e.sourceModule)))];
  const chartMap = new Map<string, number>();
  for (const e of entries) {
    chartMap.set(e.sourceModule, (chartMap.get(e.sourceModule) ?? 0) + e.totalDebitINR);
  }
  const chartData = [...chartMap.entries()].map(([name, amount]) => ({ name, amount }));

  async function downloadCsv() {
    const params = new URLSearchParams();
    if (moduleFilter !== 'ALL') params.set('module', moduleFilter);
    if (search.trim()) params.set('search', search.trim());
    const res = await fetch(apiUrl(`/finance/history.csv?${params.toString()}`), {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    const text = await res.text();
    const blob = new Blob([text], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'bharat-airlines-finance-history.csv';
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div style={{ display: 'grid', gap: 12 }}>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <select className="input" style={{ width: 180 }} value={moduleFilter} onChange={(e) => setModuleFilter(e.target.value)}>
          {modules.map((m) => <option key={m} value={m}>{m}</option>)}
        </select>
        <input className="input" style={{ width: 240 }} placeholder="Search description..." value={search} onChange={(e) => setSearch(e.target.value)} />
        <button className="btn-outline" style={{ fontSize: 12, padding: '6px 12px' }} onClick={() => void downloadCsv()}>
          Export CSV
        </button>
      </div>

      <div style={{ display: 'flex', gap: 16, fontSize: 13 }}>
        <span>Entries: <strong>{entries.length}</strong></span>
        <span>Total Debit: <strong>{fmtINR(entries.reduce((s, e) => s + e.totalDebitINR, 0))}</strong></span>
        <span>Total Credit: <strong>{fmtINR(entries.reduce((s, e) => s + e.totalCreditINR, 0))}</strong></span>
      </div>

      {chartData.length > 0 && (
        <div style={{ height: 220, background: 'var(--bg)', borderRadius: 10, padding: 10, border: '1px solid var(--border)' }}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chartData}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.08)" />
              <XAxis dataKey="name" fontSize={11} />
              <YAxis fontSize={11} />
              <Tooltip />
              <Bar dataKey="amount" fill="#2BB3A3" />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}

      <div style={{ overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
          <thead>
            <tr style={{ textAlign: 'left', borderBottom: '2px solid var(--border)' }}>
              <th style={{ padding: 8 }}>JE #</th>
              <th style={{ padding: 8 }}>Date</th>
              <th style={{ padding: 8 }}>Module</th>
              <th style={{ padding: 8 }}>Description</th>
              <th style={{ padding: 8 }}>Debit</th>
              <th style={{ padding: 8 }}>Credit</th>
            </tr>
          </thead>
          <tbody>
            {entries.map((e) => (
              <tr key={e.entryNumber} style={{ borderBottom: '1px solid var(--border)' }}>
                <td style={{ padding: 8 }} className="mono">{e.entryNumber}</td>
                <td style={{ padding: 8 }}>{new Date(e.simDate).toISOString().slice(0, 10)}</td>
                <td style={{ padding: 8 }}>{e.sourceModule}</td>
                <td style={{ padding: 8 }}>{e.description}</td>
                <td style={{ padding: 8 }}>{fmtINR(e.totalDebitINR)}</td>
                <td style={{ padding: 8 }}>{fmtINR(e.totalCreditINR)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
