import { useCallback, useEffect, useState } from 'react';
import { ExternalLink, LoaderCircle, Trash2, X } from 'lucide-react';
import { supabase } from '../lib/supabaseClient';
import { getSession } from '../utils/security';
import { toast } from 'sonner';
import Button from './staff/StaffButton';
import '../styles/admin-partners.css';

const money = value => Number(value || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const label = { pending: 'Em análise', approved: 'Ativo', rejected: 'Não aprovado', suspended: 'Suspenso' };
const statusTone = { pending: 'is-warn', approved: 'is-ok', rejected: 'is-bad', suspended: 'is-bad' };

// Formatação natural BRL: digita "1200" -> formata "1.200". Ao sair do campo ou enviar, completa para "1.200,00".
const formatBRL = (value) => {
  if (value === null || value === undefined) return '';
  let str = String(value).replace(/^R\$\s?/, '').trim();
  if (!str) return '';

  const hasComma = str.includes(',');
  const parts = str.split(',');

  let integerDigits = parts[0].replace(/\D/g, '');
  if (!integerDigits && !hasComma) return '';

  let formattedInteger = integerDigits ? Number(integerDigits).toLocaleString('pt-BR') : '0';

  if (hasComma) {
    let decimalDigits = (parts[1] || '').replace(/\D/g, '').slice(0, 2);
    return `${formattedInteger},${decimalDigits}`;
  }

  return formattedInteger;
};

const finishBRL = (value) => {
  if (!value) return '';
  const formatted = formatBRL(value);
  if (!formatted) return '';
  if (!formatted.includes(',')) return `${formatted},00`;
  const [intPart, decPart] = formatted.split(',');
  if (!decPart) return `${intPart},00`;
  if (decPart.length === 1) return `${intPart},${decPart}0`;
  return formatted;
};

const parseBRL = (value) => {
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
  if (!value) return 0;
  const str = String(value).replace(/^R\$\s?/, '').trim();
  if (!str) return 0;
  const clean = str.replace(/\./g, '').replace(',', '.');
  const num = parseFloat(clean);
  return Number.isFinite(num) ? num : 0;
};

const AdminPartners = ({ onUnauthorized }) => {
  const [partners, setPartners] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState(null);
  const [selectedTab, setSelectedTab] = useState('credit'); // 'credit' | 'approval' | 'data'
  const [busy, setBusy] = useState('');

  // Partner Approval state
  const [approval, setApproval] = useState({ referralCode: '', commissionValue: '10', discountValue: '10', holdDays: '14' });

  // Partner Credits state
  const [creditsData, setCreditsData] = useState({ movements: [], balance: 0, granted: 0, used: 0 });
  const [loadingCredits, setLoadingCredits] = useState(false);
  const [creditGrantForm, setCreditGrantForm] = useState({ amount: '', description: 'Crédito mensal de produtos' });
  const [creditUsageForm, setCreditUsageForm] = useState({ 
    amount: '', 
    description: '', 
    invoiceRef: '', 
    spentAt: new Date().toISOString().slice(0, 10) 
  });

  const invoke = useCallback(async body => {
    const token = getSession()?.token;
    if (!token) {
      onUnauthorized();
      return { error: 'unauthorized' };
    }
    const result = await supabase.functions.invoke('admin-orders', { body, headers: { 'x-admin-token': token } });
    let errorDetail = result.data?.error || result.error;
    if (result.error && result.error.context) {
      try {
        const bodyErr = await result.error.context.json();
        if (bodyErr?.error) errorDetail = bodyErr.error;
      } catch { /* Resposta sem JSON: mantém o erro original. */ }
    }
    if (errorDetail === 'unauthorized') onUnauthorized();
    return { data: result.data, error: errorDetail };
  }, [onUnauthorized]);

  const load = useCallback(async () => {
    setLoading(true);
    const result = await invoke({ action: 'list_partner_applications' });
    if (result.error) toast.error('Não foi possível carregar os parceiros.');
    else setPartners(result.data.partners || []);
    setLoading(false);
  }, [invoke]);

  useEffect(() => {
    const timer = window.setTimeout(load, 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  const loadCredits = useCallback(async (partnerId) => {
    if (!partnerId) return;
    setLoadingCredits(true);
    const result = await invoke({ action: 'list_partner_credits', partnerId });
    if (!result.error) {
      setCreditsData({
        movements: result.data.movements || [],
        balance: result.data.balance || 0,
        granted: result.data.granted || 0,
        used: result.data.used || 0,
      });
    }
    setLoadingCredits(false);
  }, [invoke]);

  const openPartnerDetails = (partner, initialTab = 'credit') => {
    setSelected(partner);
    setSelectedTab(initialTab);
    setApproval({
      referralCode: partner.requested_coupon_code || '',
      commissionValue: '10',
      discountValue: '10',
      holdDays: '14'
    });
    setCreditGrantForm({ amount: '', description: 'Crédito mensal de produtos' });
    setCreditUsageForm({ amount: '', description: '', invoiceRef: '', spentAt: new Date().toISOString().slice(0, 10) });
    loadCredits(partner.id);
  };

  const approve = async event => {
    event.preventDefault();
    if (!selected) return;
    setBusy('approve');
    const result = await invoke({
      action: 'approve_partner',
      partnerId: selected.id,
      ...approval,
      commissionValue: Number(approval.commissionValue),
      discountValue: Number(approval.discountValue),
      holdDays: Number(approval.holdDays)
    });
    setBusy('');
    if (result.error) return toast.error(result.data?.error === 'coupon_exists' ? 'Este cupom já está em uso.' : 'Revise os dados de aprovação.');
    toast.success('Parceiro aprovado e cupom ativado.');
    setSelected(null);
    load();
  };

  const reject = async partner => {
    const reason = window.prompt(`Motivo opcional para ${partner.full_name}:`);
    if (reason === null) return;
    setBusy(partner.id);
    const result = await invoke({ action: 'reject_partner', partnerId: partner.id, reason });
    setBusy('');
    if (result.error) return toast.error('Não foi possível atualizar a solicitação.');
    toast.success('Solicitação atualizada.');
    load();
  };

  const handleAddCredit = async event => {
    event.preventDefault();
    if (!selected) return;
    const amount = parseBRL(creditGrantForm.amount);
    if (!amount || amount <= 0) return toast.error('Informe um valor válido de crédito em R$.');
    setBusy('grant_credit');
    
    const result = await invoke({
      action: 'add_partner_product_credit',
      partnerId: selected.id,
      amount,
      description: creditGrantForm.description.trim() || 'Crédito mensal de produtos'
    });
    setBusy('');

    if (result.error) {
      console.error('[AdminPartners] Erro ao adicionar crédito:', result);
      const errDetail = String(result.data?.error || result.error?.message || result.error || '');
      if (errDetail === 'invalid_action' || errDetail.includes('400') || errDetail.includes('FunctionsHttpError')) {
        return toast.error('A Edge Function admin-orders ainda não foi atualizada no Supabase (ação de crédito não reconhecida na nuvem).');
      }
      if (errDetail.includes('relation') || errDetail.includes('partner_product_credits') || errDetail === 'unable_to_add_credit') {
        return toast.error('A tabela partner_product_credits precisa ser criada no SQL Editor do Supabase.');
      }
      return toast.error(`Erro ao adicionar crédito: ${errDetail}`);
    }

    toast.success(`Crédito de ${money(amount)} adicionado com sucesso!`);
    setCreditGrantForm({ amount: '', description: 'Crédito mensal de produtos' });
    loadCredits(selected.id);
    load();
  };

  const handleRecordUsage = async event => {
    event.preventDefault();
    if (!selected) return;
    const amount = parseBRL(creditUsageForm.amount);
    if (!amount || amount <= 0) return toast.error('Informe um valor válido de consumo em R$.');
    if (!creditUsageForm.description.trim()) return toast.error('Informe os produtos consumidos.');
    setBusy('record_usage');

    const result = await invoke({
      action: 'record_partner_product_usage',
      partnerId: selected.id,
      amount,
      description: creditUsageForm.description.trim(),
      invoiceRef: creditUsageForm.invoiceRef.trim() || null,
      spentAt: creditUsageForm.spentAt ? new Date(creditUsageForm.spentAt).toISOString() : new Date().toISOString()
    });
    setBusy('');

    if (result.error) {
      console.error('[AdminPartners] Erro ao registrar consumo:', result);
      const errDetail = String(result.data?.error || result.error?.message || result.error || '');
      if (errDetail === 'invalid_action' || errDetail.includes('400') || errDetail.includes('FunctionsHttpError')) {
        return toast.error('A Edge Function admin-orders precisa ser atualizada no Supabase.');
      }
      if (errDetail.includes('relation') || errDetail.includes('partner_product_credits') || errDetail === 'unable_to_record_usage') {
        return toast.error('A tabela partner_product_credits precisa ser criada no SQL Editor do Supabase.');
      }
      return toast.error(`Erro ao registrar consumo: ${errDetail}`);
    }

    toast.success(`Consumo de ${money(amount)} registrado e descontado do saldo!`);
    setCreditUsageForm({ amount: '', description: '', invoiceRef: '', spentAt: new Date().toISOString().slice(0, 10) });
    loadCredits(selected.id);
    load();
  };

  const handleDeleteCreditEntry = async entryId => {
    if (!window.confirm('Excluir este lançamento de crédito/consumo? O saldo será recalculado.')) return;
    setBusy(`delete-${entryId}`);
    const result = await invoke({ action: 'delete_partner_credit_entry', entryId });
    setBusy('');
    if (result.error) return toast.error('Erro ao excluir lançamento.');
    toast.success('Lançamento removido.');
    loadCredits(selected.id);
    load();
  };

  const pending = partners.filter(item => item.status === 'pending').length;

  if (loading) return <div className="gx-loading"><LoaderCircle className="spin" size={20} aria-hidden="true" /> Carregando parceiros…</div>;

  return (
    <section className="partner-admin">
      <div className="gx-metrics">
        <div><strong>{pending}</strong><span>Esperando aprovação</span></div>
        <div><strong>{partners.filter(item => item.status === 'approved').length}</strong><span>Parceiros ativos</span></div>
        <div><strong>{partners.filter(item => item.coupon_id).length}</strong><span>Cupons ativos</span></div>
      </div>

      <section className="partner-admin-block">
        <div className="partner-admin-head">
          <div>
            <h2>Cadastros</h2>
            <p>{partners.length} {partners.length === 1 ? 'pessoa cadastrada' : 'pessoas cadastradas'}</p>
          </div>
          <div className="partner-admin-tools">
            <a className="gx-btn gx-btn-outline gx-btn-sm" href="/parceiros/cadastro" target="_blank" rel="noreferrer">Ver cadastro público <ExternalLink size={14} aria-hidden="true" /></a>
            <Button size="sm" variant="outline" onClick={load}>Atualizar</Button>
          </div>
        </div>

        {partners.length ? (
          <div className="partner-admin-list">
            {partners.map(partner => (
              <article key={partner.id}>
                <div className="partner-admin-person">
                  <strong>{partner.full_name}</strong>
                  <small>{partner.email} · {partner.phone}</small>
                  <small>Pediu em {new Date(partner.created_at).toLocaleDateString('pt-BR')}</small>
                </div>

                <div className="partner-admin-code">
                  <small>{!partner.referral_code && partner.requested_coupon_code ? 'Cupom pedido' : 'Cupom'}</small>
                  <strong className={partner.referral_code ? 'gx-mono' : 'gx-mono is-dim'}>{partner.referral_code || partner.requested_coupon_code || 'sem cupom'}</strong>
                </div>

                <div className="partner-admin-code">
                  <small>Vale em produtos</small>
                  <strong className={partner.product_credit_balance > 0 ? 'gx-ok' : 'is-dim'}>{money(partner.product_credit_balance)}</strong>
                </div>

                <span className={`gx-tag ${statusTone[partner.status] || ''}`}>{label[partner.status] || partner.status}</span>

                <div className="partner-admin-actions">
                  {partner.status === 'pending' || partner.status === 'rejected' ? (
                    <>
                      <Button size="sm" variant="primary" onClick={() => openPartnerDetails(partner, 'approval')}>Aprovar</Button>
                      <Button size="sm" variant="danger" onClick={() => reject(partner)} disabled={busy === partner.id}>Recusar</Button>
                    </>
                  ) : (
                    <Button size="sm" variant="outline" onClick={() => openPartnerDetails(partner, 'credit')}>Vale e dados</Button>
                  )}
                </div>
              </article>
            ))}
          </div>
        ) : (
          <p className="gx-empty">Nenhum pedido de parceria recebido ainda.</p>
        )}
      </section>

      {/* Janela do parceiro: aprovação, vale em produtos e dados */}
      {selected && (
        <div className="partner-admin-modal-backdrop" onClick={() => setSelected(null)}>
          <section className="partner-admin-modal" role="dialog" aria-modal="true" aria-labelledby="partner-modal-title" onClick={e => e.stopPropagation()}>
            <header className="partner-modal-head">
              <div>
                <h2 id="partner-modal-title">{selected.full_name}</h2>
                <p>{selected.email} · {selected.phone}</p>
              </div>
              <span className={`gx-tag ${statusTone[selected.status] || ''}`}>{label[selected.status] || selected.status}</span>
              <Button type="button" variant="ghost" className="gx-btn-icon" onClick={() => setSelected(null)} aria-label="Fechar"><X size={22} aria-hidden="true" /></Button>
            </header>

            <div className="gx-tabs">
              {selected.status === 'approved' && (
                <button type="button" className={selectedTab === 'credit' ? 'active' : ''} onClick={() => setSelectedTab('credit')}>Vale em produtos</button>
              )}
              {selected.status !== 'approved' && (
                <button type="button" className={selectedTab === 'approval' ? 'active' : ''} onClick={() => setSelectedTab('approval')}>Aprovação</button>
              )}
              <button type="button" className={selectedTab === 'data' ? 'active' : ''} onClick={() => setSelectedTab('data')}>Dados do cadastro</button>
            </div>

            {/* Vale em produtos (loja física) */}
            {selectedTab === 'credit' && selected.status === 'approved' && (
              <div className="partner-credit">
                <div className="gx-metrics">
                  <div><strong className="gx-ok">{money(creditsData.balance)}</strong><span>Saldo para usar na loja</span></div>
                  <div><strong>{money(creditsData.granted)}</strong><span>Total recebido</span></div>
                  <div><strong>{money(creditsData.used)}</strong><span>Total gasto</span></div>
                </div>

                <div className="partner-credit-forms">
                  <form onSubmit={handleAddCredit}>
                    <h3>Dar vale</h3>
                    <label className="gx-field"><span>Valor (R$)</span>
                      <input
                        type="text"
                        inputMode="decimal"
                        placeholder="0,00"
                        value={creditGrantForm.amount}
                        onChange={e => setCreditGrantForm({ ...creditGrantForm, amount: formatBRL(e.target.value) })}
                        onBlur={() => setCreditGrantForm({ ...creditGrantForm, amount: finishBRL(creditGrantForm.amount) })}
                        required
                      />
                    </label>
                    <label className="gx-field"><span>Descrição (opcional)</span>
                      <input
                        type="text"
                        placeholder="Ex.: Vale mensal de setembro"
                        value={creditGrantForm.description}
                        onChange={e => setCreditGrantForm({ ...creditGrantForm, description: e.target.value })}
                      />
                    </label>
                    <Button type="submit" variant="primary" disabled={busy === 'grant_credit'}>
                      {busy === 'grant_credit' && <LoaderCircle className="spin" size={16} aria-hidden="true" />} Dar vale
                    </Button>
                  </form>

                  <form onSubmit={handleRecordUsage}>
                    <h3>Registrar gasto na loja</h3>
                    <div className="partner-credit-pair">
                      <label className="gx-field"><span>Valor gasto (R$)</span>
                        <input
                          type="text"
                          inputMode="decimal"
                          placeholder="0,00"
                          value={creditUsageForm.amount}
                          onChange={e => setCreditUsageForm({ ...creditUsageForm, amount: formatBRL(e.target.value) })}
                          onBlur={() => setCreditUsageForm({ ...creditUsageForm, amount: finishBRL(creditUsageForm.amount) })}
                          required
                        />
                      </label>
                      <label className="gx-field"><span>Data do gasto</span>
                        <input
                          type="date"
                          value={creditUsageForm.spentAt}
                          onChange={e => setCreditUsageForm({ ...creditUsageForm, spentAt: e.target.value })}
                          required
                        />
                      </label>
                    </div>
                    <label className="gx-field"><span>Produtos levados</span>
                      <input
                        type="text"
                        placeholder="Ex.: 2 potes de Whey e 1 Creatina 200g"
                        value={creditUsageForm.description}
                        onChange={e => setCreditUsageForm({ ...creditUsageForm, description: e.target.value })}
                        required
                      />
                    </label>
                    <label className="gx-field"><span>Nota fiscal ou pedido (opcional)</span>
                      <input
                        type="text"
                        placeholder="Ex.: NFC-e 4812"
                        value={creditUsageForm.invoiceRef}
                        onChange={e => setCreditUsageForm({ ...creditUsageForm, invoiceRef: e.target.value })}
                      />
                    </label>
                    <Button type="submit" variant="outline" disabled={busy === 'record_usage'}>
                      {busy === 'record_usage' && <LoaderCircle className="spin" size={16} aria-hidden="true" />} Descontar do saldo
                    </Button>
                  </form>
                </div>

                <div className="partner-credit-log">
                  <div className="gx-panel-head">
                    <h2>Extrato do vale</h2>
                    <span>O parceiro vê a mesma lista no painel dele</span>
                  </div>

                  {loadingCredits ? (
                    <div className="gx-loading"><LoaderCircle className="spin" size={18} aria-hidden="true" /> Carregando extrato…</div>
                  ) : creditsData.movements.length ? (
                    <ul className="gx-rows">
                      {creditsData.movements.map(item => (
                        <li key={item.id}>
                          <div>
                            <strong>{item.description}</strong>
                            <small>
                              {new Date(item.spent_at || item.created_at).toLocaleDateString('pt-BR')} · {item.type === 'usage' ? 'Gasto na loja' : 'Vale recebido'}
                              {item.invoice_ref && <> · Nota ou pedido: {item.invoice_ref}</>}
                            </small>
                          </div>
                          <strong className={item.type === 'usage' ? 'gx-num' : 'gx-num gx-ok'}>
                            {item.type === 'usage' ? `- ${money(item.amount)}` : `+ ${money(item.amount)}`}
                          </strong>
                          <Button
                            type="button"
                            variant="ghost"
                            className="gx-btn-icon"
                            onClick={() => handleDeleteCreditEntry(item.id)}
                            disabled={busy === `delete-${item.id}`}
                            title="Excluir lançamento"
                            aria-label={`Excluir lançamento: ${item.description}`}
                          >
                            <Trash2 size={16} aria-hidden="true" />
                          </Button>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="gx-empty">Nenhum vale ou gasto lançado ainda.</p>
                  )}
                </div>
              </div>
            )}

            {/* Aprovação */}
            {selectedTab === 'approval' && selected.status !== 'approved' && (
              <form onSubmit={approve} className="partner-approval-form">
                <label className="gx-field"><span>Cupom oficial do parceiro</span>
                  <input
                    className="gx-mono"
                    value={approval.referralCode}
                    onChange={e => setApproval({ ...approval, referralCode: e.target.value.toUpperCase() })}
                    placeholder="Ex.: SEUNOME10"
                    maxLength="40"
                    required
                  />
                </label>
                <div className="partner-credit-pair">
                  <label className="gx-field"><span>Comissão em dinheiro (%)</span>
                    <input
                      type="number"
                      min="0"
                      max="100"
                      step="0.01"
                      value={approval.commissionValue}
                      onChange={e => setApproval({ ...approval, commissionValue: e.target.value })}
                      required
                    />
                  </label>
                  <label className="gx-field"><span>Desconto para o cliente (%)</span>
                    <input
                      type="number"
                      min="0.01"
                      max="100"
                      step="0.01"
                      value={approval.discountValue}
                      onChange={e => setApproval({ ...approval, discountValue: e.target.value })}
                      required
                    />
                  </label>
                </div>
                <label className="gx-field"><span>Espera antes de pagar a comissão, para o caso de estorno (dias)</span>
                  <input
                    type="number"
                    min="0"
                    max="180"
                    value={approval.holdDays}
                    onChange={e => setApproval({ ...approval, holdDays: e.target.value })}
                    required
                  />
                </label>
                <Button type="submit" variant="primary" size="lg" disabled={busy === 'approve'}>
                  {busy === 'approve' && <LoaderCircle className="spin" size={17} aria-hidden="true" />} Aprovar e liberar o painel
                </Button>
              </form>
            )}

            {/* Dados do cadastro */}
            {selectedTab === 'data' && (
              <dl className="partner-admin-data">
                <div><dt>CPF ou CNPJ</dt><dd>{selected.document || '—'}</dd></div>
                <div><dt>Chave Pix</dt><dd>{selected.pix_key || '—'}</dd></div>
                <div><dt>Redes sociais</dt><dd>{selected.channel || '—'}</dd></div>
                <div><dt>Cupom</dt><dd>{selected.referral_code || selected.requested_coupon_code || '—'}</dd></div>
                <div><dt>Situação</dt><dd>{label[selected.status] || selected.status}</dd></div>
                <div><dt>Data do pedido</dt><dd>{new Date(selected.created_at).toLocaleString('pt-BR')}</dd></div>
              </dl>
            )}
          </section>
        </div>
      )}
    </section>
  );
};

export default AdminPartners;
