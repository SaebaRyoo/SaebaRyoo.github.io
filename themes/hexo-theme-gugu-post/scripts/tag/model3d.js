'use strict';

const { createReadStream } = require('fs');
const { dirname, join } = require('path');
const { escapeHTML } = require('hexo-util');
const DEFAULT_ORBIT = '30deg 65deg 105%';

function text(value, field, fallback = '') {
  if (value === undefined) return fallback;
  if (typeof value !== 'string') throw new Error(`[model3d] ${field} 必须是字符串`);
  return value;
}

function assetURL(value, field) {
  if (typeof value !== 'string' || !value || /[\s\\\u0000-\u001f\u007f]/.test(value) ||
      value.startsWith('//') || (/^[a-z][a-z\d+.-]*:/i.test(value) && !/^https?:\/\//i.test(value))) {
    throw new Error(`[model3d] ${field} 必须是站内路径或 http(s) URL`);
  }
  return hexo.extend.helper.get('url_for').call(hexo, value);
}

hexo.extend.tag.register('model3d', function (_, content) {
  let input;
  try { input = JSON.parse(content); }
  catch (_) { throw new Error('[model3d] 请在标签内填写合法 JSON（双引号，无注释或末尾逗号）'); }
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('[model3d] 配置必须是 JSON 对象');
  if (typeof input.src !== 'string' || !/\.gl(?:b|tf)(?:[?#]|$)/i.test(input.src)) {
    throw new Error('[model3d] src 必须指向 .glb 或 .gltf 模型');
  }
  if (input.steps !== undefined && !Array.isArray(input.steps)) throw new Error('[model3d] steps 必须是数组');

  const title = text(input.title, 'title', '3D 模型');
  const config = {
    src: assetURL(input.src, 'src'), title,
    alt: text(input.alt, 'alt', title),
    poster: input.poster === undefined ? '' : assetURL(input.poster, 'poster'),
    caption: text(input.caption, 'caption', '拖动旋转 · 滚轮或双指缩放'),
    cameraOrbit: text(input.cameraOrbit, 'cameraOrbit', DEFAULT_ORBIT),
    cameraTarget: text(input.cameraTarget, 'cameraTarget', 'auto auto auto'),
    fieldOfView: text(input.fieldOfView, 'fieldOfView', 'auto'),
    animation: text(input.animation, 'animation'),
    steps: (input.steps || []).map((step, index) => {
      const field = `steps[${index}]`;
      if (!step || typeof step !== 'object' || Array.isArray(step)) throw new Error(`[model3d] ${field} 必须是对象`);
      const result = {
        title: text(step.title, `${field}.title`, `第 ${index + 1} 步`),
        description: text(step.description, `${field}.description`),
        cameraOrbit: text(step.cameraOrbit, `${field}.cameraOrbit`, input.cameraOrbit || DEFAULT_ORBIT),
        cameraTarget: text(step.cameraTarget, `${field}.cameraTarget`, input.cameraTarget || 'auto auto auto'),
        fieldOfView: text(step.fieldOfView, `${field}.fieldOfView`, input.fieldOfView || 'auto'),
        animation: text(step.animation, `${field}.animation`, input.animation || ''),
        time: step.time === undefined ? 0 : step.time
      };
      if (!Number.isFinite(result.time) || result.time < 0) throw new Error(`[model3d] ${field}.time 必须是非负秒数`);
      if (step.time !== undefined && !result.animation) throw new Error(`[model3d] ${field}.time 需要指定 animation 动画名称`);
      if (step.hotspot !== undefined) {
        const hotspot = step.hotspot;
        if (!hotspot || typeof hotspot !== 'object' || Array.isArray(hotspot)) throw new Error(`[model3d] ${field}.hotspot 必须是对象`);
        result.hotspot = {
          position: text(hotspot.position, `${field}.hotspot.position`),
          normal: text(hotspot.normal, `${field}.hotspot.normal`, '0m 1m 0m'),
          label: text(hotspot.label, `${field}.hotspot.label`, result.title)
        };
        if (!result.hotspot.position) throw new Error(`[model3d] ${field}.hotspot.position 不能为空`);
      }
      return result;
    })
  };
  const escape = value => escapeHTML(String(value));
  const steps = config.steps.map((step, index) => `<li${index === 0 ? ' class="is-active"' : ''}><button type="button" data-model3d-step="${index}"${index === 0 ? ' aria-current="step"' : ''} disabled><span>${String(index + 1).padStart(2, '0')}</span>${escape(step.title)}</button><p>${escape(step.description)}</p></li>`).join('');

  // Data stays in an escaped attribute, never in executable inline JavaScript.
  return `<section class="model3d" data-model3d="${escape(JSON.stringify(config))}" aria-label="${escape(title)}"><header class="model3d-heading"><span>互动模型 / 3D</span><strong>${escape(title)}</strong><span data-model3d-count>${config.steps.length ? `01 / ${String(config.steps.length).padStart(2, '0')}` : '自由观察'}</span></header><div class="model3d-body"><div class="model3d-stage"><model-viewer alt="${escape(config.alt)}" camera-controls touch-action="pan-y" interaction-prompt="none" shadow-intensity="1"></model-viewer><div class="model3d-cover">${config.poster ? `<img class="no-lazy" src="${escape(config.poster)}" alt="${escape(config.alt)}" loading="lazy">` : '<span class="model3d-placeholder" aria-hidden="true">◇</span>'}<button type="button" class="button button-ink" data-model3d-load hidden>加载 3D 模型</button><noscript>启用 JavaScript 后可交互查看模型，步骤说明仍可阅读。</noscript></div><button type="button" class="model3d-reset" data-model3d-reset hidden>↺ 重置本步视角</button></div>${steps ? `<div class="model3d-guide"><ol class="model3d-steps">${steps}</ol><nav class="model3d-controls" aria-label="模型演示步骤" hidden><button type="button" data-model3d-prev disabled>← 上一步</button><button type="button" data-model3d-next${config.steps.length === 1 ? ' disabled' : ''}>下一步 →</button></nav></div>` : ''}</div><footer class="model3d-footer"><span role="status" aria-live="polite" data-model3d-status>点击加载后，可旋转和缩放模型。</span><a href="${escape(config.src)}" download>下载模型 ↗</a></footer></section>`;
}, { ends: true });

// The bundled renderer is self-hosted; ordinary pages never request it.
hexo.extend.generator.register('postal-model3d', () => {
  const bundle = require.resolve('@google/model-viewer/dist/model-viewer.min.js');
  return [
    { path: 'post-office/model-viewer.min.js', data: () => createReadStream(bundle) },
    { path: 'post-office/model-viewer.LICENSE.txt', data: () => createReadStream(join(dirname(bundle), '..', 'LICENSE')) }
  ];
});
