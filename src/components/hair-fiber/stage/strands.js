// A mecha: o desenho de fios do rótulo sai do papel. Cada fio é uma fita fina, curvada na placa de vídeo.
import { BufferAttribute, Color, DoubleSide, InstancedBufferAttribute, InstancedBufferGeometry, Matrix4, Mesh, ShaderMaterial, Vector2, Vector3 } from 'three';

// Formato de cada fio: abertura da mecha, tamanho e quantidade de ondas, soltura e quebra do desenho.
export const HAIR_SHAPES = {
    liso: { curl: 0.03, turns: 1.1, clump: 0.3, fluff: 0.0, width: 0.82, gloss: 1 },
    ondulado: { curl: 0.17, turns: 2.7, clump: 0.5, fluff: 0.05, width: 0.84, gloss: 0 },
    cacheado: { curl: 0.2, turns: 7, clump: 1, fluff: 0.12, width: 0.94, gloss: 0 },
    crespo: { curl: 0.12, turns: 16, clump: 1, fluff: 0.55, width: 1.08, gloss: 0 },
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
    attribute vec3 clump;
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

    const float TAU = 6.2831853;

    // Mecha em volta do pote: cruza a base, dá a volta por trás e passa sobre a tampa, sem tapar o nome do produto.
    vec3 orbit(float t) {
        float angle = -2.35 + t * 10.4 + uSpin;
        float side = abs(sin(angle));
        float radius = 1.3 + 0.36 * side * side + 0.5 * pow(max(0.0, t * 2.0 - 1.35), 2.0) + 0.55 * pow(max(0.0, 0.32 - t * 2.0), 2.0) * 4.0;
        float height = -0.02 + 2.92 * smoothstep(0.2, 0.84, t) + 0.55 * (t - 0.5) + 1.6 * pow(max(0.0, t - 0.86), 1.4) * 3.0;
        vec3 outward = vec3(sin(angle), 0.0, cos(angle));
        vec3 center = outward * radius;
        center.y = height;
        float open = pow(sin(3.14159 * clamp(t, 0.0, 1.0)), 0.7);
        float loose = 1.0 + 1.7 * pow(seed.z, 9.0);
        float a = seed.x * loose + 0.5 * sin(t * 13.0 + seed.z * TAU) * (loose - 0.8);
        center += outward * a * 0.15 * open;
        center.y += (seed.y * 0.27 * loose + 0.1 * sin(t * 9.0 + seed.w * TAU) * (loose - 0.75)) * open + 0.035 * sin(uTime * 0.8 + t * 7.0 + seed.z * 2.0) * open * uMotion;
        center += outward * 0.03 * sin(uTime * 0.7 + t * 9.0) * open * uMotion;
        return center;
    }

    // Mecha solta: cai do alto e muda de forma conforme o fio escolhido.
    vec3 hang(float t) {
        float free = smoothstep(0.02, 0.9, t);
        vec2 span = vec2(uWidth, 0.5);
        vec2 lock = clump.xy * span;
        vec2 loose = mix(vec2(seed.x, seed.y) * span, lock + vec2(seed.x, seed.y) * mix(0.3, 0.09, uClump), uClump);
        loose *= mix(0.62, 1.0, smoothstep(0.0, 0.4, t)) * mix(1.0, 0.9, smoothstep(0.6, 1.0, t));
        float length = uHangLength * (0.86 + 0.14 * seed.w - 0.2 * abs(clump.x + 0.15 * seed.x));
        vec3 p = vec3(uHangAt.x + loose.x, uHangTop - t * length, uHangAt.y + loose.y);
        float phase = mix(seed.z * 0.35, clump.z * TAU + seed.z * 0.55, uClump);
        float spin = t * uTurns * TAU + phase;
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
        if (uHang >= 0.999) return hang(t);
        vec3 around = (uPot * vec4(orbit(t), 1.0)).xyz;
        if (uHang <= 0.001) return around;
        float k = smoothstep(0.0, 1.0, clamp(uHang * 1.5 - t * 0.5, 0.0, 1.0));
        return mix(around, hang(t), k);
    }

    void main() {
        float t = mix(uFrom + seed.w * 0.07 * (1.0 - uHang), uGrow - fract(seed.w * 7.3) * mix(0.13, 0.05, uHang) * step(0.001, uGrow - 0.2), along);
        vec3 p = path(t);
        vec3 q = path(t + 0.006);
        vec4 viewP = modelViewMatrix * vec4(p, 1.0);
        vec4 viewQ = modelViewMatrix * vec4(q, 1.0);
        vec3 tangent = normalize(viewQ.xyz - viewP.xyz);
        vec3 toEye = normalize(-viewP.xyz);
        vec3 across = normalize(cross(tangent, toEye));
        float taper = smoothstep(0.0, 0.05, along) * smoothstep(1.0, 0.86, along);
        viewP.xyz += across * side * uThick * (0.6 + 0.8 * seed.w) * mix(0.18, 1.0, taper);
        vTangent = tangent;
        vView = toEye;
        vAlong = t;
        vShade = 0.5 + 0.62 * fract(seed.w * 13.7 + seed.z * 3.1) + 0.12 * seed.y;
        vShade *= mix(1.0, 0.62 + 0.38 * smoothstep(-0.55, 0.35, p.z), uHang);
        gl_Position = projectionMatrix * viewP;
    }`;

const fragmentShader = /* glsl */`
    uniform vec3 uRoot, uTip, uShine;
    uniform float uGloss;
    varying vec3 vTangent;
    varying vec3 vView;
    varying float vAlong;
    varying float vShade;
    float lobe(vec3 t, vec3 light, float power) {
        vec3 h = normalize(light + normalize(vView));
        float d = dot(t, h);
        return pow(sqrt(max(0.0, 1.0 - d * d)), power);
    }
    void main() {
        vec3 t = normalize(vTangent);
        vec3 key = normalize(vec3(-0.55, 0.75, 0.65));
        vec3 fill = normalize(vec3(0.8, 0.25, 0.5));
        float lit = 0.62 + 0.38 * sqrt(max(0.0, 1.0 - pow(dot(t, key), 2.0)));
        vec3 color = mix(uRoot, uTip, smoothstep(0.1, 0.95, vAlong)) * lit * vShade * 1.25;
        // Faixa de brilho que atravessa a mecha lisa.
        float band = exp(-pow((vAlong - 0.36 + (vShade - 0.8) * 0.05) * 11.0, 2.0)) + 0.5 * exp(-pow((vAlong - 0.72 + (vShade - 0.8) * 0.05) * 13.0, 2.0));
        color += uShine * band * uGloss * 0.5 * vShade;
        color += uShine * (lobe(t, key, 70.0) * 0.6 + lobe(t, key, 14.0) * 0.08 + lobe(t, fill, 46.0) * 0.26) * vShade;
        gl_FragColor = vec4(color, 1.0);
        #include <colorspace_fragment>
    }`;

// Uma fita só na memória, repetida para cada fio com a sua semente e a sua mecha. full: quantos fios a mecha completa tem.
export function createStrands(count, SEGMENTS, full = count) {
    const line = SEGMENTS + 1;
    const along = new Float32Array(line * 2);
    const side = new Float32Array(line * 2);
    const index = [];
    for (let i = 0; i < line; i += 1) {
        const a = i * 2;
        along.fill(i / SEGMENTS, a, a + 2);
        side.set([-1, 1], a);
        if (i < SEGMENTS) index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    const seed = new Float32Array(count * 4);
    const clump = new Float32Array(count * 3);
    let state = 11;
    const random = () => { state = (state * 16807) % 2147483647; return state / 2147483647; };
    const GROUPS = 25;
    const groups = Array.from({ length: GROUPS }, (_, i) => {
        const angle = i * 2.39996;
        const radius = Math.sqrt((i + 0.4) / GROUPS);
        return [Math.cos(angle) * radius, Math.sin(angle) * radius, random()];
    });
    for (let s = 0; s < count; s += 1) {
        const angle = random() * Math.PI * 2;
        const radius = Math.sqrt(random());
        seed.set([Math.cos(angle) * radius, Math.sin(angle) * radius, random(), random()], s * 4);
        clump.set(groups[s % GROUPS], s * 3);
    }
    const geometry = new InstancedBufferGeometry();
    geometry.setAttribute('along', new BufferAttribute(along, 1));
    geometry.setAttribute('side', new BufferAttribute(side, 1));
    geometry.setAttribute('seed', new InstancedBufferAttribute(seed, 4));
    geometry.setAttribute('clump', new InstancedBufferAttribute(clump, 3));
    geometry.setIndex(index);
    geometry.instanceCount = count;

    const shape = { ...HAIR_SHAPES.ondulado };
    let wanted = HAIR_SHAPES.ondulado;
    const colors = HAIR_COLORS.castanho.map(value => new Color(value));
    let wantedColors = HAIR_COLORS.castanho.map(value => new Color(value));
    const uniforms = {
        uTime: { value: 0 }, uGrow: { value: 0 }, uFrom: { value: 0 }, uHang: { value: 0 }, uMotion: { value: 1 },
        uCurl: { value: shape.curl }, uTurns: { value: shape.turns }, uClump: { value: shape.clump }, uFluff: { value: shape.fluff }, uWidth: { value: shape.width },
        uThick: { value: 0.0062 }, uGloss: { value: 0 }, uPointer: { value: new Vector3(0, 0, 0) }, uPush: { value: new Vector2() },
        uHangAt: { value: new Vector2() }, uPot: { value: new Matrix4() }, uSpin: { value: 0 }, uHangTop: { value: 4 }, uHangLength: { value: 6 },
        uRoot: { value: colors[0] }, uTip: { value: colors[1] }, uShine: { value: colors[2] },
    };
    const material = new ShaderMaterial({ uniforms, vertexShader, fragmentShader, side: DoubleSide });
    const mesh = new Mesh(geometry, material);
    mesh.frustumCulled = false;
    mesh.renderOrder = 0;

    return {
        mesh,
        uniforms,
        fuller: 1,
        // Aparelho lento: menos fios, um pouco mais grossos, para a mecha não ficar rala.
        setShare(share) { geometry.instanceCount = Math.round(count * share); this.fuller = (full / geometry.instanceCount) ** 0.6; },
        setShape(name) { wanted = HAIR_SHAPES[name] || wanted; },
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
            uniforms.uGloss.value = shape.gloss * uniforms.uHang.value;
            colors.forEach((color, i) => color.lerp(wantedColors[i], k));
        },
        dispose() { geometry.dispose(); material.dispose(); },
    };
}
