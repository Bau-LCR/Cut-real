/**
 * Visual layer for Last Zone. Adds readable environmental detail without
 * replacing gameplay geometry, collision data, loot, vehicles or AI.
 */
export function addWorldVisualUpgrade(THREE: any, scene: any, terrainHeight: (x: number, z: number) => number) {
  // Deterministic placement keeps the island composition stable between matches.
  let seed = 0x51f15e;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  // A soft atmospheric sky dome gives the flat background a visible horizon gradient.
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(880, 32, 20),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        zenith: { value: new THREE.Color(0x397ca6) },
        horizon: { value: new THREE.Color(0xc5dce0) },
        sunColor: { value: new THREE.Color(0xffe5bd) },
        sunDirection: { value: new THREE.Vector3(-0.42, 0.34, -0.84).normalize() },
      },
      vertexShader: `
        varying vec3 vWorldDirection;
        void main() {
          vec4 worldPosition = modelMatrix * vec4(position, 1.0);
          vWorldDirection = normalize(worldPosition.xyz);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 zenith;
        uniform vec3 horizon;
        uniform vec3 sunColor;
        uniform vec3 sunDirection;
        varying vec3 vWorldDirection;
        void main() {
          float h = clamp(normalize(vWorldDirection).y, 0.0, 1.0);
          float gradient = pow(h, 0.62);
          vec3 skyColor = mix(horizon, zenith, gradient);
          float sunGlow = pow(max(dot(normalize(vWorldDirection), normalize(sunDirection)), 0.0), 18.0);
          skyColor = mix(skyColor, sunColor, sunGlow * 0.22);
          gl_FragColor = vec4(skyColor, 1.0);
        }
      `,
    }),
  );
  sky.renderOrder = -1000;
  scene.add(sky);

  // Dense but inexpensive instanced grass breaks up the single-color ground.
  const grassGeometry = new THREE.BufferGeometry();
  const grassVertices = new Float32Array([
    -0.11, 0, 0, 0.02, 0.72, 0, 0.11, 0, 0,
    0, 0, -0.11, 0, 0.58, 0.02, 0, 0, 0.11,
  ]);
  grassGeometry.setAttribute('position', new THREE.BufferAttribute(grassVertices, 3));
  grassGeometry.computeVertexNormals();
  const grassMaterial = new THREE.MeshStandardMaterial({
    color: 0x8aa66a,
    roughness: 1,
    side: THREE.DoubleSide,
    vertexColors: true,
  });
  const grassCount = 4200;
  const grass = new THREE.InstancedMesh(grassGeometry, grassMaterial, grassCount);
  grass.frustumCulled = true;
  grass.castShadow = false;
  grass.receiveShadow = false;
  const dummy = new THREE.Object3D();
  const tint = new THREE.Color();
  let placed = 0;
  let attempts = 0;
  while (placed < grassCount && attempts < grassCount * 5) {
    attempts++;
    const x = (rand() - 0.5) * 850;
    const z = (rand() - 0.5) * 850;
    // Keep road corridors, the spawn plaza, the four house districts and the
    // main tower footprints clear so grass never grows through structures.
    if (Math.hypot(x, z) < 48) continue;
    if (Math.abs(x / 112 - Math.round(x / 112)) < 0.105) continue;
    if (Math.abs(z / 112 - Math.round(z / 112)) < 0.105) continue;
    if (Math.hypot(x - 292, z - 286) < 48 || Math.hypot(x + 292, z - 286) < 48 ||
        Math.hypot(x - 292, z + 286) < 48 || Math.hypot(x + 292, z + 286) < 48) continue;
    if (Math.hypot(x - 132, z + 126) < 26 || Math.hypot(x + 142, z - 116) < 26) continue;
    if (Math.hypot(x, z) < 115) continue;
    const y = terrainHeight(x, z) + 0.025;
    const scale = 0.45 + rand() * 0.9;
    dummy.position.set(x, y, z);
    dummy.rotation.set(0, rand() * Math.PI * 2, (rand() - 0.5) * 0.12);
    dummy.scale.set(scale, scale, scale);
    dummy.updateMatrix();
    grass.setMatrixAt(placed, dummy.matrix);
    const shade = 0.72 + rand() * 0.42;
    tint.setRGB(0.58 * shade, 0.76 * shade, 0.43 * shade);
    grass.setColorAt(placed, tint);
    placed++;
  }
  grass.count = placed;
  grass.instanceMatrix.needsUpdate = true;
  if (grass.instanceColor) grass.instanceColor.needsUpdate = true;
  scene.add(grass);

  // Road markings: dashed center lines and pedestrian crossings make the
  // existing street grid read as a real road network instead of blank strips.
  const lanePaint = new THREE.MeshBasicMaterial({ color: 0xe7d9a9, side: THREE.DoubleSide });
  const crossingPaint = new THREE.MeshBasicMaterial({ color: 0xd9ded9, side: THREE.DoubleSide });
  const addMark = (x: number, z: number, w: number, h: number, y: number, material: any) => {
    const mark = new THREE.Mesh(new THREE.PlaneGeometry(w, h), material);
    mark.rotation.x = -Math.PI / 2;
    mark.position.set(x, y, z);
    mark.renderOrder = 2;
    scene.add(mark);
  };
  for (let lane = -2; lane <= 2; lane++) {
    const roadX = lane * 112;
    const roadZ = lane * 112;
    const verticalY = terrainHeight(roadX, 0) + 0.075;
    const horizontalY = terrainHeight(0, roadZ) + 0.08;
    for (let n = -17; n <= 17; n++) {
      const z = n * 14;
      if (Math.abs(z - roadZ) < 13) continue;
      addMark(roadX, z, 0.22, 5.5, verticalY, lanePaint);
      const x = n * 14;
      if (Math.abs(x - roadX) < 13) continue;
      addMark(x, roadZ, 5.5, 0.22, horizontalY, lanePaint);
    }
    for (const side of [-1, 1]) {
      for (let stripe = 0; stripe < 7; stripe++) {
        const offset = (stripe - 3) * 1.45;
        addMark(roadX + offset, roadZ + side * 8.0, 1.0, 4.0, verticalY + 0.008, crossingPaint);
        addMark(roadX + side * 8.0, roadZ + offset, 4.0, 1.0, horizontalY + 0.008, crossingPaint);
      }
    }
  }

  // Architectural detailing is added to the existing towers; their original
  // geometry and collision volumes remain intact.
  const concreteColors = [0x9da9a8, 0xc0b49d, 0x87979a, 0xd0c5ad];
  const trim = new THREE.MeshStandardMaterial({ color: 0x34434a, roughness: 0.68, metalness: 0.22 });
  const glass = new THREE.MeshPhysicalMaterial({
    color: 0x78b7c5, roughness: 0.16, metalness: 0.28,
    transparent: true, opacity: 0.82, clearcoat: 1,
  });
  const warmGlass = new THREE.MeshStandardMaterial({
    color: 0xffd99b, emissive: 0x8a5527, emissiveIntensity: 0.22,
    roughness: 0.32, metalness: 0.08,
  });
  for (let i = 0; i < 18; i++) {
    const gx = i % 6;
    const gz = Math.floor(i / 6);
    const x = (gx - 2.5) * 82 + (gz % 2) * 24;
    const z = (gz - 1) * 118 + (gx % 2) * 15;
    if (Math.hypot(x, z) < 88) continue;
    const height = 18 + (i % 5) * 8;
    const width = 17 + (i % 3) * 3;
    const depth = 16 + (i % 4) * 2;
    const baseY = terrainHeight(x, z);
    const facade = new THREE.Group();
    facade.position.set(x, baseY, z);
    const box = (w: number, h: number, d: number, px: number, py: number, pz: number, material: any) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
      mesh.position.set(px, py, pz);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      facade.add(mesh);
    };
    // Recessed window frames on the street-facing side.
    for (let floor = 0; floor < Math.floor(height / 3.3); floor++) {
      const y = 2.05 + floor * 3.25;
      for (let col = 0; col < 4; col++) {
        const wx = (col - 1.5) * (width / 4);
        box(width / 4 - 0.52, 1.72, 0.13, wx, y, depth / 2 + 0.12, trim);
        box(width / 4 - 0.78, 1.43, 0.055, wx, y + 0.02, depth / 2 + 0.205, glass);
        box(width / 4 - 0.48, 0.11, 0.22, wx, y - 0.86, depth / 2 + 0.22, trim);
      }
      // Narrow side windows break up the large blank concrete walls.
      for (const side of [-1, 1]) {
        for (let col = 0; col < 2; col++) {
          const wz = (col - 0.5) * (depth / 2.5);
          box(0.12, 1.65, depth / 2.5 - 0.55, side * (width / 2 + 0.08), y, wz, trim);
          box(0.055, 1.36, depth / 2.5 - 0.82, side * (width / 2 + 0.16), y + 0.01, wz, glass);
        }
      }
      // Small balconies on alternating floors.
      if (floor % 2 === 0) {
        box(width * 0.62, 0.13, 1.0, 0, y - 0.95, depth / 2 + 0.62, trim);
        box(width * 0.62, 0.78, 0.09, 0, y - 0.53, depth / 2 + 1.05, trim);
        for (let post = -2; post <= 2; post++) {
          box(0.055, 0.7, 0.055, post * (width * 0.12), y - 0.52, depth / 2 + 1.05, glass);
        }
      }
    }
    // A recognizable street-level entrance and canopy.
    box(2.4, 2.8, 0.2, 0, 1.55, depth / 2 + 0.14, trim);
    box(1.8, 2.35, 0.08, 0, 1.52, depth / 2 + 0.27, glass);
    box(width * 0.72, 0.28, 2.2, 0, 3.35, depth / 2 + 1.05, concreteColors[i % concreteColors.length] ? new THREE.MeshStandardMaterial({ color: concreteColors[i % concreteColors.length], roughness: 0.78 }) : trim);
    // Rooftop HVAC, antenna and utility housings.
    for (let unit = 0; unit < 2; unit++) {
      box(2.2, 1.05, 1.8, (unit ? 1 : -1) * width * 0.24, height + 0.75, 0, trim);
      box(1.6, 0.12, 1.2, (unit ? 1 : -1) * width * 0.24, height + 1.34, 0, glass);
    }
    const antenna = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.06, 3.6, 6), trim);
    antenna.position.set(0, height + 2.0, -depth * 0.25);
    facade.add(antenna);
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.13, 8, 6), warmGlass);
    beacon.position.set(0, height + 3.85, -depth * 0.25);
    facade.add(beacon);
    scene.add(facade);
  }

  // Street furniture gives the city a human scale and makes the roads legible.
  const poleMaterial = new THREE.MeshStandardMaterial({ color: 0x39464b, metalness: 0.62, roughness: 0.42 });
  const lampMaterial = new THREE.MeshStandardMaterial({
    color: 0xffe4b4, emissive: 0xffc46f, emissiveIntensity: 0.72,
    roughness: 0.25,
  });
  for (let lane = -2; lane <= 2; lane++) {
    for (let step = -2; step <= 2; step++) {
      const x = lane * 112 + (lane % 2 ? 12 : -12);
      const z = step * 105 + 38;
      const y = terrainHeight(x, z);
      const pole = new THREE.Group();
      pole.position.set(x, y, z);
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.16, 5.8, 8), poleMaterial);
      stem.position.y = 2.9;
      pole.add(stem);
      const arm = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.12, 0.12), poleMaterial);
      arm.position.set(0.52, 5.55, 0);
      pole.add(arm);
      const head = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.2, 0.36), lampMaterial);
      head.position.set(1.05, 5.48, 0);
      pole.add(head);
      pole.traverse((node: any) => { if (node.isMesh) node.castShadow = false; });
      scene.add(pole);
    }
  }

  // A small number of curated park clusters replace the impression of props
  // being sprinkled uniformly across the whole map.
  const trunkMaterial = new THREE.MeshStandardMaterial({ color: 0x72513a, roughness: 1 });
  const canopyMaterials = [0x47764b, 0x5d8950, 0x78965b].map(
    color => new THREE.MeshStandardMaterial({ color, roughness: 1, flatShading: true }),
  );
  const parkCenters = [[-205, -25], [205, 25], [-25, 205], [25, -205]];
  for (let p = 0; p < parkCenters.length; p++) {
    const [cx, cz] = parkCenters[p];
    for (let n = 0; n < 9; n++) {
      const angle = (n / 9) * Math.PI * 2 + p * 0.31;
      const radius = 13 + (n % 3) * 5;
      const x = cx + Math.cos(angle) * radius;
      const z = cz + Math.sin(angle) * radius;
      const y = terrainHeight(x, z);
      const tree = new THREE.Group();
      tree.position.set(x, y, z);
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.42, 3.2, 7), trunkMaterial);
      trunk.position.y = 1.6;
      tree.add(trunk);
      const crown = new THREE.Mesh(new THREE.IcosahedronGeometry(2.8 + (n % 3) * 0.45, 1), canopyMaterials[(n + p) % canopyMaterials.length]);
      crown.position.y = 4.0;
      crown.scale.set(1.0, 1.12, 0.92);
      tree.add(crown);
      tree.traverse((node: any) => { if (node.isMesh) node.castShadow = true; });
      scene.add(tree);
    }
  }
}
