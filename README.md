# SaebaRyoo's Blog
> ES6、React、Redux、Webpack、性能优化、HTTP/HTTP2/HTTPS等使用和学习总结

## 主题

本站使用 **Gugu Post（咕嘎邮便局）**，主题目录为 `themes/hexo-theme-gugu-post/`，站点配置为 `theme: hexo-theme-gugu-post`。主题结构与来源见 [主题说明](themes/hexo-theme-gugu-post/README.md)。

## RSS 订阅

运行 `npm run g` 时，[hexo-generator-feed](https://github.com/hexojs/hexo-generator-feed) 会生成两种订阅文件，随站点一起发布：

- RSS 2.0：<https://saebaryoo.github.io/rss.xml>
- Atom 1.0：<https://saebaryoo.github.io/atom.xml>

页脚的「RSS 订阅」链接指向 RSS 地址；页面也会声明两种格式的订阅地址，供阅读器自动发现。将任一地址添加到 RSS 阅读器即可订阅。

订阅默认包含按发布时间倒序排列的最新 20 篇文章全文，可在 `_config.yml` 的 `feed` 配置中修改数量、内容和路径。互动模型等需要 JavaScript 的内容仍需打开原文查看。

## 邮箱订阅

邮箱订阅页面为 <https://www.dev.ryozhu.top/subscribe/>，首页侧栏、文章末尾和页脚均有入口。表单使用 HTTPS POST 将读者的邮箱直接提交给 [follow.it](https://follow.it/ryo?leanpub)，由服务商处理邮箱确认、RSS 更新检查、邮件投递和退订。表单不依赖 JavaScript，邮箱不会保存到博客仓库。

当前订阅源使用 <https://www.dev.ryozhu.top/rss.xml>，已生成对应的公开表单地址。读者提交后会前往 follow.it 查看结果，再通过确认邮件启用订阅。默认按天汇总，有新内容才发送；免费 Basic 方案的 RSS 检查间隔及品牌、推荐内容等限制以 [服务商的方案说明](https://follow.it/publishers/features-and-pricing) 为准。

配置在 `_config.yml` 的 `email_subscription` 下：`enable` 控制表单和入口是否显示，`form_action` 为服务商生成的公开提交地址，`follow_url` 为读者订阅页面。更换订阅源时，需在 follow.it 重新生成这两个地址。若要管理订阅源，可在 [订阅页面](https://follow.it/ryo?leanpub) 点击「Claim it」认领，并完成账号登录和网站所有权验证。

## 文章写作与润色

项目已集成两个写作技能，文件随仓库维护：[AGENTS.md](AGENTS.md) 负责引导助手在文章任务中使用它们。

- [`blog-writing`](.agents/skills/blog-writing/SKILL.md)：从实际材料起草技术文章、实践记录和一般文章，成稿后检查自然表达，遵守本博客的 Hexo 文件约定。
- [`humanizer-zh`](.agents/skills/humanizer-zh/SKILL.md)：润色已有中文，减少空话、重复和模板化表达，同时保留事实、限定条件和作者声音。上游为 [op7418/Humanizer-zh](https://github.com/op7418/Humanizer-zh)，固定版本与许可证见 [来源记录](.agents/skills/humanizer-zh/UPSTREAM.md)。

后续可以直接这样说：

```text
$blog-writing 把这次实现整理成一篇技术文章，依据项目代码写作并保存到博客。

$blog-writing 给 source/_posts/前端/在Hexo博客中渲染3D模型.md 去 AI 味，保留代码和技术结论。

$humanizer-zh 只审阅下面这段文字，指出空话与重复，暂不修改文件。
```

写作入口会先整理事实，再润色表达；既有文章的 front matter、标题锚点、代码、链接和模型配置默认保留。没有依据的经历、数据和测试结果不会为了丰富文章而补写。技能放在站点 `source/` 目录之外，不参与 Hexo 页面生成，也没有增加博客运行依赖。

## 文章中的 3D 模型

本地运行 `npm run s`，打开 `http://localhost:4000/3d-demo/` 查看分步装配演示，页脚的「3D 实验」也可以进入。

在文章中使用 `{% model3d %}` / `{% endmodel3d %}` 包裹 JSON：

```text
{% model3d %}
{
  "src": "/models/assembly-demo.glb",
  "title": "观察装配结构",
  "steps": [
    {
      "title": "正面观察",
      "description": "拖动模型，观察部件之间的位置。",
      "cameraOrbit": "0deg 70deg 105%"
    },
    {
      "title": "顶部观察",
      "description": "俯视模型，查看顶部结构。",
      "cameraOrbit": "0deg 15deg 105%"
    }
  ]
}
{% endmodel3d %}
```

- `src`：必填，支持站内路径或 HTTP(S) URL，格式为 `.glb` / `.gltf`。文件放在 `source/models/`，推荐单文件 GLB。外部模型服务需允许 CORS；glTF 引用的贴图和 `.bin` 文件也要一并托管。
- `title`、`alt`：模型标题与无障碍描述；`poster`：可选封面图片；`caption`：加载后的操作提示。
- `steps`：可选步骤列表。每步支持 `title`、`description`、`cameraOrbit`（水平角、俯仰角、距离）、`cameraTarget`（目标点）、`fieldOfView`。说明为纯文本，不执行 HTML。
- `animation`：模型自带的动画名称，可设在顶层或单独步骤上。`time` 是每步对应的非负秒数，需要同时指定动画名称。组件会暂停在这个时间点，同一动画的步骤之间会平滑过渡；超出动画长度的时间会截到末尾。减少动态效果的系统设置会关闭过渡。
- `hotspot`：可选步骤标注，例如 `{ "position": "0m 1m 0m", "normal": "0m 1m 0m", "label": "安装位置" }`。坐标相对于模型，动画步骤需填写该时间点的位置。

模型与渲染库在读者点击「加载 3D 模型」后才请求。渲染库随博客构建并托管，不依赖公共 CDN；普通文章不会加载 3D 脚本。关闭 JavaScript 时仍可阅读全部步骤说明并下载模型。模型较大时建议先压缩贴图；Draco / KTX2 等压缩模型可能额外请求解码器，需按 [model-viewer 文档](https://modelviewer.dev/docs/) 配置可访问的解码器资源。

演示模型是本站原创、无外部贴图的简化几何模型，可用 `node tools/create-model3d-demo.cjs` 重新生成。实际模型需要自行制作或获取适当授权；相机与标注坐标可使用 [官方编辑器](https://modelviewer.dev/editor/) 调整。
