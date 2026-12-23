// Estúdio de luz do pote: caixas de luz claras em volta, montadas em código, sem baixar arquivo de iluminação.
import { BackSide, BoxGeometry, CanvasTexture, Color, Mesh, MeshBasicMaterial, PlaneGeometry, PMREMGenerator, Scene } from 'three';

export function studioEnvironment(renderer) {
    const scene = new Scene();
    const box = new BoxGeometry(1, 1, 1);
    const used = [box];
    const add = (color, strength, position, size) => {
        const material = new MeshBasicMaterial({ color: new Color(color).multiplyScalar(strength) });
        const mesh = new Mesh(box, material);
        mesh.position.set(...position);
        mesh.scale.set(...size);
        scene.add(mesh);
        used.push(material);
    };
    const room = new MeshBasicMaterial({ color: new Color('#c3ced4').multiplyScalar(0.72), side: BackSide });
    const walls = new Mesh(box, room);
    walls.scale.set(22, 16, 22);
    scene.add(walls);
    used.push(room);

    add('#ffffff', 7, [-8, 2, 5], [0.3, 9, 3]); // janela alta à esquerda
    add('#fff3dc', 5, [8.5, 2.5, 3], [0.3, 8, 1.8]); // rebatedor quente à direita
    add('#ffffff', 3.4, [0, 7.6, 2], [9, 0.3, 6]); // teto
    add('#ffffff', 2.2, [3.2, 3, 10.5], [1.1, 7, 0.3]); // filete frontal
    add('#20262a', 1, [-10, 0, -3], [0.3, 12, 6]); // bandeiras escuras: desenham a borda do vidro
    add('#20262a', 1, [10, 0, -3], [0.3, 12, 6]);
    add('#e9d9b8', 0.9, [0, -7.6, 0], [20, 0.3, 20]); // bancada

    const pmrem = new PMREMGenerator(renderer);
    const target = pmrem.fromScene(scene, 0.035);
    pmrem.dispose();
    used.forEach(item => item.dispose());
    return target;
}

// Sombra de contato: um borrão pintado uma vez, no lugar de sombra calculada a cada quadro.
export function contactShadow() {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const context = canvas.getContext('2d');
    const paint = (radius, stops) => {
        const gradient = context.createRadialGradient(128, 128, 0, 128, 128, radius);
        stops.forEach(([at, color]) => gradient.addColorStop(at, color));
        context.fillStyle = gradient;
        context.fillRect(0, 0, 256, 256);
    };
    paint(126, [[0, 'rgba(70,48,12,.42)'], [0.45, 'rgba(64,48,22,.24)'], [1, 'rgba(60,50,30,0)']]);
    paint(74, [[0, 'rgba(24,17,6,.55)'], [0.72, 'rgba(24,17,6,.38)'], [1, 'rgba(24,17,6,0)']]);
    const texture = new CanvasTexture(canvas);
    const material = new MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false, toneMapped: false });
    const mesh = new Mesh(new PlaneGeometry(4.6, 4.6), material);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.y = 0.005;
    mesh.renderOrder = -2;
    return mesh;
}
