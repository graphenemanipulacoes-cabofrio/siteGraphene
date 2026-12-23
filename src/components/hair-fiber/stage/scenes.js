// Onde cada coisa está em cada parada da rolagem. A tela tem sempre 10 unidades de altura.
// x é fração da meia largura (−1 a 1); o resto é em unidades ou radianos.
const base = {
    x: 0, y: 0, h: 5, rx: 0.1, ry: 0, rz: 0, shadow: 1, lid: 0, spill: 0,
    cap: 0, capX: 0, capY: 0, capSize: 3.4, open: 0, doses: 0, doseSize: 0.9,
    hair: 0, from: 0, hang: 0, hangX: 0, hangTop: 5.6, hangLength: 7, hangWide: 1,
    kit: 0, sway: 1, bg: '#d6e6ee',
};

const SKY = '#d6e6ee';
const MILK = '#f6f2e9';
const HONEY = '#f3d9a0'; // foscos de propósito: a cor viva fica no produto, não atrás do texto
const PALE = '#e3eef2';
const BLUE = '#c7dde6';

const phone = {
    hero: { y: -0.06, h: 4, /* no celular, y e h vêm de .hf-slot (CSS) */ rx: 0.1, ry: -0.16, hair: 1, hangTop: 5.8, hangWide: 1.55, bg: SKY },
    fio: { y: -8.4, h: 4.4, ry: 0.9, hair: 1, hang: 1, hangTop: 5.8, hangLength: 7, hangWide: 1.55, shadow: 0, bg: MILK },
    frente: { y: 1.15, h: 5.6, rx: 0.06, ry: 0, hair: 0, hang: 1, hangTop: 11, hangLength: 7, hangWide: 1.55, bg: HONEY },
    formula: { y: 2.95, h: 8.6, rx: 0.02, ry: 1.84, sway: 0.2, bg: HONEY },
    lote: { y: 2.95, h: 8.6, rx: 0.02, ry: -1.95, sway: 0.2, bg: HONEY },
    abre: { y: -2.15, h: 4.1, rx: 0.2, ry: -6.283, lid: 1, spill: 0.25, bg: PALE },
    chuva: { y: -2.95, h: 4.1, rx: 0.24, ry: -6.283, lid: 1, spill: 1, bg: PALE },
    capsula: { y: -12, h: 4.1, rx: 0.24, ry: -6.283, lid: 1, spill: 1, cap: 1, capY: 1, capSize: 4.6, shadow: 0, bg: BLUE },
    doses: { y: -16, h: 4.1, rx: 0.24, ry: -6.283, lid: 1, spill: 1, cap: 1, capY: 1.4, capSize: 5, open: 1, doses: 1, doseSize: 0.9, shadow: 0, bg: BLUE },
    kit: { y: 1.25, h: 4.3, rx: 0.13, ry: -6.283, kit: 1, bg: MILK },
};

const desktop = {
    hero: { x: 0.44, y: -0.4, h: 7, rx: 0.1, ry: -0.2, hair: 1, hangX: 0.42, hangTop: 5.9, hangLength: 9.8, hangWide: 3.3, bg: SKY },
    fio: { x: 0.9, y: -9.6, h: 6, ry: 0.9, hair: 1, hang: 1, hangX: 0.42, hangTop: 5.9, hangLength: 9.8, hangWide: 3.3, shadow: 0, bg: MILK },
    frente: { x: 0.4, y: -0.2, h: 8.2, rx: 0.06, ry: -0.06, hair: 0, hang: 1, hangX: 0.42, hangTop: 11, hangLength: 9.8, hangWide: 3.3, bg: HONEY },
    formula: { x: 0.4, y: 1.2, h: 12.6, rx: 0.02, ry: 1.84, sway: 0.2, bg: HONEY },
    lote: { x: 0.4, y: 1.2, h: 12.6, rx: 0.02, ry: -1.95, sway: 0.2, bg: HONEY },
    abre: { x: 0.4, y: -1.9, h: 5.8, rx: 0.2, ry: -6.283, lid: 1, spill: 0.25, bg: PALE },
    chuva: { x: 0.4, y: -2.9, h: 5.8, rx: 0.24, ry: -6.283, lid: 1, spill: 1, bg: PALE },
    capsula: { x: 0.4, y: -13, h: 5.8, rx: 0.24, ry: -6.283, lid: 1, spill: 1, cap: 1, capX: 0.4, capSize: 6.6, shadow: 0, bg: BLUE },
    doses: { x: 0.4, y: -17, h: 5.8, rx: 0.24, ry: -6.283, lid: 1, spill: 1, cap: 1, capX: 0.4, capSize: 6.6, open: 1, doses: 1, doseSize: 1.5, shadow: 0, bg: BLUE },
    kit: { x: -0.42, y: -0.4, h: 6, rx: 0.13, ry: -6.283, kit: 1, bg: MILK },
};

export const sceneFor = (name, isPhone) => ({ ...base, ...((isPhone ? phone : desktop)[name] || {}) });
