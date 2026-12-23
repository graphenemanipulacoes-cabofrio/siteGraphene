// O pote real em 3D, medido na foto do produto: vidro, tampa preta canelada e o rótulo impresso dando a volta.
// Uma unidade = raio do corpo do pote.
import {
    BackSide, BufferAttribute, BufferGeometry, Color, CylinderGeometry, DoubleSide, FrontSide, Group, LatheGeometry,
    Mesh, MeshPhysicalMaterial, MeshStandardMaterial, Vector2,
} from 'three';
import { contactShadow } from './studio';

export const POT_HEIGHT = 3.5;
export const LID_Y = 2.7;
export const LABEL = { radius: 1.006, bottom: 0.336, height: 1.763, aspect: 3638 / 1157 };
export const LABEL_ARC = (LABEL.height * LABEL.aspect) / LABEL.radius;

const arc = (cx, cy, r, from, to, steps) => Array.from({ length: steps + 1 }, (_, i) => {
    const a = from + ((to - from) * i) / steps;
    return new Vector2(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
});

function outerProfile() {
    return [
        new Vector2(0, 0.05), new Vector2(0.62, 0.05), new Vector2(0.72, 0.005),
        ...arc(0.78, 0.22, 0.22, -Math.PI / 2, 0, 9),
        new Vector2(1, 0.6), new Vector2(1, 1.4), new Vector2(1, 2.16),
        ...arc(0.76, 2.16, 0.24, 0, Math.PI / 2.35, 9),
        ...arc(0.86, 2.5, 0.12, Math.PI * 1.36, Math.PI, 5),
        new Vector2(0.745, 2.56), new Vector2(0.8, 2.575), new Vector2(0.81, 2.61), new Vector2(0.8, 2.645), new Vector2(0.745, 2.66),
        new Vector2(0.745, 2.98),
    ];
}

const innerProfile = () => outerProfile().map(p => new Vector2(Math.max(0, p.x - 0.055), p.y + (p.y < 0.2 ? 0.05 : 0)));

// Vidro sem refração calculada: a borda escurece pelo ângulo e só o reflexo fica visível no meio. Leve no celular.
function glassMaterial(side, rim, shine) {
    const material = new MeshPhysicalMaterial({
        color: '#eef6f8', roughness: 0.045, metalness: 0, transparent: true, depthWrite: false, side,
        envMapIntensity: shine, ior: 1.5,
    });
    material.onBeforeCompile = shader => {
        shader.uniforms.uRim = { value: new Color(rim) };
        shader.fragmentShader = shader.fragmentShader
            .replace('void main() {', 'uniform vec3 uRim;\nvoid main() {')
            .replace('#include <opaque_fragment>', `
                float facing = saturate(abs(dot(normalize(vViewPosition), normal)));
                float edge = pow(1.0 - facing, 2.6);
                float shine = saturate(max(totalSpecular.r, max(totalSpecular.g, totalSpecular.b)) - 0.035);
                float body = ${side === FrontSide ? '0.025' : '0.04'} + edge * ${side === FrontSide ? '0.6' : '0.36'};
                float alpha = saturate(body + shine * 0.9);
                gl_FragColor = vec4((uRim * body + totalSpecular * 0.95) / max(alpha, 0.001), alpha);`);
    };
    material.customProgramCacheKey = () => `vidro-${side}`;
    return material;
}

// Tampa: anel liso embaixo, sulco e faixa canelada em oito grupos.
function lidGeometry() {
    const around = 1280;
    const rows = [
        [0.0, 0.83, 0], [0.012, 0.85, 0], [0.175, 0.852, 0], [0.19, 0.838, 0], [0.198, 0.826, 0], [0.206, 0.838, 0],
        [0.222, 0.85, 0], [0.285, 0.85, 0], [0.3, 0.846, 0], [0.31, 0.842, 1], [0.7, 0.838, 1], [0.712, 0.838, 0],
        [0.745, 0.83, 0], [0.768, 0.812, 0], [0.782, 0.782, 0], [0.79, 0.735, 0], [0.79, 0.4, 0], [0.79, 0.001, 0],
    ];
    const position = [];
    const index = [];
    for (const [y, radius, ridged] of rows) {
        for (let i = 0; i <= around; i += 1) {
            const turn = (i / around) * 8;
            const inside = turn - Math.floor(turn);
            let r = radius;
            if (ridged && inside < 0.66) {
                const wave = 0.5 - 0.5 * Math.cos((inside / 0.66) * Math.PI * 2 * 13);
                r -= 0.017 * (1 - wave);
            } else if (ridged) r += 0.002;
            const a = (i / around) * Math.PI * 2;
            position.push(Math.sin(a) * r, y, Math.cos(a) * r);
        }
    }
    const line = around + 1;
    for (let row = 0; row < rows.length - 1; row += 1) {
        for (let i = 0; i < around; i += 1) {
            const a = row * line + i;
            index.push(a, a + 1, a + line, a + 1, a + line + 1, a + line);
        }
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(position), 3));
    geometry.setIndex(index);
    geometry.computeVertexNormals();
    const normal = geometry.attributes.normal;
    for (let row = 0; row < rows.length; row += 1) { // costura
        const a = row * line; const b = a + around;
        const x = normal.getX(a) + normal.getX(b); const y = normal.getY(a) + normal.getY(b); const z = normal.getZ(a) + normal.getZ(b);
        const d = Math.hypot(x, y, z) || 1;
        normal.setXYZ(a, x / d, y / d, z / d); normal.setXYZ(b, x / d, y / d, z / d);
    }
    // Só a faixa canelada precisa de todos os pontos; nos anéis lisos basta um a cada dez.
    const light = [];
    for (let row = 0; row < rows.length - 1; row += 1) {
        const step = rows[row][2] || rows[row + 1][2] ? 1 : 10;
        for (let i = 0; i < around; i += step) {
            const a = row * line + i;
            light.push(a, a + step, a + line, a + step, a + line + step, a + line);
        }
    }
    geometry.setIndex(light);
    return geometry;
}

function labelMaterial(texture) {
    const material = new MeshPhysicalMaterial({ map: texture, roughness: 0.55, metalness: 0, clearcoat: 0.1, clearcoatRoughness: 0.35, envMapIntensity: 0.4 });
    // A faixa de baixo e o que é dourado na arte refletem como metal; o preto continua fosco.
    material.onBeforeCompile = shader => {
        shader.fragmentShader = shader.fragmentShader
            .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
                float gold = smoothstep(0.1, 0.34, diffuseColor.r - diffuseColor.b) * smoothstep(0.12, 0.4, diffuseColor.r);
                metalnessFactor = gold * 0.7;`)
            .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
                roughnessFactor = mix(0.55, 0.36, smoothstep(0.1, 0.34, diffuseColor.r - diffuseColor.b));`);
    };
    return material;
}

export function createBottle(texture) {
    const shared = {
        outer: new LatheGeometry(outerProfile(), 88),
        inner: new LatheGeometry(innerProfile(), 72),
        lid: lidGeometry(),
        label: new CylinderGeometry(LABEL.radius, LABEL.radius, LABEL.height, 120, 1, true, -LABEL_ARC / 2, LABEL_ARC),
        lining: new CylinderGeometry(LABEL.radius - 0.004, LABEL.radius - 0.004, LABEL.height, 72, 1, true, -LABEL_ARC / 2, LABEL_ARC),
        liner: new CylinderGeometry(0.8, 0.8, 0.02, 48),
    };
    const material = {
        front: glassMaterial(FrontSide, '#7f9aa4', 0.8),
        back: glassMaterial(BackSide, '#8ea6ae', 0.22),
        innerFront: glassMaterial(FrontSide, '#a7bcc2', 0.2),
        lid: new MeshPhysicalMaterial({ color: '#0d0e10', roughness: 0.36, metalness: 0, clearcoat: 0.3, clearcoatRoughness: 0.24, envMapIntensity: 0.72, side: DoubleSide }),
        label: labelMaterial(texture),
        lining: new MeshStandardMaterial({ color: '#e4d6bb', roughness: 0.8, side: BackSide }),
        liner: new MeshStandardMaterial({ color: '#d8d4ca', roughness: 0.7 }),
    };

    // Cada pote do kit usa a mesma geometria e os mesmos materiais.
    const build = () => {
        const group = new Group();
        const add = (geometry, mat, order, parent = group) => {
            const mesh = new Mesh(geometry, mat);
            mesh.renderOrder = order;
            parent.add(mesh);
            return mesh;
        };
        add(shared.outer, material.back, 1);
        const lining = add(shared.lining, material.lining, 0);
        const label = add(shared.label, material.label, 0);
        lining.position.y = LABEL.bottom + LABEL.height / 2;
        label.position.y = lining.position.y;
        add(shared.inner, material.innerFront, 3);
        add(shared.outer, material.front, 5);
        const lid = new Group();
        lid.position.y = LID_Y;
        add(shared.lid, material.lid, 0, lid);
        add(shared.liner, material.liner, 0, lid).position.y = 0.02;
        group.add(lid);
        const shadow = contactShadow();
        group.add(shadow);
        return { group, lid, shadow };
    };

    return {
        build,
        dispose() {
            Object.values(shared).forEach(item => item.dispose());
            Object.values(material).forEach(item => item.dispose());
        },
    };
}
