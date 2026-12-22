import '../../styles/staff-ui.css';

// Fontes só das telas internas: o React leva o <link> para o <head> quando a tela abre,
// então quem visita a loja não baixa nada disso.
const href = 'https://fonts.googleapis.com/css2?family=DM+Sans:opsz,wght@9..40,400;9..40,500;9..40,600;9..40,700&family=Fraunces:opsz,wght@9..144,400;9..144,500;9..144,600&family=IBM+Plex+Mono:wght@400;500&display=swap';

const StaffFonts = () => <link rel="stylesheet" href={href} />;

export default StaffFonts;
