import { Link } from 'react-router-dom';
import { ArrowLeft, Chrome, LoaderCircle } from 'lucide-react';
import PasswordField from '../PasswordField';
import StaffButton from './StaffButton';
import StaffFonts from './StaffFonts';
import '../../styles/staff-sign-in.css';

// Entrada das áreas internas (admin, farmacêutico, balcão e parceiro): mesma tela, com o
// nome da área. Cada página cuida do que acontece ao entrar.
export default function StaffSignIn({ title, lead, credentials, onChange, onSubmit, onGoogle, busy, message, notice, submitLabel, back = { to: '/', label: 'Voltar ao site' }, children }) {
    const change = event => onChange({ ...credentials, [event.target.name]: event.target.value });
    return <main className="gx sign-in">
        <StaffFonts />
        <section className="sign-in-side">
            <div className="sign-in-box">
                <Link className="sign-in-back" to={back.to}><ArrowLeft size={16} aria-hidden="true" /> {back.label}</Link>
                <h1>{title}</h1>
                <p className="sign-in-lead">{lead}</p>
                {notice && <div className="gx-note">{notice}</div>}
                <form onSubmit={onSubmit}>
                    <label className="gx-field" htmlFor="staff-email"><span>E-mail</span>
                        <input id="staff-email" name="email" type="email" autoComplete="email" autoCapitalize="none" spellCheck={false} required value={credentials.email} onChange={change} />
                    </label>
                    <div className="gx-field">
                        <label className="gx-label" htmlFor="staff-password">Senha</label>
                        <PasswordField id="staff-password" name="password" autoComplete="current-password" required value={credentials.password} onChange={change} />
                    </div>
                    {message && <div className="gx-note is-bad" role="alert">{message}</div>}
                    <StaffButton type="submit" variant="primary" size="lg" disabled={busy}>
                        {busy && <LoaderCircle className="spin" size={18} aria-hidden="true" />}{busy ? 'Entrando…' : submitLabel}
                    </StaffButton>
                    <StaffButton type="button" variant="outline" size="lg" onClick={onGoogle} disabled={busy}>
                        <Chrome size={18} aria-hidden="true" /> Continuar com Google
                    </StaffButton>
                </form>
                <div className="sign-in-foot">{children}</div>
            </div>
        </section>
        <picture className="sign-in-photo">
            <source media="(max-width: 900px)" srcSet="/assets/banners/fachada-768.webp" />
            <img src="/assets/banners/fachada-1280.webp" alt="Fachada da Graphène em Cabo Frio" width="1280" height="720" />
        </picture>
    </main>;
}
