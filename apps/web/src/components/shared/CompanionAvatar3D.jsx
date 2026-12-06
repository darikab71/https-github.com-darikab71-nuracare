import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { MessageCircle } from 'lucide-react';

const NURACARE_QUOTES = [
  'Feeling balanced and calm today!',
  'Remember to take 2 slow, deep breaths.',
  'Your daily rhythm looks steady and bright.',
  "I'm Nura, here whenever you need guidance.",
  'Hydration check: grab a glass of fresh water.',
  'Small consistent habits build lasting resilience.',
];

function buildCharacter(group, char) {
  const skinColor = 0xe8b896;
  const glassesColor = 0x1e293b;
  const nuraBlazerColor = 0x1e5646;
  const nuraCollarColor = 0xffffff;
  const nuriHoodieColor = 0x22c55e;
  const darkHairColor = 0x241711;

  const skinMat = new THREE.MeshStandardMaterial({ color: skinColor, roughness: 0.6, metalness: 0.02 });
  const hairMat = new THREE.MeshToonMaterial({ color: darkHairColor });
  const eyeWhiteMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const pupilMat = new THREE.MeshBasicMaterial({ color: 0x1f1917 });
  const highlightMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const glassesMat = new THREE.MeshToonMaterial({ color: glassesColor });
  const glassesLensMat = new THREE.MeshPhysicalMaterial({
    color: 0xecfdf5,
    transparent: true,
    opacity: 0.35,
    roughness: 0.1,
    transmission: 0.8,
  });
  const lipsMat = new THREE.MeshToonMaterial({ color: 0xd97768 });
  const blushMat = new THREE.MeshBasicMaterial({ color: 0xf472b6, transparent: true, opacity: 0.28 });

  const torsoGroup = new THREE.Group();
  group.add(torsoGroup);

  if (char === 'nura') {
    const blazer = new THREE.Mesh(
      new THREE.CylinderGeometry(0.48, 0.58, 0.72, 24),
      new THREE.MeshToonMaterial({ color: nuraBlazerColor })
    );
    blazer.position.y = -0.36;
    torsoGroup.add(blazer);

    const shirt = new THREE.Mesh(
      new THREE.ConeGeometry(0.18, 0.36, 16),
      new THREE.MeshToonMaterial({ color: nuraCollarColor })
    );
    shirt.rotation.z = Math.PI;
    shirt.position.set(0, -0.15, 0.44);
    torsoGroup.add(shirt);

    const pin = new THREE.Mesh(
      new THREE.SphereGeometry(0.045, 12, 12),
      new THREE.MeshStandardMaterial({ color: 0xf59e0b, metalness: 0.8, roughness: 0.3 })
    );
    pin.position.set(-0.25, -0.25, 0.46);
    torsoGroup.add(pin);
  } else {
    const hoodieMat = new THREE.MeshToonMaterial({ color: nuriHoodieColor });
    const hoodie = new THREE.Mesh(new THREE.CylinderGeometry(0.52, 0.62, 0.74, 24), hoodieMat);
    hoodie.position.y = -0.36;
    torsoGroup.add(hoodie);

    const cowl = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.09, 12, 24), hoodieMat);
    cowl.rotation.x = Math.PI / 2.3;
    cowl.position.set(0, -0.05, 0.12);
    torsoGroup.add(cowl);

    const emblem = new THREE.Mesh(
      new THREE.CircleGeometry(0.09, 16),
      new THREE.MeshBasicMaterial({ color: 0xffffff })
    );
    emblem.position.set(0, -0.28, 0.54);
    torsoGroup.add(emblem);
  }

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.18, 0.28, 16), skinMat);
  neck.position.y = 0.05;
  torsoGroup.add(neck);

  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.32, 0);
  group.add(headGroup);

  const headGeo = new THREE.SphereGeometry(0.52, 32, 32);
  headGeo.scale(1.0, 1.12, 0.96);
  headGroup.add(new THREE.Mesh(headGeo, skinMat));

  const blushGeo = new THREE.CircleGeometry(0.11, 16);
  const leftBlush = new THREE.Mesh(blushGeo, blushMat);
  leftBlush.position.set(-0.32, -0.05, 0.44);
  leftBlush.rotation.y = -0.38;
  headGroup.add(leftBlush);

  const rightBlush = new THREE.Mesh(blushGeo, blushMat);
  rightBlush.position.set(0.32, -0.05, 0.44);
  rightBlush.rotation.y = 0.38;
  headGroup.add(rightBlush);

  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.065, 16, 16), skinMat);
  nose.position.set(0, 0.01, 0.52);
  headGroup.add(nose);

  const smileCurve = new THREE.QuadraticBezierCurve3(
    new THREE.Vector3(-0.14, -0.16, 0.46),
    new THREE.Vector3(0, -0.24, 0.48),
    new THREE.Vector3(0.14, -0.16, 0.46)
  );
  headGroup.add(new THREE.Mesh(new THREE.TubeGeometry(smileCurve, 16, 0.022, 8, false), lipsMat));

  const eyesGroup = new THREE.Group();
  headGroup.add(eyesGroup);

  const eyeGeo = new THREE.SphereGeometry(0.13, 24, 24);
  eyeGeo.scale(1, 1.15, 0.6);

  const leftEye = new THREE.Mesh(eyeGeo, eyeWhiteMat);
  leftEye.position.set(-0.17, 0.08, 0.43);
  eyesGroup.add(leftEye);

  const rightEye = new THREE.Mesh(eyeGeo, eyeWhiteMat);
  rightEye.position.set(0.17, 0.08, 0.43);
  eyesGroup.add(rightEye);

  const pupilGeo = new THREE.SphereGeometry(0.065, 16, 16);
  pupilGeo.scale(1, 1.1, 0.3);

  const leftPupil = new THREE.Mesh(pupilGeo, pupilMat);
  leftPupil.position.set(-0.16, 0.06, 0.49);
  eyesGroup.add(leftPupil);

  const rightPupil = new THREE.Mesh(pupilGeo, pupilMat);
  rightPupil.position.set(0.16, 0.06, 0.49);
  eyesGroup.add(rightPupil);

  const sparkGeo = new THREE.SphereGeometry(0.022, 12, 12);
  const leftSpark = new THREE.Mesh(sparkGeo, highlightMat);
  leftSpark.position.set(-0.14, 0.09, 0.51);
  eyesGroup.add(leftSpark);

  const rightSpark = new THREE.Mesh(sparkGeo, highlightMat);
  rightSpark.position.set(0.18, 0.09, 0.51);
  eyesGroup.add(rightSpark);

  const eyelidGeo = new THREE.SphereGeometry(0.136, 20, 20, 0, Math.PI * 2, 0, Math.PI / 2);
  eyelidGeo.scale(1.02, 1.2, 0.7);

  const leftEyelid = new THREE.Mesh(eyelidGeo, skinMat);
  leftEyelid.position.set(-0.17, 0.12, 0.44);
  leftEyelid.scale.y = 0.01;
  eyesGroup.add(leftEyelid);

  const rightEyelid = new THREE.Mesh(eyelidGeo, skinMat);
  rightEyelid.position.set(0.17, 0.12, 0.44);
  rightEyelid.scale.y = 0.01;
  eyesGroup.add(rightEyelid);

  const glassesGroup = new THREE.Group();
  headGroup.add(glassesGroup);

  const rimGeo = new THREE.TorusGeometry(0.155, 0.018, 12, 32);
  const leftRim = new THREE.Mesh(rimGeo, glassesMat);
  leftRim.position.set(-0.17, 0.08, 0.52);
  glassesGroup.add(leftRim);

  const rightRim = new THREE.Mesh(rimGeo, glassesMat);
  rightRim.position.set(0.17, 0.08, 0.52);
  glassesGroup.add(rightRim);

  const bridgeCurve = new THREE.QuadraticBezierCurve3(
    new THREE.Vector3(-0.06, 0.1, 0.53),
    new THREE.Vector3(0, 0.13, 0.54),
    new THREE.Vector3(0.06, 0.1, 0.53)
  );
  glassesGroup.add(new THREE.Mesh(new THREE.TubeGeometry(bridgeCurve, 10, 0.014, 8, false), glassesMat));

  const lensGeo = new THREE.CircleGeometry(0.145, 24);
  const leftLens = new THREE.Mesh(lensGeo, glassesLensMat);
  leftLens.position.set(-0.17, 0.08, 0.52);
  glassesGroup.add(leftLens);

  const rightLens = new THREE.Mesh(lensGeo, glassesLensMat);
  rightLens.position.set(0.17, 0.08, 0.52);
  glassesGroup.add(rightLens);

  if (char === 'nura') {
    const hairCap = new THREE.Mesh(
      new THREE.SphereGeometry(0.53, 24, 24, 0, Math.PI * 2, 0, Math.PI / 2.2),
      hairMat
    );
    hairCap.position.set(0, 0.08, -0.08);
    headGroup.add(hairCap);

    const backHairGeo = new THREE.SphereGeometry(0.38, 20, 20);
    backHairGeo.scale(1.1, 1.2, 0.8);
    const backHair = new THREE.Mesh(backHairGeo, hairMat);
    backHair.position.set(0, 0.12, -0.26);
    headGroup.add(backHair);

    const bunGeo = new THREE.SphereGeometry(0.24, 20, 20);
    bunGeo.scale(1.15, 0.9, 1.15);
    const bun = new THREE.Mesh(bunGeo, hairMat);
    bun.position.set(0, 0.64, -0.06);
    headGroup.add(bun);

    const tie = new THREE.Mesh(
      new THREE.TorusGeometry(0.16, 0.035, 10, 24),
      new THREE.MeshToonMaterial({ color: 0x15803d })
    );
    tie.rotation.x = Math.PI / 2;
    tie.position.set(0, 0.54, -0.06);
    headGroup.add(tie);

    const bangGeo = new THREE.SphereGeometry(0.14, 16, 16);
    bangGeo.scale(1.6, 0.5, 0.5);
    const bang = new THREE.Mesh(bangGeo, hairMat);
    bang.position.set(-0.04, 0.46, 0.34);
    bang.rotation.z = -0.12;
    headGroup.add(bang);

    const hoopGeo = new THREE.TorusGeometry(0.085, 0.016, 10, 24);
    const hoopMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, metalness: 0.9, roughness: 0.2 });

    const leftHoop = new THREE.Mesh(hoopGeo, hoopMat);
    leftHoop.position.set(-0.52, 0.02, 0.02);
    leftHoop.rotation.y = Math.PI / 2;
    headGroup.add(leftHoop);

    const rightHoop = new THREE.Mesh(hoopGeo, hoopMat);
    rightHoop.position.set(0.52, 0.02, 0.02);
    rightHoop.rotation.y = Math.PI / 2;
    headGroup.add(rightHoop);
  } else {
    const curlyClusters = [
      { x: 0, y: 0.52, z: 0.06, s: 0.26 },
      { x: -0.22, y: 0.48, z: 0.16, s: 0.22 },
      { x: 0.22, y: 0.48, z: 0.16, s: 0.22 },
      { x: -0.34, y: 0.36, z: 0.12, s: 0.20 },
      { x: 0.34, y: 0.36, z: 0.12, s: 0.20 },
      { x: -0.12, y: 0.44, z: 0.36, s: 0.18 },
      { x: 0.14, y: 0.42, z: 0.38, s: 0.17 },
      { x: 0, y: 0.38, z: -0.24, s: 0.28 },
      { x: -0.26, y: 0.26, z: -0.20, s: 0.22 },
      { x: 0.26, y: 0.26, z: -0.20, s: 0.22 },
    ];
    curlyClusters.forEach((c) => {
      const curlMesh = new THREE.Mesh(new THREE.SphereGeometry(c.s, 16, 16), hairMat);
      curlMesh.position.set(c.x, c.y, c.z);
      headGroup.add(curlMesh);
    });
  }

  return { headGroup, leftPupil, rightPupil, leftEyelid, rightEyelid };
}

export default function CompanionAvatar3D({ profile, onOpenChat }) {
  const character = profile?.gender === 'male' ? 'nuri' : 'nura';
  const stageRef = useRef(null);
  const tapAnimTimeRef = useRef(-1);
  const clockRef = useRef(null);
  const [speechText, setSpeechText] = useState(null);
  const [fallbackMode, setFallbackMode] = useState(false);

  useEffect(() => {
    const container = stageRef.current;
    if (!container) return;

    let renderer;
    let animFrameId;
    let resizeObserver;
    const mousePos = { x: 0, y: 0, targetX: 0, targetY: 0 };

    try {
      const width = container.clientWidth || 260;
      const height = container.clientHeight || 190;

      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(38, width / height, 0.1, 100);
      camera.position.set(0, 0.2, 3.6);

      renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: 'high-performance' });
      renderer.setSize(width, height);
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.outputColorSpace = THREE.SRGBColorSpace;

      container.innerHTML = '';
      container.appendChild(renderer.domElement);

      scene.add(new THREE.AmbientLight(0xffffff, 0.95));
      const keyLight = new THREE.DirectionalLight(0xfff8f0, 0.8);
      keyLight.position.set(1.5, 2.5, 3);
      scene.add(keyLight);

      const fillLight = new THREE.DirectionalLight(0xfff8f0, 0.7);
      fillLight.position.set(-1.5, 2.0, 3);
      scene.add(fillLight);

      const rimLight = new THREE.DirectionalLight(0x86efac, 0.45);
      rimLight.position.set(0, -1.5, -2);
      scene.add(rimLight);

      const charGroup = new THREE.Group();
      scene.add(charGroup);
      const { headGroup, leftPupil, rightPupil, leftEyelid, rightEyelid } = buildCharacter(charGroup, character);

      const particleCount = 28;
      const particleGeo = new THREE.BufferGeometry();
      const positions = new Float32Array(particleCount * 3);
      for (let i = 0; i < particleCount * 3; i += 3) {
        positions[i] = (Math.random() - 0.5) * 4;
        positions[i + 1] = (Math.random() - 0.5) * 2.5;
        positions[i + 2] = (Math.random() - 0.5) * 2;
      }
      particleGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      const particles = new THREE.Points(
        particleGeo,
        new THREE.PointsMaterial({ color: 0x86efac, size: 0.05, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending })
      );
      scene.add(particles);

      const handleMouseMove = (e) => {
        const rect = container.getBoundingClientRect();
        const x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        const y = -(((e.clientY - rect.top) / rect.height) * 2 - 1);
        mousePos.targetX = Math.max(-1, Math.min(1, x));
        mousePos.targetY = Math.max(-1, Math.min(1, y));
      };
      const handleLeave = () => {
        mousePos.targetX = 0;
        mousePos.targetY = 0;
      };

      container.addEventListener('mousemove', handleMouseMove);
      container.addEventListener('mouseleave', handleLeave);

      resizeObserver = new ResizeObserver((entries) => {
        for (const entry of entries) {
          const { width: w, height: h } = entry.contentRect;
          if (w > 0 && h > 0) {
            camera.aspect = w / h;
            camera.updateProjectionMatrix();
            renderer.setSize(w, h);
          }
        }
      });
      resizeObserver.observe(container);

      const clock = new THREE.Clock();
      clockRef.current = clock;
      clock.start();

      let nextBlinkTime = 2.0;
      let isBlinking = false;
      let blinkProgress = 0;
      let elapsedTime = 0;

      const animate = () => {
        animFrameId = requestAnimationFrame(animate);
        const delta = Math.min(clock.getDelta(), 0.1);
        elapsedTime += delta;

        mousePos.x += (mousePos.targetX - mousePos.x) * 0.08;
        mousePos.y += (mousePos.targetY - mousePos.y) * 0.08;

        const breathPhase = elapsedTime * 2.8;
        const breathScaleY = 1 + Math.sin(breathPhase) * 0.025;
        const breathScaleX = 1 - Math.sin(breathPhase) * 0.012;
        const breathTranslateY = Math.sin(breathPhase) * 0.035;
        const floatY = Math.sin(elapsedTime * 1.6) * 0.02;

        headGroup.rotation.y = mousePos.x * 0.35;
        headGroup.rotation.x = -mousePos.y * 0.22 + Math.sin(breathPhase) * 0.03;
        headGroup.rotation.z = -mousePos.x * 0.08;

        leftPupil.position.x = -0.16 + mousePos.x * 0.035;
        leftPupil.position.y = 0.06 + mousePos.y * 0.025;
        rightPupil.position.x = 0.16 + mousePos.x * 0.035;
        rightPupil.position.y = 0.06 + mousePos.y * 0.025;

        if (elapsedTime > nextBlinkTime) {
          isBlinking = true;
          blinkProgress = 0;
          nextBlinkTime = elapsedTime + 3.0 + Math.random() * 3.5;
        }
        if (isBlinking) {
          blinkProgress += delta * 12;
          const blinkScale = Math.sin(blinkProgress * Math.PI);
          leftEyelid.scale.y = Math.max(0.01, blinkScale);
          rightEyelid.scale.y = Math.max(0.01, blinkScale);
          if (blinkProgress >= 1) {
            isBlinking = false;
            leftEyelid.scale.y = 0.01;
            rightEyelid.scale.y = 0.01;
          }
        }

        let tapScaleY = 1;
        let tapScaleX = 1;
        let tapOffsetY = 0;
        if (tapAnimTimeRef.current >= 0) {
          const t = elapsedTime - tapAnimTimeRef.current;
          if (t < 0.6) {
            if (t < 0.1) {
              const p = t / 0.1;
              tapScaleY = 1 - p * 0.22;
              tapScaleX = 1 + p * 0.2;
              tapOffsetY = -p * 0.12;
            } else if (t < 0.28) {
              const p = (t - 0.1) / 0.18;
              tapScaleY = 0.78 + p * 0.44;
              tapScaleX = 1.2 - p * 0.35;
              tapOffsetY = -0.12 + p * 0.32;
            } else {
              const p = (t - 0.28) / 0.32;
              const decay = Math.exp(-p * 5);
              tapScaleY = 1 + Math.sin(p * Math.PI * 4) * 0.14 * decay;
              tapScaleX = 1 - Math.sin(p * Math.PI * 4) * 0.1 * decay;
              tapOffsetY = Math.sin(p * Math.PI * 3) * 0.08 * decay;
            }
          } else {
            tapAnimTimeRef.current = -1;
          }
        }

        charGroup.scale.y = breathScaleY * tapScaleY;
        charGroup.scale.x = breathScaleX * tapScaleX;
        charGroup.scale.z = breathScaleX * tapScaleX;
        charGroup.position.y = -0.28 + breathTranslateY + floatY + tapOffsetY;

        particles.rotation.y = elapsedTime * 0.05;
        particles.rotation.x = Math.sin(elapsedTime * 0.1) * 0.05;

        renderer.render(scene, camera);
      };

      animate();

      return () => {
        if (animFrameId) cancelAnimationFrame(animFrameId);
        if (resizeObserver) resizeObserver.disconnect();
        container.removeEventListener('mousemove', handleMouseMove);
        container.removeEventListener('mouseleave', handleLeave);
        renderer.dispose();
        if (container.contains(renderer.domElement)) {
          container.removeChild(renderer.domElement);
        }
      };
    } catch {
      setFallbackMode(true);
    }
  }, [character]);

  const handleTap = () => {
    if (clockRef.current) {
      tapAnimTimeRef.current = clockRef.current.elapsedTime;
    }
    const quote = NURACARE_QUOTES[Math.floor(Math.random() * NURACARE_QUOTES.length)];
    setSpeechText(quote);
    setTimeout(() => setSpeechText(null), 3200);
  };

  return (
    <div
      data-tour="tour-avatar"
      style={{
        background: 'var(--white)',
        border: '1px solid var(--border)',
        borderRadius: '18px',
        padding: '18px 22px',
        marginBottom: '20px',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: '20px',
        flexWrap: 'wrap',
        boxShadow: 'var(--shadow)',
        position: 'relative',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: '20px', flex: '1 1 300px' }}>
        <div
          onClick={handleTap}
          title="Tap Nura to say hello"
          style={{
            width: '180px',
            height: '165px',
            position: 'relative',
            cursor: 'pointer',
            flexShrink: 0,
            borderRadius: '18px',
            background: 'radial-gradient(circle at 50% 55%, var(--green-light) 0%, transparent 72%)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          {speechText && (
            <div
              style={{
                position: 'absolute',
                top: '-10px',
                left: '50%',
                transform: 'translateX(-50%)',
                background: 'var(--white)',
                color: 'var(--green-dark)',
                border: '1px solid var(--green-mid)',
                borderRadius: '12px',
                padding: '6px 12px',
                fontSize: '11.5px',
                fontWeight: 600,
                whiteSpace: 'nowrap',
                boxShadow: 'var(--shadow-md)',
                zIndex: 10,
              }}
            >
              {speechText}
            </div>
          )}

          {fallbackMode ? (
            <div
              style={{
                width: '96px',
                height: '96px',
                borderRadius: '50%',
                background: 'var(--green)',
                color: '#ffffff',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontWeight: 800,
                fontSize: '28px',
              }}
            >
              N
            </div>
          ) : (
            <div ref={stageRef} style={{ width: '100%', height: '100%' }} />
          )}
        </div>

        <div style={{ flex: 1, minWidth: '180px' }}>
          <div style={{ fontSize: '11px', fontWeight: 700, letterSpacing: '0.8px', color: 'var(--green)', marginBottom: '4px' }}>
            3D COMPANION · NURA
          </div>
          <h3 style={{ margin: '0 0 6px 0', fontSize: '19px', fontWeight: 700, color: 'var(--text)' }}>
            Meet Nura, your 3D wellness guide
          </h3>
          <p style={{ margin: 0, fontSize: '13.5px', color: 'var(--text-muted)', lineHeight: 1.5 }}>
            Move your cursor or tap Nura for a check-in greeting, or open a live consultation anytime.
          </p>
        </div>
      </div>

      {onOpenChat && (
        <button
          type="button"
          className="btn-primary"
          onClick={onOpenChat}
          style={{ width: 'auto', padding: '10px 18px', fontSize: '13.5px', display: 'inline-flex', alignItems: 'center', gap: '8px' }}
        >
          <MessageCircle size={16} /> Chat with Nura
        </button>
      )}
    </div>
  );
}
