# 得吃助手 · Gemini 协作交接

公开仓库以 main 分支为协作基线。项目面向成年用户。12 月 5 日更新了朋友圈草稿和逐图排序、真实细节写作、已存话题、逐轮上下文、改期和个人日历导出。可从 README 的直达入口和 tests/browser.mjs 的实际操作查看这些功能。60–70% 表示首期约定的功能范围。

## 新手教练协作入口

新手路线在 `/#/learn`。服务入口为 `server/learning.ts`，五组虚构教材在 `server/practiceContent.ts`。简介检查、草稿反馈和对话状态分别在 `server/profileReview.ts`、`server/draftReview.ts`、`server/pace.ts`。教学脚本的服务端进度只含脚本位置和教学反馈，浏览器续练用例在 `tests/browser.mjs`。

在前一版教学脚本协作中，Gemini 给出三组虚构回归案例，覆盖拒聊私事后转向画展、临时取消一次安排后询问另一次约定、已有待定行程时明确停止联系。针对这些语义差异的接口测试在 `tests/api.test.ts`。复核时可补充其他自然说法，检查同一句换种表达时规则会不会误判。

自由陪练现可从 `/#/learn/free` 进入。服务实现见 `server/freePractice.ts`，复用模型适配器 `server/provider.ts`。主页准备服务在 `server/studioGuide.ts`，预览和路线共用 `shared/studioGuide.ts` 的完成条件，端到端新手流程在 `tests/beginner-flow.mjs`。真实模型验收可运行 `npm run build` 后执行 `npm run test:free-model`，需要本机 Ollama 已提供目标模型和可用 Chrome。模型测试使用独立端口、内存数据库及虚构材料。

## 第一轮协作建议

先看 docs/预览 下的桌面工作台、iPhone工作台、整组朋友圈和资料分析四张截图，再对照源码走一遍普通用户的路径。请先回答三个问题。

1. 新用户第一次打开手机首页，能否马上看懂从哪里选自己的照片，选完怎样看到自己的主页？
2. 用户能否从同一条朋友圈草稿找到配文和配图，保存后重新打开，再把这一条实际拿去发布？
3. 从对方分享的一句原话到建议回复，用户在每一步能否看清信息来自谁、哪些只是猜测、最终由谁发送？

请给出最值得一起改的三项。每项写清涉及的页面、触发步骤、对应文件、建议改法和用户能看到的验收结果。能运行工程时请记录实测结果；仅能阅读附件时，请将待复现的问题标明。后续改动可以用针对这份基线的统一 diff 交回，附改动文件和已运行的检查，方便另一位协作者复核和合并。

## 已确定的产品顺序

- 首屏是个人形象工作室。使用自己的实拍选片、裁切、调亮、排列首图与封面，填写介绍与兴趣，整理实际拥有的衣物和发型。摄影师署名作品用于构图教学。个人主页以用户选入的照片为准。
- 一次完成整组朋友圈。可编辑十二条动态，每条最多九张图，切换访客视角，本机保存或导出含独立照片与逐条配文的素材包。
- 主页就绪后分为「认识新人」和「已有联系人」。前者有微信、探探、Soul、陌陌、积目、小红书和抖音七份指南，后者可直接分析获授权的资料。
- 对话截图在浏览器进行文字识别、脱敏和校对。无字照片由使用者记录看得见的动作或物件。话题应能回到原文，区分事实、可能性和未知。性格或 MBTI 只引用本人明确自述。
- 军师提供情境、三条回复、相应理由及下一步。由使用者改写、审核、复制，在原应用手动发送。双方同意后再安排约会、记录本人复盘。记忆按条同意、按次引用、随时删除。
- 此产品的范围限定为个人辅助。平台抓取、批量私信、自动代发、推断隐私属性和操控对方均在范围之外。

## 源码从哪里读

| 要检查的动作 | 入口与实现 |
| --- | --- |
| 首页、手机导航和两条路径 | src/main.tsx、src/ProfileStudio.tsx、src/Catalog.tsx |
| 修图、访客预览、草稿和素材包 | src/PhotoSlotEditor.tsx、src/MomentsPanel.tsx、src/WritingWorkshop.tsx、src/ProfilePreview.tsx、src/ownProfile.ts、src/profileExport.ts |
| 截图识字、照片记录及资料分析 | src/SafeImport.tsx、src/PhotoObservation.tsx、src/Analyze.tsx、src/SavedTopics.tsx、server/guidance.ts |
| 逐轮聊天、模型和授权 | src/Coach.tsx、shared/domain.ts、server/app.ts、server/provider.ts |
| 记忆、约会、删除与持久化 | src/Records.tsx、server/storage.ts、server/sqlite.ts、drizzle/ |
| 视觉、响应式和 PWA | src/studio.css、src/styles.css、public/manifest.webmanifest、scripts/build.mjs |

当前栈为 React、TypeScript、Vite、Hono 和 SQLite。本机主页草稿使用 IndexedDB。截图和审核中的对话保留在页面内存。经同意保存的记忆和约会手记由后端持久化。

## 从空目录运行

安装 Node.js 24.12 或以上，进入解压后的 dechi 目录，在终端执行以下命令。

~~~sh
npm ci
npm run build
npm test
npm start
~~~

默认访问 http://127.0.0.1:4317/ ，无密钥时界面显示规则演示。地址指向启动进程的机器。更改前端时运行 npm run dev。需要复验用户路径时运行 npm run test:ui，默认使用本机 Chrome。浏览器选择、OCR 资源校验和本机模型的启动条件见 README.md。

## 外部产品和验收依据

- Cropper.js 支持本机修图。Photopea 通过官方 iframe 按张授权，已完成用色卡打开、编辑器回传 JPEG 并回填的测试。Photofeeler、美图秀秀、Whering 提供外部入口。Later 是动态排版的参考。具体代码、权重、摄影作品和服务条款见 docs/集成与许可证.md、docs/OCR授权.md、docs/视觉素材.md。
- 12 月 1 日基线记录了八组后端测试、Chrome 端到端流程、iPhone 16e 模拟器 Safari、Android 尺寸模拟，以及一次本机 Ollama 真实请求。模型权重留在原 Mac，源码包随附的是 OCR 中英文权重。其他机器可从规则版开始。
- 公网部署、商业云模型密钥联调、实体手机安装和商店发行尚待验证。复验细节见 docs/验收记录.md，真实接口与数据结构见 docs/接口与数据.md。

