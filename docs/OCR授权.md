# 截图识别与素材授权

截图导入由浏览器完成。用户先确认拥有素材使用权，并已取得涉及者的同意，然后选择 PNG 或 JPEG，也可手工输入。组件读取文件签名和像素尺寸，允许单张 8 MiB 以内、长边 8192 像素以内、总计 1200 万像素以内的截图。应先在相册中裁掉头像、昵称和定位。

截图通过内存传递给本机识别进程。网页按所选语言向本站获取引擎和模型，首次中文使用涉及约 4.9 MB 的静态文件，英文约 5.1 MB，以 SIMD 分支的磁盘字节计算，实际网络传输取决于压缩与缓存。模型首次使用需要访问可提供这些文件的本站服务。本机识别环节没有图片上传接口，不建立用户及截图的本地数据库。取消、撤销许可、完成识别或离开组件都会释放识别进程。刷新即清除当前草稿。

预览会遮盖常见电话、邮箱、带标签的帐号、用户提及、证件号和链接。用户可更正错字，删除漏识的姓名、单位和精确地址。审核后的文字最多 1600 字，点击使用后才填入父页面。随后是否提交给分析/生成服务，由父页面的确认和提交操作决定。规则匹配和 OCR 都可能遗漏，首期也没有图像级马赛克导出功能。

## 引擎和模型来源

| 随附内容 | 固定版本与授权 | 出处 |
| --- | --- | --- |
| Tesseract.js 浏览器入口和 Worker | npm `6.0.1`，Apache-2.0。保留原始构建文件与提取的许可证标记。 | [固定源码与许可证](https://github.com/naptha/tesseract.js/blob/9d9b666ad5d253451857f4085763e2a9586e984f/LICENSE.md) · [同源加载说明](https://github.com/naptha/tesseract.js/blob/9d9b666ad5d253451857f4085763e2a9586e984f/docs/local-installation.md) |
| Tesseract.js-core | npm `6.1.2`，Apache-2.0。采用 LSTM 的普通版及 SIMD 版，设备自动选择。包中分离 WASM 的两个加载器按 Worker 查找规则重命名为 `*.wasm.js`，内容及对应 `*.wasm` 字节均保持原样。 | [Core 许可证](https://github.com/naptha/tesseract.js-core/blob/3d12e9b2d4e0e9e64bd0793e2c55b2d8f6404884/LICENSE) · [对应编译依赖](https://github.com/naptha/tesseract.js-core/tree/3d12e9b2d4e0e9e64bd0793e2c55b2d8f6404884/third_party) |
| 简体中文模型 `chi_sim` | 取自 Tesseract OCR 维护的 `tessdata_fast`，仓库修订 `87416418657359cb625c412a48b6e1d6d41c29bd`。Apache-2.0。站内仅作可逆 gzip 压缩。 | [中文权重文件](https://github.com/tesseract-ocr/tessdata_fast/blob/87416418657359cb625c412a48b6e1d6d41c29bd/chi_sim.traineddata) · [模型仓库许可证](https://github.com/tesseract-ocr/tessdata_fast/blob/87416418657359cb625c412a48b6e1d6d41c29bd/LICENSE) |
| 英文模型 `eng` | 同一 `tessdata_fast` 修订及 Apache-2.0 授权。在截图语言选为 English 时加载。 | [英文权重文件](https://github.com/tesseract-ocr/tessdata_fast/blob/87416418657359cb625c412a48b6e1d6d41c29bd/eng.traineddata) · [模型说明](https://github.com/tesseract-ocr/tessdata_fast/blob/87416418657359cb625c412a48b6e1d6d41c29bd/README.md) |

以上 Apache-2.0 引擎与权重可用于商业分发，须遵守许可证中的署名、许可证与声明保留等条件。公开发行物应包含 `public/ocr/license/`、浏览器包原附的 `*.LICENSE.txt` 以及本说明。JavaScript 包所含的 MIT、BSD、Apache 等依赖及原生图像解码、数学库各自的声明都随应用交付。JPEG 解码部分基于 Independent JPEG Group 的工作。上游随附的商标与具体用户素材权利另行适用。[Apache License 2.0](https://www.apache.org/licenses/LICENSE-2.0) · [浏览器依赖原始锁定清单](https://github.com/naptha/tesseract.js/blob/9d9b666ad5d253451857f4085763e2a9586e984f/package-lock.json)

## 校验与复现

在项目根目录运行以下命令。正常启动直接使用随仓库交付的静态资源。Python 脚本使用标准库，在校验模式下可断网执行。

```sh
python3 scripts/prepare-ocr.py
```

要从上游重新生成资源，可运行 `python3 scripts/prepare-ocr.py --restore`。脚本比对两个 npm 包的 SHA-256、浏览器依赖的 SHA-512，以及每个交付文件的 SHA-256，再逐个原子替换。`public/ocr/checksums.json` 中两个 `.gz` 条目记录的是解压后的权重摘要，避免因 gzip 实现差异产生误判。

| 原始权重 | SHA-256 |
| --- | --- |
| `chi_sim.traineddata` | `a5fcb6f0db1e1d6d8522f39db4e848f05984669172e584e8d76b6b3141e1f730` |
| `eng.traineddata` | `7d4322bd2a7749724879683fc3912cb542f19906c83bcc1a52132556427170b2` |

截图模块通过 `SafeImport({ onUse })` 输出已审核的纯文本。不需要额外 npm 运行依赖或 API 密钥。静态服务应提供 `/ocr/` 下的资源，正确响应 JavaScript 和 `application/wasm`，允许同源 Worker 和 WebAssembly 编译。简体中文与英文是此次随附的两个可选模型。

## 已做验证

桌面 Chromium 使用 393 × 852 触屏视口运行了真实识别与审核。合成中文截图中的“我最近在学手冲咖啡。”被正确识别，邮箱被遮盖。另一行的“展览”被识别为“展贞”。测试覆盖未授权时无 OCR 请求、格式伪装、像素过大、1600 字上限、编辑、取消、撤销许可与审核确认。英文模型从合成 JPEG 中提取了“Coffee and film on Sunday.”并遮盖邮箱。模拟识别资源加载失败后，手工录入、预览、审核与回填成功。识别过程中观察到的请求均为同源静态资源 GET。另在 macOS 的独立 WKWebView 中验证了相同引擎可以提取合成中文及遮盖邮箱。以上样例不代表整体文字识别准确率。
