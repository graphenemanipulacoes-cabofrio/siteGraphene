// A mecha: o desenho de fios do rótulo sai do papel. Cada fio é uma fita fina, curvada na placa de vídeo.
import { BufferAttribute, Color, DoubleSide, InstancedBufferAttribute, InstancedBufferGeometry, Matrix4, Mesh, ShaderMaterial, Vector2, Vector3 } from 'three';

// Formato de cada fio: tamanho e quantidade de ondas, união em mechas, soltura, abertura, brilho, quanto as pontas se juntam e parte dos fios usada (cacho ocupa mais espaço e pede menos fios).
export const HAIR_SHAPES = {
    liso: { curl: 0.03, turns: 1.1, clump: 0.16, fluff: 0.0, width: 0.74, gloss: 1, tip: 0.72, share: 1 },
    ondulado: { curl: 0.17, turns: 2.7, clump: 0.5, fluff: 0.03, width: 0.82, gloss: 0.25, tip: 0.7, share: 1 },
    cacheado: { curl: 0.2, turns: 7, clump: 1, fluff: 0.1, width: 0.94, gloss: 0, tip: 0.45, share: 0.76 },
    crespo: { curl: 0.12, turns: 16, clump: 1, fluff: 0.55, width: 1.08, gloss: 0, tip: 0, share: 0.64 },
};

export const HAIR_COLORS = {
    preto: ['#0a0807', '#171210', '#7d736b'],
    castanho: ['#2c1a11', '#5a3a26', '#c99a6e'],
    ruivo: ['#6e2511', '#a8451c', '#f0a068'],
    loiro: ['#8a5d22', '#c9963f', '#ffe3a3'],
    grisalho: ['#4f4c4b', '#a19d9a', '#ffffff'],
};

const vertexShader = /* glsl */`
    attribute float along;
    attribute float side;
    attribute vec4 seed;
    attribute vec4 clump;
    attribute vec2 lock;
    uniform float uTip, uHalf;
    uniform float uTime, uGrow, uFrom, uHang, uCurl, uTurns, uClump, uFluff, uWidth, uThick, uMotion;
    uniform vec3 uPointer;
    uniform vec2 uPush;
    uniform vec2 uHangAt;
    uniform mat4 uPot;
    uniform float uSpin;
    uniform float uHangTop, uHangLength;
    varying vec3 vTangent;
    varying vec3 vView;
    varying float vAlong;
    varying float vShade;
    varying float vEdge;
    varying float vRadius;
    varying float vCover;

    const float TAU = 6.2831853;
    float gSlide = 0.0; // quanto o fio já escorregou para fora do pote
    float gHung = 0.0; // 0: em volta do pote; 1: mecha solta

    // Mecha em volta do pote: cruza a base, dá a volta por trás e passa sobre a tampa, sem tapar o nome do produto.
    // Por trás ela sobe só na altura do rótulo: vista através do vidro, parecia estar dentro do pote.
    // Passou do fim da volta (t > 1), o fio segue por cima da tampa e sai pelo alto da tela.
    vec3 orbit(float way) {
        float t = min(way, 1.0);
        float past = max(way - 1.0, 0.0);
        float bend = 0.06 * (1.0 - exp(-past / 0.06));
        float angle = -2.35 + (t + bend) * 10.4 + uSpin;
        float side = abs(sin(angle));
        float radius = 1.3 + 0.36 * side * side + 0.5 * pow(max(0.0, t * 2.0 - 1.35), 2.0) + 0.55 * pow(max(0.0, 0.32 - t * 2.0), 2.0) * 4.0;
        float place = t + uSpin / 10.4; // a subida acompanha o lugar em volta do pote, mesmo com ele girado
        float height = -0.02 + 1.5 * smoothstep(0.16, 0.5, place) + 1.42 * smoothstep(0.6, 0.86, place) + 0.55 * (t - 0.5) + 1.6 * pow(max(0.0, t - 0.86), 1.4) * 3.0;
        vec3 outward = vec3(sin(angle), 0.0, cos(angle));
        vec3 center = outward * radius;
        center.y = height + 3.6 * past + 14.4 * (past - bend);
        float open = pow(sin(3.14159 * clamp(way - gSlide, 0.0, 1.0)), 0.7);
        float loose = 1.0 + 1.7 * pow(seed.z, 9.0) * smoothstep(-0.5, 0.35, outward.z);
        float a = seed.x * loose + 0.5 * sin(way * 13.0 + seed.z * TAU) * (loose - 0.8);
        center += outward * max(a, -1.2) * 0.15 * open; // nenhum fio entra no vidro
        center.y += (seed.y * 0.27 * loose + 0.1 * sin(way * 9.0 + seed.w * TAU) * (loose - 0.75)) * open + 0.035 * sin(uTime * 0.8 + way * 7.0 + seed.z * 2.0) * open * uMotion;
        center += outward * 0.03 * sin(uTime * 0.7 + way * 9.0) * open * uMotion;
        return center;
    }

    // Mecha solta: cai do alto e muda de forma conforme o fio escolhido.
    vec3 hang(float t) {
        float free = smoothstep(0.02, 0.9, t);
        vec2 span = vec2(uWidth, 0.5);
        // As pontas se juntam em mechinhas, como cabelo de verdade, em vez de caírem soltas como cerdas.
        vec2 own = mix(seed.xy, lock, uTip * smoothstep(0.25, 1.0, t));
        vec2 loose = mix(own * span, clump.xy * span + own * mix(0.3, 0.09, uClump), uClump);
        loose *= mix(0.62, 1.0, smoothstep(0.0, 0.4, t)) * mix(1.0, 0.9, smoothstep(0.6, 1.0, t));
        float length = uHangLength * (0.86 + 0.14 * seed.w - 0.2 * abs(clump.x + 0.15 * seed.x));
        vec3 p = vec3(uHangAt.x + loose.x, uHangTop - t * length, uHangAt.y + loose.y);
        float phase = mix(seed.z * 0.35, clump.z * TAU + seed.z * 0.55, uClump);
        float spin = t * uTurns * TAU + phase + uFluff * 1.5 * sin(t * 6.0 + seed.w * TAU);
        float amplitude = uCurl * smoothstep(0.0, 0.16, t) * (0.9 + 0.2 * sin(clump.z * 9.0));
        p.x += sin(spin) * amplitude;
        p.z += cos(spin) * amplitude * mix(0.35, 1.0, uClump);
        p.y += sin(spin * 2.0) * amplitude * 0.12;
        vec2 fluff = vec2(sin(t * 43.0 + seed.z * 60.0), cos(t * 37.0 + seed.w * 60.0));
        p.xz += fluff * uFluff * 0.075 * (0.4 + free) + vec2(seed.x, seed.y) * uFluff * 0.32 * free;
        float breeze = sin(uTime * 0.9 + t * 2.4 + seed.z * 0.5) * 0.09 + sin(uTime * 1.7 + t * 5.0 + clump.z * 6.0) * 0.03;
        p.x += (breeze * uMotion + uPush.x * 0.75) * free * free;
        p.y += abs(uPush.x) * 0.12 * free * free;
        p.z += (breeze * 0.5 * uMotion + uPush.y * 0.35) * free;
        // O dedo ou o mouse abre os fios.
        vec2 away = p.xy - uPointer.xy;
        float near = exp(-dot(away, away) * 2.6) * uPointer.z * free;
        p.xy += normalize(away + vec2(seed.x, 0.001)) * near * 0.42;
        return p;
    }

    vec3 path(float t) {
        return gHung > 0.5 ? hang(t) : (uPot * vec4(orbit(t + gSlide), 1.0)).xyz;
    }

    void main() {
        float body = clump.w; // fios de corpo: largos e escuros, no miolo, para o fundo não aparecer entre os outros
        // Do pote para a mecha solta, cada fio sai pelo próprio caminho e só depois cai do alto: nunca corta o pote.
        float turn = clamp(uHang * 1.25 - seed.z * 0.25, 0.0, 1.0);
        gHung = step(0.5, turn);
        gSlide = 1.6 * pow(turn * 2.0, 1.4) * (1.0 - gHung);
        float grow = uGrow * mix(1.0, smoothstep(0.0, 1.0, turn * 2.0 - 1.0), gHung);
        float last = grow - fract(seed.w * 7.3) * mix(0.13, 0.05, gHung) * smoothstep(0.1, 0.35, grow) - body * 0.1 * grow;
        float t = mix(uFrom + seed.w * 0.07 * (1.0 - gHung), max(last, uFrom), along);
        vec3 p = path(t);
        vec4 viewP = modelViewMatrix * vec4(p, 1.0);
        vec4 viewQ = modelViewMatrix * vec4(path(t + 0.003), 1.0);
        vec3 tangent = normalize(viewQ.xyz - viewP.xyz);
        vec3 toEye = normalize(-viewP.xyz);
        vec3 across = normalize(cross(tangent, toEye));
        float taper = smoothstep(0.0, 0.05, along) * smoothstep(1.0, mix(0.8, 0.5, body), along);
        float thick = uThick * (0.6 + 0.8 * seed.w) * (1.0 + 0.4 * gHung * (1.0 - uClump)) * mix(1.0, 4.2, body) * mix(0.2, 1.0, taper);
        // Borda macia: a fita ganha uma folga de cada lado e o fio mais fino que um ponto clareia em vez de virar serrilhado.
        float dot1 = -viewP.z / (projectionMatrix[1][1] * uHalf);
        float radius = thick / dot1;
        vCover = min(1.0, radius / 0.5);
        vRadius = max(radius, 0.5);
        vEdge = side * (vRadius + 0.75);
        viewP.xyz += across * vEdge * dot1;
        vTangent = tangent;
        vView = toEye;
        vAlong = t;
        float deep = length(seed.xy); // miolo da mecha mais escuro que a superfície
        vShade = (0.8 + 0.3 * fract(seed.w * 13.7 + seed.z * 3.1)) * (0.92 + 0.16 * clump.z);
        vShade *= mix(0.74 + 0.3 * deep, 1.0, gHung * (1.0 - uClump));
        vShade *= mix(1.0, 0.6 + 0.42 * smoothstep(-0.55, 0.4, p.z), gHung);
        vShade *= 1.0 - gHung * 0.2 * smoothstep(-0.2, 1.0, (p.x - uHangAt.x) / uWidth); // luz vem da esquerda
        vShade *= mix(1.0, 0.62, body);
        gl_Position = projectionMatrix * viewP;
    }`;

const fragmentShader = /* glsl */`
    uniform vec3 uRoot, uEnds, uShine;
    uniform float uGloss, uSolid;
    varying vec3 vTangent;
    varying vec3 vView;
    varying float vAlong;
    varying float vShade;
    varying float vEdge;
    varying float vRadius;
    varying float vCover;
    float lobe(vec3 t, vec3 light, vec3 eye, float power) {
        float d = dot(t, normalize(light + eye));
        return pow(sqrt(max(0.0, 1.0 - d * d)), power);
    }
    void main() {
        float cover = vCover * smoothstep(vRadius + 0.75, vRadius - 0.75, abs(vEdge));
        #ifdef SOFT
        if (cover < 0.03 || (cover >= 0.92 && uSolid > 0.5)) discard;
        #else
        if (cover < 0.92) discard;
        #endif
        vec3 t = normalize(vTangent);
        vec3 eye = normalize(vView);
        vec3 up = normalize(eye - t * dot(eye, t));
        vec3 key = normalize(vec3(-0.55, 0.75, 0.65));
        vec3 fill = normalize(vec3(0.8, 0.25, 0.5));
        float lit = 0.6 + 0.4 * sqrt(max(0.0, 1.0 - pow(dot(t, key), 2.0)));
        vec3 color = mix(uRoot, uEnds, smoothstep(0.05, 0.95, vAlong)) * lit * vShade * 1.25;
        // Dois brilhos, como no fio real: um claro na superfície e outro mais largo, da cor do cabelo.
        float shift = (vShade - 0.85) * 0.35;
        vec3 first = normalize(t + up * (shift - 0.06));
        vec3 second = normalize(t + up * (shift + 0.1));
        float band = exp(-pow((vAlong - 0.36 + (vShade - 0.8) * 0.12) * 9.0, 2.0)) + 0.45 * exp(-pow((vAlong - 0.74 + (vShade - 0.8) * 0.12) * 10.0, 2.0));
        color += uShine * band * uGloss * 0.42 * vShade;
        color += uShine * (lobe(first, key, eye, 60.0) * 0.42 + lobe(first, fill, eye, 44.0) * 0.18) * vShade;
        color += mix(uEnds, uShine, 0.35) * lobe(second, key, eye, 14.0) * 0.26 * vShade;
        // Fio largo o bastante ganha volume: borda um pouco mais escura.
        float round = clamp(vEdge / vRadius, -1.0, 1.0);
        color *= 1.0 - 0.28 * round * round * smoothstep(0.8, 2.0, vRadius);
        gl_FragColor = vec4(color, cover);
        #include <colorspace_fragment>
    }`;

// Quantos pedaços cada fio tem: liso pede poucos, crespo pede muitos para a curva não virar quina.
const DETAIL = [{ turns: 2, parts: 48 }, { turns: 2.95, parts: 84 }, { turns: 4.5, parts: 128 }, { turns: 9, parts: 150 }, { turns: 99, parts: 232 }];

// Uma fita só na memória, repetida para cada fio com a sua semente e a sua mecha. fine: quanto do detalhe usar. full: quantos fios a mecha completa tem.
export function createStrands(count, fine = 1, full = count) {
    const along = [];
    const side = [];
    const index = [];
    const levels = DETAIL.map(({ turns, parts }) => {
        const total = Math.round(parts * fine);
        const start = index.length;
        for (let i = 0; i <= total; i += 1) {
            const a = along.length;
            along.push(i / total, i / total);
            side.push(-1, 1);
            if (i < total) index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
        }
        return { turns, start, size: index.length - start };
    });
    let state = 11;
    const random = () => { state = (state * 16807) % 2147483647; return state / 2147483647; };
    const inDisc = () => { const angle = random() * Math.PI * 2; const radius = Math.sqrt(random()); return [Math.cos(angle) * radius, Math.sin(angle) * radius]; };
    const GROUPS = 25;
    const locks = Array.from({ length: 80 }, inDisc); // onde as pontas se juntam
    const groups = Array.from({ length: GROUPS }, (_, i) => {
        const angle = i * 2.39996;
        const radius = Math.sqrt((i + 0.4) / GROUPS);
        return [Math.cos(angle) * radius, Math.sin(angle) * radius, random()];
    });
    const hairs = Array.from({ length: count }, (_, s) => {
        const at = groups[s % GROUPS];
        const body = Math.floor(s / GROUPS) % 6 === 0 ? 1 : 0;
        const place = inDisc().map(value => value * (body ? 0.6 : 1));
        const lock = locks.reduce((best, item) => (Math.hypot(item[0] - place[0], item[1] - place[1]) < Math.hypot(best[0] - place[0], best[1] - place[1]) ? item : best));
        return { seed: [...place, random(), random()], clump: [...at, body], lock };
    });
    // Duas listas dos mesmos fios. soft: todos, do fundo para a frente, com borda macia. core: o miolo que esconde o que está atrás, com os fios de corpo primeiro.
    const shared = { along: new BufferAttribute(new Float32Array(along), 1), side: new BufferAttribute(new Float32Array(side), 1), index: new BufferAttribute(new Uint16Array(index), 1) };
    const createList = () => {
        const geometry = new InstancedBufferGeometry();
        geometry.setAttribute('along', shared.along);
        geometry.setAttribute('side', shared.side);
        geometry.setIndex(shared.index);
        const data = Object.entries({ seed: 4, clump: 4, lock: 2 }).map(([name, size]) => {
            const attribute = new InstancedBufferAttribute(new Float32Array(count * size), size);
            geometry.setAttribute(name, attribute);
            return [name, attribute];
        });
        return { geometry, write(list) {
            list.forEach((hair, i) => { for (const [name, attribute] of data) attribute.array.set(hair[name], i * attribute.itemSize); });
            data.forEach(([, attribute]) => { attribute.needsUpdate = true; });
        } };
    };
    const softList = createList();
    const coreList = createList();
    let shown = count;
    let bodies = 0;
    let hanging = false;
    const arrange = () => {
        const together = wanted.clump;
        const depth = hanging
            ? ({ seed, clump }) => seed[1] * (1 - 0.91 * together) + clump[1] * together
            : ({ seed }) => seed[0] * (1 + 1.7 * seed[2] ** 9); // em volta do pote, quem está mais para fora está mais perto
        const list = hairs.slice(0, shown);
        softList.write([...list].sort((a, b) => depth(a) - depth(b)));
        coreList.write([...list].sort((a, b) => b.clump[3] - a.clump[3]));
        bodies = list.filter(hair => hair.clump[3]).length;
    };

    const shape = { ...HAIR_SHAPES.ondulado };
    let wanted = HAIR_SHAPES.ondulado;
    arrange();
    const colors = HAIR_COLORS.castanho.map(value => new Color(value));
    let wantedColors = HAIR_COLORS.castanho.map(value => new Color(value));
    const uniforms = {
        uTime: { value: 0 }, uGrow: { value: 0 }, uFrom: { value: 0 }, uHang: { value: 0 }, uMotion: { value: 1 },
        uCurl: { value: shape.curl }, uTurns: { value: shape.turns }, uClump: { value: shape.clump }, uFluff: { value: shape.fluff }, uWidth: { value: shape.width },
        uThick: { value: 0.0062 }, uGloss: { value: 0 }, uPointer: { value: new Vector3(0, 0, 0) }, uPush: { value: new Vector2() },
        uHangAt: { value: new Vector2() }, uPot: { value: new Matrix4() }, uSpin: { value: 0 }, uHangTop: { value: 4 }, uHangLength: { value: 6 },
        uTip: { value: shape.tip }, uHalf: { value: 400 }, uSolid: { value: 0 },
        uRoot: { value: colors[0] }, uEnds: { value: colors[1] }, uShine: { value: colors[2] },
    };
    const core = new ShaderMaterial({ uniforms, vertexShader, fragmentShader, side: DoubleSide });
    const softMaterial = new ShaderMaterial({ uniforms, vertexShader, fragmentShader, side: DoubleSide, defines: { SOFT: 1 }, transparent: true, depthWrite: false });
    const mesh = new Mesh(coreList.geometry, core);
    const soft = new Mesh(softList.geometry, softMaterial);
    mesh.add(soft);
    for (const item of [mesh, soft]) item.frustumCulled = false;
    soft.renderOrder = 6; // depois do vidro do pote (5): senão a borda dos fios da frente fica por baixo dele

    // Quantos fios desenhar agora: a economia do aparelho e, com a mecha solta, o que o tipo de fio pede.
    let slow = 1;
    const settle = (changed = false) => {
        const next = Math.round(count * slow * (hanging ? wanted.share : 1));
        if (next === shown && !changed) return;
        shown = next;
        arrange();
    };

    return {
        mesh,
        uniforms,
        fuller: 1,
        // Aparelho lento: menos fios, um pouco mais grossos, para a mecha não ficar rala.
        setShare(share) { slow = share; settle(); },
        setShape(name) {
            if (!HAIR_SHAPES[name] || HAIR_SHAPES[name] === wanted) return;
            wanted = HAIR_SHAPES[name];
            settle(true);
        },
        setColor(name) { if (HAIR_COLORS[name]) wantedColors = HAIR_COLORS[name].map(value => new Color(value)); },
        // Passa de um tipo de fio para o outro aos poucos.
        update(dt, still) {
            const k = still ? 1 : 1 - Math.exp(-dt * 4.2);
            for (const key of Object.keys(shape)) shape[key] += (wanted[key] - shape[key]) * k;
            uniforms.uCurl.value = shape.curl;
            uniforms.uTurns.value = shape.turns;
            uniforms.uClump.value = shape.clump;
            uniforms.uFluff.value = shape.fluff;
            uniforms.uWidth.value = shape.width;
            uniforms.uTip.value = shape.tip;
            if (hanging !== uniforms.uHang.value > 0.5) {
                hanging = !hanging;
                settle(true);
            }
            this.fuller += ((full / shown) ** 0.6 - this.fuller) * k;
            // Mecha em volta do pote: sem cachos, o detalhe de ondulado basta.
            const level = levels.find(item => (uniforms.uHang.value > 0.999 ? shape.turns : Math.max(uniforms.uHang.value > 0.001 ? shape.turns : 3, 3)) <= item.turns);
            // Fio liso já sai na ordem certa: só os de corpo precisam de miolo. Cacho passa na frente de si mesmo: todos precisam.
            const solid = uniforms.uHang.value > 0.5 && wanted.clump > 0.6;
            uniforms.uSolid.value = solid ? 1 : 0;
            coreList.geometry.instanceCount = solid ? shown : bodies;
            softList.geometry.instanceCount = shown;
            for (const { geometry } of [coreList, softList]) geometry.setDrawRange(level.start, level.size);
            uniforms.uGloss.value = shape.gloss * uniforms.uHang.value;
            colors.forEach((color, i) => color.lerp(wantedColors[i], k));
        },
        dispose() { coreList.geometry.dispose(); softList.geometry.dispose(); core.dispose(); softMaterial.dispose(); },
    };
}
