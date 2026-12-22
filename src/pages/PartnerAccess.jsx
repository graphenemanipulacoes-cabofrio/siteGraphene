import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import StaffSignIn from '../components/staff/StaffSignIn';
import { Toaster, toast } from 'sonner';
import { useStore } from '../context/StoreContext';
import { signInWithEmail, startGoogleLogin } from '../lib/accountAuth';

const PartnerAccess = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { customer } = useStore();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const submit = async event => {
    event.preventDefault(); setLoading(true);
    try { await signInWithEmail(email, password); navigate('/parceiros/painel'); }
    catch (error) { toast.error(error.message); }
    finally { setLoading(false); }
  };
  const google = async () => {
    setLoading(true);
    try { await startGoogleLogin('/parceiros/painel'); }
    catch { setLoading(false); toast.error('Não foi possível iniciar o acesso com Google. Tente novamente.'); }
  };
  const needsPartnerAccount = new URLSearchParams(location.search).get('reason') === 'not_partner';
  // Login único: quem já está conectado (parceiro ou administrador) abre o painel direto.
  return <>
    <Toaster position="top-right" richColors />
    <StaffSignIn
      title="Área do parceiro"
      lead="Veja as vendas confirmadas pelo seu cupom, as comissões e os repasses."
      credentials={{ email, password }}
      onChange={next => { setEmail(next.email); setPassword(next.password); }}
      onSubmit={submit}
      onGoogle={google}
      busy={loading}
      submitLabel="Entrar no painel"
      notice={needsPartnerAccount
        ? <span>A conta {customer?.email || 'conectada'} não possui uma solicitação de parceria. Entre com o e-mail usado no cadastro ou <Link to="/parceiros/cadastro">solicite sua parceria</Link>.</span>
        : customer ? <span>Você está conectado como {customer.email}. <Link to="/parceiros/painel">Abrir o painel</Link></span> : null}
    >
      <p>Ainda não se cadastrou? <Link to="/parceiros/cadastro">Solicitar parceria</Link></p>
    </StaffSignIn>
  </>;
};

export default PartnerAccess;
