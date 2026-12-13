# ZCode 通宵审查与改进报告（2026-12-13）

> 状态：**第一轮收尾完成**（ZCode 完成 P1 + 视觉/动画 + 首页示例，Antigravity 接手完成 P2 三项 + 最终验证与报告更新）。未 push、未合并、未部署。
>
> 范围以 Derek 的最终定稿为准：P1 PDF 导入 + OCR 链路健壮性；P2 示例简历一键体验 → 导出/分享 → 历史记录 + 改前改后对比；P3 审查修复、测试、lint、build；视觉为 MindCloud 渐变（夜间为主 + 浅色适配），演示动画 68→85 约 12 秒循环。硬边界不变：不碰 `src/shared/services/resume/`（唯一例外：`homepage-example.json` 的示例数据）、不部署、不 push、不调用付费 API、示例标注与隐私文案如实。

## 1. 计划与进度

| 优先级 | 主题 | 状态 | commit |
| --- | --- | --- | --- |
| P1 | 服务端：逐页文字层探测 + 本地 OCR 兜底 + 语言数据加载器 + 明确错误分类 | 已完成 | `ec37135` |
| P1 | 客户端：拖拽 / 点击 / 粘贴上传、分阶段进度、逐页 OCR、识别结果预览与修正、失败原因与重试 | 已完成 | `dea0780` |
| P1 | 接入：首页 / 上传页 / 诊断页 / 优化页 统一走新导入流程 | 已完成（验证范围见 §3） | `dea0780` |
| 视觉 | MindCloud 渐变、左右分栏 hero、夜间为主 + 浅色适配、双主题切换 | 已完成 | `e9ecefb` |
| 动画 | 演示动画：扫描 → 逐行标注 → 68 → 逐条修复 → 85 变绿 → 重播（真实评分器验证） | 已完成 | `7435e4a`, `e9ecefb` |
| P2 | 示例简历一键体验（文字版 PDF + 扫描版 OCR PDF，虚构数据） | 已完成 | `53f1ad6` |
| P2 | 结果导出 / 分享（优化结果 Markdown 导出、诊断报告 Markdown 导出、隐私安全评分分享） | 已完成 | `19fb84c`, `e33d591` |
| P2 | 本地历史记录 + 改前 / 改后逐行对比 | 已完成 | `da6b8e8` |
| P3 | 审查修复、单测、TypeScript、Webpack 生产构建（预存 lint 问题与四组合截图留第二轮） | 部分完成 | 见 §6 |

未做完的项会在收尾时明确列为「第二轮」，不写成已完成。

## 2. 审查发现清单（按严重程度）

只列通读代码和实测确认过的问题；标注「实测」的有可复现的命令或数据。

### 高：用户能感知的 bug

1. **扫描版 PDF 在现有链路上实际不可用**（实测）。`extract.ts` 把语言数据下载交给 tesseract.js v7，而它默认只从 `cdn.jsdelivr.net` 下载且**没有超时**。本机该 CDN 不可达，扫描件请求 6 分 40 秒仍未返回；线上会表现为客户端 90 秒后报「解析耗时过长，请改为粘贴文本或上传 Word」。语言数据可用时，单页扫描件也要 **29.1 秒**，字符错误率 **5.25%**，且标题与下一行粘连（「项目经历会员复购预测项目」）。首页 hero 的上传连超时都没有，会一直转圈。
2. **浮点模型会让 OCR 引擎崩溃且被静默吞掉**（实测）。4.0.0_best（浮点）模型遇到 tesseract.js 7.0.0 在 Node 上固定加载的 relaxed-SIMD 核心时 `Aborted(missing function: DotProductSSE…)`，最终返回 0 字符，却只给用户一句「OCR 未返回可用内容，请检查视觉模型配置」。
3. **组合语言静默失效**（实测）。`chi_sim+eng` 在 Node worker 下第二个语言加载失败（报错还是乱码），worker 仍显示就绪，实际只按单语言识别。若线上把 `RESUMEFIT_OCR_LANG` 配成组合语言，等于没配。
4. **pdf.js 会把部分汉字映射成形近的部首码位**（实测）。浏览器 / Canva 打印出的 Noto CJK PDF 中「大」变成「⼤」(U+2F24)、「页」变成「⻚」(U+2EDA)。肉眼完全一样，但 JD 里的「大学」匹配不上简历里的「⼤学」。现有文字层链路没有任何归一化。
5. **三处各自实现的上传**：`resume-hero.tsx`、`use-resume-workflow.ts`、已无人引用的 `resume-optimizer.tsx`。错误处理互不一致：英文界面把服务端原始英文报错直接显示给用户；中文界面把除大小 / 类型外的所有失败都吞成「简历读取失败，请重试」。
6. **服务端错误信息是硬编码英文**（`Unsupported resume file type`、`Resume file is too large…`），诊断页 / 优化页直接 `setError(err.message)`，中文用户看到英文。
7. **上传成功后没有核对机会**：识别质量合格就直接跳到诊断页；不合格才弹窗，而弹窗只给「粘贴 / 传 Word / 强制继续」，看不到也改不了识别结果。
8. **`npm run lint` 从未可运行**：仓库里没有 ESLint 配置，历史提交里也没有（`ESLint couldn't find an eslint.config`）。
9. **主题切换在部分浏览器上失效**：`animated-theme-toggler.tsx` 直接调用 `document.startViewTransition`，没有降级分支；首页 hero 背景写死为深色 `#080d19`，与主题无关，切到浅色时首屏不变。
10. **SEO 元信息错误**：所有页面共用首页的 canonical（`getMetadata()` 没有逐页参数），根布局的 hreflang 永远指向首页，子页面的标题和描述也全部相同。
11. **打包后 OCR worker 的路径是无效的**（实测，客户端接入时发现）。`extract.ts` 用 `require.resolve('tesseract.js/src/worker-script/node/index.js')` 作为 `workerPath`。在 Turbopack 下（Next 16 的开发服务器和生产构建默认都是）这个表达式返回的是打包器内部的模块 id：`[externals]/tesseract.js/src/worker-script/node/index.js [external] (…, cjs)`，不是磁盘路径，tesseract.js 直接拒绝：`The worker script or module filename must be an absolute path…`。同一环境下旧的单请求模式（不带 `stage`）对扫描件 **1.2 秒**就返回空文本和通用警告「扫描页 OCR 未返回可用内容」，与 worker 没能启动的表现一致。这很可能是线上扫描件一直不可用的另一个原因。`extract.ts` 在禁区内没有改动；新模块的修法见 §4。

### 中：移动端体验、无障碍、健壮性

11. **无障碍**：文件输入框 `sr-only` 放在 label / div 里，键盘聚焦没有可见焦点环；选项卡片按钮组没有 `aria-pressed` / `role`；错误提示没有 `role="alert"`；步骤徽标在暗色下用 `text-green-700` / `text-blue-700`（约 3.8:1 / 2.6:1，不达 AA）；暗色下 `text-blue-600` 小字约 3.5:1；通知条 `text-blue-950` 没有暗色变体。
12. **`locale-detector.tsx` 在调用 hooks 之前提前 return**（rules-of-hooks 违规）。开关是编译期常量，目前不会崩溃，但所有落地页布局都在渲染它。
13. **锚点被固定页头遮住**：页头 72px（移动端 56px）固定定位，但区块没有 `scroll-margin`，从「功能 / 流程 / 常见问题」进入时小标题藏在页头下面。
14. **移动端特性展示的预览卡无意义**：`ResumeFeatureShowcase` 用 hover / focus 切换预览，触屏上点击即跳转，预览永远停在第一项。
15. **文案**：英文界面下模板样板预览的表头仍是中文；隐藏文件输入的 `aria-label="重新上传 Word 文件"` 两种语言共用；首页示例卡（61→67，经评分器验证）和演示动画（写死 62→88，未经评分器验证）是两套互不一致的数字。
16. **默认主题**：`NEXT_PUBLIC_APPEARANCE` 未设置时回退为 `system`，与定稿的默认主题不一致（取决于代码回退值）。
17. **触控目标**：按钮默认高度 36px，低于移动端推荐的 44px。

### 低：死代码、重复、整洁

18. **死代码**（已用 `git grep` 核实）：`resume-optimizer.tsx` 整个组件（645 行）无引用；文案键 `noText`、`copyResume`、`exportDocx` 无人读取；埋点事件 `resume_upload_completed`、`resume_docx_downloaded` 从未触发。
19. **重复实现**：`ChoiceGroup`、`Message`、`TagList`、`BulletList`、`localizeChoices` 在 `resume-optimizer.tsx` 和 `resume-workflow-page.tsx` 各有一份；存储键 `'resumefit.workflow.v1'` 和 `10 * 1024 * 1024` 上限在两到三处硬编码。
20. **lint 基线**（实测）：补上 Next 标准预设后有 691 个问题（458 错误 / 233 警告），主要是模板代码的 `any`（335）和未使用变量（187）；禁区内的 `extract.ts` 也有违规，所以规则需要对禁区做局部豁免。
21. **`build:fast` 在本工作区无法运行**（实测，环境限制）：Turbopack 不接受指向项目外的 `node_modules` 软链接（`Symlink node_modules is invalid`）。本次验证改在带真实依赖副本的镜像目录中执行，工作区里的软链接未改动。

## 3. 现有导入链路探查数据

夹具均为自造的虚构简历（人名、学校、公司、联系方式全部虚构），脚本与真值在 `tests/fixtures/resume-import/`。

| 样本 | 说明 |
| --- | --- |
| `resume-text.pdf` / `resume-text-2p.pdf` | LibreOffice 导出的文字版，ToUnicode 精确，1 页 / 2 页 |
| `resume-text-browser.pdf` | Chrome 打印的文字版，ToUnicode 按字形反查（会出错的那一类） |
| `resume-scanned.pdf` | 整页扫描图，无文字层 |
| `resume-photo.pdf` | 拍照版：倾斜 1.1°、噪点、阴影，无文字层 |
| `resume-mixed.pdf` | 第 1 页有文字层，第 2 页是扫描图 |
| `resume-encrypted.pdf` | 密码保护（密码 `secret`） |
| `scan-en.jpg` | 英文简历照片 |

| 链路 | 扫描版单页耗时 | 字符错误率 | 备注 |
| --- | --- | --- | --- |
| 现有链路（线上同款整数模型） | 29.1 秒 | 5.25% | 标题与下一行粘连 |
| 本次实现 | 15.0 秒（含引擎启动与自检） | 0.8% | 24 行与原文逐行对应 |
| 本次实现 · 拍照版 | 11.9 秒 | 1.3% | |
| 本次实现 · 稀疏末页 | 3.8 秒 | 1.7% | |
| 本次实现 · 英文照片 | 6.8 秒 | 0.0% | 置信度 95 |

错误率口径：仅比较字母、数字、汉字，忽略标点与空白；与 §2 第 1 条的 5.25%（含标点）不是同一口径。

探查中得到并已落实到实现的结论：

- **锐化会严重伤害拉丁文字**：英文样本锐化后错误率 12.7%，不锐化 0%。中文上锐化只有噪声级的好处。默认不锐化。
- **对比度归一化会毁掉稀疏页**：按百分位拉伸在文字不足 1% 的页面（简历最后一页）上区间落在背景里，整页变暗，OCR 得到 0 字符。改为基于中位数的自适应拉伸，只在画面确实发灰时触发。
- **分辨率影响很小**：1400–2900px 之间错误率差异在噪声内，耗时也基本相同；选 2000px。
- **分辨率无关的耗时**：单页 7–11 秒（本机），主要花在 LSTM 识别本身。

### 两条链路的端到端验证

自造的两份测试 PDF 都在 `tests/fixtures/resume-import/`（文字版 `resume-text.pdf`、扫描图片版 `resume-scanned.pdf`，内容为同一份虚构简历，人名、学校、公司、联系方式全部虚构，真值在 `truth.txt`）。

| 层 | 文字版 PDF | 扫描版 PDF | 怎么验的 |
| --- | --- | --- | --- |
| 模块（Node） | 逐字读出，24 行，无部首码位 | 字符错误率 0.8%，置信度 89，11.6 秒 | `npx tsx tests/resume-import/import.test.ts` |
| 接口（开发服务器，Turbopack） | — | `stage=inspect` 判定第 1 页需要 OCR；`stage=ocr` 返回全文 | `curl -F stage=… -F file=@…` |
| 浏览器（拖入文件） | 四步进度 → 预览（来自文字层，5 个板块 24 行）→ 可修正 / 改用 OCR / 确认 | — | 应用内浏览器，桌面宽度 1440 |

说明：

- **浏览器里只完整走通了文字版这一条**。扫描版的浏览器流程被中断了：开发服务器让虚拟机负载超过 20、界面卡死，Derek 要求停止（最终截图时再用生产构建补一轮）。扫描版目前的证据是模块层的真实 OCR 测试和接口层的两次真实请求，以及状态机的 14 组用例（其中包含逐页 OCR、单页失败后重试、跳过、取消后续跑、切换语言重识别）。
- 状态机的用例在开发过程中抓到并修掉了 3 个真实缺陷：进度条在巡检后倒退（70% → 22%）、最后一页识别完成时进度超过 100%、服务端处理时间被算在「读取文件」而不是「提取文字」。
- 「浮点模型不兼容」这项检查在虚拟机重启前通过过；重启后 `/tmp` 被清空，浮点模型没有恢复，这项检查现在是跳过状态。

## 4. 实际改了什么

### 导入链路（P1）

- `src/shared/services/resume-import/`（新增，禁区之外）：逐页文字层探测、本地 OCR、语言数据加载（三个镜像 + 超时 + 原子写入 + 缓存）、错误分类（18 种原因，各带 HTTP 状态）、滑窗限流、文本归一化。
- `src/app/api/resume/parse/route.ts`：同一个端点三种模式。不带 `stage` 时行为与以前一致；`stage=inspect` 和 `stage=ocr&page=N` 是新流程用的。
- `src/shared/blocks/resume/import/`（新增）：与框架无关的导入状态机（注入接口，可在 Node 里完整测试）、带上传进度的请求层、中英文案、拖拽 / 点击 / 粘贴上传区、导入流程界面（文件头、四步进度、逐页状态、失败原因与重试、预览与修正）。
- `use-resume-workflow.ts` / `resume-workflow-page.tsx`：三个页面的文件入口统一走新流程；确认预览后才替换简历文本；首页 hero 选中的文件交给上传页处理，不再自己调解析接口。
- OCR worker 路径（§2 第 11 条）：只有解析结果是磁盘上真实存在的文件时才传给 tesseract.js，否则交给它自己的默认路径（它在本项目里是外部化加载的，自己能找到 worker）。字面量 `require.resolve` 保留，Next 的文件追踪靠它把 worker 脚本打进产物。

### 首页视觉、示例与动画（`7435e4a`、`e9ecefb`）

- 首页示例数据调整为 68 → 85（经确定性评分函数验证），保留「示例 · 虚构数据」标注。
- MindCloud 渐变首页 + 68 → 85 逐行演示动画。

### 示例简历一键体验（P2，`53f1ad6`）

- 新增 `public/samples/sample-resume-text.pdf` 与 `public/samples/sample-resume-scanned.pdf`（两份均为虚构示例）。
- 在 `resume-workflow-page.tsx` 新增 `SampleResumeRow` 与中英文案（`import-copy.ts`），支持一键加载文字版 PDF 或扫描版 PDF（走 OCR 链路），并补齐 `fetch` 失败时的错误提示。

### 结果导出与分享（P2，`19fb84c`、`e33d591`）

- 新增纯函数模块 `src/shared/blocks/resume/result-export.ts`：诊断报告 Markdown 导出、隐私安全分享文案（仅含岗位/分数/缺失关键词数量与链接，不含原始简历文本）、客户端下载与 `navigator.share` / 剪贴板降级。
- 优化结果编辑器（`resume-draft-editor.tsx`）复用既有复制 / DOCX / 打印 PDF，新增「下载 Markdown」与「分享结果」。
- 诊断结果面板（`resume-workflow-page.tsx`）新增「导出诊断报告 (.md)」与「分享评分摘要」。

### 本地历史记录与改前/改后对比（P2，`da6b8e8`）

- 新增 `src/shared/blocks/resume/resume-history.ts`（`localStorage` 键 `resumefit.history.v1`，最多保留 10 条，自动去重，`useSyncExternalStore` 避免 SSR hydration 冲突）与轻量逐行 LCS diff（`computeLineDiff`）。
- 新增 `src/shared/blocks/resume/resume-history-diff.tsx`：`BeforeAfterDiff`（支持 +/- 行数统计与「仅看改动行」切换）与 `ResumeHistoryPanel`（支持展开改前/改后对比、恢复原文、单条删除、清空，并注明仅保存在当前浏览器本地）。
- 在 `resume-workflow-page.tsx` 接入自动记录、优化页内联改前/改后对比、工作流底部本地历史面板。

## 5. 没改什么及原因

- **硬边界未触碰**：未改动 `src/shared/services/resume/`（仅 ZCode 在 `7435e4a` 更新过 `homepage-example.json`）、未改动评分 / Prompt 逻辑、未改动环境变量 / 密钥 / 数据库迁移、未删除或重装 `node_modules` 软链接。
- **未提交 `eslint.config.mjs`**：仓库原本无 ESLint 配置，全量启用 Next 标准预设会报 691 个预存问题（主要是模板代码 `any`、未使用变量以及既有 `resume-workflow-page.tsx` / `resume-draft-editor.tsx` 中的 `react-hooks/refs`、`react-hooks/set-state-in-effect`、`react-hooks/purity`）；本次所有新增文件均已通过 `npx eslint` 0 error 检查，预存问题留待第二轮按需治理。
- **未做四组合浏览器截图**：因 VM 资源受限，未长时间启动 dev server；生产构建已通过，浏览器端视觉验收可在合并前集中做一次。

## 6. lint / build / 测试结果

| 检查项 | 命令 | 结果 |
| --- | --- | --- |
| 新增文件 Lint | `npx eslint src/shared/blocks/resume/result-export.ts src/shared/blocks/resume/resume-history.ts src/shared/blocks/resume/resume-history-diff.tsx src/shared/blocks/resume/import/import-copy.ts` | **通过（0 errors, 0 warnings）** |
| TypeScript 全量类型检查 | `npx tsc --noEmit` | **通过（0 errors）** |
| 单元测试（5 套） | `npx tsx tests/resume-import/demo-timeline.test.ts`、`runner.test.ts`、`text.test.ts`、`rate-limit.test.ts`、`tests/resume-workflow-extras.test.ts` | **全部通过** |
| 生产构建（Webpack） | `npx next build --webpack` | **通过（27/27 静态页生成成功；Turbopack 因 `node_modules` 软链接限制不适用，Webpack 正常）** |

## 7. 建议下一步优先做的 3 件事

1. **浏览器端最终视觉验收**：用生产构建（`npx next start`）快速抽查首页（深/浅色 × 中/英文）、一键示例 PDF 导入（文字版 + 扫描版）、导出 Markdown / 分享、改前/改后对比与本地历史记录。
2. **清理预存 ESLint 报错并提交配置**：修复 `resume-workflow-page.tsx` 的 `react-hooks/refs` 与 `resume-draft-editor.tsx` 的 `react-hooks/set-state-in-effect` / `purity`，配置合理规则后提交 `eslint.config.mjs` 让 `npm run lint` 长期可用。
3. **审查与合并分支**：按主题检查 `zcode/overnight-20261213` 的提交历史，确认无误后再决定合并与部署。
