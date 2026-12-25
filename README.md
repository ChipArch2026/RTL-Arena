# RTL Arena

芯构第八款工具。在 VS Code 分栏或离线网页中比较两版 Verilog / SystemVerilog，查看组合逻辑二态等价结果、映射面积、单元数量和组合路径延迟估计。

[官网与演示](https://chiparch.com.cn/rtl-arena.html) · [完整体验包](https://github.com/ChipArch2026/RTL-Arena/releases/download/v1.1.0/RTL-Arena-1.1.0.zip) · [免安装网页版](https://github.com/ChipArch2026/RTL-Arena/releases/download/v1.1.0/RTL-Arena-1.1.0-Web.zip) · [VS Code 插件](https://github.com/ChipArch2026/RTL-Arena/releases/download/v1.1.0/rtl-arena-compare-1.1.0.vsix) · [校验值](https://github.com/ChipArch2026/RTL-Arena/releases/download/v1.1.0/SHA256SUMS.txt)

## [一行 RTL 和八个 case 分支，谁更省面积？](docs/rtl-arena-article.md)

同一个 8 选 1 选择器，在 5 fF 负载下，case 版映射面积小了 43.6%，组合延迟估计只差 5 ps。把负载调到 20 fF，面积优势还剩多少？

[![播放 RTL Arena 一分钟演示](docs/rtl-arena.webp)](https://chiparch.com.cn/rtl-arena-article.html#video)

[观看演示](https://chiparch.com.cn/rtl-arena-article.html#video) · [阅读完整图文](docs/rtl-arena-article.md) · [微信原文](https://mp.weixin.qq.com/s/S_Go2JZe3Taax6i8gNCMLQ) · [下载视频](https://github.com/ChipArch2026/RTL-Arena/releases/download/v1.1.0/RTL-Arena-1.1.0-demo.mp4)

## 先跑一遍示例

- **离线网页**　完整解压网页版 ZIP，用桌面版 Edge 或 Chrome 打开 `RTL-Arena.html`，点「开始对比」。默认示例已填好。刷新前请自行保存修改。
- **VS Code**　在桌面版 1.96 及以上的扩展面板中选择「… → 从 VSIX 安装」。打开受信任的本地工作区，按 F1 搜索 RTL Arena，选择「分栏打开示例代码」。点击左侧编辑器右上角的对比图标，以左侧为基准 A。详见[插件说明](extension/readme.md)。

## 同一个选择器，换个负载再比一次

[A 用动态切片](extension/samples/01-slice.sv)，[B 用 case 枚举](extension/samples/02-case.sv)。Yosys 0.58 和 ABC 使用 Nangate45 TT 参考库，1.10 V、25 °C，输入驱动 INV_X1，面积以库单位计。

| 每个输出的负载 | 二态等价 | A / B 映射面积 | B 面积减少 | A / B 延迟估计 | A / B 单元数 |
|---|---|---|---|---|---|
| 5 fF | 通过 | 474.810 / 267.596 | 43.6% | 241.27 / 236.27 ps | 248 / 195 |
| 20 fF | 通过 | 527.744 / 414.428 | 21.5% | 270.03 / 255.22 ps | 280 / 195 |

B 的单元总数没变，但 32 个输出门从 NAND4_X1 换成了 NAND4_X4。改变驱动能力也会改变映射面积。把 B 第 7 路的 `din[255:224]` 改成 `din[31:0]`，可以看到功能不等价的输入反例。三份[示例报告](reports/)可下载到本地打开。

## 使用范围

每份输入限一个自包含模块，单个文件最大 1 MiB。组合逻辑需要匹配端口，不覆盖 X/Z 传播。含寄存器的设计不做时序等价。延迟估计不含布线寄生和项目时钟约束，不能据此推算芯片最高频率。报告含网表和日志，反馈问题时请用可公开的最小示例。

## 仓库与许可

[extension](extension/) 对应 1.1.0 VSIX 内的扩展文件，含打包的引擎和参考库。[offline](offline/) 提供独立网页。要安装插件，请下载正式发布的 VSIX。可在仓库根目录使用 Node.js 24 执行 `node extension/test/engine.cjs` 和 `node extension/test/command.cjs`。后者用模拟的编辑器接口测试命令。

查看[第三方组件声明](extension/THIRD-PARTY-NOTICES.txt)和[参考库许可](extension/library/LICENSE)。Nangate45 用于研究和测试。本版本未附加项目级开源许可。
