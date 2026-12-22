import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Toaster } from 'sonner';
import AdminProducts from '../components/AdminProducts';
import AdminMaterials from '../components/AdminMaterials';
import StaffFonts from '../components/staff/StaffFonts';
import StaffSignIn from '../components/staff/StaffSignIn';
import { materialsApi } from '../lib/materialsApi';
import { counterRequest, enterStaffArea } from '../lib/counterApi';
import { currentAccountEmail, signInWithEmail, startGoogleLogin } from '../lib/accountAuth';
import { supabase } from '../lib/supabaseClient';
import { pharmacistProductsApi } from '../lib/productsApi';
import { PHARMACIST_SESSION_KEY, adminStaffSession, clearStaffSession, readStaffSession, staffRoleLabels } from '../utils/counter';
import { destroySession } from '../utils/security';
import '../styles/staff.css';

// Página do farmacêutico: cadastro e revisão dos produtos da loja.
// Entra com a conta do site (e-mail cadastrado pelo admin como farmacêutico).
// Administradores também entram, com o e-mail deles. O farmacêutico não
// tem acesso à administração; o servidor confere o tipo da conta em cada ação.
const allowedRoles = ['farmaceutico', 'admin'];
export default function FarmaceuticoPage() {
    const [session, setSession] = useState(() => readStaffSession(PHARMACIST_SESSION_KEY) || adminStaffSession());
    const [checked, setChecked] = useState(false);
    const [credentials, setCredentials] = useState({ email: '', password: '' });
    const [busy, setBusy] = useState(false);
    const [message, setMessage] = useState('');
    const [view, setView] = useState('products');

    const revoke = useCallback(text => {
        clearStaffSession(PHARMACIST_SESSION_KEY); setSession(null); setMessage(text || '');
    }, []);

    // Confere no servidor se a sessão salva ainda vale e se a conta é de farmacêutico.
    useEffect(() => {
        if (!session?.token || checked) return undefined;
        let active = true;
        counterRequest({ action: 'session', sessionToken: session.token })
            .then(data => {
                if (!active) return;
                if (!allowedRoles.includes(data.user?.role)) revoke('Esta conta não tem mais acesso de farmacêutico. Consulte o administrador.');
                else { setSession(current => current ? { ...current, user: data.user } : current); setChecked(true); }
            })
            .catch(failure => {
                if (!active) return;
                if (failure.code !== 'unauthorized') { setChecked(true); return; }
                // Admin: o token do painel venceu e é renovado ao entrar de novo.
                // Equipe: acesso encerrado pelo admin; sai também da conta do site neste navegador.
                if (session.borrowed) { destroySession(); revoke(''); }
                else supabase.auth.signOut({ scope: 'local' }).catch(() => {}).finally(() => revoke(failure.message));
            });
        return () => { active = false; };
    }, [session?.token, session?.borrowed, checked, revoke]);

    // Conta do site já conectada (inclusive depois do Google): entra direto, se tiver acesso.
    useEffect(() => {
        if (session) return undefined;
        let active = true;
        (async () => {
            if (!await currentAccountEmail() || !active) return;
            setBusy(true);
            try { const created = await enterStaffArea('farmaceutico', PHARMACIST_SESSION_KEY); if (active) { setMessage(''); setChecked(true); setSession(created); } }
            catch (failure) { if (active) setMessage(failure.message); }
            finally { if (active) setBusy(false); }
        })();
        return () => { active = false; };
    }, [session]);

    useEffect(() => {
        const storage = event => { if (event.key === PHARMACIST_SESSION_KEY && !event.newValue) revoke('O acesso foi encerrado em outra aba.'); };
        window.addEventListener('storage', storage);
        return () => window.removeEventListener('storage', storage);
    }, [revoke]);

    const api = useMemo(() => session?.token ? pharmacistProductsApi(session.token, revoke) : null, [session?.token, revoke]);
    const materialApi = useMemo(() => session?.token ? materialsApi(session.token, revoke) : null, [session?.token, revoke]);

    const login = async event => {
        event.preventDefault(); setBusy(true); setMessage('');
        try {
            await signInWithEmail(credentials.email, credentials.password);
            const created = await enterStaffArea('farmaceutico', PHARMACIST_SESSION_KEY);
            setCredentials({ email: '', password: '' }); setChecked(true); setSession(created);
        } catch (failure) { setMessage(failure.message); }
        finally { setBusy(false); }
    };

    const loginWithGoogle = async () => {
        setBusy(true); setMessage('');
        try { await startGoogleLogin('/farmaceutico'); }
        catch { setBusy(false); setMessage('Não foi possível iniciar o acesso com Google. Tente novamente.'); }
    };

    // Login único: sair daqui também sai da conta do site (e do painel admin) neste navegador.
    const logout = async () => {
        setBusy(true);
        try { await counterRequest({ action: 'logout', sessionToken: session.token }); } catch { /* A sessão local é encerrada de qualquer forma. */ }
        if (session.borrowed) destroySession();
        await supabase.auth.signOut({ scope: 'local' }).catch(() => {});
        revoke('Você saiu da área do farmacêutico.'); setChecked(false); setBusy(false);
    };

    if (!session) return <StaffSignIn
        title="Área do farmacêutico"
        lead="Entre com o e-mail cadastrado pelo administrador."
        credentials={credentials}
        onChange={setCredentials}
        onSubmit={login}
        onGoogle={loginWithGoogle}
        busy={busy}
        message={message}
        submitLabel="Entrar"
        back={{ to: '/colaboradores', label: 'Área da equipe' }}
    >
        <Link to="/entrar">Esqueci minha senha</Link>
    </StaffSignIn>;

    return <main className="gx staff-root">
        <StaffFonts />
        <Toaster position="top-right" richColors />
        <div className="staff-shell wide">
            <header className="staff-top">
                <div>
                    <h1>Catálogo</h1>
                    <p>{session.user?.displayName || session.user?.username} · {(staffRoleLabels[session.user?.role] || 'Farmacêutico').toLowerCase()}</p>
                </div>
                <nav className="staff-top-links" aria-label="Outras áreas">
                    {session.user?.role === 'admin' && <Link to="/admin">Administração</Link>}
                    <Link to="/balcaographene">Balcão</Link>
                    <Link to="/colaboradores">Área da equipe</Link>
                    <button type="button" onClick={logout} disabled={busy}>Sair</button>
                </nav>
            </header>
            <nav className="gx-tabs" aria-label="Catálogos"><button aria-pressed={view === 'products'} onClick={() => setView('products')}>Produtos</button><button aria-pressed={view === 'materials'} onClick={() => setView('materials')}>Matérias-primas</button></nav>
            <p className="staff-lead">{view === 'products' ? 'Cadastre e revise os produtos: foto, nome, descrição e preço. Arraste os cartões e clique em “Salvar ordem” para organizar a vitrine.' : 'Cadastre e revise matérias-primas, fornecedores, categorias, descrições e imagens. As alterações aparecem na página pública após salvar.'}</p>
            {view === 'products' ? api && <AdminProducts api={api} /> : materialApi && <AdminMaterials api={materialApi} />}
        </div>
    </main>;
}
