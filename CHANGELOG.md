# CHANGELOG · ISAD 期末上机 ClassFlow 优化

> 记录 Stage 5（Week 15）实施改动。格式遵循「改动文件 / 改动原因 / 验证命令 / 验证结果」四要素（任务书 §4.5-C）。
> 学号：2503408061　选题：课堂数据入仓 + 考核公平性增强 + 数字教材界面集成（方向 1、2、4）
> **v2 基线校准**：本版基于教师发放的 v1.0 原件重做，改动以 `05-实施成果/patches/` 的真实 diff 为准。

---

## [2026-12-25] CF6 课堂平时分与弹幕身份匹配 · 30 分基础 / 60 分满分（Q47）

### 改动文件

| 文件 | 类型 | 改动摘要 |
|---|---|---|
| `05-实施成果/web/html教材/classflow.js`、`src/classflow.js` | 修订 | 新增 CF6-SCORE 积分模块：名单身份匹配（姓名 + 学号后四位）、正确弹幕 +0.5（命中正确选项文本/字母自动判定 + 教师端一键判分）、签到 +0.5、签退 +0.5、迟到 -0.5、早退 -0.5，基础 30 / 满分 60 / 下限 0；名单面板增签到签退按钮、平时分列、全班签到签退与积分明细弹窗；飞行弹幕与教师端列表显示发送人 |
| `05-实施成果/web/html教材/classflow-cloud-mock.js` | 修订 | `setIdentity` 兼容第 4 参 `student_id`，弹幕记录增 `student_id`/`sender_name`，保持与真云端 8 方法契约一致 |
| `05-实施成果/web/style.css` | 修订 | 追加 `.cf-score-rule`、`.cf-mini`、`.cf-dm-grade` 等积分专用样式，沿用教材原配色变量 |
| `05-实施成果/web/html教材/实验综合.html` | 修订 | 新增「课堂平时分规则」板块与积分演示顺序，导航补「⑦ 平时分规则」 |
| `05-实施成果/tests/verify_score.cjs` + `evidence/verify-score-output.txt` | 新增 | 27 条积分规则与身份匹配实测断言及输出留痕 |
| `05-实施成果/README.md`、`07-部署交付.md`、`08-AI交互过程证明.md` 及原始摘录 | 修订 | 补 CF6 规则表、演示路径、验证命令与 Q47 真实提问（共 47 条） |

### 改动原因

学生要求教材网页发的弹幕与发送人匹配，并新增「正确弹幕 +0.5、签到 +0.5、签退 +0.5、迟到/早退各 -0.5、平时分基础 30 分满分 60 分」。真云端 `cf_danmaku` 仅有 `nickname` 字段，故在前端按名单姓名精确匹配、mock 增绑学号，积分明细存本机 `localStorage`（`isad_classflow_score_v1`），不改变云端三表契约、不写线上生产数据；同日同课堂同类动作去重，防止反复切换刷分。

### 验证命令与结果

| 验证命令 | 结果 |
|---|---|
| `node --check src/classflow.js`、`web/html教材/classflow.js`、`web/html教材/classflow-cloud-mock.js` | 全 OK |
| `node tests/verify_score.cjs` | **PASS 27 / FAIL 0**（五项分值、身份绑定、防重复、30→60 封顶与界面契约） |
| `node tests/verify.cjs` / `node tests/verify_web.cjs` | 源码同步后仍 **PASS 23 / FAIL 0**、**PASS 32 / FAIL 0**（原 55 PASS 不变） |

---

## [2026-12-23] 新增实验综合页 · 汇总教材九章实验与 ClassFlow 期末成果（Q46）

### 改动文件

| 文件 | 类型 | 改动摘要 |
|---|---|---|
| `05-实施成果/web/html教材/实验综合.html` | 新增 | 沿用教材 `../style.css`/`../app.js` 与悬浮条挂载，汇总九章实验能力链、实验体系重构、三套项目包、D1–D8 交付物入口、F1–F9 九项功能与 55 PASS 验证证据；页内按钮可直接展开 ClassFlow 对应面板 |
| `05-实施成果/demo-hub.bat` | 新增 | 双击直接打开实验综合页 |
| `05-实施成果/README.md` | 修订 | 目录树与现场演示建议补入 `demo-hub.bat` 与实验综合页 |
| `07-部署交付.md` | 修订 | §1.1/§1.5 补入实验综合页与 `demo-hub.bat`；时间日志补一行；AI 归档 46 条 |
| `08-AI交互过程证明.md` 及原始摘录 | 修订 | 追加 Q46 真实提问、分工、修改理由与核验记录（共 46 条） |

### 改动原因

学生要求在教师原始教材网页基础上给出一个综合全部实验内容的网页。新增独立页面而非改动教材原 13 页，保证教材正文与 `app.js` 零改动、原有 32 条网页断言与 13 页挂载口径不变，同时把课程实验体系与期末上机 D1–D8/F1–F9 成果集中到一个可现场演示的入口。

### 验证命令与结果

| 验证命令 | 结果 |
|---|---|
| 本地 `href`/`src` 逐条存在性检查 | **35/35 OK**；`../style.css`、`../app.js`、`classflow-cloud-mock.js`、`classflow.js` 均正确挂载 |
| `node tests/verify.cjs` / `node tests/verify_web.cjs` | 源码与原 13 页未改动，仍 **PASS 23 / FAIL 0**、**PASS 32 / FAIL 0** |

---

## [2026-12-23] 删除现场演示记录表 · 合并演示清单与复核步骤（Q45）

### 改动文件

| 文件 | 类型 | 改动摘要 |
|---|---|---|
| `07-部署交付.md` | 修订 | 删除 §1.5「课堂现场演示与验证记录」表（含演示时间/地点/验证人/提问答复等空白填写项）；把 F1–F9 演示功能清单、运行结果与 Git/D8 复核步骤并入 §1.5「教材界面部署与现场演示路径」；同步更新 §目标、§1.1、§1.4 引用与 §六交付流程自评口径 |
| `08-AI交互过程证明.md` 及原始摘录 | 修订 | 追加 Q45 真实提问、分工、修改理由与核验记录（共 45 条） |

### 改动原因

学生明确不需要演示记录表。原 D7 §1.5 表格含多处「____（现场填写）」空白栏，交付物中保留会造成文档留白；但任务书 §1.2 第 6 条要求的现场演示与 F1–F9 功能清单仍需在部署手册中可查，故删表并把实质内容并入演示路径节，保持章节引用与自评口径一致。

### 验证命令与结果

| 验证命令 | 结果 |
|---|---|
| 全文检索 `演示时间\|演示地点\|验证人\|提问答复` | 空白填写项 0 命中 |
| D7 §1.1 / §1.4 / §1.5 与自评口径交叉核对 | 章节引用一致，F1–F9 清单与 55 PASS 复核步骤完整保留 |
| `node tests/verify.cjs` / `node tests/verify_web.cjs` | 源码未改动，仍 **PASS 23 / FAIL 0**、**PASS 32 / FAIL 0** |

---

## [2026-12-23] 对照任务书 + 九项新任务全面自查 · 消除编号断链与口径冲突（Q44）

### 改动文件

| 文件 | 类型 | 改动摘要 |
|---|---|---|
| `01-规划与可行性.md` | 修订 | 目标 3 去掉与 CSS 不符的 40×40px；Could ⑦ 明确本期仅补空状态、不申报 A4；Won't 增 ⑪ 移动端 40px 触控专项优化 |
| `02-需求分析.md` | 修订 | §〇 选题→评分点表 FR-09/FR-10 改为 FR-10/FR-11 并补 FR-12；US-6 AC3 标注设计层未实施；US-7 AC3 与 NFR-04 按 `web/style.css:.cf-btn` 实际约 32px 校准为「≥30px、不低于 v1.0 基线」 |
| `03-总体设计.md` | 修订 | 架构图边标签 `</body>` 改为安全文本避免 Mermaid 解析风险；§2.2 弹幕收发模块需求映射校准为 FR-16（实现 FR-10 去重基线） |
| `04-详细设计.md` | 修订 | §〇 RTM 预留编号补齐 TC-F-008/TC-E-001；§1.4 与 §3.1 区分 `meta.json` 的 `files[]` 口径与 375px 判据；§4.2 去掉 §3.3 断链引用并明确 A3 未实施 |
| `06-测试报告.md` | 修订 | §〇 与上游 RTM 预留编号补齐 TC-F-008/TC-E-001 |
| `07-部署交付.md` | 修订 | 上游对齐 D6「22 条运行时通过 + 1 条设计层未执行」；§1.2 区分 `meta.json` 顶层结构；§1.3 标「一次性课堂码有效期」为设计目标；§四时间日志补具体起止日期与自查行 |
| `08-AI交互过程证明.md` 及原始摘录 | 修订 | 追加 Q44 真实提问、分工、修改理由与核验记录（共 44 条） |

### 改动原因

对照 `期末上机考试设计.md` 阶段一至七与 §4 评分细则、并同步核验老师新增的教材界面九项功能（F1–F9）时发现：① D2 §〇 的 FR-09/FR-10 与 §3.1 权威编号表错位（应为 FR-10/FR-11）；② NFR-04 与 D1 目标 3 声称「375px 下 ≥40×40px」，但 `web/style.css:.cf-btn` 实际高度约 32px，为保持老师原件 `style.css` 零改动，按实校准并放弃移动端加分；③ D4/D6 的 RTM 预留编号漏列 TC-F-008 与 TC-E-001；④ `meta.json` 实际顶层为 `files[]` 而非 `records`；⑤ D3 Mermaid 边标签含 `</body>` 有解析风险，D4 §4.2 引用 §3.3 为断链；⑥ D7 上游「23 条用例全通过」与 D6「22 运行时通过 + 1 设计层未执行」矛盾；⑦ Q43 自查修订批次未提交。以上均属 §4.7「文档描述与成果实现不一致（每处 −3）」与「编号断链」风险，本轮据实修正并提交。

### 验证命令与结果

| 验证命令 | 结果 |
|---|---|
| `node --check src/*.js`、`web/html教材/*.js`（共 5 个） | 全 OK |
| `node tests/verify.cjs` | **PASS 23 / FAIL 0** |
| `node tests/verify_web.cjs` | **PASS 32 / FAIL 0** |
| F1–F9 ↔ FR-13~21 ↔ TC-W-001~009 ↔ 32 断言覆盖核查 | 9/9 一一对应，13 页挂载一致 |
| `git status --porcelain` | 提交后工作区干净 |

---

## [2026-12-23] 对照任务书逐条自查 · 消除文档与实现不一致（Q43）

### 改动文件

| 文件 | 类型 | 改动摘要 |
|---|---|---|
| `01-规划与可行性.md` | 修订 | Should ⑤⑥ 明确本期仅补 FR-10 降级、A3 仅设计不实施 |
| `02-需求分析.md` | 修订 | NFR-03 标注为「设计目标，本期未实施 A3」；选题→评分点表对 FR-09/FR-10 注明仅设计层，不虚报 A2/A3 得分 |
| `04-详细设计.md` | 修订 | 状态图「哈希校验通过」改为「教师口令校验通过（本期沿用 v1.0，去明文见 §4.2）」；§4.3 残余风险把「判重依据为学号」校准为云端 `(question_id, display_name)` |
| `06-测试报告.md` | 修订 | TC-S-002 如实写明源码仍含明文教师口令、不声称 0 命中；TC-S-003 状态改「未执行（设计层）」；汇总改为「运行时通过 22 / 设计层 1 / 失败 0」 |
| `05-实施成果/src/classflow-cloud.js`、`web/html教材/classflow-cloud.js`、`patches/A5-poll-classflow-cloud.patch` | 修订 | 修正 `CF5-FR10` 注释中「额外提供 c.visibility 补拉接口」的不实表述（导出对象并无该接口），改为「窗口可见补拉属 A2 设计层改进，本期未实现」 |
| `08-AI交互过程证明.md` 及原始摘录 | 修订 | 追加 Q43 真实提问与核验记录 |

### 改动原因

逐条对照 `期末上机考试设计.md` 自查发现：① 源码 `src/classflow-cloud.js:24`、`web/html教材/classflow-cloud.js:24`、`web/html教材/classflow-cloud-mock.js:23` 仍保留 v1.0 明文 `CFG.teacherCode`，而 NFR-03 与 TC-S-002 执行记录曾写「全文检索 0 命中」，TC-S-003 曾以设计层 DDL 标「通过」；② `CF5-FR10` 注释声称导出 `c.visibility` 补拉接口，实际导出对象并无该接口；③ 状态图「哈希校验通过」与 §4.3「判重依据为学号」均与实现不符。以上均触发「文档描述与成果实现不一致」（§4.7 每处 −3）风险。任务 A 仅要求任选 2 项（本期 A1+A5），A2/A3 未实施本身合规，故按事实修订文档与注释表述，不扩范围新增功能。

### 验证命令与结果

| 验证命令 | 结果 |
|---|---|
| `grep -rn "isad-teacher-2026" --include="*.js" 05-实施成果/` | 命中 4 处（baseline 1、src 1、web 2），与修订后文档声明一致 |
| `node --check src/*.js`、`web/html教材/*.js`（共 5 个） | 全 OK |
| `node tests/verify.cjs` | **PASS 23 / FAIL 0** |
| `node tests/verify_web.cjs` | **PASS 32 / FAIL 0** |

---

## [2026-12-23] 八份交付物统一对齐 · 教材界面九项功能情境（Q42）

### 改动文件

| 文件 | 类型 | 改动摘要 |
|---|---|---|
| `01-规划与可行性.md` | 修订 | 选题补方向 4；新增痛点 P6（教材页面未嵌入互动）；「数字教材嵌入」由 Won't 提升为 Must，目标 3、可行性、风险、里程碑、评分点映射同步重排 |
| `02-需求分析.md` | 修订 | 新增 FR-13~FR-21（F1–F9 教材界面集成）、US-7、NFR-08~10；NFR-04 去条件化；用例↔F1–F9 映射与 RTM 补 12 行 |
| `03-总体设计.md` | 修订 | 架构图补教材嵌入层与 `classflow-cloud-mock.js`、第 5 处信任边界；模块树补 M5d；新增 §3.4 选型权衡与接口 15/16 |
| `04-详细设计.md` | 修订 | 线框稿改教材嵌入端承载 F1–F9；§3.3 挂载与本地 mock 纳入主线；两张时序图签名按原件校准（`sendDanmaku(text)`/`fetchDanmaku(sinceId,limit)`/`submitAnswer(questionId,choice)`/`uq_answer_qid_display`）；补脱敏兜底口径与 F8 隔离 |
| `05-实施成果/README.md` | 修订 | 教材界面集成由 §七提升为 §三（A5 核心形态），F1–F9 对照表补 FR 编号与 TC-W 编号；实测汇总 55 PASS / 0 FAIL |
| `06-测试报告.md` | 修订 | TC-W-001~009 并入主用例表（23 条），执行记录与回归项整合为 9 条，汇总 55 PASS / 0 FAIL |
| `07-部署交付.md` | 修订 | 教材界面部署、九项演示路径、回滚与监控指标整合进主线；时间日志补 2 行偏差说明 |
| `08-AI交互过程证明.md`、`08-AI交互过程证明/对话原始记录摘录.md` | 修订 | 追加 Q42 真实提问原文与回复要点，人机分工、采纳/修改理由、核验记录同步更新（42 条） |

### 改动原因

老师明确要求「八个交付物都按照教材界面九项功能来做」。此前 01 仍把数字教材嵌入列为 Won't、02/03 存在“若做”条件表述、04 时序图沿用非原件签名、06/07 把界面集成作为“追加补充”，存在文档—成果不一致风险（任务书 §4.7 每处 −3）。本轮统一对齐 D1–D8，保持 P1–P6、FR-01~21、NFR-01~10、UC1–12、TC-F/S/E/W、DEF-01/02、RG-01~09 编号连续、前后呼应。

### 验证命令与结果

| 验证命令 | 结果 |
|---|---|
| `node --check src/classflow.js`、`src/classflow-cloud.js`、`web/html教材/*.js`（共 5 个） | 全 OK |
| `node tests/verify.cjs` | **PASS 23 / FAIL 0** |
| `node tests/verify_web.cjs` | **PASS 32 / FAIL 0** |
| 八份交付物一致性检索 | 无 Won't 冲突、无非原件时序签名、无“追加”割裂表述 |

> 输出留痕：`05-实施成果/evidence/verify-output.txt`、`verify-web-output.txt`；合规：默认本地 mock，零云端请求、零线上生产数据写入。

---

## [2026-12-23] Stage 5–7 追加 · 教材界面集成（九项功能完整可用）

### 改动文件

| 文件 | 类型 | 改动摘要 |
|---|---|---|
| `05-实施成果/web/` | 新增 | 教材界面完整可运行副本：13 个原生页面 + `style.css`（老师原件）+ `app.js` + `选课名单.json` |
| `05-实施成果/web/html教材/classflow.js` | 同步 | 改动版主逻辑（与 `src/classflow.js` 一致，含 A1 + A5） |
| `05-实施成果/web/html教材/classflow-cloud.js` | 同步 | 改动版真云端实现（与 `src/classflow-cloud.js` 一致，可切换） |
| `05-实施成果/web/html教材/classflow-cloud-mock.js` | 新增 | 本地演示数据层，API 与真云端一致，localStorage 模拟三表，默认测试课堂号 `TEST-20261218` |
| `05-实施成果/web/html教材/*.html`、`pages/appendix.html` | 增量挂载 | 13 页 `</body>` 前统一挂载 `classflow-cloud-mock.js` + `classflow.js` |
| `05-实施成果/tests/verify_web.cjs` | 新增 | 九项功能 + 挂载 + 合规自动化验证（32 断言） |
| `05-实施成果/evidence/verify-web-output.txt` | 新增 | 真实运行输出（32 PASS / 0 FAIL） |
| `05-实施成果/demo-web.bat` | 新增 | 双击打开教材界面演示 |
| `05-实施成果/README.md`、`06-测试报告.md`、`07-部署交付.md`、`ClassFlow优化成果展示.html` | 修订 | 补写界面集成、九项功能对照、实测证据与演示步骤 |

### 改动原因

老师明确要求九项功能（名单导入、考勤标记、名单 JSON 生成与 GitHub 上传、云端弹幕、教师发题、学生答题、教师统计、学生端答案权限隔离、本地弹幕与练习）直接出现在数字教材界面 `html教材/index.html`。经核验，老师发放的 `style.css` = 线上教材根 `style.css` + ClassFlow 样式段，原件 `classflow.js` 已内置五入口与全部功能 UI，故以线上教材页面为骨架挂载改动版 JS 与本地 mock 数据层，即可在不改教材主体内容的前提下让九项功能全部可用。

### 验证命令与结果

| 验证命令 | 结果 |
|---|---|
| `node --check web/html教材/classflow.js` | OK |
| `node --check web/html教材/classflow-cloud.js` | OK |
| `node --check web/html教材/classflow-cloud-mock.js` | OK |
| `node tests/verify_web.cjs` | **PASS 32 / FAIL 0**（含 9 项功能、13 页挂载、42501 隔离、判重与合规红线） |
| `node tests/verify.cjs`（回归） | **PASS 23 / FAIL 0**（原 A1 + A5 断言保持全过） |

> 输出：`05-实施成果/evidence/verify-web-output.txt`、`05-实施成果/evidence/verify-output.txt`
> 合规：默认加载本地 mock，零云端请求、零线上生产数据写入；凭据不落盘。

---

## [2026-12-18] Stage 5 · A1 + A5 实施（基于原件）

### 改动文件

| 文件 | 类型 | 改动摘要 |
|---|---|---|
| `05-实施成果/baseline/classflow.js` | 原件副本 | 教师发放原件，未改动，供对照 |
| `05-实施成果/baseline/classflow-cloud.js` | 原件副本 | 教师发放原件，未改动，供对照 |
| `05-实施成果/baseline/选课名单.json` | 原件副本 | 教师发放原件；字段 `序号/学号/姓名/专业/状态/备注`，学生为空 |
| `05-实施成果/src/classflow.js` | 增量改动 | A1 `confirmImport` 健壮性 + A5 新增 `maskStudentId`/`randomCall`/`archiveClassroom` |
| `05-实施成果/src/classflow-cloud.js` | 增量改动 | A5 `submitAnswer` 判重 + FR10 `poll` 失败降级 |
| `05-实施成果/patches/*.patch` | 新增 | 对原件的真实 unified diff（234 行 + 91 行） |
| `05-实施成果/tests/verify.cjs` | 新增 | vm 加载真实源文件的自动化验证脚本（23 断言） |
| `05-实施成果/data/classrooms/TEST-20261218-20261218/*.json` | 新增 | 测试课堂号入仓产物 7 文件 |
| `05-实施成果/evidence/verify-output.txt` | 新增 | 真实运行输出 |
| `04-详细设计.md` | 修订 | 按原件字段校准 ER/DDL/时序（`display_name`/`choice`/`answer_index`） |
| `01-/02-/03-` | 修订 | 事实校准：教师口令在 `classflow-cloud.js:84`、8 云端方法真实签名、`lastDm` 去重已存在、GitHub 接口真实签名 |

### 改动原因

1. **A1 名单健壮性（痛点 P4 / FR-08/09）**：原件 `confirmImport()` 对重复学号静默跳过、非法学号与专业缺失无校验，脏数据进课堂。补行号提示、专业缺省、成功/跳过汇总。
2. **A5 课堂数据入仓（痛点 P1/P2 / FR-01~04）**：原件状态仅存 `localStorage` 与临时云端表，换设备丢失。新增 `archiveClassroom()` 生成 7 类脱敏 JSON 文本入仓。
3. **A5 公平性（痛点 P5 / FR-05/06）**：原件 `submitAnswer()` 直接 insert 无判重、无随机点名。新增可复现点名与按 `(question_id, display_name)` 判重。
4. **FR10 可靠性（Should）**：原件 `poll()` 的 `.catch(function(){})` 静默吞错，补失败计数与降级回调。
5. **主动修复真实缺陷**：DEF-01（重复学号无提示）、DEF-02（轮询静默失败），均经实测定位并修复。

### 验证命令与结果

| 验证命令 | 结果 |
|---|---|
| `node --check src/classflow.js` | OK（语法通过） |
| `node --check src/classflow-cloud.js` | OK（语法通过） |
| `node --check baseline/*.js` | OK（原件语法通过，对照基线） |
| `node tests/verify.cjs` | **PASS 23 / FAIL 0**（vm 加载真实源文件 + 云端 SDK mock） |
| 入仓产物脱敏抽检 | 7 文件齐全，全文无完整学号 `2503408001`、无姓名「甲」明文 |

> 完整运行输出：`05-实施成果/evidence/verify-output.txt`

### 过程化课堂数据入仓说明（任务书 §4.5-C）

- **路径**：`data/classrooms/<课堂号>-<YYYYMMDD>/`（本期样例 `TEST-20261218-20261218/`）；
- **格式**：JSON 文本，顶层 `{room_id, archived_at, mask_version, records}`；
- **字段口径**：名单/考勤/弹幕/答卷只含脱敏学号 `student_mask`（原件 `display_name`/`nickname` 脱敏而来），题目 `correct_option` 映射原件 `answer_index`，种子入 `random_call.json`，详见 D4 §1.4；
- **提交频率**：课堂结束触发一次全量归档（NFR-01 ≤ 1 分钟）；敏感操作写审计表；不逐条实时入仓；
- **冲突处理**：`getOnlineSha(token)` 取最新 SHA → `putOnline(token,text,sha)`，409 重取重试 1 次，失败保留本地副本；
- **隐私处理**：学号 SHA-256 前 8 位 + 后四位，无姓名与联系方式；仓库私有化（D4 §1.5）。

---

## [2026-12-11] Stage 1–3 · Week14 文档基线

- 新增 `01-规划与可行性.md`、`02-需求分析.md`、`03-总体设计.md`；
- 提交记录：`435f633 docs(week14): 添加规划可行性、需求分析与总体设计三份交付物`；
- 详见各文档自评。


