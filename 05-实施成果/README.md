# 05 · 实施成果（Stage 5）

> **阶段五（Week 15，建议 90 分钟）｜对应教材第 8 章｜分值 25 分**
>
> **上游**：D3 总体设计（接口 1–16）、D4 详细设计（数据/时序/界面/安全）
>
> **本期实施项**：任务 A 任选 2 项 —— **A1 名单导入健壮性** + **A5 自拟（课堂数据入仓 + 可复现随机点名 + 防重复作答 + 数字教材界面集成）**，对齐 D1/D2 选题映射，不超范围。
>
> **老师最新要求（本版核心形态）**：九项功能 F1–F9 直接出现在数字教材界面 `https://dsdh-ar.github.io/ISAD/html教材/index.html`，见本文 §三。
>
> **基线**：教师发放的 v1.0 原件（`baseline/` 目录），本期交付的是**基于原件的真实增量改动**，不是另造模块。

---

## 一、交付目录

```
05-实施成果/
├── README.md                       # 本说明
├── baseline/                       # 教师发放的原件（未改动，用于对照）
│   ├── classflow.js
│   ├── classflow-cloud.js
│   └── 选课名单.json
├── src/                            # 改动后的源文件（交付物）
│   ├── classflow.js                # A1 + A5 + CF6 课堂积分（搜索 CF5-/CF6- 定位）
│   └── classflow-cloud.js          # A5 判重 + FR10 可靠性（搜索 CF5- 定位）
├── patches/                        # 对原件的真实 unified diff 补丁
│   ├── A1-A5-classflow.patch
│   └── A5-poll-classflow-cloud.patch
├── tests/verify.cjs                # 自动化验证脚本（vm 加载真实源文件，23 断言）
├── tests/verify_web.cjs            # 教材界面九项功能验证脚本（32 断言）
├── tests/verify_score.cjs          # CF6 平时分与弹幕身份匹配验证（27 断言）
├── data/classrooms/TEST-20261218-20261218/   # 入仓产物样例（测试课堂号）
│   └── roster/attendance/danmaku/questions/answers/random_call/meta.json
├── evidence/verify-output.txt      # 真实运行输出（23 PASS / 0 FAIL）
├── evidence/verify-web-output.txt  # 教材界面九项功能实测输出（32 PASS / 0 FAIL）
├── evidence/verify-score-output.txt # CF6 平时分实测输出（27 PASS / 0 FAIL）
├── demo.bat                        # 双击一键跑语法检查 + 23 断言 + git log
├── demo-web.bat                    # 双击打开教材界面（含 ClassFlow 悬浮条）
├── demo-hub.bat                    # 双击打开 web/html教材/实验综合.html（九章实验+D1-D8+F1-F9）
└── web/                            # ★ A5 核心成果：教材界面完整可运行副本（13 页全部挂载 ClassFlow）
    ├── style.css                   # 老师原件 = 教材样式 + ClassFlow 段
    ├── app.js                      # 教材原版脚本
    ├── 选课名单.json                # 老师原件（名单 JSON 模板）
    ├── html教材/
    │   ├── index.html              # 教材首页（已挂载悬浮条）
    │   ├── ch01.html ~ ch09.html   # 九章页面（均已挂载）
    │   ├── lab-redesign.html / project-packs.html
    │   ├── classflow.js            # 改动版主逻辑（A1 + A5）
    │   ├── classflow-cloud.js      # 改动版真云端实现（可切换）
    │   └── classflow-cloud-mock.js # 本地演示数据层（默认加载，零云端写入）
    └── pages/appendix.html         # 附录页（已挂载）
```

## 二、与 v1.0 原件的衔接方式

- `src/` 两个文件**保留原件全部结构**（IIFE、CFG、状态、五类功能入口、导出对象），只做增量改动，改动处统一用注释 `CF5-` 标记，可直接整文件替换原 `classflow.js` / `classflow-cloud.js`。
- `patches/` 的 diff 由 `diff -u baseline/... src/...` 生成，判卷人可逐行核对改动范围。
- `baseline/` 保留原件，证明改动可追溯、不破坏原系统。
- `web/` 以线上教材原页面为骨架，仅增量挂载 `src/` 同源脚本与本地 mock 数据层，教材正文、`app.js`、根 `style.css` 零改动。

---

## 三、教材界面集成：九项功能完整可用（A5 核心形态，对应 F1–F9 / FR-13~21）

老师要求九项功能直接出现在数字教材界面 `https://dsdh-ar.github.io/ISAD/html教材/index.html`。`web/` 目录给出**与该界面完全同构的可运行副本**：

- 教材站原有 `index.html`、`app.js`、根 `style.css`、`选课名单.json` 线上原样取得；老师发放的 `style.css` 经验证恰为「线上根 `style.css` + ClassFlow 悬浮条样式段」，因此布局与挂载路径天然吻合；
- 全部 **13 个页面**（首页 + 九章 + 实验体系 + 项目包 + 附录）在 `</body>` 前统一挂载 `classflow-cloud-mock.js` 与 `classflow.js`，右下角自动出现「ClassFlow」悬浮条；
- 默认加载**本地演示数据层** `classflow-cloud-mock.js`：与真云端 `classflow-cloud.js` 暴露完全一致的 `window.ClassFlowCloud` API，用 `localStorage` 模拟 `cf_danmaku` / `cf_questions` / `cf_answers` 三表，默认课堂号 `TEST-20261218`，**不发任何云端请求、不写线上生产数据**。需要切换真云端时，把 HTML 中 `classflow-cloud-mock.js` 替换为 `classflow-cloud.js` 即可，`classflow.js` 无需任何改动。

### 九项功能对照与操作入口

| # | 需求 | 功能 | 悬浮条入口 / 操作 | 实现与验证 |
|---|---|---|---|---|
| 1 | FR-13 | **F1 名单导入** | 「名单」→「导入选课名单」，粘贴 CSV / 文本或上传表格 | `parseRosterText` + A1 重复/非法学号行号提示、专业缺省、成功/跳过汇总；`verify_web` 功能1 / TC-W-001 |
| 2 | FR-14 | **F2 考勤状态标记** | 「名单」→ 逐行下拉选「正常/请假/缺勤/迟到/早退/其他」 | `STATUS` 六态 + `data-status` 行内更新；功能2 / TC-W-002 |
| 3 | FR-15 | **F3 名单 JSON 生成和 GitHub 上传** | 「名单」→「下载 JSON」/「写入本地目录」/「上传到线上仓库」 | `rosterJson()` + `performUpload()` 经 Contents API `getOnlineSha`/`putOnline`；PAT 仅运行期输入，不落盘；功能3 / TC-W-003 |
| 4 | FR-16 | **F4 云端弹幕互动** | 「互动」→ 进入课堂（学生/教师），发弹幕、教师隐藏、2 秒轮询 | `sendDanmaku`/`fetchDanmaku(sinceId)` + `lastDm` 去重 + `hideDanmaku`；功能4 / TC-W-004 |
| 5 | FR-17 | **F5 教师发布题目** | 「互动」→ 教师口令进入 → 填题干/选项/正确答案 →「发布题目」 | `publishQuestion`（学生调用被拒）+ `withdrawQuestion`；功能5 / TC-W-005 |
| 6 | FR-18 | **F6 学生提交答案** | 「互动」→ 学生端 → 点选 A/B/C/D | `submitAnswer(questionId, choice)` 按 `(question_id, display_name)` 判重，二次提交提示「该题已作答」；功能6 / TC-W-006 |
| 7 | FR-19 | **F7 教师查看答题统计** | 教师端「已发布题目」→「答题统计」 | `fetchAnswers(questionId)` + `showStats()` 选项分布与占比；功能7 / TC-W-007 |
| 8 | FR-20 | **F8 学生端答案权限隔离** | 学生端不展示统计；学生调用 `fetchAnswers` 报 42501 | mock 与真云端列级 REVOKE 一致，隔离结论 `verify_web` 功能8 / TC-W-008 |
| 9 | FR-21 | **F9 本地弹幕和练习功能** | 「弹幕」开/关本地飘屏；「练习」九章 + 实验体系 + 项目包入口 | `shoot()`/`openDanmakuInput()`/`openPractice()`；功能9 / TC-W-009 |

### 打开与验证

```bash
# 方式一：直接双击 05-实施成果/demo-web.bat（自动用浏览器打开教材首页）
# 方式二：浏览器打开 05-实施成果/web/html教材/index.html
# 方式三：本地起静态服务（推荐，避免 file:// 下 fetch 名单受限）
cd 05-实施成果/web && python -m http.server 8080
# 浏览器访问 http://127.0.0.1:8080/html教材/index.html

# 九项功能自动化验证
node --check web/html教材/classflow.js
node --check web/html教材/classflow-cloud.js
node --check web/html教材/classflow-cloud-mock.js
node tests/verify_web.cjs        # PASS 32 / FAIL 0
node tests/verify_score.cjs      # PASS 27 / FAIL 0（CF6 平时分与身份匹配）
```

### CF6 课堂平时分规则（教材界面增强）

| 规则 | 分值 | 触发方式 | 防重复 |
|---|---:|---|---|
| 基础分 / 满分 | **30 / 60**（下限 0） | 导入名单后每人从 30 分起算，封顶 60 分 | — |
| 正确弹幕 | **+0.5** | 从名单选姓名进入「互动」；命中当前题正确选项文本/字母自动加分，或教师端点「判为正确 +0.5」 | 每条弹幕仅计一次；未匹配名单不计分 |
| 签到 | **+0.5** | 名单面板单人「签到」或「全班签到」 | 同人同课堂同日仅计一次 |
| 签退 | **+0.5** | 名单面板单人「签退」或「全班签退」 | 同人同课堂同日仅计一次 |
| 迟到 | **-0.5** | 名单面板状态改为「迟到」 | 同人同课堂同日同状态仅扣一次 |
| 早退 | **-0.5** | 名单面板状态改为「早退」 | 同人同课堂同日同状态仅扣一次 |

弹幕与发送人通过名单姓名 + 学号后四位匹配，飞行弹幕与教师端列表均显示发送人；名单表新增「签到 / 签退」与「平时分」列，点平时分可查看逐条依据。积分明细保存在本机 `localStorage`（`isad_classflow_score_v1`），不改变教师原件云端三表契约。

> 现场演示建议：先双击 `demo-hub.bat` 打开「实验综合」总览页（一页看全九章实验、项目包、八份交付物、九项功能入口与平时分规则），或直接双击 `demo-web.bat` 打开教材首页；右下角点「ClassFlow」展开，按上表 1→9 顺序点一遍，再按 CF6 规则演示签到/签退/迟到扣分与正确弹幕加分，最后双击 `demo.bat` 展示 23 条断言与 Git 提交记录。全程本地 mock 数据，零线上写入。

---

## 四、项 A1：名单导入健壮性（8 分）

| 验收点（任务书 A1） | 原件行为 | 改动落点（`CF5-A1`） | 证据 |
|---|---|---|---|
| 重复学号检测并高亮 | `confirmImport()` 静默 `return`，无提示 | 带行号 `第 N 行学号重复（sid）` 写入 `导入汇总.问题明细` 并在导入弹窗显示 | verify A1-4 |
| 非法学号行号提示 | 无校验 | `isValidStudentId()` 正则 `^\d{8,12}$`，失败记 `第 N 行学号格式非法` | verify A1-1/A1-3 |
| 专业缺省填「未填写」并标注 | 专业为空直接存空串 | 填「未填写」+ 记录 `专业缺省` 标记，名单行显示 `专业缺省` 标签 | verify A1-5 |
| 成功/跳过汇总 | 仅 `已导入 N 条` | 弹窗显示「成功 N 行 / 跳过 M 行」及问题明细 | verify A1-6 |

## 五、项 A5：课堂数据入仓 + 公平性增强（8 分）

| 功能（对应需求） | 改动落点 | 实现要点 | 证据 |
|---|---|---|---|
| 学号脱敏（FR-04） | `CF5-A5 maskStudentId()` | SHA-256 前 8 位 + 后四位（浏览器无同步 SHA 时用 FNV-1a 兜底，口径记入 `meta.mask_version`）；非法返回 INVALID | A5-1/A5-2 |
| 可复现随机点名（FR-05） | `CF5-A5 randomCall(seed, ids, n)` | 固定排序 + LCG(1664525,1013904223) | A5-3/A5-4 |
| 防重复作答（FR-06） | `CF5-A5 submitAnswer()` | 按原件 `(question_id, display_name)` 先查后插，重复抛错 | A5-5~A5-8 |
| 答题统计（FR-12 设计） | 原件 `showStats()` | 补空状态（无作答显示"暂无作答"而非报错） | 改动版源码 |
| 课堂数据入仓（FR-01~04） | `CF5-A5 archiveClassroom()` | 生成 7 个脱敏 JSON 文本 | A5-9~A5-12 |
| 轮询可靠性（FR-10，Should） | `CF5-FR10 poll()` | 连续 3 次失败计数 + 降级回调（原件 catch 静默） | FR10-1/FR10-2 |
| **教材界面九项功能（FR-13~21）** | `web/` 13 页挂载 + mock 数据层 | 不改教材正文与 `app.js`，默认本地 mock 零云端写入 | 功能1~9 / 32 PASS |

> 说明：原件已有 `lastDm` 去重与 `startLiveSync()` 开头的 `stopLiveSync()` 防叠加，本期不重复造轮子，仅补失败降级（与 D3 §3.1 结论一致）。

## 六、实测证据（任务 B）

**验证命令**（在 `05-实施成果/` 执行）：

```bash
node --check src/classflow.js
node --check src/classflow-cloud.js
node tests/verify.cjs                 # 23 PASS / 0 FAIL
node --check web/html教材/classflow.js
node --check web/html教材/classflow-cloud.js
node --check web/html教材/classflow-cloud-mock.js
node tests/verify_web.cjs             # 32 PASS / 0 FAIL
```

**真实结果**：

- `node --check` 改动版与原件及 `web/` 三个 JS 全部 **OK**；
- `node tests/verify.cjs` → **PASS 23 / FAIL 0**（完整输出见 `evidence/verify-output.txt`）；
- `node tests/verify_web.cjs` → **PASS 32 / FAIL 0**（完整输出见 `evidence/verify-web-output.txt`），两套脚本合计 **55 PASS / 0 FAIL**；
- `verify.cjs` 用 `vm` 加载**真实改动源文件**、注入 DOM/localStorage/云端 SDK mock，覆盖 A1 六项、A5 十二项、FR10 两项；`verify_web.cjs` 覆盖 13 页挂载、F1–F9 九项功能、42501 隔离、判重与合规红线；
- 入仓产物落盘 `data/classrooms/TEST-20261218-20261218/`，抽检无完整学号与姓名明文。

**发现并修复的真实缺陷**（计入 D6 缺陷报告 DEF-01/DEF-02）：

1. DEF-01：原件 `confirmImport()` 对重复学号静默跳过、无行号提示，不满足 US-1 AC1 —— 已补行号明细。
2. DEF-02：原件 `poll()` 的 `.catch(function(){})` 静默吞错，弱网失败无提示 —— 已补失败计数与降级回调。
3. 验证脚本调试期间修正 3 处 `verify.cjs` 与 4 处 `verify_web.cjs` 自身错误（断言正则、教师身份发题、mock 表名前缀、名单 JSON 空模板结构等），非源文件缺陷，如实记录。

**v1.0 五类功能回归**：改动版保留名单导入、考勤标记、上传、弹幕、练习全部入口与导出 API（`parseText/guessMapping/rosterJson/getRoster`），回归检查项见 D6。

## 七、数据留存与合规声明

- **测试边界**：全部验证使用本地 mock 与测试课堂号 `TEST-20261218`，**未对线上云端生产数据执行任何写入/删除**；原件 `putOnline` 指向 `DSDH-Python/ISAD` 的上传路径本期未触发；教材演示默认零云端请求。
- **凭据**：源码与提交物中**不含任何 PAT / 云端密钥**；原件 `publishableKey` 为公开分发配置（README 明示可随静态站点分发），非私密凭据。
- **隐私**：入仓文本学号统一脱敏（SHA-256 前 8 位 + 后四位，浏览器无同步 SHA 时用 FNV-1a 兜底并记入 `meta.mask_version`），无姓名与联系方式。
- **AI 辅助**：本改动由 AI 辅助生成并经人工核验（含 7 处测试脚本纠错、2 项真实缺陷定位），人机分工与交互记录见 D8 `08-AI交互过程证明.md`。
