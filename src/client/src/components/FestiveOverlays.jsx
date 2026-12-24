import { useEffect, useImperativeHandle, useRef, forwardRef } from 'react';

export const FestiveOverlays = forwardRef(function FestiveOverlays(_, ref) {
  const snowRef = useRef(null);
  const confettiRef = useRef(null);
  const bannerRef = useRef(null);
  const stateRef = useRef({ flakes: [], confetti: [], bannerTimer: null });

  useImperativeHandle(ref, () => ({
    celebrate(message, isBingo = false) {
      const banner = bannerRef.current;
      if (banner) {
        banner.textContent = message;
        banner.classList.add('show');
        clearTimeout(stateRef.current.bannerTimer);
        stateRef.current.bannerTimer = setTimeout(() => {
          banner.classList.remove('show');
        }, 3600);
      }

      const colors = ['#ffe184', '#ef5350', '#4ade80', '#ffffff', '#f0b938'];
      const count = isBingo ? 140 : 75;
      for (let i = 0; i < count; i++) {
        stateRef.current.confetti.push({
          x: window.innerWidth * (0.15 + Math.random() * 0.7),
          y: -20 - Math.random() * 120,
          vx: (Math.random() - 0.5) * 260,
          vy: 140 + Math.random() * 260,
          size: 6 + Math.random() * 7,
          rot: Math.random() * Math.PI * 2,
          vrot: (Math.random() - 0.5) * 8,
          color: colors[i % colors.length]
        });
      }
    }
  }));

  useEffect(() => {
    const snow = snowRef.current;
    const confetti = confettiRef.current;
    const snowCtx = snow.getContext('2d');
    const confettiCtx = confetti.getContext('2d');

    function resize() {
      snow.width = window.innerWidth;
      snow.height = window.innerHeight;
      confetti.width = window.innerWidth;
      confetti.height = window.innerHeight;
      if (stateRef.current.flakes.length === 0) {
        stateRef.current.flakes = Array.from({ length: 38 }, () => ({
          x: Math.random() * snow.width,
          y: Math.random() * snow.height,
          r: 1 + Math.random() * 2.2,
          vy: 14 + Math.random() * 22,
          vx: (Math.random() - 0.5) * 14
        }));
      }
    }

    resize();
    window.addEventListener('resize', resize);

    let rafId = 0;
    let last = performance.now();
    const step = now => {
      const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
      last = now;

      snowCtx.clearRect(0, 0, snow.width, snow.height);
      snowCtx.fillStyle = 'rgba(255, 250, 235, 0.52)';
      for (const f of stateRef.current.flakes) {
        f.y += f.vy * dt;
        f.x += f.vx * dt;
        if (f.y > snow.height + 5) {
          f.y = -5;
          f.x = Math.random() * snow.width;
        }
        if (f.x < 0) f.x = snow.width;
        if (f.x > snow.width) f.x = 0;
        snowCtx.beginPath();
        snowCtx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
        snowCtx.fill();
      }

      confettiCtx.clearRect(0, 0, confetti.width, confetti.height);
      const list = stateRef.current.confetti;
      for (let i = list.length - 1; i >= 0; i--) {
        const p = list[i];
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vy += 140 * dt;
        p.rot += p.vrot * dt;
        if (p.y > confetti.height + 30) {
          list.splice(i, 1);
          continue;
        }
        confettiCtx.save();
        confettiCtx.translate(p.x, p.y);
        confettiCtx.rotate(p.rot);
        confettiCtx.fillStyle = p.color;
        confettiCtx.fillRect(-p.size * 0.5, -p.size * 0.3, p.size, p.size * 0.6);
        confettiCtx.restore();
      }

      rafId = requestAnimationFrame(step);
    };
    rafId = requestAnimationFrame(step);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, []);

  return (
    <>
      <canvas ref={snowRef} className="overlay-canvas snow-canvas" />
      <canvas ref={confettiRef} className="overlay-canvas confetti-canvas" />
      <div ref={bannerRef} className="celebration-banner">🎄 ¡BINGO DE NOCHEBUENA! 🏆</div>
    </>
  );
});
