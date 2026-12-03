---
title: 让 Hexo 博客支持 3D 模型：交互预览与分步演示
date: 2026-12-03
categories:
  - 前端
tags:
  - Hexo
  - 3D
  - model-viewer
description: 使用 model-viewer 为 Hexo 文章增加可旋转、缩放的 3D 模型，再用步骤、视角和动画时间点组织交互式实践教程。
---

写实践教程时，有些信息很难只靠一张截图交代清楚：部件藏在哪一侧、安装前后的相对位置、某一步到底移动了什么。读者能自己转一下模型，再按步骤观察变化，往往更容易理解。

这次给博客增加了一个 3D 文章组件。模型和渲染库跟着 Hexo 一起生成静态文件，GitHub Pages 就能托管；读者点击后再加载，可以在步骤之间切换视角、查看标注和装配过程。下面记录从基础渲染到分步演示的接入方法。

<!-- more -->

## 先看一个可以操作的例子

点击「加载 3D 模型」，然后依次查看三个步骤。拖动模型可以旋转，滚轮或双指手势可以缩放；点击「重置本步视角」可以回到当前步骤预设的观察位置。

{% model3d %}
{
  "src": "/models/assembly-demo.glb",
  "poster": "/models/assembly-demo-poster.svg",
  "title": "从分解状态到完成装配",
  "alt": "一个由米色底座、绿色电路板与砖红色上盖组成的简化装配模型",
  "animation": "Assembly",
  "cameraOrbit": "35deg 65deg 105%",
  "cameraTarget": "0m 1.1m 0m",
  "steps": [
    {
      "title": "辨认部件",
      "description": "先观察底座、电路板和上盖的位置。旋转模型，可以看到电路板下方的金色支撑柱。",
      "time": 0,
      "hotspot": { "position": "0m 1.4m 0.9m", "label": "电路板" }
    },
    {
      "title": "安装电路板",
      "description": "电路板沿竖直方向落到支撑柱上。切到侧面，观察底座和板底之间预留的空间。",
      "time": 1,
      "cameraOrbit": "25deg 65deg 90%",
      "cameraTarget": "0m 0.65m 0m",
      "hotspot": { "position": "-1.1m 0.4m 0.7m", "label": "支撑柱" }
    },
    {
      "title": "合上上盖",
      "description": "上盖落下，装配完成。可以回到任意一步，对比结构变化。这个模型只用于演示交互，并非真实硬件的安装指南。",
      "time": 2,
      "cameraOrbit": "-35deg 55deg 75%",
      "cameraTarget": "0m 0.5m 0m",
      "hotspot": { "position": "0m 1m 0m", "label": "通风上盖" }
    }
  ]
}
{% endmodel3d %}

这个例子里有两个不同的变化：相机在换观察角度，模型本身也在执行装配动作。前者靠相机参数，后者靠模型文件里事先制作好的动画。

## 选择工具和模型格式

这里采用 [model-viewer](https://modelviewer.dev/)，它以 Web Component 的方式提供模型展示能力，页面里可以直接使用 `<model-viewer>` 元素。对于展示已有模型、切换视角和控制已有动画的文章，这样接入比较直接。

如果文章需要在运行时创建大量物体、模拟物理碰撞，或者让代码算法持续改变三维场景，就需要评估 Three.js 等更底层的方案。本文先解决「把已有的模型放进文章，并组织成可交互的步骤」。

准备模型时，优先使用 `.glb`。它是 glTF 的二进制容器，可以把几何、材质、动画和贴图打包到一个文件中，适合随文章托管；`.gltf` 也能使用，但要检查它引用的 `.bin` 和贴图是否一起上传。model-viewer 的[格式与加载示例](https://modelviewer.dev/examples/loading/)包含了这两种格式的用法。

本站把资源放在站点的 `source/` 下：

```text
source/
├── models/
│   ├── assembly-demo.glb
│   └── assembly-demo-poster.svg
├── 3d-demo/
│   └── index.md
└── _posts/
    └── 前端/
        └── 在Hexo博客中渲染3D模型.md
```

构建后，模型对应的访问路径就是 `/models/assembly-demo.glb`。本例的模型是原创简化几何，没有外部贴图，大小约 6 KB。模型和动作需要自行制作或使用有适当授权的素材，组件负责把它们展示出来。

## 从最小的渲染接入开始

先安装渲染库。本文固定使用与本站实现一致的 `4.4.0`：

```bash
npm install --save-exact @google/model-viewer@4.4.0
```

接着，让 Hexo 把 npm 包中的浏览器构建产物复制到生成目录。这样部署时不必上传整个 `node_modules`，读者访问文章时也不用连接公共 CDN 下载渲染库。

可以在主题的 `scripts/` 目录中注册下面的生成器。本站已经把它放进 `themes/hexo-theme-gugu-post/scripts/tag/model3d.js`，与文章标签一起维护：

```js
const { createReadStream } = require('fs');
const { dirname, join } = require('path');

hexo.extend.generator.register('postal-model3d', () => {
  const bundle = require.resolve('@google/model-viewer/dist/model-viewer.min.js');
  return [
    {
      path: 'post-office/model-viewer.min.js',
      data: () => createReadStream(bundle)
    },
    {
      path: 'post-office/model-viewer.LICENSE.txt',
      data: () => createReadStream(join(dirname(bundle), '..', 'LICENSE'))
    }
  ];
});
```

生成器返回的 `path` 是输出路径，`data` 提供文件内容。这里用函数创建读取流，属于 Hexo 官方[生成器 API](https://hexo.io/api/generator)支持的资源复制方式，也把渲染库的许可证一并保留。

仅验证基础渲染时，可以在开启原生 HTML 渲染的 Markdown 文章中插入下面的内容：

```html
<script type="module" src="/post-office/model-viewer.min.js"></script>

<model-viewer
  src="/models/assembly-demo.glb"
  alt="底座、电路板和上盖的分解结构"
  camera-controls
  touch-action="pan-y"
  shadow-intensity="1"
  style="display: block; width: 100%; height: 400px;"
></model-viewer>
```

`camera-controls` 开启交互，显式的高度给渲染区域留出空间。`touch-action="pan-y"` 允许手机用户从模型区域继续上下滚动文章，横向开始的拖动可以操作模型，具体交互规则见官方[相机控制说明](https://modelviewer.dev/examples/stagingandcameras/)。

这里的根路径适用于本站这样的域名根目录部署。如果博客部署在 `/blog/` 等子目录，需要同时处理脚本和模型的路径；在 EJS 模板里可以用 `url_for` 生成带站点前缀的地址。后面的本站标签组件会对模型地址执行这一步。

## 封装成可在文章中复用的标签

基础渲染能工作后，下一步是让写文章更方便。我把参数集中到一个 JSON 对象中，用 Hexo 的块标签承载，避免每篇文章重复编写按钮、状态提示和事件监听。

在已经接入该组件的 Gugu Post 主题中，最简单的写法是：

{% raw %}
```text
{% model3d %}
{
  "src": "/models/assembly-demo.glb",
  "title": "观察装配结构",
  "alt": "底座、电路板和上盖的分解模型",
  "poster": "/models/assembly-demo-poster.svg"
}
{% endmodel3d %}
```
{% endraw %}

没有 `steps` 时，它就是一个可自由观察的模型。Hexo 标签插件通过 `hexo.extend.tag.register` 注册，带结束标签的形式需要设置 `ends: true`，这是[标签 API](https://hexo.io/api/tag)提供的能力。

构建期间，标签插件解析 JSON、校验字段，再生成模型容器和按钮。浏览器脚本从容器的 `data-model3d` 属性读取配置，接管加载、步骤切换和模型控制。序列化进 HTML 属性的内容需要转义，步骤说明则作为纯文本处理。

完整实现分布在以下文件中：

| 文件 | 职责 |
| --- | --- |
| `themes/hexo-theme-gugu-post/scripts/tag/model3d.js` | 标签注册、参数校验、HTML 输出、渲染库资源生成 |
| `themes/hexo-theme-gugu-post/source/post-office/model3d.js` | 点击加载、相机与动画控制、标注、加载失败重试 |
| `themes/hexo-theme-gugu-post/source/post-office/model3d.css` | 模型区域、步骤列表、手机布局、主题配色 |
| `themes/hexo-theme-gugu-post/layout/_postal/article.ejs` | 检查文章是否含有模型组件，并引入对应 CSS 和脚本 |

如果迁移到其他主题，可以先完成上一节的基础渲染，再移植这些文件中的标签和交互。组件生成的 HTML 结构需要与浏览器脚本的选择器一致，CSS 中的颜色变量也要映射到目标主题；只复制标签名称并不会自动获得完整组件。

写介绍 Hexo 标签的文章时，还要区分「运行示例」和「显示源码」：真正的演示直接使用标签；展示标签写法的代码块用 Hexo 的 `raw` / `endraw` 标签包起来，让示例以文本保留。

## 用视角、动画和标注组织步骤

### 只切换观察角度

一个静态模型也能配步骤。例如，第一步看正面，第二步看顶部，每一步附上对应的观察说明：

{% raw %}
```text
{% model3d %}
{
  "src": "/models/assembly-demo.glb",
  "title": "从两个角度观察结构",
  "steps": [
    {
      "title": "正面观察",
      "description": "查看三个部件的上下关系。",
      "cameraOrbit": "0deg 70deg 105%"
    },
    {
      "title": "顶部观察",
      "description": "查看上盖的通风槽。",
      "cameraOrbit": "0deg 15deg 105%"
    }
  ]
}
{% endmodel3d %}
```
{% endraw %}

`cameraOrbit` 对应原生的 `camera-orbit`，三个值依次是水平角、从竖直向下方向量起的极角、观察距离。因此第二个角接近 `0deg` 时更接近俯视，接近 `90deg` 时更接近水平观察。`cameraTarget` 用于指定相机围绕哪个位置观察，适合把注意力移到局部；参数定义见 [model-viewer API](https://modelviewer.dev/docs/)。

### 让模型跟着步骤移动

展示拆装动作，需要在 Blender 等工具中提前制作并导出动画。开头的演示使用一段名为 `Assembly` 的动画：

| 动画时间 | 模型状态 |
| --- | --- |
| `0` 秒 | 三个部件分开 |
| `1` 秒 | 电路板落到支撑柱上 |
| `2` 秒 | 上盖落下，装配完成 |

在组件配置中给出动画名称，再为每步指定 `time`，就能把文章步骤映射到动画中的状态：

```json
{
  "src": "/models/assembly-demo.glb",
  "title": "分步装配",
  "animation": "Assembly",
  "steps": [
    { "title": "观察部件", "description": "确认部件位置。", "time": 0 },
    { "title": "安装电路板", "description": "将电路板放到支撑柱上。", "time": 1 },
    { "title": "合上上盖", "description": "检查装配后的结构。", "time": 2 }
  ]
}
```

把这个 JSON 放进同样的 `model3d` 块标签中即可。`animation` 的名称要和文件里的动画片段一致，可以通过 model-viewer 的 `availableAnimations` 查看；`currentTime` 用秒表示当前时间点。这些控制方式见官方[动画示例](https://modelviewer.dev/examples/animation/)。

本站组件会暂停模型，再把 `currentTime` 设到步骤对应的位置；同一动画的不同步骤之间，用 `requestAnimationFrame` 在两个时间点间过渡。切换得很快时，用递增的版本号取消旧过渡，避免上一步的动画继续覆盖当前状态。启用系统「减少动态效果」时，直接切到目标状态。

还有一个边界细节：循环动画在恰好等于总时长的位置采样，可能回到第一帧。组件把超出范围的时间限制在末尾之前一个很小的量，保留完成状态：

```js
const endTime = Math.min(
  step.time || 0,
  Math.max(0, (viewer.duration || 0) - 1e-6)
);
```

### 标记当前步骤关注的部位

在某一步中加入 `hotspot`，可以给相应位置加一个文字标注：

```json
{
  "title": "安装电路板",
  "description": "对齐底座上的支撑柱。",
  "cameraTarget": "0m 0.65m 0m",
  "hotspot": {
    "position": "-1.1m 0.4m 0.7m",
    "normal": "0m 1m 0m",
    "label": "支撑柱"
  }
}
```

这是 `steps` 数组中一个步骤对象的内容。`position` 是模型坐标系中的位置，`normal` 表示标注的朝向，`label` 是文字。坐标可以在[官方编辑器](https://modelviewer.dev/editor/)中调整后复制。

本站组件在动画过渡结束后显示该步骤的固定位置标注，因此要填对应状态下的坐标。如果要让标注在动作过程中始终贴着部件移动，还需要扩展为基于表面的动态标注；官方[标注示例](https://modelviewer.dev/examples/annotations/)介绍了 `data-surface` 的用法。

## 加载策略与阅读体验

模型只应该在读者需要时占用资源。本站的做法分成两层：文章模板只有发现模型组件时，才引入 `model3d.css` 和负责交互的小脚本；大型渲染库和模型文件则在读者点击「加载 3D 模型」后再请求。

浏览器端的核心顺序是：

```js
await import(runtimeURL);
await customElements.whenDefined('model-viewer');
viewer.src = modelURL;
```

这里的 `runtimeURL` 来自当前脚本地址，`modelURL` 来自文章配置。为模型元素设置 `src` 之前，先给读者展示封面与文字说明；多个模型共用一次渲染库加载，各自保存当前步骤。

手机布局把步骤放到模型下方，避免左右两栏挤占观察空间。步骤说明先由 Hexo 输出，关闭 JavaScript 时仍能阅读全部步骤，也能通过下载链接获取模型。模型较大时，可以先减小贴图尺寸、删掉不需要的几何和动画，再评估进一步压缩。

自托管渲染库后，还要留意压缩资源的依赖。Draco 和 KTX2 模型可能额外请求解码器；如果需要避免访问默认外部解码服务，还要托管解码器并在加载模型前配置 `dracoDecoderLocation` 或 `ktx2TranscoderLocation`。具体配置见官方[加载说明](https://modelviewer.dev/examples/loading/)。本站这个演示没有使用这些压缩扩展。

## 调试时容易遇到的问题

| 现象 | 优先检查 |
| --- | --- |
| 模型地址返回 404 | 文件是否放进 `source/models/`，大小写是否一致，子目录部署是否带上路径前缀 |
| 显示空白或尺寸异常 | 先给模型元素明确高度，再用官方编辑器确认模型能否打开、相机位置是否合适 |
| 外部模型加载被浏览器拦截 | HTTPS 页面是否引用了 HTTP 资源，远程服务是否允许 CORS |
| glTF 有结构却缺贴图 | `.gltf` 引用的图片和 `.bin` 是否都部署，引用路径是否保持正确 |
| 步骤改变了视角，部件却没有移动 | 模型是否真的包含动画，`animation` 名称是否正确，`time` 是否落在动作发生的区间 |
| 只有压缩模型打不开 | 查看网络面板里的 Draco / KTX2 解码器请求是否失败 |
| JSON 导致 Hexo 构建失败 | 使用双引号，移除注释与末尾逗号，检查 `steps` 是否为数组 |

这次接入还遇到一个实际问题：模型第一次请求失败后，渲染器会记住已经尝试过的 URL，直接重复赋相同的地址可能无法重新加载。本站在重试时改变 URL 的片段标识，让渲染器使用新的缓存键；片段不会发送给 HTTP 服务，因此保留了原来的资源地址和查询参数。验证时除了测试 404 提示，也测试了资源恢复后重新加载成功。

## 在本地预览与发布

完成接入后，在博客根目录运行：

```bash
npm run c
npm run g
npm run s
```

前两步清理缓存并生成 `public/`，第三步启动本地预览。可以打开本文，或者访问单独的 [3D 实验页](/3d-demo/) 检查交互。源码展示应当保持为代码，真正的示例才会出现模型区域。

发布时继续走博客原有的静态站点流程，把构建产物连同模型文件一起部署即可。本站已核对桌面与手机布局、前后步骤切换、自由观察模式、同页多个模型、加载失败与恢复，并确认普通文章不会引入 3D 组件脚本。
