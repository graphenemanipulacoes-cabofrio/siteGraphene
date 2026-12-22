import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Chrome, KeyRound, LoaderCircle, ShieldCheck, UserPlus } from 'lucide-react';
import { supabase } from '../lib/supabaseClient';
import StoreLayout from '../components/StoreLayout';
import PasswordField from '../components/PasswordField';
import PrivacyNote from '../components/PrivacyNote';
import { useStore } from '../context/StoreContext';
import { currentStaffRole } from '../lib/accountAuth';
import { isEmbeddedBrowser } from '../utils/embeddedBrowser';

// Mensagens do login e do cadastro em português: o código do erro não muda com o idioma.
const tooManyAttempts = 'Muitas tentativas seguidas. Aguarde alguns minutos e tente de novo.';
const authErrorMessages = {
    over_request_rate_limit: tooManyAttempts,
    too_many_requests: tooManyAttempts,
    already_registered: 'Este e-mail já tem conta. Entre com sua senha ou use "Esqueci minha senha".',
    weak_password: 'Essa senha é fraca demais. Use pelo menos 10 caracteres, misturando letras, números e símbolos.',
    invalid_signup: 'Confira o nome, o e-mail e a senha (mínimo de 10 caracteres).',
};
const authErrorMessage = (code, mode) => authErrorMessages[code]
    || (mode === 'login' ? 'E-mail ou senha inválidos.' : 'Não foi possível criar a conta agora. Tente novamente.');

// O cadastro passa pela função customer-signup: cria a conta sem confirmação de e-mail
// e aplica o limite de tentativas no servidor.
const createAccount = async (email, password, fullName) => {
    const { data, error } = await supabase.functions.invoke('customer-signup', { body: { email, password, fullName } });
    let payload = data;
    if (error && !payload && error.context?.json) {
        try { payload = await error.context.json(); } catch { /* Resposta sem JSON. */ }
    }
    return error || payload?.error ? payload?.error || 'signup_unavailable' : null;
};

const CustomerAccessPage = () => {
    const navigate = useNavigate();
    const location = useLocation();
    const fromCheckout = location.state?.intent === 'checkout';
    // Quem vem do carrinho costuma ser cliente novo: a tela já abre em "Criar conta".
    const [mode, setMode] = useState(fromCheckout ? 'signup' : 'login');
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [fullName, setFullName] = useState('');
    const [message, setMessage] = useState('');
    const [error, setError] = useState('');
    const [loading, setLoading] = useState(false);
    const { addItem, authReady, customer } = useStore();
    // Dentro do Instagram e de apps parecidos, o e-mail vem antes do Google.
    const embedded = isEmbeddedBrowser();
    // Sem destino pedido (login pelo cabeçalho), admin e equipe vão direto para a área da equipe.
    const requestedReturn = location.state?.returnTo;
    const intent = location.state?.intent;
    const pendingProduct = location.state?.pendingProduct;
    const destinationAfterLogin = async target => target || (await currentStaffRole() ? '/colaboradores' : '/minha-conta');

    useEffect(() => {
        if (!authReady || !customer) return;
        const savedIntent = sessionStorage.getItem('graphene_oauth_intent');
        if (!savedIntent) return;
        sessionStorage.removeItem('graphene_oauth_intent');
        let intentData = {};
        try { intentData = JSON.parse(savedIntent) || {}; } catch { /* Intenção inválida: segue o destino padrão. */ }
        if (intentData.pendingProduct) addItem(intentData.pendingProduct);
        destinationAfterLogin(intentData.returnTo).then(target => navigate(target, { replace: true }));
    }, [addItem, authReady, customer, navigate]);

    const submit = async event => {
        event.preventDefault();
        setError(''); setMessage('');
        setLoading(true);
        try {
            if (mode === 'signup') {
                const signupError = await createAccount(email.trim(), password, fullName.trim());
                if (signupError) {
                    // Quem já tem conta passa para "Entrar" sem perder o que digitou.
                    if (signupError === 'already_registered') setMode('login');
                    setError(authErrorMessage(signupError, mode));
                    return;
                }
            }
            const { error: loginError } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
            if (loginError) {
                if (mode === 'signup') {
                    setMode('login');
                    setMessage('Conta criada. Entre com seu e-mail e senha.');
                    return;
                }
                setError(loginError.status === 429 ? tooManyAttempts : authErrorMessage(loginError.code, mode));
                return;
            }
            if (pendingProduct) addItem(pendingProduct);
            navigate(await destinationAfterLogin(requestedReturn), { replace: true });
        } catch {
            setError('Não foi possível conectar agora. Confira sua internet e tente novamente.');
        } finally {
            setLoading(false);
        }
    };

    const resetPassword = async () => {
        setError(''); setMessage('');
        if (!email) { setError('Informe seu e-mail para recuperar a senha.'); return; }
        try {
            const { error: resetError } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${window.location.origin}/redefinir-senha` });
            if (resetError) { setError(resetError.status === 429 ? tooManyAttempts : 'Não foi possível enviar a recuperação agora.'); return; }
            setMessage('Se o e-mail estiver cadastrado, você receberá o link de recuperação.');
        } catch {
            setError('Não foi possível enviar a recuperação agora.');
        }
    };

    const continueWithGoogle = async () => {
        setLoading(true); setError(''); setMessage('');
        sessionStorage.setItem('graphene_oauth_intent', JSON.stringify({ returnTo: requestedReturn, intent, pendingProduct }));
        const { error: oauthError } = await supabase.auth.signInWithOAuth({
            provider: 'google',
            options: { redirectTo: `${window.location.origin}/entrar?oauth=google` },
        });
        if (oauthError) {
            sessionStorage.removeItem('graphene_oauth_intent');
            setLoading(false);
            setError('google');
        }
    };

    const switchMode = () => { setMode(mode === 'login' ? 'signup' : 'login'); setError(''); setMessage(''); };
    const googleButton = <button type="button" disabled={loading} className="google-submit" onClick={continueWithGoogle}><Chrome size={19} /> Continuar com Google</button>;

    return <StoreLayout><section className="customer-access-page"><div className="access-card store-card">
        <div className="access-icon">{mode === 'login' ? <KeyRound size={25} /> : <UserPlus size={25} />}</div>
        <span className="eyebrow">Área do cliente</span><h1>{mode === 'login' ? 'Entre na sua conta' : 'Crie sua conta'}</h1><p>{intent === 'cart' ? 'Para adicionar produtos ao carrinho, entre ou crie sua conta.' : fromCheckout ? `${mode === 'login' ? 'Entre para continuar sua compra.' : 'Falta só isso para ir à entrega.'} Seus produtos continuam no carrinho.` : mode === 'login' ? 'Acompanhe pedidos, dados de entrega e suas compras.' : 'Cadastre-se para agilizar seus próximos pedidos.'}</p>
        {fromCheckout && <p className="access-switch">{mode === 'signup' ? 'Já tem conta?' : 'Primeira compra aqui?'} <button type="button" className="mode-switch" onClick={switchMode}>{mode === 'signup' ? 'Entrar' : 'Criar conta'}</button></p>}
        {!embedded && <>{googleButton}<div className="access-divider"><span>ou use seu e-mail</span></div></>}<form onSubmit={submit}>{mode === 'signup' && <label>Nome completo<input type="text" autoComplete="name" maxLength="120" placeholder="Seu nome completo" value={fullName} onChange={e => setFullName(e.target.value)} required /></label>}<label>E-mail<input type="email" autoComplete="email" placeholder="voce@exemplo.com" value={email} onChange={e => setEmail(e.target.value)} required /></label><label>Senha<PasswordField autoComplete={mode === 'login' ? 'current-password' : 'new-password'} minLength="10" placeholder="Mínimo de 10 caracteres" value={password} onChange={e => setPassword(e.target.value)} required />{mode === 'signup' && <span className="access-hint">Toque no olho para conferir o que digitou.</span>}</label>{error && <div className="access-alert error" role="alert">{error === 'google' ? 'Não foi possível iniciar o acesso com Google. Tente novamente.' : error}</div>}{message && <div className="access-alert success">{message}</div>}<button disabled={loading} className="access-submit">{loading ? <LoaderCircle className="spin" size={18} /> : mode === 'login' ? 'Entrar' : 'Criar conta'}</button></form>
        {embedded && <><div className="access-divider"><span>ou</span></div>{googleButton}<span className="access-hint access-embedded-note">Se o Google não abrir aqui, use seu e-mail ou abra o site no navegador do celular.</span></>}
        {mode === 'login' && <button className="password-reset-link" onClick={resetPassword}>Esqueci minha senha</button>}{!fromCheckout && <button className="mode-switch" onClick={switchMode}>{mode === 'login' ? 'Ainda não tenho conta' : 'Já tenho uma conta'}</button>}<PrivacyNote>Seus dados de conta são usados como explica o</PrivacyNote><Link className="back-store" to="/">Voltar à loja</Link><small><ShieldCheck size={14} /> Acesso seguro gerenciado pela Graphène.</small>
    </div><style>{accessStyles}</style></section></StoreLayout>;
};

const accessStyles = `
.customer-access-page{min-height:70vh;padding:64px 20px;display:grid;place-items:center;background:radial-gradient(circle at 50% 0,rgba(34,199,232,.13),transparent 37%)}.access-card{width:min(100%,440px);padding:34px;text-align:center}.access-icon{width:52px;height:52px;border-radius:16px;margin:0 auto 18px;display:grid;place-items:center;color:var(--brand-blue);background:rgba(34,199,232,.11);border:1px solid var(--border-blue)}.access-card h1{font-size:1.65rem;margin:5px 0 8px}.access-card>p{font-size:.9rem;margin-bottom:25px}.google-submit{width:100%;min-height:48px;display:flex;justify-content:center;align-items:center;gap:10px;border:1px solid rgba(255,255,255,.26);border-radius:10px;background:#fff;color:#16202e;font-weight:800;font-size:.9rem;cursor:pointer;transition:var(--transition)}.google-submit:hover{background:#f1f5f9;border-color:#fff;transform:translateY(-1px)}.access-divider{display:flex;align-items:center;gap:10px;margin:18px 0;color:var(--text-muted);font-size:.74rem;font-weight:700}.access-divider:before,.access-divider:after{content:'';height:1px;background:var(--border-subtle);flex:1}.access-card form{text-align:left;display:grid;gap:15px}.access-card label{display:grid;gap:7px;color:var(--text-main);font-size:.84rem;font-weight:700}.access-card input{border:1px solid var(--border-card);background:rgba(255,255,255,.055);color:var(--text-main);border-radius:10px;padding:13px 14px;outline:none}.access-card input::placeholder{color:var(--text-subtle)}.access-card input:focus{border-color:var(--brand-blue);box-shadow:0 0 0 3px rgba(34,199,232,.13)}.access-submit{min-height:48px;margin-top:5px;border:1px solid var(--brand-blue);border-radius:10px;background:var(--brand-blue);color:var(--action-ink);font-weight:800;font-size:.95rem;cursor:pointer;display:flex;justify-content:center;align-items:center;box-shadow:var(--shadow-btn)}.access-submit:hover{background:var(--brand-blue-light);border-color:var(--brand-blue-light)}.access-submit:disabled,.google-submit:disabled{opacity:.7;cursor:wait}.access-alert{padding:10px 12px;border-radius:8px;font-size:.8rem;line-height:1.4}.access-alert.error{background:rgba(251,113,133,.11);color:#fecdd3;border:1px solid rgba(251,113,133,.38)}.access-alert.success{background:rgba(36,211,154,.10);color:#a7f3d0;border:1px solid var(--border-green)}.password-reset-link,.mode-switch,.back-store{border:0;background:none;color:var(--brand-blue);font-size:.84rem;font-weight:700;cursor:pointer}.password-reset-link{display:block;margin:13px auto 0;color:var(--text-dim)}.password-reset-link:hover,.mode-switch:hover,.back-store:hover{color:var(--brand-blue-light);text-decoration:underline;text-underline-offset:3px}.mode-switch{margin-top:14px}.back-store{display:block;margin-top:10px}.access-card>p.access-switch{margin:-16px 0 18px;color:var(--text-dim)}.access-switch .mode-switch{margin:0;min-height:44px;padding:0 4px}.access-hint{color:var(--text-dim);font-size:.75rem;font-weight:500;line-height:1.45}.access-embedded-note{display:block;margin-top:9px}.access-card small{display:flex;justify-content:center;gap:5px;align-items:center;margin-top:24px;color:var(--text-muted);font-size:.72rem}.spin{animation:spin .7s linear infinite}@keyframes spin{to{transform:rotate(360deg)}}@media(max-width:480px){.customer-access-page{padding:36px 16px}.access-card{padding:27px 20px}}
`;

export default CustomerAccessPage;
