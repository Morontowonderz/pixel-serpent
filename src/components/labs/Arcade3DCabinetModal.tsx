import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { ChevronDown, ChevronUp, X } from 'lucide-react';

interface Arcade3DCabinetModalProps {
  onClose: () => void;
}

type CameraPresetId = 'hero' | 'top' | 'macro' | 'rear';

const PRESETS: Record<CameraPresetId, { pos: [number, number, number]; target: [number, number, number]; label: string }> = {
  hero: { pos: [4.8, 3.6, 5.4], target: [0, 1.55, 0], label: 'Hero' },
  top: { pos: [0.2, 6.2, 2.8], target: [0, 1.4, 0.3], label: 'Screen' },
  macro: { pos: [2.2, 1.9, 2.9], target: [0, 1.35, 0.5], label: 'Macro' },
  rear: { pos: [-4.6, 3.1, -4.4], target: [0, 1.5, 0], label: 'Back' },
};

// Module-scope scratch math objects (zero GC inside animation loop)
const _vec3 = new THREE.Vector3();
const _targetVec3 = new THREE.Vector3();
const _mat4 = new THREE.Matrix4();
const _quat = new THREE.Quaternion();
const _scale = new THREE.Vector3();
const _color = new THREE.Color();

function createCrtScreenTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 384;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#07120C';
  ctx.fillRect(0, 0, 512, 384);

  // Subtle CRT grid
  ctx.strokeStyle = '#153021';
  ctx.lineWidth = 1;
  const step = 32;
  for (let x = 0; x <= 512; x += step) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 384);
    ctx.stroke();
  }
  for (let y = 0; y <= 384; y += step) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(512, y);
    ctx.stroke();
  }

  // Dashed Classic Wrap perimeter
  ctx.strokeStyle = 'rgba(46, 229, 133, 0.55)';
  ctx.lineWidth = 4;
  ctx.setLineDash([14, 10]);
  ctx.strokeRect(10, 10, 492, 364);
  ctx.setLineDash([]);

  // Subtle scanlines
  ctx.fillStyle = 'rgba(0,0,0,0.18)';
  for (let y = 0; y < 384; y += 4) {
    ctx.fillRect(0, y, 512, 1);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createMarqueeTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#0B1911';
  ctx.fillRect(0, 0, 512, 128);

  const grad = ctx.createLinearGradient(0, 0, 512, 0);
  grad.addColorStop(0, '#0B1911');
  grad.addColorStop(0.5, '#1A3325');
  grad.addColorStop(1, '#0B1911');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 8, 512, 112);

  ctx.strokeStyle = '#2EE585';
  ctx.lineWidth = 3;
  ctx.strokeRect(10, 10, 492, 108);

  ctx.fillStyle = '#E8F5ED';
  ctx.font = 'bold 42px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('PIXEL SERPENT', 256, 54);

  ctx.fillStyle = '#2EE585';
  ctx.font = '600 18px monospace';
  ctx.fillText('SHADOWSPARK LABS · EXP 01', 256, 92);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createBrushedBumpTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y++) {
    const shade = 112 + Math.floor(Math.sin(y * 1.7) * 10 + (Math.random() - 0.5) * 20);
    ctx.fillStyle = `rgb(${shade},${shade},${shade})`;
    ctx.fillRect(0, y, 256, 1);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  return tex;
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createRadialGradient(128, 128, 18, 128, 128, 124);
  grad.addColorStop(0, 'rgba(0,0,0,0.68)');
  grad.addColorStop(0.55, 'rgba(0,0,0,0.28)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);
  return new THREE.CanvasTexture(c);
}

export const Arcade3DCabinetModal: React.FC<Arcade3DCabinetModalProps> = ({ onClose }) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [dockOpen, setDockOpen] = useState(true);
  const [preset, setPreset] = useState<CameraPresetId>('hero');
  const [speedMult, setSpeedMult] = useState<number>(1);
  const [skinAccent, setSkinAccent] = useState<'emerald' | 'phosphor' | 'nova'>('emerald');

  const presetTargetRef = useRef<{ pos: [number, number, number]; target: [number, number, number]; active: boolean }>({
    pos: PRESETS.hero.pos,
    target: PRESETS.hero.target,
    active: false,
  });
  const speedRef = useRef(speedMult);
  speedRef.current = speedMult;
  const accentRef = useRef(skinAccent);
  accentRef.current = skinAccent;

  const applyPreset = (id: CameraPresetId) => {
    setPreset(id);
    presetTargetRef.current = {
      pos: PRESETS[id].pos,
      target: PRESETS[id].target,
      active: true,
    };
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      else if (e.key === 'h' || e.key === 'H') setDockOpen((v) => !v);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = (() => {
      const gl = document.createElement('canvas').getContext('webgl2');
      if (!gl) return true;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const gpu = String(gl.getParameter(param));
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    })();

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#060E09');
    scene.fog = new THREE.FogExp2('#060E09', 0.065);

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;
    const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 60);
    camera.position.set(...PRESETS.hero.pos);

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);

    // Studio RoomEnvironment IBL
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTex = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmremGenerator.dispose();

    // Warm/cool 3-point studio lighting
    const hemi = new THREE.HemisphereLight('#7BE6AE', '#0B1911', 0.75);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight('#FFEAD1', 2.4);
    keyLight.position.set(5, 8, 5);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 22;
    keyLight.shadow.camera.left = -4.5;
    keyLight.shadow.camera.right = 4.5;
    keyLight.shadow.camera.top = 4.5;
    keyLight.shadow.camera.bottom = -4.5;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight('#49F2D0', 1.1);
    rimLight.position.set(-4, 4, -5);
    scene.add(rimLight);

    // Disposable resource registry
    const disposables: Array<{ dispose: () => void }> = [];
    const track = <T extends { dispose: () => void }>(item: T): T => {
      disposables.push(item);
      return item;
    };

    const bumpTex = track(createBrushedBumpTexture());
    const screenTex = track(createCrtScreenTexture());
    const marqueeTex = track(createMarqueeTexture());
    const shadowTex = track(createContactShadowTexture());
    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    screenTex.anisotropy = maxAniso;
    marqueeTex.anisotropy = maxAniso;

    // Materials (varied roughness & metalness across adjacent parts)
    const matShell = track(
      new THREE.MeshStandardMaterial({
        color: '#112218',
        roughness: 0.72,
        metalness: 0.14,
        bumpMap: bumpTex,
        bumpScale: 0.006,
      }),
    );
    const matTrim = track(
      new THREE.MeshStandardMaterial({
        color: '#2EE585',
        roughness: 0.24,
        metalness: 0.85,
        emissive: '#104D2D',
        emissiveIntensity: 0.55,
      }),
    );
    const matMetalDark = track(
      new THREE.MeshStandardMaterial({
        color: '#1F2F27',
        roughness: 0.28,
        metalness: 0.9,
      }),
    );
    const matDeck = track(
      new THREE.MeshStandardMaterial({
        color: '#0D1B13',
        roughness: 0.48,
        metalness: 0.35,
      }),
    );
    const matButtonAmber = track(
      new THREE.MeshStandardMaterial({
        color: '#FFB547',
        roughness: 0.22,
        metalness: 0.12,
        emissive: '#593300',
        emissiveIntensity: 0.45,
      }),
    );
    const matButtonEmerald = track(
      new THREE.MeshStandardMaterial({
        color: '#2EE585',
        roughness: 0.2,
        metalness: 0.15,
        emissive: '#0B4D2B',
        emissiveIntensity: 0.5,
      }),
    );
    const matScreen = track(
      new THREE.MeshStandardMaterial({
        map: screenTex,
        roughness: 0.18,
        metalness: 0.05,
        emissive: '#1A3E2A',
        emissiveMap: screenTex,
        emissiveIntensity: 0.85,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      }),
    );
    const matMarquee = track(
      new THREE.MeshStandardMaterial({
        map: marqueeTex,
        emissiveMap: marqueeTex,
        emissive: '#2EE585',
        emissiveIntensity: 0.65,
        roughness: 0.25,
        metalness: 0.1,
      }),
    );
    const matCable = track(
      new THREE.MeshStandardMaterial({
        color: '#15251C',
        roughness: 0.82,
        metalness: 0.05,
      }),
    );

    // Studio floor & InstancedMesh LED grid nodes (>100 repeated instances)
    const floorGeo = track(new THREE.CircleGeometry(14, 64));
    const floorMat = track(
      new THREE.MeshStandardMaterial({
        color: '#08130D',
        roughness: 0.88,
        metalness: 0.08,
      }),
    );
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    scene.add(floor);

    // Soft radial contact shadow beneath cabinet
    const shadowGeo = track(new THREE.PlaneGeometry(4.2, 4.2));
    const shadowMat = track(
      new THREE.MeshBasicMaterial({
        map: shadowTex,
        transparent: true,
        depthWrite: false,
        opacity: 0.65,
      }),
    );
    const contactShadow = new THREE.Mesh(shadowGeo, shadowMat);
    contactShadow.rotation.x = -Math.PI / 2;
    contactShadow.position.y = 0.01;
    scene.add(contactShadow);

    // Instanced ambient floor matrix nodes (12×12 = 144 nodes)
    const nodeGeo = track(new THREE.BoxGeometry(0.14, 0.025, 0.14));
    const nodeMat = track(
      new THREE.MeshStandardMaterial({
        color: '#2EE585',
        roughness: 0.35,
        metalness: 0.5,
      }),
    );
    const gridCount = 12;
    const nodeInst = new THREE.InstancedMesh(nodeGeo, nodeMat, gridCount * gridCount);
    let idx = 0;
    for (let gx = 0; gx < gridCount; gx++) {
      for (let gz = 0; gz < gridCount; gz++) {
        const px = (gx - (gridCount - 1) / 2) * 0.82;
        const pz = (gz - (gridCount - 1) / 2) * 0.82;
        const dist = Math.hypot(px, pz);
        const s = Math.max(0.45, 1.0 - dist * 0.08);
        _vec3.set(px, 0.015, pz);
        _scale.set(s, 1, s);
        _quat.identity();
        _mat4.compose(_vec3, _quat, _scale);
        nodeInst.setMatrixAt(idx, _mat4);
        _color.setHSL(0.41 + (dist * 0.008), 0.72, dist < 2.2 ? 0.35 : 0.16);
        nodeInst.setColorAt(idx, _color);
        idx++;
      }
    }
    nodeInst.instanceMatrix.needsUpdate = true;
    if (nodeInst.instanceColor) nodeInst.instanceColor.needsUpdate = true;
    nodeInst.computeBoundingSphere();
    scene.add(nodeInst);

    // Composite 3D Pixel Serpent Tabletop Arcade Cabinet (bottom-center pivot y=0)
    const cabinet = new THREE.Group();
    scene.add(cabinet);

    // 1. Beveled side panels (ExtrudeGeometry)
    const sideShape = new THREE.Shape();
    sideShape.moveTo(-1.1, 0);
    sideShape.lineTo(1.05, 0);
    sideShape.lineTo(1.05, 0.92);
    sideShape.lineTo(1.38, 1.05);
    sideShape.lineTo(1.38, 1.24);
    sideShape.lineTo(0.8, 1.48);
    sideShape.lineTo(0.32, 2.75);
    sideShape.lineTo(0.75, 3.05);
    sideShape.lineTo(0.75, 3.45);
    sideShape.lineTo(-0.75, 3.45);
    sideShape.lineTo(-1.1, 2.35);
    sideShape.closePath();

    const sideGeo = track(
      new THREE.ExtrudeGeometry(sideShape, {
        depth: 0.12,
        bevelEnabled: true,
        bevelThickness: 0.03,
        bevelSize: 0.03,
        bevelSegments: 2,
      }),
    );

    const leftSide = new THREE.Mesh(sideGeo, matShell);
    leftSide.position.set(-1.16, 0, 0);
    leftSide.rotation.y = Math.PI / 2;
    leftSide.castShadow = true;
    leftSide.receiveShadow = true;
    cabinet.add(leftSide);

    const rightSide = new THREE.Mesh(sideGeo, matShell);
    rightSide.position.set(1.04, 0, 0);
    rightSide.rotation.y = Math.PI / 2;
    rightSide.castShadow = true;
    rightSide.receiveShadow = true;
    cabinet.add(rightSide);

    // 2. Main inner chassis core
    const baseBox = new THREE.Mesh(track(new THREE.BoxGeometry(2.12, 1.18, 2.02)), matShell);
    baseBox.position.set(0, 0.59, 0.02);
    baseBox.castShadow = true;
    baseBox.receiveShadow = true;
    cabinet.add(baseBox);

    // Rear upper cabinet enclosure
    const upperBox = new THREE.Mesh(track(new THREE.BoxGeometry(2.12, 1.98, 1.22)), matShell);
    upperBox.position.set(0, 2.15, -0.32);
    upperBox.castShadow = true;
    cabinet.add(upperBox);

    // Marquee header housing + glowing marquee graphic
    const marqueeBody = new THREE.Mesh(track(new THREE.BoxGeometry(2.14, 0.48, 0.92)), matMetalDark);
    marqueeBody.position.set(0, 3.22, 0.25);
    marqueeBody.castShadow = true;
    cabinet.add(marqueeBody);

    const marqueeFace = new THREE.Mesh(track(new THREE.PlaneGeometry(1.98, 0.39)), matMarquee);
    marqueeFace.position.set(0, 3.22, 0.72);
    cabinet.add(marqueeFace);

    // 3. Recessed brushed metallic T-molding trim strips
    const railGeo = track(new THREE.BoxGeometry(0.06, 2.8, 0.06));
    const leftRail = new THREE.Mesh(railGeo, matTrim);
    leftRail.position.set(-1.12, 2.05, 0.54);
    leftRail.rotation.x = 0.28;
    cabinet.add(leftRail);
    const rightRail = new THREE.Mesh(railGeo, matTrim);
    rightRail.position.set(1.12, 2.05, 0.54);
    rightRail.rotation.x = 0.28;
    cabinet.add(rightRail);

    // 4. Angled CRT playfield bezel + live glowing screen plane
    const screenGroup = new THREE.Group();
    screenGroup.position.set(0, 2.06, 0.44);
    screenGroup.rotation.x = -0.32;
    cabinet.add(screenGroup);

    const bezelFrame = new THREE.Mesh(track(new THREE.BoxGeometry(1.98, 1.54, 0.14)), matMetalDark);
    bezelFrame.castShadow = true;
    screenGroup.add(bezelFrame);

    const crtPlane = new THREE.Mesh(track(new THREE.PlaneGeometry(1.76, 1.32)), matScreen);
    crtPlane.position.z = 0.075;
    screenGroup.add(crtPlane);

    // 5. Animated 3D articulated emerald serpent gliding across the CRT glass!
    const serpentGroup = new THREE.Group();
    serpentGroup.position.z = 0.11;
    screenGroup.add(serpentGroup);

    const segGeo = track(new THREE.BoxGeometry(0.11, 0.11, 0.07));
    const headGeo = track(new THREE.BoxGeometry(0.135, 0.135, 0.095));
    const segMat = track(
      new THREE.MeshStandardMaterial({
        color: '#2EE585',
        roughness: 0.28,
        metalness: 0.25,
        emissive: '#1D8C53',
        emissiveIntensity: 0.75,
      }),
    );
    const headMat = track(
      new THREE.MeshStandardMaterial({
        color: '#66F2A8',
        roughness: 0.2,
        metalness: 0.35,
        emissive: '#2EE585',
        emissiveIntensity: 0.9,
      }),
    );

    const snakeSegs: THREE.Mesh[] = [];
    const segCount = 9;
    for (let i = 0; i < segCount; i++) {
      const m = new THREE.Mesh(i === 0 ? headGeo : segGeo, i === 0 ? headMat : segMat);
      m.castShadow = true;
      serpentGroup.add(m);
      snakeSegs.push(m);
    }

    // Glowing amber pellet & floating diamond on CRT
    const pelletMesh = new THREE.Mesh(
      track(new THREE.OctahedronGeometry(0.068, 1)),
      track(
        new THREE.MeshStandardMaterial({
          color: '#FFB547',
          roughness: 0.22,
          metalness: 0.2,
          emissive: '#FFB547',
          emissiveIntensity: 0.9,
        }),
      ),
    );
    pelletMesh.position.set(0.55, 0.32, 0.13);
    screenGroup.add(pelletMesh);

    const diamondMesh = new THREE.Mesh(
      track(new THREE.OctahedronGeometry(0.085, 0)),
      track(
        new THREE.MeshStandardMaterial({
          color: '#FFE27A',
          roughness: 0.15,
          metalness: 0.45,
          emissive: '#FFB547',
          emissiveIntensity: 0.75,
        }),
      ),
    );
    diamondMesh.position.set(-0.56, -0.25, 0.14);
    screenGroup.add(diamondMesh);

    // 6. Control deck with LatheGeometry joystick & arcade buttons
    const deck = new THREE.Mesh(track(new THREE.BoxGeometry(2.14, 0.2, 0.68)), matDeck);
    deck.position.set(0, 1.15, 1.12);
    deck.rotation.x = 0.12;
    deck.castShadow = true;
    deck.receiveShadow = true;
    cabinet.add(deck);

    // Joystick shaft & lathe ball top
    const shaftGeo = track(new THREE.CylinderGeometry(0.024, 0.028, 0.22, 16));
    const stickShaft = new THREE.Mesh(shaftGeo, matMetalDark);
    stickShaft.position.set(-0.58, 1.32, 1.1);
    cabinet.add(stickShaft);

    const knobPts = [
      new THREE.Vector2(0.001, -0.075),
      new THREE.Vector2(0.048, -0.06),
      new THREE.Vector2(0.072, -0.015),
      new THREE.Vector2(0.07, 0.03),
      new THREE.Vector2(0.042, 0.068),
      new THREE.Vector2(0.001, 0.075),
    ];
    const knobGeo = track(new THREE.LatheGeometry(knobPts, 24));
    const stickBall = new THREE.Mesh(knobGeo, matButtonEmerald);
    stickBall.position.set(-0.58, 1.44, 1.1);
    stickBall.castShadow = true;
    cabinet.add(stickBall);

    // Arcade push buttons
    const btnGeo = track(new THREE.CylinderGeometry(0.075, 0.085, 0.06, 20));
    const btn1 = new THREE.Mesh(btnGeo, matButtonEmerald);
    btn1.position.set(0.32, 1.27, 1.15);
    btn1.rotation.x = 0.12;
    btn1.castShadow = true;
    cabinet.add(btn1);

    const btn2 = new THREE.Mesh(btnGeo, matButtonAmber);
    btn2.position.set(0.62, 1.29, 1.07);
    btn2.rotation.x = 0.12;
    btn2.castShadow = true;
    cabinet.add(btn2);

    // 7. Coiled power cord behind cabinet (TubeGeometry)
    const cordPoints: THREE.Vector3[] = [];
    for (let i = 0; i <= 24; i++) {
      const t = i / 24;
      cordPoints.push(
        new THREE.Vector3(
          -0.65 - Math.sin(t * Math.PI * 3) * 0.25,
          0.38 * (1 - t) + 0.04,
          -0.96 - t * 0.9,
        ),
      );
    }
    const cordCurve = new THREE.CatmullRomCurve3(cordPoints);
    const cordGeo = track(new THREE.TubeGeometry(cordCurve, 32, 0.032, 8, false));
    const cordMesh = new THREE.Mesh(cordGeo, matCable);
    cordMesh.castShadow = true;
    cabinet.add(cordMesh);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // Orbit controls with exponential damping
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.07;
    controls.minDistance = 2.6;
    controls.maxDistance = 12;
    controls.maxPolarAngle = Math.PI * 0.48;
    controls.target.set(...PRESETS.hero.target);
    controls.update();

    controls.addEventListener('start', () => {
      presetTargetRef.current.active = false;
    });

    // Resize observer
    const onResize = () => {
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || window.innerHeight;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', onResize);

    // Animation loop (paced with afterDraw on software WebGL)
    let frameId = 0;
    let disposed = false;
    let lastTime = performance.now();
    let elapsed = 0;

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function tick() {
      if (disposed) return;
      const now = performance.now();
      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;
      elapsed += dt * speedRef.current;

      // Update trim & serpent flare accent color smoothly
      const targetHex =
        accentRef.current === 'nova'
          ? '#FFB547'
          : accentRef.current === 'phosphor'
            ? '#49F2D0'
            : '#2EE585';
      _color.set(targetHex);
      matTrim.color.lerp(_color, 1 - Math.exp(-6 * dt));
      matTrim.emissive.lerp(_color, 1 - Math.exp(-6 * dt));
      headMat.emissive.lerp(_color, 1 - Math.exp(-6 * dt));

      // Smooth figure-eight path for 3D serpent across CRT screen
      for (let i = 0; i < snakeSegs.length; i++) {
        const phase = elapsed * 1.45 - i * 0.24;
        const sx = Math.sin(phase) * 0.56;
        const sy = Math.sin(phase * 2) * 0.29;
        snakeSegs[i].position.set(sx, sy, 0.01);
        snakeSegs[i].rotation.z = Math.cos(phase) * 0.25;
      }

      diamondMesh.rotation.y = elapsed * 1.8;
      diamondMesh.rotation.x = Math.sin(elapsed * 1.3) * 0.4;
      pelletMesh.rotation.y = -elapsed * 1.4;
      pelletMesh.position.y = 0.32 + Math.sin(elapsed * 2.5) * 0.03;

      // Smooth camera preset damping
      if (presetTargetRef.current.active) {
        _vec3.set(...presetTargetRef.current.pos);
        _targetVec3.set(...presetTargetRef.current.target);
        const alpha = 1 - Math.exp(-5.5 * dt);
        camera.position.lerp(_vec3, alpha);
        controls.target.lerp(_targetVec3, alpha);
        if (camera.position.distanceTo(_vec3) < 0.04) {
          presetTargetRef.current.active = false;
        }
      }

      controls.update();
      renderer.render(scene, camera);

      if (isSoftwareGl) afterDraw(tick);
      else frameId = requestAnimationFrame(tick);
    }

    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      window.removeEventListener('resize', onResize);
      controls.dispose();
      for (const d of disposables) d.dispose();
      envTex.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  return (
    <div
      className="fixed inset-0 z-50 bg-[#060E09] text-[#E8F5ED]"
      role="dialog"
      aria-modal="true"
      aria-label="Pixel Serpent 3D CRT Diorama"
    >
      {/* Full-bleed WebGL container isolated from React overlays */}
      <div ref={mountRef} className="w-full h-full" />

      {/* Minimal top-left title badge (solid rgba, zero backdrop-blur over WebGL) */}
      <div
        className="pointer-events-none fixed top-4 left-4 rounded-[10px] border px-3.5 py-2"
        style={{ backgroundColor: 'rgba(19, 38, 27, 0.9)', borderColor: '#214230' }}
      >
        <div className="text-[10px] font-mono uppercase tracking-[0.14em]" style={{ color: '#2EE585' }}>
          ShadowSpark Labs · 3D View
        </div>
        <div className="text-sm font-bold tracking-tight" style={{ fontFamily: 'var(--font-display)' }}>
          Pixel Serpent CRT
        </div>
      </div>

      {/* Close button top-right */}
      <button
        type="button"
        onClick={onClose}
        aria-label="Close 3D diorama"
        className="fixed top-4 right-4 min-h-[42px] min-w-[42px] flex items-center justify-center rounded-[10px] border"
        style={{ backgroundColor: 'rgba(19, 38, 27, 0.92)', borderColor: '#487E60', color: '#E8F5ED' }}
      >
        <X className="w-4 h-4" />
      </button>

      {/* Single compact collapsible bottom dock (no backdrop-filter over WebGL) */}
      <div
        className="fixed bottom-5 left-1/2 -translate-x-1/2 flex flex-col items-center max-w-[94vw] transition-transform duration-200"
        style={{ transform: dockOpen ? 'translate(-50%, 0)' : 'translate(-50%, calc(100% - 34px))' }}
      >
        <button
          type="button"
          onClick={() => setDockOpen((v) => !v)}
          className="mb-1.5 px-3 py-1 rounded-t-[8px] border text-[10px] font-mono font-semibold uppercase tracking-[0.08em] flex items-center gap-1.5"
          style={{ backgroundColor: 'rgba(19, 38, 27, 0.94)', borderColor: '#487E60', color: '#8FB09C' }}
        >
          {dockOpen ? <ChevronDown className="w-3 h-3" /> : <ChevronUp className="w-3 h-3" />}
          {dockOpen ? 'Hide Controls (H)' : 'Show Controls (H)'}
        </button>

        <div
          className="flex flex-wrap items-center justify-center gap-2 sm:gap-3 px-3.5 py-2.5 rounded-[12px] border shadow-2xl"
          style={{ backgroundColor: 'rgba(19, 38, 27, 0.94)', borderColor: '#487E60' }}
        >
          {/* Camera presets */}
          <div className="flex items-center gap-1">
            {(Object.keys(PRESETS) as CameraPresetId[]).map((id) => (
              <button
                key={id}
                type="button"
                onClick={() => applyPreset(id)}
                className="min-h-[32px] px-2.5 rounded-[7px] text-[11px] font-mono font-semibold transition-colors"
                style={{
                  backgroundColor: preset === id ? '#2EE585' : '#1A3325',
                  color: preset === id ? '#0B1911' : '#E8F5ED',
                }}
              >
                {PRESETS[id].label}
              </button>
            ))}
          </div>

          <span className="hidden sm:block w-px h-5 bg-[#214230]" />

          {/* Trim finish */}
          <div className="flex items-center gap-1.5">
            {([
              { id: 'emerald', label: 'Spark', hex: '#2EE585' },
              { id: 'phosphor', label: 'Phosphor', hex: '#49F2D0' },
              { id: 'nova', label: 'Nova', hex: '#FFB547' },
            ] as const).map((swatch) => (
              <button
                key={swatch.id}
                type="button"
                onClick={() => setSkinAccent(swatch.id)}
                title={swatch.label}
                className="w-6 h-6 rounded-full border-2 transition-transform"
                style={{
                  backgroundColor: swatch.hex,
                  borderColor: skinAccent === swatch.id ? '#E8F5ED' : 'transparent',
                  transform: skinAccent === swatch.id ? 'scale(1.12)' : 'scale(1)',
                }}
              />
            ))}
          </div>

          <span className="hidden sm:block w-px h-5 bg-[#214230]" />

          {/* Serpent speed */}
          <label className="flex items-center gap-2 text-[10px] font-mono uppercase tracking-[0.06em] text-[#8FB09C]">
            <span>Speed</span>
            <input
              type="range"
              min={0}
              max={2.5}
              step={0.25}
              value={speedMult}
              onChange={(e) => setSpeedMult(Number(e.target.value))}
              className="w-20 accent-[#2EE585]"
            />
          </label>
        </div>
      </div>
    </div>
  );
};
