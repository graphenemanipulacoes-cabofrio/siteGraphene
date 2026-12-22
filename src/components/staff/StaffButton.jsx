// Botão das telas internas (admin, equipe e parceiros). Mesma API do Button da loja,
// mas com o visual em `styles/staff-ui.css`. A loja continua usando `components/Button`.
const StaffButton = ({ children, variant = 'primary', size = 'md', className = '', ...props }) => (
    <button className={`gx-btn gx-btn-${variant} gx-btn-${size} ${className}`.trim()} {...props}>{children}</button>
);

export default StaffButton;
