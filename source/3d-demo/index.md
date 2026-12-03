---
title: 把操作步骤放进 3D 空间
date: 2026-12-03 16:00:00
layout: page
toc: false
comments: false
description: 旋转观察一个简化装配模型，跟随步骤安装电路板与上盖。
---

有些操作，换一个角度就容易理解了。点击下方「加载 3D 模型」，拖动查看部件，再跟着三个步骤完成装配。你也可以随时回到上一步，观察部件之间的位置关系。

{% model3d %}
{
  "src": "/models/assembly-demo.glb",
  "poster": "/models/assembly-demo-poster.svg",
  "title": "一个桌面模块的装配过程",
  "alt": "由米色底座、绿色电路板和砖红色通风上盖组成的简化装配模型",
  "animation": "Assembly",
  "cameraOrbit": "35deg 65deg 105%",
  "cameraTarget": "0m 1.1m 0m",
  "steps": [
    {
      "title": "辨认三个部件",
      "description": "从下往上依次是底座、电路板和上盖。先旋转模型，观察四个金色支撑柱与电路板的安装位置。",
      "time": 0,
      "hotspot": { "position": "0m 1.4m 0.9m", "label": "电路板" }
    },
    {
      "title": "放下电路板",
      "description": "将电路板沿竖直方向放到底座的支撑柱上。切换到侧面，观察板底与底座之间预留的空间。",
      "time": 1,
      "cameraOrbit": "25deg 65deg 90%",
      "cameraTarget": "0m 0.65m 0m",
      "hotspot": { "position": "-1.1m 0.4m 0.7m", "label": "支撑柱" }
    },
    {
      "title": "合上通风上盖",
      "description": "上盖落下，装配完成。拖动查看顶部通风槽，也可以回到上一步，对比安装前后的结构。此模型只用于说明交互方式，并非真实硬件安装指南。",
      "time": 2,
      "cameraOrbit": "-35deg 55deg 75%",
      "cameraTarget": "0m 0.5m 0m",
      "hotspot": { "position": "0m 1m 0m", "label": "通风上盖" }
    }
  ]
}
{% endmodel3d %}

### 在自己的文章中使用

把模型文件放到 `source/models/`，在文章 Markdown 中插入以下标签。推荐使用把几何、材质和贴图打包在一起的 `.glb` 文件。

{% raw %}
```text
{% model3d %}
{
  "src": "/models/assembly-demo.glb",
  "title": "观察装配结构",
  "steps": [
    {
      "title": "正面观察",
      "description": "拖动模型，观察部件的相对位置。",
      "cameraOrbit": "0deg 70deg 105%"
    },
    {
      "title": "从上方观察",
      "description": "俯视模型，查看顶部的结构。",
      "cameraOrbit": "0deg 15deg 105%"
    }
  ]
}
{% endmodel3d %}
```
{% endraw %}

不需要步骤时，删除 `steps` 即可。要展示拆解、装配等动作，需要先在 Blender 等建模工具中制作动画，再通过 `animation` 指定动画名称、通过每一步的 `time` 指定时间点。切换步骤时，会在同一段动画的两个时间点之间平滑过渡。

模型不会从文章文字中自动生成；你可以自己建模，也可以使用有适当授权的现成模型。视角和标注坐标可以在 [model-viewer 编辑器](https://modelviewer.dev/editor/) 中调整并复制。
