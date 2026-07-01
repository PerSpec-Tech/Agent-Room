/** Animated background for the landing page: dots drifting toward a far exit. */

export function initLandingAnim(canvas) {
  const ctx = canvas.getContext('2d');
  let w = 0, h = 0, raf = null;

  const dots = [];
  const COUNT = 35;

  function resize() {
    w = canvas.width  = canvas.offsetWidth;
    h = canvas.height = canvas.offsetHeight;
  }

  function makeDot(born = false) {
    const angle = -0.35 + (Math.random() - 0.5) * 0.4;  // mostly right+slightly down
    const speed = 0.28 + Math.random() * 0.32;
    const maxLife = 180 + Math.random() * 240;
    return {
      x: born ? Math.random() * w : (Math.random() < 0.55 ? -6 : Math.random() * w * 0.6),
      y: born ? Math.random() * h : (Math.random() < 0.45 ? Math.random() * h : -6),
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      r:  2 + Math.random() * 1.8,
      life: born ? Math.random() * maxLife : 0,
      maxLife,
      opacity: 0,
    };
  }

  function init() {
    resize();
    for (let i = 0; i < COUNT; i++) dots.push(makeDot(true));
    raf = requestAnimationFrame(tick);
  }

  function tick() {
    ctx.clearRect(0, 0, w, h);

    for (const d of dots) {
      d.life += 1;
      d.x    += d.vx;
      d.y    += d.vy;

      const t = d.life / d.maxLife;
      // Fade in over first 18%, fade out over last 18%
      d.opacity = t < 0.18 ? t / 0.18 : t > 0.82 ? (1 - t) / 0.18 : 1;
      d.opacity = Math.max(0, Math.min(1, d.opacity)) * 0.55;

      if (d.life > d.maxLife || d.x > w + 20 || d.y > h + 20) {
        Object.assign(d, makeDot());
      }

      ctx.beginPath();
      ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(59,127,255,${d.opacity.toFixed(3)})`;
      ctx.fill();
    }

    raf = requestAnimationFrame(tick);
  }

  function stop() {
    if (raf) cancelAnimationFrame(raf);
    raf = null;
  }

  const onResize = () => resize();
  window.addEventListener('resize', onResize);
  init();

  return {
    stop() {
      stop();
      window.removeEventListener('resize', onResize);
    },
  };
}
