# Gugu Post · 咕嘎邮便局

`hexo-theme-gugu-post` 是 Ryo 小站的本地 Hexo 主题。咕嘎和 Doro 负责分拣、投递来信，文章以信件、邮票、航空信封和纸张的样式呈现。

## 使用

主题源码随博客仓库维护，站点根目录的 `_config.yml` 使用：

```yaml
theme: hexo-theme-gugu-post
```

主题配置位于本目录的 `_config.yml`。在站点根目录运行 `npm install` 安装依赖，使用 `npm run s` 本地预览，使用 `npm run g` 生成静态站点。

## 当前结构

- `layout/_postal/`：文章、归档列表、分类索引、搜索与邮便局页面组件。
- `source/post-office/`：纸张与油墨配色、明暗主题、响应式布局和浏览器交互。
- `scripts/helpers/post-office.js`：文章封面、摘要、内容处理和 Mermaid 资源生成。
- `scripts/tag/model3d.js`、`source/post-office/model3d.js`、`source/post-office/model3d.css`：文章中的 3D 模型与分步演示。

3D 组件通过 `model3d` 标签使用，模型放在站点的 `source/models/`。示例页面为 `/3d-demo/`，详细配置见站点根目录的 [README](../../README.md)。

## 来源

本主题由 [yuang01 / hexo-theme-bamboo](https://github.com/yuang01/hexo-theme-bamboo) 定制而来，当前的邮便局布局、样式和交互在此基础上维护。原始说明保存在 [README.bamboo.md](README.bamboo.md)，用于记录来源；当前主题的配置和使用方法以本文件为准。

部分旧标签与 CSS 类名保留 `bamboo` 前缀，以继续兼容已有文章。
