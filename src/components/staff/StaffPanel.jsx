// Bloco de conteúdo das telas internas: linha fina em volta, sem sombra nem brilho.
const StaffPanel = ({ children, className = '', ...props }) => <section className={`gx-panel ${className}`.trim()} {...props}>{children}</section>;

export default StaffPanel;
