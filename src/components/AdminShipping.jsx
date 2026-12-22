import { useEffect, useState } from 'react';
import { LoaderCircle } from 'lucide-react';
import { toast } from 'sonner';
import Button from './staff/StaffButton';
import StaffPanel from './staff/StaffPanel';
import { counterRequest } from '../lib/counterApi';
import { formatZip, loadShippingConfig } from '../utils/shipping';
import { getSession } from '../utils/security';
import { money } from '../utils/commerce';
import '../styles/admin-shipping.css';

const formatCityRanges = ranges => (Array.isArray(ranges) ? ranges : [])
    .filter(pair => Array.isArray(pair) && pair.length === 2)
    .map(([start, end]) => `${formatZip(start)} a ${formatZip(end)}`)
    .join(' · ');

// Painel admin > Frete e entrega: cidades atendidas com frete regional,
// subsídio proporcional para o restante do Brasil e tabela por região.
// O cálculo da loja e do pedido usa estes valores diretamente do banco.
export default function AdminShipping({ onUnauthorized }) {
    const [config, setConfig] = useState(null);
    const [freeMin, setFreeMin] = useState('');
    const [subsidyPct, setSubsidyPct] = useState('0');
    const [cities, setCities] = useState([]);
    const [zones, setZones] = useState([]);
    const [saving, setSaving] = useState(false);

    const hydrate = frete => {
        setConfig(frete);
        setFreeMin(frete.free_min ? String(frete.free_min) : '');
        setSubsidyPct(frete.national_subsidy_pct !== undefined && frete.national_subsidy_pct !== null ? String(frete.national_subsidy_pct) : '0');
        setCities((frete.cities || []).map(city => ({
            ...city,
            price: String(city.price ?? ''),
            free_min: city.free_min ? String(city.free_min) : '',
            days_min: String(city.days_min ?? ''),
            days_max: String(city.days_max ?? ''),
        })));
        setZones((frete.zones || []).map(zone => ({
            ...zone,
            price: String(zone.price ?? ''),
            days_min: String(zone.days_min ?? ''),
            days_max: String(zone.days_max ?? ''),
        })));
    };

    useEffect(() => {
        loadShippingConfig(true).then(hydrate).catch(() => toast.error('Não foi possível carregar as regras de frete.'));
    }, []);

    const updateCity = (id, changes) => setCities(current => current.map(city => city.id === id ? { ...city, ...changes } : city));
    const updateZone = (id, changes) => setZones(current => current.map(zone => zone.id === id ? { ...zone, ...changes } : zone));

    const save = async event => {
        event.preventDefault();
        setSaving(true);
        try {
            const payload = {
                free_min: freeMin === '' ? null : Number(freeMin),
                national_subsidy_pct: subsidyPct === '' ? 0 : Number(subsidyPct),
                zones: zones.map(zone => ({
                    id: zone.id,
                    price: zone.price === '' ? null : Number(zone.price),
                    days_min: Number(zone.days_min),
                    days_max: Number(zone.days_max),
                })),
            };
            if (cities.length > 0) {
                payload.cities = cities.map(city => ({
                    id: city.id,
                    price: city.price === '' ? null : Number(city.price),
                    free_min: city.free_min === '' ? null : Number(city.free_min),
                    days_min: Number(city.days_min),
                    days_max: Number(city.days_max),
                }));
            }
            const data = await counterRequest({
                action: 'shipping_save', sessionToken: getSession()?.token || '',
                frete: payload,
            });
            hydrate(data.frete);
            loadShippingConfig(true).catch(() => {});
            toast.success('Regras de frete salvas. Já valem na loja.');
        } catch (failure) {
            if (failure.code === 'unauthorized') onUnauthorized?.();
            toast.error(failure.message);
        } finally { setSaving(false); }
    };

    if (!config) return <div className="gx-loading"><LoaderCircle className="spin" size={20} /> Carregando regras de frete…</div>;

    const pctNumber = Math.max(0, Math.min(100, Number(subsidyPct) || 0));

    return <form className="ship-admin" onSubmit={save}>
        {cities.length > 0 && <StaffPanel>
            <div className="ship-admin-head"><h2>Cidades atendidas com entrega regional</h2><p>Cada cidade usa sua faixa oficial de CEP. O cliente só vê o valor ou frete grátis depois de informar o CEP: a loja não compara cidades.</p></div>
            <div className="ship-admin-table" role="table" aria-label="Frete por cidade regional">
                <div className="ship-admin-row is-city is-head" role="row">
                    <span role="columnheader">Cidade</span>
                    <span role="columnheader">Frete base</span>
                    <span role="columnheader">Grátis a partir de</span>
                    <span role="columnheader">Prazo mín.</span>
                    <span role="columnheader">Prazo máx.</span>
                </div>
                {cities.map(city => <div className="ship-admin-row is-city" role="row" key={city.id}>
                    <span role="cell" className="ship-admin-zone"><strong>{city.label}</strong><small>{formatCityRanges(city.ranges)}</small></span>
                    <span role="cell" data-label="Frete base"><span className="ship-admin-money"><i>R$</i><input aria-label={`Frete base: ${city.label}`} type="number" min="0" max="1000" step="0.01" required value={city.price} onChange={event => updateCity(city.id, { price: event.target.value })} /></span></span>
                    <span role="cell" data-label="Grátis a partir de"><span className="ship-admin-money"><i>R$</i><input aria-label={`Frete grátis a partir de: ${city.label}`} type="number" min="0" max="100000" step="0.01" placeholder="Nunca" value={city.free_min} onChange={event => updateCity(city.id, { free_min: event.target.value })} /></span></span>
                    <span role="cell" data-label="Prazo mínimo"><input aria-label={`Prazo mínimo: ${city.label}`} type="number" min="0" max="90" step="1" required value={city.days_min} onChange={event => updateCity(city.id, { days_min: event.target.value })} /></span>
                    <span role="cell" data-label="Prazo máximo"><input aria-label={`Prazo máximo: ${city.label}`} type="number" min="0" max="90" step="1" required value={city.days_max} onChange={event => updateCity(city.id, { days_max: event.target.value })} /></span>
                </div>)}
            </div>
            {config.origin?.address && <p className="ship-admin-note">Retirada na loja: {config.origin.address}.</p>}
        </StaffPanel>}

        <StaffPanel>
            <div className="ship-admin-head"><h2>Subsídio de frete (restante do Brasil)</h2><p>Fora das cidades regionais acima, a farmácia cobre até este percentual do valor dos produtos no frete. Se o desconto cobrir o frete inteiro, sai grátis; se faltar, o cliente paga só a diferença.</p></div>
            <label className="ship-admin-field">
                <span>Percentual do pedido coberto no frete (%)</span>
                <span className="ship-admin-money"><i>%</i><input type="number" min="0" max="100" step="0.5" inputMode="decimal" value={subsidyPct} onChange={event => setSubsidyPct(event.target.value)} /></span>
            </label>
            <p className="ship-admin-note">{pctNumber > 0 ? `Exemplo: em um pedido de R$ 500,00, a farmácia cobre até ${money(500 * pctNumber / 100)} do frete; em R$ 1.000,00, até ${money(1000 * pctNumber / 100)}.` : 'Em 0%, o cliente fora das cidades regionais paga o frete integral da tabela abaixo.'}</p>
        </StaffPanel>

        <StaffPanel>
            <div className="ship-admin-head"><h2>Preço e prazo por região (restante do Brasil)</h2><p>Calculado pelo CEP do cliente quando não pertence às cidades regionais. Prazo em dias úteis.</p></div>
            <div className="ship-admin-table" role="table" aria-label="Frete por região">
                <div className="ship-admin-row is-head" role="row"><span role="columnheader">Região</span><span role="columnheader">Preço</span><span role="columnheader">Prazo mínimo</span><span role="columnheader">Prazo máximo</span></div>
                {zones.map(zone => <div className="ship-admin-row" role="row" key={zone.id}>
                    <span role="cell" className="ship-admin-zone"><strong>{zone.label}</strong><small>{(zone.ufs || []).join(', ')}</small></span>
                    <span role="cell" data-label="Preço"><span className="ship-admin-money"><i>R$</i><input aria-label={`Preço do frete: ${zone.label}`} type="number" min="0" max="1000" step="0.01" required value={zone.price} onChange={event => updateZone(zone.id, { price: event.target.value })} /></span></span>
                    <span role="cell" data-label="Prazo mínimo"><input aria-label={`Prazo mínimo: ${zone.label}`} type="number" min="0" max="90" step="1" required value={zone.days_min} onChange={event => updateZone(zone.id, { days_min: event.target.value })} /></span>
                    <span role="cell" data-label="Prazo máximo"><input aria-label={`Prazo máximo: ${zone.label}`} type="number" min="0" max="90" step="1" required value={zone.days_max} onChange={event => updateZone(zone.id, { days_max: event.target.value })} /></span>
                </div>)}
            </div>
        </StaffPanel>

        <StaffPanel>
            <div className="ship-admin-head"><h2>Frete grátis nacional (opcional)</h2><p>Deixe em branco para não exibir faixa pública global de frete grátis e usar apenas as regras por cidade e o subsídio percentual acima.</p></div>
            <label className="ship-admin-field ship-admin-free">
                <span>Frete grátis nacional a partir de</span>
                <span className="ship-admin-money"><i>R$</i><input type="number" min="0" step="0.01" inputMode="decimal" placeholder="Sem aviso global" value={freeMin} onChange={event => setFreeMin(event.target.value)} /></span>
            </label>
            <p className="ship-admin-note">{Number(freeMin) > 0 ? `O cliente verá na loja: "Frete grátis em compras a partir de ${money(freeMin)}".` : 'Em branco: nenhuma faixa pública global é exibida.'}</p>
        </StaffPanel>

        <div className="ship-admin-actions"><Button type="submit" variant="primary" disabled={saving}>{saving && <LoaderCircle className="spin" size={18} aria-hidden="true" />}{saving ? 'Salvando…' : 'Salvar regras de frete'}</Button></div>
    </form>;
}
