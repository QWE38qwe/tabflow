# TabFlow

Chrome Manifest V3 标签页管理插件，支持：

- 管理页置顶与持久化
- 完整 URL 严格去重，保留最近访问页面
- 自定义网址匹配规则与 DeepSeek 自动分类
- 本地模糊搜索及 DeepSeek 语义搜索
- 单页/批量保存 Chrome 收藏夹
- 类目批量关闭与置顶页保护

## 功能演示

### 标签页工作台

集中查看所有窗口中的标签页，支持自动分类、置顶、重复检测、模糊搜索和批量操作。

![TabFlow 标签页工作台](docs/screenshots/tabflow-overview.png)

### 自定义分类规则

支持按网址开头、域名和网址包含内容匹配，可调整优先级、启停、编辑和删除规则。

![TabFlow 自定义分类规则](docs/screenshots/tabflow-custom-rules.png)

## 本地安装

1. 打开 `chrome://extensions/`。
2. 开启右上角“开发者模式”。
3. 点击“加载已解压的扩展程序”。
4. 选择本目录 `tabflow/`。
5. 点击工具栏中的 TabFlow 图标打开管理页。

## AI 设置

进入设置页填写 DeepSeek API Key。Key 仅保存在 `chrome.storage.local`。启用 AI 功能后，插件会根据设置向 DeepSeek 发送页面标题以及 URL 的有限信息；不会读取页面正文、Cookie 或浏览历史。

模糊搜索会在本地即时运行；输入自然语言后按 Enter 可触发 AI 语义搜索。

## 自定义分类规则

设置页的“自动分类”支持按网址开头、域名或网址包含内容创建规则。规则从上到下匹配，首条命中的规则优先；未命中的页面再交给 DeepSeek 分类。自定义规则完全在本地运行，不需要 API Key。

## License

[MIT](LICENSE)

## 隐私

[TabFlow 隐私政策](https://qwe38qwe.github.io/tabflow/privacy.html)
