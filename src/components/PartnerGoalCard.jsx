import { PARTNER_STATUS_LABELS } from '../utils/partnerResults';
import '../styles/partnerResults.css';

const money = value => Number(value || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

const messages = {
    scheduled: 'Seu período de teste começa em breve.',
    learning: 'O primeiro mês é para ajustar o conteúdo. Acompanhe suas vendas por aqui.',
    on_track: 'Você está no caminho. Continue com as postagens combinadas.',
    attention: 'Fale com a diretoria para ajustarmos o conteúdo juntos.',
    review: 'A Graphène vai conversar com você sobre os próximos meses da parceria.',
    commission_only: 'Sua parceria segue com comissão sobre as vendas do seu cupom.',
};

// Painel da parceira: mostra vendas e postagens. Mínimo, meta, custos e lucro são internos e não chegam aqui.
export default function PartnerGoalCard({ goal }) {
    if (!goal) return null;
    const commissionOnly = goal.phase === 'commission_only';
    return <section className="pr-goal-card" aria-labelledby="partner-goal-title">
        <div className="pr-goal-head">
            <div><h2 id="partner-goal-title">Sua parceria este mês</h2><p>{messages[goal.status]}</p></div>
            <span className={`pr-status is-${goal.status}`}>{PARTNER_STATUS_LABELS[goal.status]}</span>
        </div>
        <div className="pr-goal-progress">
            <div className="pr-goal-values"><strong>{money(goal.monthSales)}</strong><span>em vendas com o seu cupom neste mês</span></div>
            <small>Contam só pedidos pagos, sem frete.</small>
        </div>
        {!commissionOnly && <ul className="pr-goal-facts">
            <li>{goal.reels.done} de {goal.reels.required} Reels</li>
            <li>{goal.stories.done} de {goal.stories.required} Stories</li>
            {goal.phase === 'test' && goal.daysLeft !== null && <li>{goal.daysLeft} {goal.daysLeft === 1 ? 'dia restante' : 'dias restantes'} de teste</li>}
        </ul>}
    </section>;
}
