import { Link } from 'react-router-dom';

// Linha curta perto do botão de cada formulário que pede dados pessoais (LGPD, artigo 9º).
const PrivacyNote = ({ children, className = '' }) => (
    <p className={`privacy-line ${className}`.trim()}>{children} <Link to="/privacidade" target="_blank" rel="noopener">Aviso de Privacidade</Link>.</p>
);

export default PrivacyNote;
