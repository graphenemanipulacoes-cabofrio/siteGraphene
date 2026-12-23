import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowDown, ArrowRight, MoveHorizontal, Pause, Play, Plus, ShoppingBag } from 'lucide-react';
import { Toaster, toast } from 'sonner';
import { supabase } from '../lib/supabaseClient';
import { useStore } from '../context/StoreContext';
import { useCoupon } from '../context/CouponContext';
import { couponRate, discountedPrice } from '../lib/couponsApi';
import { productOptions, variantPrice } from '../utils/productOptions';
import { money } from '../utils/commerce';
import { productOutOfStock } from '../utils/productAvailability';
import { getWhatsAppUrl } from '../config';
import { business } from '../data/business';
import { LEGAL_NOTICE } from '../data/storeTexts';
import { ACTIVES, HAIR_FAQS, HAIR_FIBER, HAIR_TONES, HAIR_TYPES, lastDay, TOTAL_DOSE } from '../data/hairFiber';
import { PHONE } from '../components/hair-fiber/stage/layout';
import '../styles/hair-fiber.css';

const FONT = 'https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wdth,wght@12..96,75..100,400..800&display=swap';
const ASSETS = '/assets/hair-fiber';
const STILL = '(prefers-reduced-motion: reduce)';

const matches = query => typeof window !== 'undefined' && window.matchMedia(query).matches;

// Desenho do fio em cada botão.
const WAVES = {
    liso: 'M12 3v34',
    ondulado: 'M12 3c7 6 7 11 0 17s-7 11 0 17',
    cacheado: 'M5.5 5.0 6.4 4.6 8.7 4.5 12.0 5.0 15.2 6.2 17.6 8.0 18.5 10.2 17.6 12.3 15.3 14.1 12.0 15.3 8.8 15.9 6.4 15.8 5.5 15.3 6.4 14.9 8.8 14.8 12.0 15.3 15.2 16.5 17.6 18.3 18.5 20.5 17.6 22.7 15.3 24.5 12.0 25.7 8.7 26.2 6.4 26.1 5.5 25.7 6.4 25.2 8.7 25.1 12.0 25.6 15.3 26.9 17.6 28.7 18.5 30.8 17.6 33.0 15.3 34.8 12.0 36.0 8.7 36.5 6.4 36.4 5.5 36.0',
    crespo: 'M12 3l6 3-12 3 12 3-12 3 12 3-12 3 12 3-12 3 12 3-6 3',
};

// O 3D só baixa nesta página. Sem suporte a 3D (ou se algo falhar), a página usa as fotos.
function useStage(refs) {
    const stage = useRef(null);
    const [status, setStatus] = useState('loading');
    const [spun, setSpun] = useState(false);
    const [dosesOpen, setDosesOpen] = useState(false);

    useEffect(() => {
        let gone = false;
        let current = null;
        const fail = () => { if (!gone) setStatus('off'); };
        import('../components/hair-fiber/stage/stage').then(async ({ HairFiberStage, webglWorks }) => {
            if (gone) return;
            if (!webglWorks()) { fail(); return; }
            const phone = matches(PHONE);
            current = new HairFiberStage({
                canvas: refs.canvas.current,
                root: refs.root.current,
                ruler: refs.ruler.current,
                backdrop: refs.backdrop.current,
                label: `${ASSETS}/${phone ? 'rotulo-2048' : 'rotulo-3072'}.webp`,
                doses: ACTIVES,
                still: matches(STILL),
                quality: (navigator.hardwareConcurrency || 8) <= 4 ? 'low' : 'high',
            });
            current.doseNodes = refs.doses.current;
            current.onReady = () => setStatus('ready');
            current.onSpin = () => setSpun(true);
            current.onDoses = setDosesOpen;
            current.onFail = fail;
            stage.current = current;
            await current.start();
        }).catch(fail);
        return () => {
            gone = true;
            current?.dispose();
            stage.current = null;
        };
    }, [refs]);

    return { stage, status, spun, dosesOpen };
}

function useHairFiberProduct() {
    const [product, setProduct] = useState(null);
    const [loading, setLoading] = useState(true);
    useEffect(() => {
        let active = true;
        (async () => {
            try {
                const { data } = await supabase.from('produtos').select('*').eq('id', HAIR_FIBER.id).maybeSingle();
                if (active) setProduct(data || null);
            } catch {
                // Sem conexão com a loja, a página segue com "consulte o valor" pelo WhatsApp.
            } finally {
                if (active) setLoading(false);
            }
        })();
        return () => { active = false; };
    }, []);
    return { product, loading };
}

function Dose({ value }) {
    const [number, unit] = value.split(' ');
    return <strong>{number} <small>{unit}</small></strong>;
}

function Film() {
    const video = useRef(null);
    const section = useRef(null);
    const [phone] = useState(() => matches(PHONE));
    const [near, setNear] = useState(false);
    const [playing, setPlaying] = useState(false);
    const wanted = useRef(!matches(STILL));

    useEffect(() => {
        const node = section.current;
        const loader = new IntersectionObserver(([entry]) => { if (entry.isIntersecting) setNear(true); }, { rootMargin: '120% 0px' });
        const player = new IntersectionObserver(([entry]) => {
            const film = video.current;
            if (!film) return;
            if (entry.isIntersecting && wanted.current) film.play().catch(() => {});
            else film.pause();
        }, { threshold: 0.25 });
        loader.observe(node);
        player.observe(node);
        return () => { loader.disconnect(); player.disconnect(); };
    }, []);

    const toggle = () => {
        const film = video.current;
        if (!film) return;
        wanted.current = film.paused;
        if (film.paused) film.play().catch(() => {});
        else film.pause();
    };
    const file = phone ? 'rotina-celular' : 'rotina-computador';

    return (
        <section className="hf-film" ref={section} data-cover aria-label="Vídeo da rotina: acordar, duas cápsulas, um copo d’água, todo dia">
            <video
                ref={video}
                src={near ? `${ASSETS}/${file}.mp4` : undefined}
                poster={near ? `${ASSETS}/${file}.webp` : undefined}
                muted
                loop
                playsInline
                preload="metadata"
                onPlay={() => setPlaying(true)}
                onPause={() => setPlaying(false)}
            />
            <button type="button" className="hf-film-btn" onClick={toggle} aria-label={playing ? 'Pausar o vídeo' : 'Tocar o vídeo'}>
                {playing ? <Pause size={18} aria-hidden="true" /> : <Play size={18} aria-hidden="true" />}
            </button>
        </section>
    );
}

export default function HairFiberPage() {
    const root = useRef(null);
    const canvas = useRef(null);
    const ruler = useRef(null);
    const backdrop = useRef(null);
    const doses = useRef([]);
    const refs = useMemo(() => ({ root, canvas, ruler, backdrop, doses }), []);
    const { stage, status, spun, dosesOpen } = useStage(refs);

    const [type, setType] = useState('ondulado');
    const [tone, setTone] = useState('castanho');
    const [units, setUnits] = useState(1);
    const [dose, setDose] = useState(-1);
    const [touched, setTouched] = useState(false);

    const navigate = useNavigate();
    const { addItem, itemCount } = useStore();
    const { coupon } = useCoupon();
    const { product, loading } = useHairFiberProduct();
    const size = product ? productOptions(product).availableSizes[0] : null;
    const basePrice = product ? Number(variantPrice(product, size?.id || null, null)) || 0 : 0;
    const rate = basePrice > 0 ? couponRate(coupon, product.id) : 0;
    const price = rate > 0 ? discountedPrice(basePrice, rate) : basePrice;
    const { outOfStock, reason: stockNote } = productOutOfStock(product);
    const days = units * HAIR_FIBER.days;
    const pots = units === 1 ? '1 pote' : `${units} potes`;
    const whatsapp = getWhatsAppUrl(`Olá! Vim pela página do ${HAIR_FIBER.name} (${HAIR_FIBER.code}) e gostaria de consultar o valor para ${pots} (${days} dias).`);
    const notify = getWhatsAppUrl(`Olá! Quero saber quando o ${HAIR_FIBER.name} (${HAIR_FIBER.code}) volta ao estoque.`);

    useEffect(() => { stage.current?.setHair(type, tone); }, [stage, status, type, tone]);
    useEffect(() => { stage.current?.setKit(units); }, [stage, status, units]);
    useEffect(() => { stage.current?.setDose(dosesOpen ? dose : -1); }, [stage, status, dose, dosesOpen]);

    // Enquanto ninguém toca, as doses se apresentam sozinhas.
    useEffect(() => {
        if (!dosesOpen || touched || matches(STILL)) return undefined;
        const timer = setInterval(() => setDose(current => (current + 1) % ACTIVES.length), 5200);
        return () => clearInterval(timer);
    }, [dosesOpen, touched]);

    useEffect(() => {
        const meta = document.head.querySelector('meta[name="theme-color"]');
        const before = meta?.getAttribute('content');
        meta?.setAttribute('content', '#d6e6ee');
        return () => { if (before) meta?.setAttribute('content', before); };
    }, []);

    const pickDose = index => { setTouched(true); setDose(index); };

    const buy = () => {
        const added = addItem(
            { ...product, image_url: HAIR_FIBER.image },
            { size: size?.id || null, sizeLabel: size?.label || '60 cápsulas', flavor: null, flavorLabel: null, price: basePrice },
            units,
        );
        if (added) navigate('/carrinho');
        else toast.error('Não deu para colocar no carrinho. Tente de novo ou chame no WhatsApp.');
    };

    const chosen = ACTIVES[dose];

    return (
        <div className="hf" ref={root} data-stage={status} data-now="hero">
            <link rel="stylesheet" href={FONT} />
            <Toaster position="top-center" richColors />
            <div className="hf-back" ref={backdrop} aria-hidden="true" />
            <div className="hf-ruler" ref={ruler} aria-hidden="true" />
            <canvas className="hf-canvas" ref={canvas} aria-hidden="true" />

            <header className="hf-top">
                <Link to="/" aria-label="Graphène Manipulações, página inicial">
                    <img src={`${ASSETS}/logo-claro.webp`} alt="Graphène Farmácia de Manipulação" width="440" height="178" />
                </Link>
                {itemCount > 0 && (
                    <Link to="/carrinho" className="hf-cart"><ShoppingBag size={18} aria-hidden="true" /> Carrinho ({itemCount})</Link>
                )}
            </header>

            <main>
                <section className="hf-hero" aria-labelledby="hf-title">
                    <i className="hf-mark" data-scene="hero" style={{ top: '50%' }} />
                    <h1 id="hf-title"><span>Seu cabelo</span> <span>entrou na</span> <span>rotina.</span></h1>
                    <div className="hf-slot" aria-hidden="true" />
                    <picture className="hf-poster">
                        <source media={PHONE} srcSet={`${ASSETS}/capa-celular.webp`} width="1040" height="1560" />
                        <img src={`${ASSETS}/capa-computador.webp`} alt="Pote do Hair Fiber Complex: vidro transparente, tampa preta, rótulo preto e dourado e cápsulas douradas" width="1440" height="1440" fetchPriority="high" />
                    </picture>
                    <p className="hf-hint" data-gone={spun || undefined}><MoveHorizontal size={16} aria-hidden="true" /> Arraste o pote</p>
                    <div className="hf-hero-foot">
                        <p>Dez ativos em cada cápsula. Duas por dia. Manipulado em Cabo Frio.</p>
                        <a href="#quero" className="hf-btn">Quero o meu <ArrowDown size={18} aria-hidden="true" /></a>
                    </div>
                </section>

                <section className="hf-hair" aria-labelledby="hf-hair-title">
                    <i className="hf-mark" data-scene="fio" style={{ top: '50%' }} />
                    <div className="hf-hair-box">
                        <h2 id="hf-hair-title">E o seu fio, como é?</h2>
                        <div className="hf-types" role="group" aria-label="Tipo de fio">
                            {HAIR_TYPES.map(item => (
                                <button key={item.id} type="button" aria-pressed={type === item.id} onClick={() => setType(item.id)}>
                                    <svg viewBox="0 0 24 40" aria-hidden="true"><path d={WAVES[item.id]} /></svg>
                                    {item.label}
                                </button>
                            ))}
                        </div>
                        <div className="hf-tones" role="group" aria-label="Cor do cabelo">
                            {HAIR_TONES.map(item => (
                                <button key={item.id} type="button" aria-pressed={tone === item.id} aria-label={item.label} title={item.label} style={{ '--tone': item.color }} onClick={() => setTone(item.id)} />
                            ))}
                        </div>
                        <p>A fórmula é a mesma para todos eles.</p>
                    </div>
                </section>

                <section className="hf-label" aria-label="O rótulo por inteiro">
                    <i className="hf-mark" data-scene="frente" style={{ top: '14%' }} />
                    <i className="hf-mark" data-scene="formula" style={{ top: '42%' }} />
                    <i className="hf-mark" data-scene="formula" style={{ top: '52%' }} />
                    <i className="hf-mark" data-scene="lote" style={{ top: '80%' }} />
                    <i className="hf-mark" data-scene="lote" style={{ top: '88%' }} />
                    <div className="hf-pin">
                        <div className="hf-step" data-on="frente">
                            <h2>Leia antes de comprar.</h2>
                            {status !== 'off' && <p>Role a página. O pote vira.</p>}
                        </div>
                        <div className="hf-step" data-on="formula">
                            <h2>Tudo com dose.</h2>
                            <p>Os dez ativos, um por um, com a quantidade em cada cápsula.</p>
                        </div>
                        <div className="hf-step" data-on="lote">
                            <h2>Lote e validade.</h2>
                            <p>O seu pote sai com os dele. Acabou? Aponte a câmera no QR e peça de novo.</p>
                        </div>
                    </div>
                </section>

                <section className="hf-inside" aria-label="O que tem dentro">
                    <i className="hf-mark" data-scene="abre" style={{ top: '11%' }} />
                    <i className="hf-mark" data-scene="chuva" style={{ top: '34%' }} />
                    <i className="hf-mark" data-scene="capsula" style={{ top: '55%' }} />
                    <i className="hf-mark" data-scene="doses" style={{ top: '76%' }} />
                    <i className="hf-mark" data-scene="doses" style={{ top: 'calc(100% + 40svh)' }} />
                    <div className="hf-pin">
                        <div className="hf-step" data-on="abre chuva">
                            <h2>60 cápsulas.</h2>
                            <p>Duas por dia. Um pote, um mês.</p>
                        </div>
                        <div className="hf-step" data-on="capsula">
                            <h2>Agora abra uma.</h2>
                            <p>Continue rolando.</p>
                        </div>
                        <div className="hf-step hf-dose" data-on="doses">
                            {chosen ? (
                                <div key={chosen.name} className="hf-dose-now">
                                    <Dose value={chosen.dose} />
                                    <h2>{chosen.name}</h2>
                                    <p>{chosen.note}</p>
                                </div>
                            ) : (
                                <div className="hf-dose-now">
                                    <Dose value={TOTAL_DOSE} />
                                    <h2>de ativos em cada cápsula</h2>
                                    <p>{status === 'off' ? 'Duas cápsulas por dia, com água.' : 'O tamanho da esfera segue a dose. Toque em uma.'}</p>
                                </div>
                            )}
                        </div>
                        <ul className="hf-doses" data-open={dosesOpen || undefined}>
                            {ACTIVES.map((item, index) => (
                                <li key={item.name} ref={node => { doses.current[index] = node; }} data-out={item.mg < 20 || undefined} data-dark={item.mg === 20 && item.short === 'Ferro' ? true : undefined}>
                                    <button type="button" tabIndex={dosesOpen ? 0 : -1} aria-pressed={dose === index} aria-label={`${item.name}, ${item.dose}`} onClick={() => pickDose(index)} onPointerEnter={event => { if (event.pointerType === 'mouse') pickDose(index); }}>
                                        <span>{status === 'off' ? item.name : item.short}{(item.mg >= 50 || status === 'off') && <b>{item.dose}</b>}</span>
                                    </button>
                                </li>
                            ))}
                        </ul>
                    </div>
                </section>

                <Film />

                <section className="hf-kit" id="quero" aria-labelledby="hf-kit-title">
                    <i className="hf-mark" data-scene="kit" style={{ top: '-50svh' }} />
                    <img className="hf-kit-photo" src={`${ASSETS}/capa-computador.webp`} alt="Pote do Hair Fiber Complex" width="1440" height="1440" loading="lazy" />
                    <div className="hf-kit-box">
                        <h2 id="hf-kit-title">Quantos meses?</h2>
                        <div className="hf-kit-slot" aria-hidden="true" />
                        <div className="hf-units" role="group" aria-label="Quantidade de potes">
                            {[1, 2, 3].map(value => (
                                <button key={value} type="button" aria-pressed={units === value} onClick={() => setUnits(value)}>
                                    <strong>{value}</strong> {value === 1 ? 'pote' : 'potes'}
                                </button>
                            ))}
                        </div>
                        <div className="hf-days" aria-hidden="true">
                            {[1, 2, 3].map(month => (
                                <div key={month} data-on={units >= month || undefined}>
                                    {Array.from({ length: HAIR_FIBER.days }, (_, day) => <i key={day} style={{ '--d': day }} />)}
                                </div>
                            ))}
                        </div>
                        <p className="hf-until">{days} dias. Começando hoje, dura até <strong>{lastDay(units)}</strong>.</p>
                        <div className="hf-pay">
                            {outOfStock ? (
                                <>
                                    <p className="hf-pay-note">{stockNote}</p>
                                    <a className="hf-btn" href={notify} target="_blank" rel="noopener noreferrer">Avisar quando voltar <ArrowRight size={18} aria-hidden="true" /></a>
                                </>
                            ) : price > 0 ? (
                                <>
                                    <p className="hf-price">
                                        {rate > 0 && <s>{money(basePrice * units)}</s>}
                                        <strong>{money(price * units)}</strong>
                                        {units > 1 && !rate && <span>{money(price)} cada</span>}
                                    </p>
                                    <button type="button" className="hf-btn" onClick={buy}>Comprar {pots} <ArrowRight size={18} aria-hidden="true" /></button>
                                    <p className="hf-pay-note">Pix ou cartão de crédito. O frete aparece no carrinho, pelo seu CEP.</p>
                                </>
                            ) : (
                                <a className="hf-btn" href={whatsapp} target="_blank" rel="noopener noreferrer" aria-busy={loading}>Consultar o valor no WhatsApp <ArrowRight size={18} aria-hidden="true" /></a>
                            )}
                        </div>
                    </div>
                </section>

                <div className="hf-solid" data-cover>
                    <section className="hf-store" aria-labelledby="hf-store-title">
                        <picture>
                            <source media={PHONE} srcSet="/assets/banners/fachada-768.webp" />
                            <img src="/assets/banners/fachada-1280.webp" alt="Fachada da Graphène Farmácia de Manipulação, em Cabo Frio" width="1280" height="720" loading="lazy" />
                        </picture>
                        <div>
                            <h2 id="hf-store-title">Feito aqui, em Cabo Frio.</h2>
                            <p>{business.address.street}, {business.address.neighborhood}. Passe no balcão ou receba em casa, em qualquer lugar do Brasil.</p>
                            <p>Segunda a sexta, {business.hours.weekdays}. Sábado, {business.hours.saturday}.</p>
                            <a className="hf-link" href={getWhatsAppUrl(`Olá! Tenho uma dúvida sobre o ${HAIR_FIBER.name}.`)} target="_blank" rel="noopener noreferrer">Falar com a farmácia <ArrowRight size={17} aria-hidden="true" /></a>
                        </div>
                    </section>

                    <section className="hf-faq" aria-labelledby="hf-faq-title">
                        <h2 id="hf-faq-title">Antes de pedir</h2>
                        <div>
                            {HAIR_FAQS.map(item => (
                                <details key={item.question} name="hf-faq">
                                    <summary>{item.question} <Plus size={22} aria-hidden="true" /></summary>
                                    <p>{item.answer}</p>
                                </details>
                            ))}
                        </div>
                    </section>

                    <footer className="hf-foot">
                        <p className="hf-foot-name">{HAIR_FIBER.name}</p>
                        <p>{HAIR_FIBER.storage}</p>
                        <p>{LEGAL_NOTICE}</p>
                        <p>{business.legalName} · CNPJ {business.cnpj} · CRF-RJ {business.establishmentRegistration} · AFE {business.afe.number}<br />{business.address.street}, {business.address.neighborhood}, {business.address.city}/{business.address.region}</p>
                        <nav aria-label="Mais do site">
                            <Link to="/produtos">Outros produtos</Link>
                            <Link to="/compras">Pagamento e entrega</Link>
                            <Link to="/trocas">Trocas</Link>
                            <Link to="/privacidade">Privacidade</Link>
                        </nav>
                    </footer>
                </div>
            </main>

            <a href="#quero" className="hf-bar"><span><strong>{HAIR_FIBER.name}</strong>60 cápsulas, 30 dias</span><b>Quero o meu</b></a>
        </div>
    );
}
