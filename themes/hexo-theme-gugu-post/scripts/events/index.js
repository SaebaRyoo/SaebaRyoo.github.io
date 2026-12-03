'use strict';

hexo.on('ready', () => {
  const { version } = require('../../package.json');
  hexo.log.info(`Gugu Post ${version} · 咕嘎邮便局`);
});
