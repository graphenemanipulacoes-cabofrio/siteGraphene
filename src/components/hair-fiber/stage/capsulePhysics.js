// Física das cápsulas dentro do pote: cada cápsula é um bastão com duas pontas.
// Roda no navegador (o pote pode ser girado e as cápsulas se mexem de verdade) e
// também no Node, para gerar a pilha inicial já assentada (settled.js).

export const CAPSULE = { half: 0.29, radius: 0.148 };
export const COUNT = 60;

const POT = { radius: 0.93, floor: 0.075, corner: 0.3, shoulder: 2.18, neckY: 2.46, neckRadius: 0.71, top: 2.72 };

const limit = y => {
    if (y < POT.floor + POT.corner) return POT.radius - (POT.floor + POT.corner - y) * 0.55;
    if (y > POT.shoulder) {
        const t = Math.min(1, (y - POT.shoulder) / (POT.neckY - POT.shoulder));
        return POT.radius + (POT.neckRadius - POT.radius) * t * t;
    }
    return POT.radius;
};

export class CapsulePhysics {
    constructor(settled) {
        this.n = COUNT;
        this.p = new Float32Array(COUNT * 6);
        this.prev = new Float32Array(COUNT * 6);
        this.v = new Float32Array(COUNT * 6);
        if (settled) this.load(settled);
        this.quiet = settled ? 99 : 0;
    }

    load(settled) {
        for (let i = 0; i < this.p.length; i += 1) this.p[i] = settled[i] / 1000;
        this.v.fill(0);
    }

    scatter(random = Math.random) {
        for (let i = 0; i < this.n; i += 1) {
            const layer = Math.floor(i / 4);
            const angle = (i % 4) * (Math.PI / 2) + random();
            const x = Math.cos(angle) * 0.42;
            const z = Math.sin(angle) * 0.42;
            const y = 0.4 + layer * 0.34;
            const a = random() * Math.PI * 2;
            const tilt = (random() - 0.5) * 0.9;
            const d = [Math.cos(a) * Math.cos(tilt), Math.sin(tilt), Math.sin(a) * Math.cos(tilt)];
            for (let k = 0; k < 3; k += 1) {
                const c = [x, y, z][k];
                this.p[i * 6 + k] = c - d[k] * CAPSULE.half;
                this.p[i * 6 + 3 + k] = c + d[k] * CAPSULE.half;
            }
        }
        this.v.fill(0);
        this.quiet = 0;
    }

    wake() { this.quiet = 0; }

    get asleep() { return this.quiet > 40; }

    // gx, gy, gz: gravidade no referencial do pote; spin: aceleração angular do giro.
    step(dt, gx = 0, gy = -9.8, gz = 0, spin = 0, iterations = 7) {
        const { p, prev, v, n } = this;
        const total = n * 2;
        for (let i = 0; i < total; i += 1) {
            const o = i * 3;
            v[o] += (gx - spin * p[o + 2]) * dt;
            v[o + 1] += gy * dt;
            v[o + 2] += (gz + spin * p[o]) * dt;
            for (let k = 0; k < 3; k += 1) {
                prev[o + k] = p[o + k];
                p[o + k] += v[o + k] * dt;
            }
        }
        for (let k = 0; k < iterations; k += 1) this.solve();
        let fastest = 0;
        const drag = Math.max(0, 1 - 2.2 * dt);
        for (let i = 0; i < total * 3; i += 1) {
            v[i] = ((p[i] - prev[i]) / dt) * drag;
            if (v[i] > 5) v[i] = 5; else if (v[i] < -5) v[i] = -5;
            const speed = Math.abs(v[i]);
            if (speed < 0.05) v[i] *= 0.5;
            if (speed > fastest) fastest = speed;
        }
        this.quiet = fastest < 0.16 && Math.abs(spin) < 0.2 ? this.quiet + 1 : 0;
    }

    solve() {
        const { p, n } = this;
        const r = CAPSULE.radius;
        const length = CAPSULE.half * 2;
        for (let i = 0; i < n; i += 1) {
            const a = i * 6;
            const dx = p[a + 3] - p[a]; const dy = p[a + 4] - p[a + 1]; const dz = p[a + 5] - p[a + 2];
            const d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6;
            const f = ((d - length) / d) * 0.5;
            p[a] += dx * f; p[a + 1] += dy * f; p[a + 2] += dz * f;
            p[a + 3] -= dx * f; p[a + 4] -= dy * f; p[a + 5] -= dz * f;
        }
        const reach = length + r * 2;
        for (let i = 0; i < n; i += 1) {
            const a = i * 6;
            const cx = (p[a] + p[a + 3]) / 2; const cy = (p[a + 1] + p[a + 4]) / 2; const cz = (p[a + 2] + p[a + 5]) / 2;
            for (let j = i + 1; j < n; j += 1) {
                const b = j * 6;
                const ex = (p[b] + p[b + 3]) / 2 - cx; if (ex > reach || ex < -reach) continue;
                const ey = (p[b + 1] + p[b + 4]) / 2 - cy; if (ey > reach || ey < -reach) continue;
                const ez = (p[b + 2] + p[b + 5]) / 2 - cz;
                if (ex * ex + ey * ey + ez * ez > reach * reach) continue;
                this.separate(a, b, r * 2);
            }
        }
        for (let i = 0; i < n * 2; i += 1) {
            const o = i * 3;
            if (p[o + 1] < POT.floor + r) p[o + 1] = POT.floor + r;
            if (p[o + 1] > POT.top - r) p[o + 1] = POT.top - r;
            const max = limit(p[o + 1]) - r;
            const d = Math.sqrt(p[o] * p[o] + p[o + 2] * p[o + 2]);
            if (d > max) { p[o] *= max / d; p[o + 2] *= max / d; }
        }
    }

    // Pontos mais próximos entre dois segmentos; afasta os dois se estiverem encostados.
    separate(a, b, minimum) {
        const { p } = this;
        const d1x = p[a + 3] - p[a]; const d1y = p[a + 4] - p[a + 1]; const d1z = p[a + 5] - p[a + 2];
        const d2x = p[b + 3] - p[b]; const d2y = p[b + 4] - p[b + 1]; const d2z = p[b + 5] - p[b + 2];
        const rx = p[a] - p[b]; const ry = p[a + 1] - p[b + 1]; const rz = p[a + 2] - p[b + 2];
        const A = d1x * d1x + d1y * d1y + d1z * d1z;
        const E = d2x * d2x + d2y * d2y + d2z * d2z;
        const F = d2x * rx + d2y * ry + d2z * rz;
        const C = d1x * rx + d1y * ry + d1z * rz;
        const B = d1x * d2x + d1y * d2y + d1z * d2z;
        const denom = A * E - B * B;
        let s = denom > 1e-7 ? (B * F - C * E) / denom : 0.5;
        s = s < 0 ? 0 : s > 1 ? 1 : s;
        let t = (B * s + F) / E;
        if (t < 0) { t = 0; s = -C / A; } else if (t > 1) { t = 1; s = (B - C) / A; }
        s = s < 0 ? 0 : s > 1 ? 1 : s;
        let nx = rx + d1x * s - d2x * t; let ny = ry + d1y * s - d2y * t; let nz = rz + d1z * s - d2z * t;
        const d2 = nx * nx + ny * ny + nz * nz;
        if (d2 >= minimum * minimum) return;
        let d = Math.sqrt(d2);
        if (d < 1e-5) { nx = 0; ny = 1; nz = 0; d = 1; }
        const push = (minimum - Math.sqrt(d2)) / d;
        const s0 = 1 - s; const t0 = 1 - t;
        const k = push / (s0 * s0 + s * s + t0 * t0 + t * t);
        nx *= k; ny *= k; nz *= k;
        p[a] += nx * s0; p[a + 1] += ny * s0; p[a + 2] += nz * s0;
        p[a + 3] += nx * s; p[a + 4] += ny * s; p[a + 5] += nz * s;
        p[b] -= nx * t0; p[b + 1] -= ny * t0; p[b + 2] -= nz * t0;
        p[b + 3] -= nx * t; p[b + 4] -= ny * t; p[b + 5] -= nz * t;
    }
}
