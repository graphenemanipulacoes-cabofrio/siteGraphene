// Palco 3D da página: uma tela transparente fixa, dirigida pela rolagem, pelo dedo e pelos botões da página.
import {
    AmbientLight, Color, DirectionalLight, Group, MathUtils, NeutralToneMapping, PerspectiveCamera, Quaternion,
    Scene, SRGBColorSpace, Texture, TextureLoader, Vector3, WebGLRenderer,
} from 'three';
import { createBottle, LID_Y, POT_HEIGHT } from './bottle';
import { createCapsules, createHeroCapsule } from './capsules';
import { CapsulePhysics, COUNT } from './capsulePhysics';
import { createDoses } from './doses';
import { sceneFor } from './scenes';
import { SETTLED } from './settled';
import { PHONE } from './layout';
import { createStrands } from './strands';
import { studioEnvironment } from './studio';

const VIEW = 10; // altura visível
const FOV = 26;
const DISTANCE = VIEW / 2 / Math.tan(MathUtils.degToRad(FOV / 2));
const LEAVING = 30; // cápsulas que saem do pote
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const TURN = Math.PI * 2;

const SOFTWARE = /swiftshader|llvmpipe|softpipe|basic render/i;
const MODEST = /intel(?!.*\barc\b)|radeon(\(tm\))? (graphics|vega|hd|r[2-7])|geforce (gt |mx|[89]\d\dm?)/i;

// O que a placa de vídeo aguenta: 'high', 'low' (placa integrada) ou null (sem 3D, ou 3D desenhado pelo processador: a página usa as fotos).
// ?3d=high ou ?3d=low liga o 3D de qualquer jeito, para testar em máquina sem placa de vídeo.
export function gpuLevel() {
    const forced = ['high', 'low'].find(level => level === new URLSearchParams(window.location.search).get('3d'));
    try {
        const gl = document.createElement('canvas').getContext('webgl2', { failIfMajorPerformanceCaveat: !forced });
        if (!gl) return null;
        let name = String(gl.getParameter(gl.RENDERER));
        if (/webkit/i.test(name)) name = String(gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info')?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER));
        gl.getExtension('WEBGL_lose_context')?.loseContext();
        if (forced) return forced;
        if (SOFTWARE.test(name)) return null;
        return MODEST.test(name) || (navigator.hardwareConcurrency || 8) <= 4 ? 'low' : 'high';
    } catch { return null; }
}

// Safari antigo ignora as opções do createImageBitmap e o rótulo sairia de ponta-cabeça.
const SAFARI = /^((?!chrome|android|crios|fxios).)*safari/i;

// A imagem do rótulo é decodificada fora da linha principal, para não travar a página na abertura.
async function loadLabel(url) {
    if (typeof createImageBitmap !== 'function' || SAFARI.test(navigator.userAgent)) return new TextureLoader().loadAsync(url);
    const file = await (await fetch(url)).blob();
    const texture = new Texture(await createImageBitmap(file, { imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' }));
    texture.flipY = false;
    texture.needsUpdate = true;
    return texture;
}

// Passos de economia quando os quadros atrasam: nitidez e quantidade de fios.
// Economiza primeiro em fios: baixar demais a nitidez deixa o cabelo pixelado.
const SAVING = [{ sharp: 1, hair: 1 }, { sharp: 0.92, hair: 0.7 }, { sharp: 0.84, hair: 0.5 }, { sharp: 0.74, hair: 0.36 }];
const nextFrame = () => new Promise(resolve => { requestAnimationFrame(resolve); });

export class HairFiberStage {
    constructor({ canvas, root, ruler, backdrop, label, doses, still = false, quality }) {
        this.canvas = canvas;
        this.root = root;
        this.backdrop = backdrop;
        this.ruler = ruler;
        this.still = still;
        this.items = doses;
        this.labelUrl = label;
        this.doseNodes = [];
        this.chosenDose = -1;
        this.kitCount = 1;
        this.time = 0;
        this.spin = { offset: 0, speed: 0, drag: null, idle: 9 };
        this.pointer = { x: 0, y: 0, inside: 0, vx: 0, force: 0 };
        this.lean = { x: 0, y: 0 };
        this.push = 0;
        this.hop = { t: 9 };
        this.presence = [1, 0, 0];
        this.stops = [];
        this.covers = [];
        this.fogs = [];
        this.radii = []; // tamanho já escrito em cada botão das esferas
        this.lost = false;
        this.quality = quality;
        this.lastRy = 0;
        this.lastSpeed = 0;
        this.entry = still ? 1 : 0;
        this.y = 0; // rolagem, lida uma vez por quadro
        this.stirred = 0; // último instante em que alguém mexeu na página
        this.saving = { step: 0, count: 0, total: 0, before: 0, useless: 0 };
    }

    async start() {
        const renderer = new WebGLRenderer({ canvas: this.canvas, alpha: true, antialias: true, powerPreference: 'high-performance' });
        this.renderer = renderer;
        renderer.outputColorSpace = SRGBColorSpace;
        renderer.toneMapping = NeutralToneMapping;
        renderer.toneMappingExposure = 1.02;
        renderer.setClearColor(0x000000, 0);
        this.canvas.addEventListener('webglcontextlost', this.onLost);

        const texture = await loadLabel(this.labelUrl);
        if (this.gone) { texture.dispose(); return; }
        texture.colorSpace = SRGBColorSpace;
        texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
        this.texture = texture;

        const scene = new Scene();
        this.scene = scene;
        this.camera = new PerspectiveCamera(FOV, 1, 1, 80);
        this.camera.position.z = DISTANCE;
        this.environment = studioEnvironment(renderer);
        scene.environment = this.environment.texture;
        scene.add(new AmbientLight('#ffffff', 0.25));
        const key = new DirectionalLight('#fff6e6', 1.5);
        key.position.set(-6, 9, 9);
        scene.add(key);

        this.bottle = createBottle(texture);
        this.capsules = createCapsules();
        this.pots = [0, 1, 2].map(i => {
            const pot = this.bottle.build();
            const rig = new Group();
            const tilt = new Group();
            pot.group.position.y = -POT_HEIGHT / 2;
            pot.group.add(i ? this.capsules.clone() : this.capsules.mesh);
            tilt.add(pot.group);
            rig.add(tilt);
            scene.add(rig);
            rig.visible = !i;
            return { ...pot, rig, tilt };
        });
        this.physics = new CapsulePhysics(SETTLED);
        const order = Array.from({ length: COUNT }, (_, i) => i).sort((a, b) => (SETTLED[b * 6 + 1] + SETTLED[b * 6 + 4]) - (SETTLED[a * 6 + 1] + SETTLED[a * 6 + 4]));
        this.rank = [];
        order.forEach((capsule, place) => { this.rank[capsule] = place; });
        this.flights = Array.from({ length: LEAVING }, (_, r) => {
            const angle = r * 2.39996 + 0.6;
            const radius = 0.5 + 1.75 * Math.sqrt((r + 0.5) / LEAVING);
            return {
                spot: new Vector3(Math.cos(angle) * radius, 4 + (this.phoneFirst() ? 2 : 2.7) * (((r * 0.618) % 1)) + 0.3 * Math.sin(r * 5), Math.sin(angle) * radius * 0.55),
                turn: new Quaternion().setFromAxisAngle(new Vector3(Math.sin(r * 3), Math.cos(r * 7), Math.sin(r * 11)).normalize(), 0.6 + (r % 5) * 0.7),
            };
        });
        this.capsules.write(this.physics.p);

        this.hero = createHeroCapsule();
        this.hero.group.rotation.order = 'ZXY'; // gira no próprio eixo e só depois inclina
        scene.add(this.hero.group);
        this.doses = createDoses(this.items);
        scene.add(this.doses.group);
        const full = this.phoneFirst() ? 800 : 1000;
        this.strands = createStrands(this.quality === 'low' ? Math.round(full * 0.62) : full, this.quality === 'low' ? 0.75 : 1, full);
        this.strands.uniforms.uMotion.value = this.still ? 0 : 1;
        scene.add(this.strands.mesh);

        this.observer = new ResizeObserver(() => { this.dirty = true; });
        this.observer.observe(this.root);
        // O espaço do pote na compra muda quando o preço chega, sem mudar a altura da página.
        const shelf = this.root.querySelector('.hf-kit-slot');
        if (shelf) this.observer.observe(shelf);
        window.addEventListener('resize', this.onResize);
        this.bind();
        this.resize();
        this.measure();
        this.now = { ...this.target(), bgColor: undefined };
        this.color = new Color(this.now.bg);
        await this.warm();
        if (this.gone || this.lost) return;
        this.last = performance.now();
        this.stir();
        if (!this.manual) this.request = requestAnimationFrame(this.tick);
    }

    // Prepara tudo antes de mostrar, uma peça por quadro, com a foto ainda na tela: nada engasga na primeira vez que aparece.
    async warm() {
        const { renderer, scene, camera } = this;
        await renderer.compileAsync(scene, camera);
        const parts = [this.strands.mesh, this.pots[0].rig, this.hero.group, this.doses.group];
        for (const part of parts) {
            if (this.gone || this.lost) return;
            parts.forEach(item => { item.visible = item === part; });
            renderer.render(scene, camera);
            await nextFrame();
        }
        parts.forEach(item => { item.visible = true; });
    }

    stir() { this.stirred = performance.now(); }

    phoneFirst() { return window.matchMedia(PHONE).matches; }

    // ---- medidas da página ----
    resize() {
        const width = this.canvas.clientWidth || window.innerWidth;
        const height = this.canvas.clientHeight || window.innerHeight;
        const frame = this.ruler?.offsetHeight || height;
        this.viewHeight = window.innerHeight;
        if (width === this.width && height === this.height && frame === this.frameHeight) return;
        this.width = width;
        this.height = height;
        // No celular a barra do navegador some e volta: a tela 3D cobre a altura maior, as cenas usam a menor.
        this.frameHeight = Math.min(frame, height);
        this.unit = this.frameHeight / VIEW;
        this.phone = this.phoneFirst();
        this.halfWidth = width / this.unit / 2;
        const tall = height / this.unit;
        this.camera.fov = MathUtils.radToDeg(Math.atan(tall / 2 / DISTANCE)) * 2;
        this.camera.position.y = (VIEW - tall) / 2;
        this.sharpen();
        this.camera.aspect = width / height;
        this.camera.updateProjectionMatrix();
        this.dirty = true;
    }

    // Nitidez: a da tela, com teto de pontos desenhados (tela 4K não quadruplica o trabalho) e menos a economia em vigor.
    sharpen() {
        const { sharp, hair } = SAVING[this.saving.step];
        const budget = this.quality === 'low' ? 2.7e6 : 4.2e6;
        const top = Math.min(window.devicePixelRatio || 1, this.phone ? 2 : 1.5, Math.sqrt(budget / (this.width * this.height)));
        this.ratio = Math.max(Math.min(top, this.phone ? 1.1 : 0.7), top * sharp);
        this.renderer.setDrawingBufferSize(this.width, this.height, this.ratio);
        this.strands.setShare(hair);
        this.strands.uniforms.uHalf.value = this.height * this.ratio / 2;
    }

    measure() {
        this.dirty = false;
        this.stir();
        const top = window.scrollY;
        this.y = top;
        const place = node => node.getBoundingClientRect().top + top;
        this.stops = [...this.root.querySelectorAll('[data-scene]')]
            .map(node => ({ at: place(node), scene: sceneFor(node.dataset.scene, this.phone), name: node.dataset.scene, pinned: node.closest('.hf-label, .hf-inside') }))
            .sort((a, b) => a.at - b.at);
        this.stops.forEach(stop => { if (stop.pinned) Object.assign(stop, { from: place(stop.pinned), to: place(stop.pinned) + stop.pinned.offsetHeight - this.frameHeight }); });
        const box = this.phone && this.root.querySelector('.hf-hair-box');
        this.hair = box ? { from: place(box.closest('section')), bottom: place(box) + box.offsetHeight } : null;
        // No celular o tamanho do pote na abertura vem do espaço livre entre o título e o botão.
        const slot = this.phone && this.root.querySelector('.hf-slot');
        const opening = this.stops.find(stop => stop.name === 'hero');
        if (slot?.offsetHeight && opening) {
            opening.scene.h = slot.offsetHeight / this.unit;
            opening.scene.y = VIEW / 2 - (place(slot) + slot.offsetHeight / 2) / this.unit;
        }
        // Na compra, idem: entre a pergunta e os botões de quantidade.
        const shelf = this.phone && this.root.querySelector('.hf-kit-slot');
        const kit = this.stops.find(stop => stop.name === 'kit');
        if (shelf?.offsetHeight && kit) {
            const inside = place(shelf) - place(shelf.closest('section'));
            kit.scene.h = Math.min(kit.scene.h, (shelf.offsetHeight / this.unit) * 0.86);
            kit.scene.y = VIEW / 2 - (inside + shelf.offsetHeight * 0.47) / this.unit;
        }
        const film = this.root.querySelector('.hf-film');
        this.film = film ? place(film) : Infinity;
        this.covers = [...this.root.querySelectorAll('[data-cover]')].map(node => ({ from: place(node), to: place(node) + node.offsetHeight }));
        this.stops.forEach(stop => { stop.color = new Color(stop.scene.bg); });
        // Guardadas aqui para nenhum quadro precisar perguntar posições ao navegador.
        const shop = this.root.querySelector('[data-scene="kit"]')?.closest('section');
        this.kitTop = shop ? place(shop) : null;
        const pin = this.doseNodes[0]?.closest('.hf-pin');
        this.pinEnd = pin ? place(pin.parentElement) + pin.parentElement.offsetHeight - pin.offsetHeight : Infinity;
        this.fogs = [...this.root.querySelectorAll('.hf-hero-foot, .hf-hair-box, .hf-step')];
        this.css = '';
    }

    covered() {
        const from = this.y;
        const to = from + this.viewHeight;
        let reached = from;
        for (const cover of this.covers) if (cover.from <= reached + 1 && cover.to > reached) reached = cover.to;
        return reached >= to;
    }

    target() {
        const { stops } = this;
        if (!stops.length) return sceneFor('hero', this.phone);
        const at = this.y + this.frameHeight / 2;
        let i = 0;
        while (i < stops.length - 1 && stops[i + 1].at <= at) i += 1;
        const a = stops[i];
        const b = stops[Math.min(i + 1, stops.length - 1)];
        const t = b.at > a.at ? smooth(0.14, 0.9, (at - a.at) / (b.at - a.at)) : 0;
        const out = {};
        for (const key of Object.keys(a.scene)) if (key !== 'bg') out[key] = a.scene[key] + (b.scene[key] - a.scene[key]) * t;
        out.bg = a.scene.bg;
        this.goalColor = (this.goalColor || new Color()).lerpColors(a.color, b.color, smooth(0.25, 0.75, t));
        // O texto só aparece com a cena parada: nada de letra atravessando o pote. No meio do caminho, 'indo'.
        const stop = t > 0.5 ? b : a;
        const opening = b.name === 'doses' && a.name !== 'doses' && t > 0.5 && t < 0.86;
        const name = opening || !this.settled(stop) ? 'indo' : stop.name;
        if (name !== this.sceneName) { this.sceneName = name; this.root.dataset.now = name; }
        return out;
    }

    settled(stop) {
        if (!stop.pinned) return true;
        const { y } = this;
        return y > stop.from - this.frameHeight * 0.12 && (stop.name === 'doses' || y < stop.to + this.frameHeight * 0.05);
    }

    // Durante o filme a barra de compra sai da frente.
    watchFilm() {
        const on = this.y + this.frameHeight * 0.92 > this.film;
        if (on !== this.onFilm) { this.onFilm = on; this.root.toggleAttribute('data-film', on); }
    }

    // ---- dedo e mouse ----
    bind() {
        const { root } = this;
        const toWorld = event => ({ x: ((event.clientX / this.width) * 2 - 1) * this.halfWidth, y: VIEW / 2 - event.clientY / this.unit });
        const overPot = (event, margin = 1) => {
            if (!this.now) return false;
            const p = toWorld(event);
            const s = this.now.h / POT_HEIGHT;
            return Math.abs(p.x - this.now.x * this.halfWidth) < s * margin * (this.now.kit > 0.5 ? 2 : 1) && Math.abs(p.y - this.potY) < (this.now.h / 2) * margin;
        };
        const interactive = event => event.target.closest?.('a,button,input,label,select,textarea,summary,dialog,[data-solid]');
        this.onDown = event => {
            if (event.button > 0 || interactive(event)) return;
            const p = toWorld(event);
            this.stir();
            Object.assign(this.pointer, { x: p.x, y: p.y, inside: 1 });
            if (!overPot(event, event.pointerType === 'mouse' ? 1.05 : 1.25)) return;
            this.spin.drag = { id: event.pointerId, x: event.clientX, y: event.clientY, start: event.clientX, when: performance.now(), moved: 0 };
            if (event.pointerType === 'mouse') event.preventDefault();
            root.dataset.dragging = 'sim';
        };
        this.onMove = event => {
            const p = toWorld(event);
            this.stir();
            this.pointer.vx += (p.x - this.pointer.x) * 0.5;
            Object.assign(this.pointer, { x: p.x, y: p.y, inside: 1 });
            const { drag } = this.spin;
            if (drag && drag.id === event.pointerId) {
                const dx = event.clientX - drag.x;
                drag.x = event.clientX;
                drag.moved += Math.abs(dx);
                const turn = dx / (this.now.h * this.unit * 0.29);
                this.spin.offset += turn;
                this.spin.speed = this.spin.speed * 0.6 + turn * 60 * 0.4;
                this.spin.idle = 0;
                if (drag.moved > 24) this.onSpin?.();
            } else if (event.pointerType === 'mouse') {
                const hover = !interactive(event) && overPot(event) && !this.covered();
                if (hover !== this.hovering) { this.hovering = hover; root.dataset.pot = hover ? 'sim' : ''; }
            }
        };
        this.onUp = event => {
            const { drag } = this.spin;
            if (event.pointerType !== 'mouse') this.pointer.inside = 0;
            if (!drag || drag.id !== event.pointerId) return;
            if (event.type === 'pointerup' && drag.moved < 8 && performance.now() - drag.when < 350) this.shake();
            this.spin.drag = null;
            this.spin.idle = 0;
            delete root.dataset.dragging;
        };
        this.onLeave = () => { this.pointer.inside = 0; this.stir(); };
        root.addEventListener('pointerdown', this.onDown);
        window.addEventListener('pointermove', this.onMove, { passive: true });
        window.addEventListener('pointerup', this.onUp);
        window.addEventListener('pointercancel', this.onUp);
        document.documentElement.addEventListener('pointerleave', this.onLeave);
    }

    onResize = () => { this.resize(); this.dirty = true; };

    onLost = event => { event.preventDefault(); this.lost = true; this.onFail?.(); };

    // Toque no pote: ele chacoalha e as cápsulas pulam de verdade.
    shake() {
        if (this.still || this.now.lid > 0.05) return;
        this.hop.t = 0;
        this.stir();
        this.physics.wake();
        for (let i = 0; i < COUNT * 2; i += 1) {
            this.physics.v[i * 3] += (Math.random() - 0.5) * 2.4;
            this.physics.v[i * 3 + 1] += 1.6 + Math.random() * 2.6;
            this.physics.v[i * 3 + 2] += (Math.random() - 0.5) * 2.4;
        }
    }

    setHair(shape, color) { this.strands?.setShape(shape); this.strands?.setColor(color); this.push = this.still ? 0 : 0.6; this.stir(); }

    setKit(count) { this.kitCount = count; this.stir(); }

    setDose(index) { this.chosenDose = index; this.stir(); }

    // ---- quadro a quadro ----
    tick = stamp => {
        if (this.gone || this.lost) return;
        this.request = requestAnimationFrame(this.tick);
        if (document.hidden) { this.last = stamp; return; }
        const y = window.scrollY;
        if (y !== this.y) { this.y = y; this.stir(); }
        if (this.dirty) this.measure();
        this.watchFilm();
        if (this.covered()) { this.resting = true; return; }
        if (this.resting) { this.resting = false; this.snap = true; this.last = stamp; this.stir(); return; }
        const passed = clamp((stamp - this.last) / 1000, 0, 0.1); // o carimbo do quadro pode vir de antes do último
        // Ninguém mexendo: metade dos quadros basta para o balanço do cabelo. Com movimento reduzido, nem isso.
        const quiet = stamp - this.stirred > 1200 && this.entry >= 1 && !this.spin.drag && Math.abs(this.spin.speed) < 0.05;
        if (quiet && (this.still || passed < 0.025)) return;
        this.last = stamp;
        if (quiet) Object.assign(this.saving, { count: 0, total: 0 });
        else this.adapt(passed);
        this.frame(passed);
    };

    // Quadros atrasando: economiza um passo por vez em vez de travar a rolagem.
    adapt(passed) {
        const { saving } = this;
        saving.count += 1;
        if (saving.count > 2) saving.total += Math.min(passed, 0.05); // os dois primeiros ainda pagam a troca de tamanho; um soluço isolado pesa pouco
        if (saving.count < 24) return;
        const average = saving.total / (saving.count - 2);
        Object.assign(saving, { count: 0, total: 0 });
        if (saving.done || average < 0.0205) { saving.before = 0; return; }
        // Economizar não mudou nada: quem segura é o navegador (bateria fraca, tela de 30 quadros). Devolve a nitidez.
        if (saving.before && average < 0.045 && average > saving.before * 0.93) saving.useless += 1;
        if (saving.useless > 1) Object.assign(saving, { step: Math.max(0, saving.step - 2), done: true });
        else if (saving.step < SAVING.length - 1) { saving.step += 1; saving.before = average; } else return;
        this.sharpen();
    }

    frame(dt, fixed) {
        const goal = fixed || this.target();
        const { now } = this;
        this.time += this.still ? 0 : dt;
        const follow = fixed || this.snap ? 1 : 1 - Math.exp(-dt * (this.still ? 30 : 8.5));
        this.snap = false;
        for (const key of Object.keys(goal)) if (key !== 'bg') now[key] += (goal[key] - now[key]) * follow;
        if (this.goalColor && this.backdrop) {
            this.color.lerp(this.goalColor, follow);
            const css = `#${this.color.getHexString()}`;
            if (css !== this.css) {
                this.css = css;
                this.backdrop.style.backgroundColor = css;
                const [r, g, b] = [1, 3, 5].map(at => parseInt(css.slice(at, at + 2), 16));
                const fog = `rgba(${r}, ${g}, ${b}, .92)`; // fosco atrás dos textos, sempre na cor do fundo
                this.fogs.forEach(node => node.style.setProperty('--fog', fog));
            }
        }
        this.entry = Math.min(1, this.entry + dt / 2.4);
        this.place(dt, Boolean(fixed));
        this.renderer.render(this.scene, this.camera);
        if (!this.ready) { this.ready = true; this.onReady?.(); }
    }

    place(dt, fixed) {
        const { now, spin, time, still } = this;
        const motion = still || fixed ? 0 : 1;

        // Giro: arrasto com embalo; sem ninguém mexendo, volta para a posição da cena.
        if (!spin.drag) {
            spin.offset += spin.speed * dt;
            spin.speed *= Math.exp(-dt * 2.4);
            spin.idle += dt;
            if (spin.idle > 1.5) {
                const rest = Math.round(spin.offset / TURN) * TURN;
                spin.offset += (rest - spin.offset) * (1 - Math.exp(-dt * 1.7));
            }
        }
        this.lean.x += ((this.pointer.inside ? this.pointer.x / this.halfWidth : 0) - this.lean.x) * (1 - Math.exp(-dt * 3));
        this.lean.y += ((this.pointer.inside ? this.pointer.y / 5 : 0) - this.lean.y) * (1 - Math.exp(-dt * 3));
        const mouse = this.phone || !motion ? 0 : 1;
        this.hop.t += dt;
        const jolt = this.hop.t < 1.2 ? Math.sin(this.hop.t * 34) * Math.exp(-this.hop.t * 5.5) : 0;

        // Entrada: o pote começa igual à foto de espera, dá uma volta inteira e o cabelo se enrola nele.
        const enter = smooth(0, 1, this.entry);
        const scale = now.h / POT_HEIGHT;
        const ry = now.ry + spin.offset + (1 - enter) * -TURN + now.sway * (motion * (Math.sin(time * 0.55) * 0.09) + mouse * this.lean.x * 0.22);
        const rx = now.rx + mouse * -this.lean.y * 0.05;
        const rz = now.rz + jolt * 0.09;
        const x = now.x * this.halfWidth;
        // No trecho da compra os potes rolam junto com a página.
        const dock = this.kitTop !== null && !fixed ? -clamp((this.kitTop - this.y) / this.unit, -20, 20) * smooth(0.5, 1, now.kit) : 0;
        this.potY = now.y + dock;
        // No celular a mecha sobe junto com as perguntas do fio e o pote vem logo abaixo delas, sem passar por trás do texto.
        const gone = this.hair && !fixed ? this.y - this.hair.from : 0;
        this.hairRide = clamp(gone / this.unit, 0, 14);
        if (gone > 0 && gone < this.frameHeight * 1.2) this.potY = Math.min(this.potY, VIEW / 2 - (this.hair.bottom - this.y) / this.unit - 0.3 - now.h / 2);
        const y = this.potY + Math.abs(jolt) * 0.12 * scale;

        // Kit: um, dois ou três potes.
        const spread = now.kit;
        const layout = { 1: [[0, 0]], 2: [[-1.08, 0.12], [1.08, -0.12]], 3: [[0, 0.95], [-1.62, -0.55], [1.62, -0.55]] }[this.kitCount];
        this.pots.forEach((pot, i) => {
            const spot = layout[i];
            const present = spot ? 1 : 0;
            this.presence[i] += (present - this.presence[i]) * (fixed ? 1 : 1 - Math.exp(-dt * 7));
            pot.spot ||= { x: 0, z: 0 };
            const goalX = spot ? spot[0] : pot.spot.x;
            const goalZ = spot ? spot[1] : pot.spot.z;
            const k = fixed ? 1 : 1 - Math.exp(-dt * 7);
            pot.spot.x += (goalX - pot.spot.x) * k;
            pot.spot.z += (goalZ - pot.spot.z) * k;
            const amount = i ? this.presence[i] * smooth(0.15, 1, spread) : 1;
            pot.rig.visible = amount > 0.01 && Math.abs(y) < 5 + now.h * 1.6;
            const kitScale = 1 - spread * (this.phone ? [0, 0, 0.16, 0.34][this.kitCount] : [0, 0, 0.05, 0.16][this.kitCount]) * (i ? 1 : 1);
            const drop = i ? (1 - amount) * 3 : 0;
            pot.sized ??= kitScale;
            pot.sized += (kitScale - pot.sized) * k;
            const s = scale * pot.sized * (i ? 0.6 + 0.4 * amount : 1);
            pot.rig.scale.setScalar(s);
            pot.rig.position.set(x + pot.spot.x * s * spread, y - (scale - scale * pot.sized) * POT_HEIGHT * 0.5 + drop, pot.spot.z * s * spread);
            pot.tilt.rotation.set(rx, 0, rz);
            pot.group.rotation.y = ry + (i ? (i === 1 ? 0.25 : -0.25) * spread : 0);
            pot.shadow.material.opacity = clamp(now.shadow * (i ? amount : 1)) * (1 - clamp(now.lid) * 0.35);
            pot.shadow.rotation.z = -pot.group.rotation.y;
        });
        const main = this.pots[0];

        // Tampa: desenrosca, sobe e sai de lado.
        const lid = clamp(now.lid);
        const twist = smooth(0, 0.45, lid);
        const away = smooth(0.35, 1, lid);
        main.lid.position.set(away * (this.phone ? -1.4 : -1.9), LID_Y + twist * 0.42 + away * 0.7, away * -0.5);
        main.lid.rotation.set(away * -0.42, twist * 9, away * 0.7);

        this.moveCapsules(dt, ry, rx, rz, motion);
        main.rig.updateMatrixWorld(true);
        this.placeHero(dt, main, scale, motion);
        this.placeStrands(dt, main, ry, mouse);
    }

    moveCapsules(dt, ry, rx, rz, motion) {
        const { physics, now } = this;
        const speed = dt > 0 ? (ry - this.lastRy) / dt : 0;
        const accel = dt > 0 ? clamp((speed - this.lastSpeed) / dt, -26, 26) : 0;
        this.lastRy = ry;
        this.lastSpeed = speed;
        const spill = clamp(now.spill);
        let changed = false;
        if (motion && spill < 0.001) {
            if (Math.abs(accel) > 3.5) physics.wake();
            if (!physics.asleep) {
                const steps = Math.min(3, Math.max(1, Math.round(dt * 90)));
                for (let i = 0; i < steps; i += 1) physics.step(Math.min(dt, 0.034) / steps, Math.sin(rz) * -9.8, -9.8, Math.sin(rx) * 9.8, accel);
                changed = true;
            }
        }
        if (spill > 0.001 || this.wasSpilled) {
            const neck = new Vector3();
            const drift = new Vector3();
            this.capsules.write(physics.p, (i, mid, turn) => {
                const place = this.rank[i];
                if (place >= LEAVING) return 1;
                if (place === 0 && now.cap > 0.001) return 0.0001;
                const k = clamp(spill * 1.9 - (place / LEAVING) * 0.9);
                if (k <= 0) return 1;
                const flight = this.flights[place];
                const rise = smooth(0, 0.42, k);
                const open = 1 - (1 - clamp((k - 0.3) / 0.7)) ** 2.4;
                neck.set(mid.x * (1 - rise), mid.y + (2.75 - mid.y) * rise, mid.z * (1 - rise));
                drift.copy(flight.spot);
                drift.y += Math.sin(this.time * 0.8 + place) * 0.09;
                // O pote gira; as cápsulas no ar não.
                const c = Math.cos(-ry); const s = Math.sin(-ry);
                drift.set(drift.x * c + drift.z * s, drift.y, -drift.x * s + drift.z * c);
                mid.lerpVectors(neck, drift, open);
                turn.slerp(flight.turn, open);
                return 1;
            });
            this.wasSpilled = spill > 0.001;
        } else if (changed) this.capsules.write(physics.p);
    }

    placeHero(dt, main, scale, motion) {
        const { now, hero } = this;
        const cap = clamp(now.cap);
        hero.group.visible = cap > 0.001;
        const open = clamp(now.open);
        const centerX = now.capX * this.halfWidth;
        // No fim do trecho preso, cápsula e esferas sobem junto com o texto.
        const lift = clamp((this.y - this.pinEnd) / this.unit, 0, 20);
        if (hero.group.visible) {
            const k = smooth(0, 1, cap);
            const from = this.flights[0].spot.clone().applyMatrix4(main.tilt.matrixWorld);
            from.y -= (POT_HEIGHT / 2) * scale;
            hero.group.position.set(MathUtils.lerp(from.x, centerX, k), MathUtils.lerp(from.y, now.capY + lift, k), MathUtils.lerp(from.z, 0, k) + Math.sin(k * Math.PI) * 2);
            // Pote fechado: a cápsula solta não pode sobrar em cima da tampa.
            hero.group.scale.setScalar(MathUtils.lerp(scale, now.capSize / hero.length, k) * Math.max(0.0001, smooth(0, 0.5, now.spill)));
            const lean = MathUtils.lerp(0.55, this.phone ? -0.5 : 0.5, open);
            hero.group.rotation.set(0.25 * (1 - open), this.time * 0.35 * motion * (1 - open) + k * 5, -lean + (1 - k) * 2.2);
            const gap = open * (this.phone ? 0.56 : 0.6);
            const pull = smooth(0, 0.75, open);
            hero.cap.position.y = gap * pull;
            hero.body.position.y = -gap * pull;
            const shrink = 1 - 0.35 * smooth(0.4, 1, open);
            hero.cap.scale.setScalar(shrink);
            hero.body.scale.setScalar(shrink);
        }
        const amount = clamp(now.doses);
        this.doses.group.position.set(centerX, now.capY + lift, 0.4);
        this.doses.group.scale.setScalar(now.doseSize);
        this.doses.update(amount, this.chosenDose, this.time, dt, motion);
        // Os botões e nomes em HTML acompanham cada esfera.
        if (this.doseNodes.length && (amount > 0.8 || this.dosesShown)) {
            const { unit } = this;
            const eye = this.camera.position.y;
            this.doseNodes.forEach((node, i) => {
                if (!node) return;
                const { x: dx, y: dy, z: dz } = this.doses.meshes[i].position;
                const near = DISTANCE / (DISTANCE - 0.4 - dz * now.doseSize); // o que está mais perto parece maior
                const px = this.width / 2 + (centerX + dx * now.doseSize) * near * unit;
                const py = this.frameHeight / 2 - (eye + (now.capY + lift + dy * now.doseSize - eye) * near - lift) * unit;
                const r = Math.round(this.doses.spots[i].r * now.doseSize * near * unit);
                if (r !== this.radii[i]) { this.radii[i] = r; node.style.setProperty('--r', `${r}px`); }
                node.style.transform = `translate(${px.toFixed(1)}px, ${py.toFixed(1)}px)`;
            });
            const shown = amount > 0.86;
            if (shown !== this.dosesShown) { this.dosesShown = shown; this.onDoses?.(shown); }
        }
    }

    placeStrands(dt, main, ry, mouse) {
        const { now, strands, pointer } = this;
        const u = strands.uniforms;
        const grow = this.still ? 1 : smooth(0, 1, this.entry);
        u.uTime.value = this.time;
        u.uGrow.value = clamp(now.hair) * grow;
        u.uFrom.value = Math.min(clamp(now.from), u.uGrow.value);
        strands.mesh.visible = u.uGrow.value - u.uFrom.value > 0.02;
        if (!strands.mesh.visible) return;
        u.uHang.value = clamp(now.hang);
        u.uHangAt.value.set(now.hangX * this.halfWidth, 0);
        u.uHangTop.value = now.hangTop + this.hairRide;
        u.uHangLength.value = now.hangLength;
        u.uPot.value.copy(main.tilt.matrixWorld);
        u.uPot.value.elements[13] -= (POT_HEIGHT / 2) * main.rig.scale.y;
        u.uSpin.value = (ry - now.ry) * 0.3;
        pointer.force += ((pointer.inside ? 1 : 0) - pointer.force) * (1 - Math.exp(-dt * 5));
        u.uPointer.value.set(pointer.x, pointer.y, pointer.force);
        pointer.vx *= Math.exp(-dt * 6);
        this.push += (clamp(pointer.vx, -1.1, 1.1) - this.push) * (1 - Math.exp(-dt * 3.2));
        u.uPush.value.set(this.push + mouse * this.lean.x * 0.05, 0);
        strands.update(dt, this.still);
        u.uWidth.value *= now.hangWide;
        u.uCurl.value *= this.phone ? 1 : 1.3;
        u.uThick.value = 0.0043 * (this.phone ? 1 : 1.25) * strands.fuller * MathUtils.lerp(1, 1.25, u.uHang.value);
    }

    dispose() {
        this.gone = true;
        cancelAnimationFrame(this.request);
        this.observer?.disconnect();
        window.removeEventListener('resize', this.onResize);
        window.removeEventListener('pointermove', this.onMove);
        window.removeEventListener('pointerup', this.onUp);
        window.removeEventListener('pointercancel', this.onUp);
        document.documentElement.removeEventListener('pointerleave', this.onLeave);
        this.root.removeEventListener('pointerdown', this.onDown);
        this.canvas.removeEventListener('webglcontextlost', this.onLost);
        [this.bottle, this.capsules, this.hero, this.doses, this.strands, this.texture, this.environment].forEach(item => item?.dispose());
        this.pots?.forEach(pot => { pot.shadow.material.map.dispose(); pot.shadow.material.dispose(); pot.shadow.geometry.dispose(); });
        this.renderer?.dispose();
    }
}

