import { Link } from 'react-router-dom';
import { ArrowLeft, ArrowRight, LoaderCircle } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { staffRoleLabels } from '../utils/counter';
import StaffFonts from '../components/staff/StaffFonts';
import '../styles/staff.css';

// Área da equipe: ponto de entrada depois do login normal do site.
// O botão do cabeçalho traz admin e equipe para cá; cada porta abre já conectada,
// porque todas as áreas usam a mesma conta do site (e-mail). Esta página não pede senha.
const doors = [
    {
        to: '/admin', title: 'Administração', roles: ['admin'],
        text: 'Pedidos, produtos, financeiro, parceiros, administradores e os acessos de toda a equipe por e-mail.',
    },
    {
        to: '/farmaceutico', title: 'Farmacêutico', roles: ['admin', 'farmaceutico'],
        text: 'Cadastro e revisão de produtos e matérias-primas, com gestão de imagens e informações técnicas.',
    },
    {
        to: '/balcaographene', title: 'Balcão', roles: ['admin', 'farmaceutico', 'balcao'],
        text: 'Orçamentos enviados pelos clientes, pedidos para separar e endereços de entrega.',
    },
    {
        to: '/parceiros/painel', title: 'Parceiros e influenciadores', roles: ['admin'],
        text: 'Painel de cada parceiro: cupons, indicações e comissões de quem divulga a Graphène.',
    },
];

export default function ColaboradoresPage() {
    const { customer, authReady, staffRole, staffRoleReady } = useStore();
    const roleLoading = Boolean(customer) && !staffRoleReady;
    const available = staffRole ? doors.filter(door => door.roles.includes(staffRole)) : [];

    return <main className="gx staff-root">
        <StaffFonts />
        <div className="staff-shell">
            <Link className="staff-back" to="/"><ArrowLeft size={16} aria-hidden="true" /> Voltar ao site</Link>
            <header className="staff-intro">
                <h1>Área da equipe</h1>
                {customer && <p>Conectado como <strong>{customer.email}</strong>{staffRole && <> · {staffRoleLabels[staffRole]}</>}. <Link to="/minha-conta">Minha conta</Link></p>}
            </header>

            {!authReady ? <p className="gx-loading" role="status"><LoaderCircle size={18} className="spin" aria-hidden="true" /> Conferindo seu login…</p>
                : !customer && <div className="staff-enter">
                    <p>Entre com a sua conta do site para ver as suas áreas.</p>
                    <Link className="gx-btn gx-btn-primary gx-btn-lg" to="/entrar" state={{ returnTo: '/colaboradores' }}>Entrar</Link>
                </div>}

            {roleLoading && <p className="gx-loading" role="status"><LoaderCircle size={18} className="spin" aria-hidden="true" /> Carregando as suas áreas…</p>}

            {customer && !roleLoading && !staffRole && <p className="gx-note is-bad" role="alert">A conta {customer.email} não tem acesso da equipe. Peça a um administrador para cadastrar o seu e-mail em Administração › Acessos da equipe.</p>}

            {available.length > 0 && <nav className="staff-doors" aria-label="Áreas da equipe">
                {available.map(({ to, title, text }) => <Link key={to} to={to} className="staff-door">
                    <h2>{title}</h2>
                    <p>{text}</p>
                    <ArrowRight size={22} aria-hidden="true" />
                </Link>)}
            </nav>}

            <p className="staff-note">Os e-mails do balcão e do farmacêutico são cadastrados em Administração › Acessos da equipe. A senha é trocada em <Link to="/minha-conta">Minha conta</Link>. Quer divulgar a Graphène? <Link to="/parceiros/cadastro">Cadastre-se como parceiro</Link>.</p>
        </div>
    </main>;
}
