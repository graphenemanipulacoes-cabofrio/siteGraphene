// As dez doses da fórmula: o volume de cada esfera segue o peso do ativo na cápsula.
import { CanvasTexture, Color, Group, Mesh, MeshPhysicalMaterial, RepeatWrapping, SphereGeometry } from 'three';

function powderTexture() {
    const canvas = document.createElement('canvas');
    canvas.width = 256; canvas.height = 256;
    const context = canvas.getContext('2d');
    const image = context.createImageData(256, 256);
    let state = 7;
    for (let i = 0; i < image.data.length; i += 4) {
        state = (state * 16807) % 2147483647;
        const value = 90 + (state % 130);
        image.data[i] = value; image.data[i + 1] = value; image.data[i + 2] = value; image.data[i + 3] = 255;
    }
    context.putImageData(image, 0, 0);
    const texture = new CanvasTexture(canvas);
    texture.wrapS = RepeatWrapping; texture.wrapT = RepeatWrapping;
    texture.repeat.set(3, 2);
    return texture;
}

// items: [{ mg, color }], o primeiro é o maior e fica no centro.
export function doseLayout(items) {
    const biggest = Math.cbrt(items[0].mg);
    const radii = items.map(item => Math.max(0.1, Math.cbrt(item.mg) / biggest));
    const spots = [{ x: 0, y: 0, r: 1 }];
    const width = radii.slice(1).map(r => 2 * Math.asin((r + 0.05) / (1.12 + r)));
    const gap = (Math.PI * 2 - width.reduce((a, b) => a + b, 0)) / width.length;
    let angle = -0.9;
    radii.slice(1).forEach((r, i) => {
        const middle = angle + width[i] / 2;
        spots.push({ x: Math.sin(middle) * (1.12 + r), y: Math.cos(middle) * (1.12 + r), r });
        angle += width[i] + gap;
    });
    return spots;
}

export function createDoses(items) {
    const group = new Group();
    const geometry = new SphereGeometry(1, 48, 32);
    const bump = powderTexture();
    const spots = doseLayout(items);
    const meshes = items.map((item, i) => {
        const material = new MeshPhysicalMaterial({
            color: new Color(item.color), roughness: 0.82, metalness: 0, bumpMap: bump, bumpScale: 1.6,
            sheen: 0.6, sheenColor: new Color(item.color).lerp(new Color('#ffffff'), 0.5), sheenRoughness: 0.7, envMapIntensity: 0.72,
        });
        const mesh = new Mesh(geometry, material);
        mesh.rotation.set(i, i * 2, i * 0.7);
        group.add(mesh);
        return mesh;
    });
    const picked = items.map(() => 0);
    return {
        group,
        spots,
        meshes,
        // amount: 0 = tudo junto dentro da cápsula, 1 = formação aberta.
        update(amount, chosen, time, dt, motion) {
            group.visible = amount > 0.002;
            if (!group.visible) return;
            meshes.forEach((mesh, i) => {
                const spot = spots[i];
                const delay = i * 0.045;
                const k = Math.min(1, Math.max(0, (amount - delay) / (1 - 0.045 * items.length)));
                const eased = 1 - (1 - k) ** 3;
                picked[i] += ((chosen === i ? 1 : 0) - picked[i]) * (1 - Math.exp(-dt * 10));
                const swirl = (1 - eased) * 1.6;
                const cos = Math.cos(swirl); const sin = Math.sin(swirl);
                mesh.position.set(
                    (spot.x * cos - spot.y * sin) * eased,
                    (spot.x * sin + spot.y * cos) * eased + Math.sin(time * 0.9 + i * 1.7) * 0.025 * motion * eased,
                    picked[i] * 0.4,
                );
                mesh.scale.setScalar(Math.max(0.0001, spot.r * Math.min(1, k * 2.4) * (1 + picked[i] * 0.09)));
                mesh.rotation.y += dt * 0.12 * motion;
            });
        },
        dispose() { geometry.dispose(); bump.dispose(); meshes.forEach(mesh => mesh.material.dispose()); },
    };
}
