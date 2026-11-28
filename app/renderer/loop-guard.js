// Keeps the world ticking when the window gets no animation frames (behind other windows or
// minimised): if no frame arrives for 100 ms, a timer drives the loop until frames come back.
(function () {
  function startLoop(frame) {
    let lastRaf = performance.now();
    const onRaf = now => { lastRaf = performance.now(); frame(now); requestAnimationFrame(onRaf); };
    requestAnimationFrame(onRaf);
    setInterval(() => { if (performance.now() - lastRaf > 100) frame(performance.now()); }, 16);
  }
  globalThis.VacioLoop = { startLoop };
})();
