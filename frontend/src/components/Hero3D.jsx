import { useEffect, useRef } from 'react';
import * as THREE from 'three';

// 3D hero ported from the private MediSlot site (client/src/components/Hero3D.tsx):
// DNA helix (emerald/sky), glass medical cross with glowing core, 3 orbit rings,
// amber torus knot, 14 floating orbs, 420 particles. The cluster is pushed to
// the right-most of the hero on wide screens (copy lives on the left); on
// narrow screens it shrinks and tucks low-right instead of sitting on the copy.
// Renders absolute inset-0 over the whole hero — NOT a boxed right column.
export default function Hero3D() {
  const ref = useRef(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let renderer = null;
    let mx = 0, my = 0;
    const onMouse = (e) => {
      const r = el.getBoundingClientRect();
      mx = ((e.clientX - r.left) / Math.max(r.width, 1) - 0.5) * 2;
      my = ((e.clientY - r.top) / Math.max(r.height, 1) - 0.5) * 2;
    };
    window.addEventListener('mousemove', onMouse);
    try {
      const scene = new THREE.Scene();
      scene.fog = new THREE.FogExp2(0x04201c, 0.028);
      const camera = new THREE.PerspectiveCamera(50, el.clientWidth / Math.max(el.clientHeight, 1), 0.1, 100);
      camera.position.set(0, 0.4, 10);
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
      renderer.setSize(el.clientWidth, el.clientHeight);
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.15;
      el.appendChild(renderer.domElement);

      const root = new THREE.Group();
      scene.add(root);
      const applyShift = () => {
        const aspect = el.clientWidth / Math.max(el.clientHeight, 1);
        if (aspect < 0.9) {
          root.position.set(1.55, -1.05, 0);
          root.scale.setScalar(0.78);
        } else {
          root.position.set(Math.max(0, Math.min((aspect - 1) * 3.0, 4.6)), 0, 0);
          root.scale.setScalar(1);
        }
      };

      // DNA helix (hero, right side)
      const helix = new THREE.Group();
      const matA = new THREE.MeshPhysicalMaterial({ color: 0x2ee6a8, roughness: 0.18, metalness: 0.1, clearcoat: 1, emissive: 0x0a7a64, emissiveIntensity: 0.55 });
      const matB = new THREE.MeshPhysicalMaterial({ color: 0x38bdf8, roughness: 0.18, metalness: 0.1, clearcoat: 1, emissive: 0x0369a1, emissiveIntensity: 0.5 });
      const rungMat = new THREE.MeshStandardMaterial({ color: 0xd9fbe9, roughness: 0.3, transparent: true, opacity: 0.55 });
      const sphereGeo = new THREE.SphereGeometry(0.17, 24, 24);
      for (let i = 0; i < 36; i++) {
        const t = (i / 36) * Math.PI * 4.6;
        const y = (i - 18) * 0.19;
        const x1 = Math.cos(t) * 1.15, z1 = Math.sin(t) * 1.15;
        const x2 = Math.cos(t + Math.PI) * 1.15, z2 = Math.sin(t + Math.PI) * 1.15;
        const s1 = new THREE.Mesh(sphereGeo, matA); s1.position.set(x1, y, z1); helix.add(s1);
        const s2 = new THREE.Mesh(sphereGeo, matB); s2.position.set(x2, y, z2); helix.add(s2);
        if (i % 2 === 0) {
          const len = Math.hypot(x2 - x1, z2 - z1);
          const rung = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, len, 8), rungMat);
          rung.position.set((x1 + x2) / 2, y, (z1 + z2) / 2);
          rung.rotation.z = Math.PI / 2; rung.rotation.y = -Math.atan2(z2 - z1, x2 - x1);
          helix.add(rung);
        }
      }
      helix.position.set(3.1, 0.1, -0.4); helix.rotation.z = 0.28;
      root.add(helix);

      // Glass medical cross with glowing core
      const cross = new THREE.Group();
      const crossMat = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.08, metalness: 0, transmission: 0.25, thickness: 1.2, clearcoat: 1, emissive: 0x00c48c, emissiveIntensity: 0.22 });
      const v = new THREE.Mesh(new THREE.BoxGeometry(0.72, 2.1, 0.72), crossMat);
      const h = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.72, 0.72), crossMat);
      const coreMat = new THREE.MeshStandardMaterial({ color: 0x00c48c, emissive: 0x00c48c, emissiveIntensity: 1.4 });
      const core = new THREE.Mesh(new THREE.SphereGeometry(0.22, 20, 20), coreMat);
      cross.add(v, h, core); cross.position.set(0.9, 0.9, -1.2); root.add(cross);

      // Orbit rings
      const rings = [];
      const ringMat = new THREE.MeshBasicMaterial({ color: 0x2ee6a8, transparent: true, opacity: 0.28, side: THREE.DoubleSide });
      for (let i = 0; i < 3; i++) {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(1.9 + i * 0.55, 0.012, 8, 120), ringMat.clone());
        ring.material.opacity = 0.32 - i * 0.08;
        ring.position.copy(cross.position);
        ring.rotation.set(Math.PI / 2.4 + i * 0.35, i * 0.6, 0);
        rings.push(ring); root.add(ring);
      }

      // Torus knot accent
      const knot = new THREE.Mesh(
        new THREE.TorusKnotGeometry(0.52, 0.17, 140, 20),
        new THREE.MeshPhysicalMaterial({ color: 0xfbbf24, roughness: 0.25, metalness: 0.35, clearcoat: 0.8, emissive: 0x92400e, emissiveIntensity: 0.25 })
      );
      knot.position.set(2.1, -1.35, -0.8); root.add(knot);

      // Floating glass orbs — kept in the cluster's half so they never drift across the copy
      const orbs = [];
      const orbSeeds = [];
      const orbGeo = new THREE.SphereGeometry(0.26, 28, 28);
      const orbCols = [0x2ee6a8, 0x38bdf8, 0xa7f3d0, 0xfbbf24, 0xffffff];
      for (let i = 0; i < 14; i++) {
        const col = orbCols[i % orbCols.length];
        const m = new THREE.Mesh(orbGeo, new THREE.MeshPhysicalMaterial({ color: col, roughness: 0.12, metalness: 0.1, clearcoat: 1, emissive: col, emissiveIntensity: 0.35, transparent: true, opacity: 0.92 }));
        m.position.set(Math.random() * 6.2, (Math.random() - 0.5) * 5, (Math.random() - 0.5) * 3 - 0.5);
        m.scale.setScalar(0.35 + Math.random() * 0.85);
        orbSeeds.push(Math.random() * Math.PI * 2);
        orbs.push(m); root.add(m);
      }

      // Particle field
      const pCount = 420;
      const pGeo = new THREE.BufferGeometry();
      const pos = new Float32Array(pCount * 3);
      for (let i = 0; i < pCount; i++) {
        pos[i * 3] = (Math.random() - 0.5) * 16;
        pos[i * 3 + 1] = (Math.random() - 0.5) * 8;
        pos[i * 3 + 2] = (Math.random() - 0.5) * 4 - 1;
      }
      pGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      const particles = new THREE.Points(pGeo, new THREE.PointsMaterial({ color: 0x7ef0c1, size: 0.045, transparent: true, opacity: 0.75, sizeAttenuation: true, depthWrite: false }));
      root.add(particles);

      applyShift();
      scene.add(new THREE.AmbientLight(0xffffff, 0.85));
      const key = new THREE.DirectionalLight(0xffffff, 2.2); key.position.set(5, 7, 7); scene.add(key);
      const rim = new THREE.PointLight(0x2ee6a8, 60); rim.position.set(-6, 2, 4); scene.add(rim);
      const fill = new THREE.PointLight(0x38bdf8, 28); fill.position.set(6, -3, 3); scene.add(fill);

      let raf = 0; const clock = new THREE.Clock();
      const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const speed = reduced ? 0.25 : 1;
      const animate = () => {
        const t = clock.getElapsedTime() * speed;
        helix.rotation.y = t * 0.5;
        cross.rotation.y = t * 0.55; cross.rotation.x = Math.sin(t * 0.7) * 0.18;
        cross.position.y = 0.9 + Math.sin(t * 0.9) * 0.16;
        core.scale.setScalar(1 + Math.sin(t * 2.4) * 0.18);
        rings.forEach((r, i) => { r.rotation.z = t * (0.25 + i * 0.12); r.rotation.x = Math.PI / 2.4 + i * 0.35 + Math.sin(t * 0.4 + i) * 0.12; r.position.y = cross.position.y; });
        knot.rotation.x = t * 0.45; knot.rotation.y = t * 0.65;
        orbs.forEach((o, i) => { const s = orbSeeds[i] || 0; o.position.y += Math.sin(t * 1.1 + s) * 0.0022; });
        particles.rotation.y = t * 0.03;
        root.rotation.y += ((mx * 0.14) - root.rotation.y) * 0.04;
        root.rotation.x += ((-my * 0.08) - root.rotation.x) * 0.04;
        camera.position.x += ((mx * 0.35) - camera.position.x) * 0.03;
        renderer.render(scene, camera);
        raf = requestAnimationFrame(animate);
      };
      animate();
      const onResize = () => { if (!renderer) return; camera.aspect = el.clientWidth / Math.max(el.clientHeight, 1); camera.updateProjectionMatrix(); renderer.setSize(el.clientWidth, el.clientHeight); applyShift(); };
      window.addEventListener('resize', onResize);
      return () => { cancelAnimationFrame(raf); window.removeEventListener('resize', onResize); window.removeEventListener('mousemove', onMouse); renderer.dispose(); el.innerHTML = ''; };
    } catch {
      window.removeEventListener('mousemove', onMouse);
      el.innerHTML = '<div style="display:flex;align-items:center;justify-content:center;height:100%;font-size:56px">✚</div>';
    }
  }, []);

  return <div ref={ref} aria-label="Interactive 3D medical scene with DNA helix, glowing cross and floating particles" className="hero-3d" style={{ minHeight: 300 }} />;
}
