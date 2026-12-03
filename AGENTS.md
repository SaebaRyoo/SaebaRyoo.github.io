# 项目说明

这是一个 Hexo 博客。文章在 `source/_posts/`，独立内容页在 `source/<页面>/index.md`，当前主题为 `themes/hexo-theme-gugu-post/`。

## 文章写作

在本项目中起草、整理、润色或审阅技术文章、实践记录和一般文章时，先阅读 [.agents/skills/blog-writing/SKILL.md](.agents/skills/blog-writing/SKILL.md)，按其中的流程完成写作和中文自然表达检查。用户也可以显式调用 `$blog-writing`。

仅做中文文本润色时，可直接使用 [.agents/skills/humanizer-zh/SKILL.md](.agents/skills/humanizer-zh/SKILL.md)，即 `$humanizer-zh`。用户指定的材料、文风和改动范围优先。

这些写作规则用于文章任务。只修改主题代码、配置或排查构建问题时，不需要加载写作技能。

## Obsidian 同步

`source/.obsidian/` 用于跨桌面和移动端同步配置与工作区状态。用户要求提交改动时，一并纳入其中的相关变更，不默认作为仅本机使用的状态文件排除。
