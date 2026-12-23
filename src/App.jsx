import { lazy, Suspense } from 'react';
import { BrowserRouter, Navigate, Routes, Route } from 'react-router-dom';
import { PRESCRIPTION_PAGES_ENABLED } from './data/publicChannels';
import SeoManager from './components/SeoManager';
import ScrollToTop from './components/ScrollToTop';
import OAuthReturn from './components/OAuthReturn';

const HomePage = lazy(() => import('./pages/HomePage'));
const AtivosPage = lazy(() => import('./pages/AtivosPage'));
const LaboratorioPage = lazy(() => import('./pages/LaboratorioPage'));
const ReceitaPage = lazy(() => import('./pages/ReceitaPage'));
const PrescritoresPage = lazy(() => import('./pages/PrescritoresPage'));
const AvaliacoesPage = lazy(() => import('./pages/AvaliacoesPage'));
const Login = lazy(() => import('./pages/Login'));
const Admin = lazy(() => import('./pages/Admin'));
const CounterPage = lazy(() => import('./pages/CounterPage'));
const ColaboradoresPage = lazy(() => import('./pages/ColaboradoresPage'));
const FarmaceuticoPage = lazy(() => import('./pages/FarmaceuticoPage'));
const PartnerProgramPage = lazy(() => import('./pages/PartnerProgramPage'));
const PartnerRegistration = lazy(() => import('./pages/PartnerRegistration'));
const PartnerAccess = lazy(() => import('./pages/PartnerAccess'));
const PartnerPortal = lazy(() => import('./pages/PartnerPortal'));
const CartPage = lazy(() => import('./pages/CartPage'));
const CheckoutPage = lazy(() => import('./pages/CheckoutPage'));
const CustomerAccessPage = lazy(() => import('./pages/CustomerAccessPage'));
const AccountPage = lazy(() => import('./pages/AccountPage'));
const ProductPage = lazy(() => import('./pages/ProductPage'));
const ProductsPage = lazy(() => import('./pages/ProductsPage'));
const CouponLandingPage = lazy(() => import('./pages/CouponLandingPage'));
const QrCodePage = lazy(() => import('./pages/QrCodePage'));
const PaymentReturnPage = lazy(() => import('./pages/PaymentReturnPage'));
const PasswordResetPage = lazy(() => import('./pages/PasswordResetPage'));
const AboutPage = lazy(() => import('./pages/InstitutionalPages').then(module => ({ default: module.AboutPage })));
const PrivacyPage = lazy(() => import('./pages/InstitutionalPages').then(module => ({ default: module.PrivacyPage })));
const PurchaseInfoPage = lazy(() => import('./pages/InstitutionalPages').then(module => ({ default: module.PurchaseInfoPage })));
const CityPage = lazy(() => import('./pages/InstitutionalPages').then(module => ({ default: module.CityPage })));
const ReturnsPage = lazy(() => import('./pages/InstitutionalPages').then(module => ({ default: module.ReturnsPage })));
// Amostra da área de uma parceira, para mostrar a ela antes do cadastro real (fora do Google).
const PartnerPreviewPage = lazy(() => import('./pages/PartnerPreviewPage'));
// Página 3D do Hair Fiber Complex: o motor 3D só baixa nela.
const HairFiberPage = lazy(() => import('./pages/HairFiberPage'));

function App() {
  return (
    <BrowserRouter>
      <SeoManager />
      <ScrollToTop />
      <OAuthReturn />
      <Suspense fallback={<main role="status" style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', color: 'var(--text-main)' }}>Carregando Graphène…</main>}>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/ativos" element={PRESCRIPTION_PAGES_ENABLED ? <AtivosPage /> : <Navigate to="/" replace />} />
          <Route path="/laboratorio" element={<LaboratorioPage />} />
          <Route path="/receita" element={PRESCRIPTION_PAGES_ENABLED ? <ReceitaPage /> : <Navigate to="/" replace />} />
          <Route path="/prescritores" element={PRESCRIPTION_PAGES_ENABLED ? <PrescritoresPage /> : <Navigate to="/" replace />} />
          <Route path="/avaliacoes" element={<AvaliacoesPage />} />
          <Route path="/login" element={<Login />} />
          <Route path="/admin" element={<Admin />} />
          <Route path="/balcaographene" element={<CounterPage />} />
          <Route path="/colaboradores" element={<ColaboradoresPage />} />
          <Route path="/farmaceutico" element={<FarmaceuticoPage />} />
          <Route path="/parceiros" element={<PartnerProgramPage />} />
          <Route path="/parceiros/cadastro" element={<PartnerRegistration />} />
          <Route path="/parceiros/entrar" element={<PartnerAccess />} />
          <Route path="/parceiros/painel" element={<PartnerPortal />} />
          <Route path="/produtos" element={<ProductsPage />} />
          <Route path="/produto/:id" element={<ProductPage />} />
          <Route path="/hair-fiber-complex" element={<HairFiberPage />} />
          <Route path="/cupom/:code" element={<CouponLandingPage />} />
          <Route path="/dracarolinefrota" element={<PartnerPreviewPage slug="dracarolinefrota" />} />
          <Route path="/qrcode" element={<QrCodePage />} />
          <Route path="/carrinho" element={<CartPage />} />
          <Route path="/checkout" element={<CheckoutPage />} />
          <Route path="/entrar" element={<CustomerAccessPage />} />
          <Route path="/minha-conta" element={<AccountPage />} />
          <Route path="/pedido/retorno" element={<PaymentReturnPage />} />
          <Route path="/redefinir-senha" element={<PasswordResetPage />} />
          <Route path="/sobre" element={<AboutPage />} />
          <Route path="/farmacia-de-manipulacao-cabo-frio" element={<CityPage />} />
          <Route path="/privacidade" element={<PrivacyPage />} />
          <Route path="/compras" element={<PurchaseInfoPage />} />
          <Route path="/trocas" element={<ReturnsPage />} />
        </Routes>
      </Suspense>
    </BrowserRouter>
  );
}

export default App;
