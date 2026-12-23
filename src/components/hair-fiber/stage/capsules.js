// Cápsulas douradas: 60 no pote (uma chamada de desenho só) e a cápsula grande que se abre.
import {
    BufferAttribute, BufferGeometry, DoubleSide, Group, InstancedMesh, LatheGeometry, Matrix4, Mesh, MeshPhysicalMaterial,
    Quaternion, Vector2, Vector3,
} from 'three';
import { CAPSULE, COUNT } from './capsulePhysics';

const R = CAPSULE.radius;
const H = CAPSULE.half;

const dome = (radius, centerY, up, steps) => Array.from({ length: steps + 1 }, (_, i) => {
    const a = (Math.PI / 2) * (i / steps);
    return up
        ? new Vector2(Math.cos(a) * radius, centerY + Math.sin(a) * radius)
        : new Vector2(Math.sin(a) * radius, centerY - Math.cos(a) * radius);
});

const bodyProfile = steps => [...dome(R * 0.945, -H, false, steps), new Vector2(R * 0.945, 0.12)];
const capProfile = steps => [
    new Vector2(R * 0.95, 0.012), new Vector2(R * 0.995, 0.018), new Vector2(R, 0.03),
    new Vector2(R, 0.07), new Vector2(R * 0.985, 0.08), new Vector2(R, 0.09), ...dome(R, H, true, steps),
];

function merge(geometries) {
    const parts = geometries.map(item => item.toNonIndexed());
    const size = parts.reduce((sum, item) => sum + item.attributes.position.count, 0);
    const position = new Float32Array(size * 3);
    const normal = new Float32Array(size * 3);
    let offset = 0;
    for (const part of parts) {
        position.set(part.attributes.position.array, offset);
        normal.set(part.attributes.normal.array, offset);
        offset += part.attributes.position.array.length;
        part.dispose();
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(position, 3));
    geometry.setAttribute('normal', new BufferAttribute(normal, 3));
    return geometry;
}

const goldMaterial = extra => new MeshPhysicalMaterial({
    color: '#e2930f', roughness: 0.33, metalness: 0.86, clearcoat: 0.6, clearcoatRoughness: 0.14, envMapIntensity: 1.3, ...extra,
});

const UP = new Vector3(0, 1, 0);

export function createCapsules() {
    const halves = [new LatheGeometry(bodyProfile(7), 22), new LatheGeometry(capProfile(7), 22)];
    const geometry = merge(halves);
    halves.forEach(item => item.dispose());
    const material = goldMaterial();
    const first = new InstancedMesh(geometry, material, COUNT);
    first.frustumCulled = false;
    first.renderOrder = 2;

    const a = new Vector3(); const b = new Vector3(); const mid = new Vector3(); const direction = new Vector3();
    const turn = new Quaternion(); const one = new Vector3(1, 1, 1); const matrix = new Matrix4();

    return {
        mesh: first,
        material,
        // Os outros potes do kit mostram a mesma pilha, sem recalcular.
        clone() {
            const copy = new InstancedMesh(geometry, material, COUNT);
            copy.instanceMatrix = first.instanceMatrix;
            copy.frustumCulled = false;
            copy.renderOrder = 2;
            return copy;
        },
        // place(i, posição, giro) deixa a cena tirar cápsulas do pote; devolver a escala 0 esconde.
        write(points, place) {
            for (let i = 0; i < COUNT; i += 1) {
                a.fromArray(points, i * 6);
                b.fromArray(points, i * 6 + 3);
                mid.addVectors(a, b).multiplyScalar(0.5);
                direction.subVectors(b, a).normalize();
                turn.setFromUnitVectors(UP, direction);
                const scale = place ? place(i, mid, turn) : 1;
                matrix.compose(mid, turn, scale === 1 ? one : one.clone().setScalar(scale));
                first.setMatrixAt(i, matrix);
            }
            first.instanceMatrix.needsUpdate = true;
        },
        dispose() { geometry.dispose(); material.dispose(); first.dispose(); },
    };
}

export function createHeroCapsule() {
    const group = new Group();
    const material = goldMaterial({ side: DoubleSide });
    const body = new Mesh(new LatheGeometry(bodyProfile(22), 72), material);
    const cap = new Mesh(new LatheGeometry(capProfile(22), 72), material);
    group.add(body, cap);
    return {
        group,
        body,
        cap,
        length: (H + R) * 2,
        dispose() { body.geometry.dispose(); cap.geometry.dispose(); material.dispose(); },
    };
}
