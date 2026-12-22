import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { clearFailedAttempts } from '../utils/security';
import { currentAccountEmail, ensureAdminSession, sendPasswordReset, signInWithEmail, startGoogleLogin } from '../lib/accountAuth';
import { Toaster, toast } from 'sonner';
import StaffSignIn from '../components/staff/StaffSignIn';

// Administração: mesma conta do site (e-mail e senha ou Google). O e-mail precisa
// estar cadastrado como administrador; quem já está conectado entra direto.
const Login = () => {
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [loading, setLoading] = useState(true);
    const [notice, setNotice] = useState('');
    const navigate = useNavigate();

    useEffect(() => {
        clearFailedAttempts();
        let active = true;
        (async () => {
            const signedEmail = await currentAccountEmail();
            const session = signedEmail ? await ensureAdminSession() : null;
            if (!active) return;
            if (session) { navigate('/admin', { replace: true }); return; }
            if (signedEmail) setNotice(`A conta ${signedEmail} não tem acesso de administrador. Entre com um e-mail de administrador.`);
            setLoading(false);
        })();
        return () => { active = false; };
    }, [navigate]);

    const handleLogin = async (e) => {
        e.preventDefault();
        setLoading(true); setNotice('');
        try {
            await signInWithEmail(email, password);
            setPassword('');
            const session = await ensureAdminSession();
            if (!session) {
                setNotice('Este e-mail entrou na conta do site, mas não tem acesso de administrador.');
                return;
            }
            toast.success('Login realizado com sucesso!');
            navigate('/admin');
        } catch (error) {
            toast.error(error.message || 'Não foi possível entrar agora. Tente novamente.');
        } finally {
            setLoading(false);
        }
    };

    const handleGoogle = async () => {
        setLoading(true);
        try { await startGoogleLogin('/login'); }
        catch { setLoading(false); toast.error('Não foi possível iniciar o acesso com Google. Tente novamente.'); }
    };

    const handleReset = async () => {
        if (!email) return toast.error('Digite seu e-mail para receber o link de nova senha.');
        try { await sendPasswordReset(email); toast.success('Se o e-mail estiver cadastrado, você receberá o link para criar uma nova senha.'); }
        catch (error) { toast.error(error.message); }
    };

    return <>
        <Toaster position="top-right" richColors />
        <StaffSignIn
            title="Painel da farmácia"
            lead="Entre com o e-mail cadastrado como administrador."
            credentials={{ email, password }}
            onChange={next => { setEmail(next.email); setPassword(next.password); }}
            onSubmit={handleLogin}
            onGoogle={handleGoogle}
            busy={loading}
            message={notice}
            submitLabel="Entrar no painel"
        >
            <button type="button" onClick={handleReset}>Esqueci minha senha</button>
        </StaffSignIn>
    </>;
};

export default Login;
