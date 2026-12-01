import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { FolderOpen, RotateCw, Grid, Loader2, Box } from 'lucide-react';

interface ModelViewer3DProps {
  assetUrl: string;
  filePath?: string;
  title?: string;
  heightClass?: string;
}

export function ModelViewer3D({
  assetUrl,
  filePath,
  title,
  heightClass = 'h-72',
}: ModelViewer3DProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [autoRotate, setAutoRotate] = useState(true);
  const [wireframe, setWireframe] = useState(false);

  const controlsRef = useRef<OrbitControls | null>(null);
  const modelRef = useRef<THREE.Object3D | null>(null);

  useEffect(() => {
    if (controlsRef.current) {
      controlsRef.current.autoRotate = autoRotate;
    }
  }, [autoRotate]);

  useEffect(() => {
    if (!modelRef.current) return;
    modelRef.current.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const m of mats) {
          if (m && 'wireframe' in m) {
            (m as THREE.MeshStandardMaterial).wireframe = wireframe;
          }
        }
      }
    });
  }, [wireframe]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container || !assetUrl) return;

    setLoading(true);
    setError(null);

    const width = container.clientWidth || 480;
    const height = container.clientHeight || 288;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#0d1017');

    const camera = new THREE.PerspectiveCamera(45, width / height, 0.05, 100);
    camera.position.set(2.2, 1.6, 2.8);

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.autoRotate = autoRotate;
    controls.autoRotateSpeed = 1.6;
    controlsRef.current = controls;

    // Studio lighting
    const hemi = new THREE.HemisphereLight(0xffffff, 0x26293a, 1.4);
    scene.add(hemi);
    const keyLight = new THREE.DirectionalLight(0xffffff, 2.2);
    keyLight.position.set(4, 6, 4);
    scene.add(keyLight);
    const rimLight = new THREE.DirectionalLight(0x818cf8, 1.1);
    rimLight.position.set(-4, 3, -4);
    scene.add(rimLight);

    const grid = new THREE.GridHelper(6, 18, 0x3f3f46, 0x1e2230);
    grid.position.y = -0.8;
    scene.add(grid);

    const loader = new GLTFLoader();
    let disposed = false;

    loader.load(
      assetUrl,
      (gltf) => {
        if (disposed) return;
        const root = gltf.scene;
        const box = new THREE.Box3().setFromObject(root);
        const size = box.getSize(new THREE.Vector3());
        const center = box.getCenter(new THREE.Vector3());
        const maxDim = Math.max(size.x, size.y, size.z) || 1;
        const scale = 1.8 / maxDim;

        root.scale.setScalar(scale);
        root.position.sub(center.multiplyScalar(scale));
        scene.add(root);
        modelRef.current = root;
        setLoading(false);
      },
      undefined,
      (err) => {
        if (disposed) return;
        setError(err instanceof Error ? err.message : 'No se pudo cargar el archivo .glb');
        setLoading(false);
      }
    );

    let rafId = 0;
    const animate = () => {
      if (disposed) return;
      rafId = requestAnimationFrame(animate);
      controls.update();
      renderer.render(scene, camera);
    };
    animate();

    const resizeObs = new ResizeObserver(() => {
      if (!container || disposed) return;
      const w = container.clientWidth || 300;
      const h = container.clientHeight || 240;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    resizeObs.observe(container);

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      resizeObs.disconnect();
      controls.dispose();
      renderer.dispose();
      modelRef.current = null;
      controlsRef.current = null;
    };
  }, [assetUrl]);

  return (
    <div className="rounded-xl border border-zinc-800 bg-[#0d1017] overflow-hidden">
      <div className="flex items-center justify-between px-3 py-2 border-b border-zinc-800/80 bg-zinc-900/50">
        <div className="flex items-center gap-2 min-w-0">
          <Box className="w-4 h-4 text-purple-400 shrink-0" />
          <span className="text-xs font-medium text-zinc-200 truncate">
            {title || 'Visor 3D (.glb)'}
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setAutoRotate((v) => !v)}
            className={`px-2 py-1 rounded text-[11px] flex items-center gap-1 border transition ${
              autoRotate
                ? 'bg-purple-500/20 border-purple-500/40 text-purple-200'
                : 'bg-zinc-800/60 border-zinc-700 text-zinc-400 hover:text-zinc-200'
            }`}
            title="Rotación automática"
          >
            <RotateCw className="w-3 h-3" />
            Rotar
          </button>
          <button
            type="button"
            onClick={() => setWireframe((v) => !v)}
            className={`px-2 py-1 rounded text-[11px] flex items-center gap-1 border transition ${
              wireframe
                ? 'bg-purple-500/20 border-purple-500/40 text-purple-200'
                : 'bg-zinc-800/60 border-zinc-700 text-zinc-400 hover:text-zinc-200'
            }`}
            title="Modo malla (wireframe)"
          >
            <Grid className="w-3 h-3" />
            Malla
          </button>
          {filePath && (
            <button
              type="button"
              onClick={() => window.dopeyes.openPathInExplorer(filePath)}
              className="px-2 py-1 rounded text-[11px] flex items-center gap-1 border border-zinc-700 bg-zinc-800/60 text-zinc-300 hover:bg-zinc-700"
              title="Abrir carpeta del archivo"
            >
              <FolderOpen className="w-3 h-3" />
              Carpeta
            </button>
          )}
        </div>
      </div>

      <div className={`relative w-full ${heightClass}`}>
        <div ref={mountRef} className="w-full h-full cursor-grab active:cursor-grabbing" />
        {loading && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#0d1017]/80 gap-2">
            <Loader2 className="w-6 h-6 text-purple-400 animate-spin" />
            <span className="text-xs text-zinc-400">Cargando geometría 3D...</span>
          </div>
        )}
        {error && (
          <div className="absolute inset-0 flex items-center justify-center bg-[#0d1017]/90 p-4 text-center">
            <p className="text-xs text-rose-400">{error}</p>
          </div>
        )}
        <div className="absolute bottom-2 left-3 pointer-events-none text-[10px] text-zinc-500">
          Arrastra para rotar · Rueda para zoom
        </div>
      </div>
    </div>
  );
}
