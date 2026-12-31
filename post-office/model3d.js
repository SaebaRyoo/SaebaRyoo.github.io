(() => {
  'use strict';

  const runtimeURL = new URL('model-viewer.min.js', document.currentScript.src).href;
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  let runtime;
  let runtimeAttempts = 0;
  function loadRuntime() {
    if (!runtime) {
      const url = new URL(runtimeURL);
      if (runtimeAttempts++) url.hash = `retry-${runtimeAttempts}`;
      runtime = import(url.href).catch(error => { runtime = null; throw error; });
    }
    return runtime;
  }

  document.querySelectorAll('[data-model3d]').forEach(root => {
    const config = JSON.parse(root.dataset.model3d);
    const viewer = root.querySelector('model-viewer');
    const cover = root.querySelector('.model3d-cover');
    const load = root.querySelector('[data-model3d-load]');
    const reset = root.querySelector('[data-model3d-reset]');
    const status = root.querySelector('[data-model3d-status]');
    const count = root.querySelector('[data-model3d-count]');
    const buttons = [...root.querySelectorAll('[data-model3d-step]')];
    const previous = root.querySelector('[data-model3d-prev]');
    const next = root.querySelector('[data-model3d-next]');
    let index = 0;
    let loaded = false;
    let loading = false;
    let attempts = 0;
    let revision = 0;
    const hotspot = document.createElement('span');
    hotspot.className = 'model3d-hotspot';
    hotspot.slot = 'hotspot-step';
    hotspot.hidden = true;
    viewer.append(hotspot);

    async function applyStep(animate = true) {
      if (!loaded) return;
      const currentRevision = ++revision;
      const step = config.steps[index] || config;
      viewer.cameraOrbit = step.cameraOrbit;
      viewer.cameraTarget = step.cameraTarget;
      viewer.fieldOfView = step.fieldOfView;
      hotspot.hidden = true;
      const animation = step.animation || viewer.availableAnimations[0];
      const sameAnimation = viewer.animationName === animation;
      const startTime = viewer.currentTime;
      viewer.pause();
      if (animation) viewer.animationName = animation;
      await viewer.updateComplete;
      if (revision !== currentRevision) return;
      if (reducedMotion.matches) viewer.jumpCameraToGoal();
      if (step.animation && !viewer.availableAnimations.includes(step.animation)) {
        status.textContent = `模型中找不到动画「${step.animation}」，仍可旋转查看。`;
        return;
      }
      // Sampling exactly at a looping clip's duration would wrap to frame zero.
      const endTime = Math.min(step.time || 0, Math.max(0, (viewer.duration || 0) - 1e-6));
      if (animation && animate && sameAnimation && !reducedMotion.matches && startTime !== endTime) {
        const start = performance.now();
        await new Promise(resolve => {
          function frame(now) {
            if (revision !== currentRevision) { resolve(); return; }
            const progress = Math.min((now - start) / 650, 1);
            const eased = progress * progress * (3 - 2 * progress);
            viewer.currentTime = startTime + (endTime - startTime) * eased;
            if (progress < 1) requestAnimationFrame(frame);
            else resolve();
          }
          requestAnimationFrame(frame);
        });
      } else if (animation) viewer.currentTime = endTime;
      if (revision !== currentRevision) return;
      if (step.hotspot) {
        viewer.updateHotspot({ name: 'hotspot-step', position: step.hotspot.position, normal: step.hotspot.normal });
        hotspot.textContent = step.hotspot.label;
        hotspot.hidden = false;
      }
      status.textContent = config.caption;
    }

    function selectStep(target) {
      index = Math.max(0, Math.min(target, config.steps.length - 1));
      buttons.forEach((button, i) => {
        button.closest('li').classList.toggle('is-active', i === index);
        if (i === index) button.setAttribute('aria-current', 'step');
        else button.removeAttribute('aria-current');
      });
      count.textContent = `${String(index + 1).padStart(2, '0')} / ${String(config.steps.length).padStart(2, '0')}`;
      previous.disabled = index === 0;
      next.disabled = index === config.steps.length - 1;
      applyStep();
    }

    function failed() {
      loaded = false;
      loading = false;
      revision++;
      root.classList.remove('is-loaded');
      cover.hidden = false;
      reset.hidden = true;
      load.disabled = false;
      load.textContent = '重试加载';
      status.textContent = '模型暂时无法加载，可重试或继续阅读步骤说明。';
    }

    viewer.addEventListener('progress', event => {
      if (loading) status.textContent = `正在加载模型… ${Math.round(event.detail.totalProgress * 100)}%`;
    });
    viewer.addEventListener('error', failed);
    viewer.addEventListener('load', () => {
      loaded = true;
      loading = false;
      cover.hidden = true;
      reset.hidden = false;
      root.classList.add('is-loaded');
      applyStep(false);
    });
    load.hidden = false;
    load.addEventListener('click', async () => {
      if (loading) return;
      loading = true;
      load.disabled = true;
      load.textContent = '正在加载…';
      status.textContent = '正在准备 3D 视图…';
      try {
        await loadRuntime();
        await customElements.whenDefined('model-viewer');
        const source = new URL(config.src, location.href);
        // The renderer caches failed URLs. A fragment changes its cache key
        // without changing the HTTP URL (including any signed query string).
        if (attempts++) source.hash = `${source.hash.slice(1)}&model3d-retry=${attempts}`;
        viewer.src = source.href;
      } catch (_) { failed(); }
    });
    reset.addEventListener('click', () => applyStep(false));
    buttons.forEach((button, i) => {
      button.disabled = false;
      button.addEventListener('click', () => selectStep(i));
    });
    if (buttons.length) {
      root.classList.add('is-enhanced');
      root.querySelector('.model3d-controls').hidden = false;
      previous.addEventListener('click', () => selectStep(index - 1));
      next.addEventListener('click', () => selectStep(index + 1));
    }
  });
})();
