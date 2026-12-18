[CHANGELOG.md](https://github.com/user-attachments/files/36541928/CHANGELOG.md)# 05 · 实施成果

> **阶段五（Week 15，建议 90 分钟）｜对应教材第 8 章｜分值 25 分**
>
> **上游**：D3 总体设计（接口 1–14）、D4 详细设计（数据/时序/界面/安全）
>
> **本期实施项**：任务 A 任选 2 项 —— **A1 名单导入健壮性** + **A5 自拟（课堂数据入仓 + 可复现随机点名 + 防重复作答）**，对齐上周选题映射，不超范围。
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
│   ├── classflow.js                # A1 + A5（搜索 CF5- 定位改动）
│   └── classflow-cloud.js          # A5 判重 + FR10 可靠性（搜索 CF5- 定位）
├── patches/                        # 对原件的真实 unified diff 补丁
│   ├── A1-A5-classflow.patch
│   └── A5-poll-classflow-cloud.patch
├── tests/verify.cjs                # 自动化验证脚本（vm 加载真实源文件）
├── data/classrooms/TEST-20261218-20261218/   # 入仓产物样例（测试课堂号）
│   └── roster/attendance/danmaku/questions/answers/random_call/meta.json
└── evidence/verify-output.txt      # 真实运行输出（23 PASS / 0 FAIL）
```

## 二、与 v1.0 原件的衔接方式

- `src/` 两个文件**保留原件全部结构**（IIFE、CFG、状态、五类功能入口、导出对象），只做增量改动，改动处统一用注释 `CF5-` 标记，可直接整文件替换原 `classflow.js` / `classflow-cloud.js`。
- `patches/` 的 diff 由 `diff -u baseline/... src/...` 生成，判卷人可逐行核对改动范围。
- `baseline/` 保留原件，证明改动可追溯、不破坏原系统。

## 三、项 A1：名单导入健壮性（8 分）

| 验收点（任务书 A1） | 原件行为 | 改动落点（`CF5-A1`） | 证据 |
|---|---|---|---|
| 重复学号检测并高亮 | `confirmImport()` 静默 `return`，无提示 | 带行号 `第 N 行学号重复（sid）` 写入 `导入汇总.问题明细` 并在导入弹窗显示 | verify A1-4 |
| 非法学号行号提示 | 无校验 | `isValidStudentId()` 正则 `^\d{8,12}$`，失败记 `第 N 行学号格式非法` | verify A1-1/A1-3 |
| 专业缺省填「未填写」并标注 | 专业为空直接存空串 | 填「未填写」+ 记录 `专业缺省` 标记，名单行显示 `专业缺省` 标签 | verify A1-5 |
| 成功/跳过汇总 | 仅 `已导入 N 条` | 弹窗显示「成功 N 行 / 跳过 M 行」及问题明细 | verify A1-6 |

## 四、项 A5：课堂数据入仓 + 公平性增强（8 分）

| 功能（对应需求） | 改动落点 | 实现要点 | 证据 |
|---|---|---|---|
| 学号脱敏（FR-04） | `CF5-A5 maskStudentId()` | SHA-256 前 8 位 + 后四位；非法返回 INVALID | A5-1/A5-2 |
| 可复现随机点名（FR-05） | `CF5-A5 randomCall(seed, ids, n)` | 固定排序 + LCG(1664525,1013904223) | A5-3/A5-4 |
| 防重复作答（FR-06） | `CF5-A5 submitAnswer()` | 按原件 `(question_id, display_name)` 先查后插，重复抛错 | A5-5~A5-8 |
| 答题统计（FR-12 设计） | 原件 `showStats()` | 补空状态（无作答显示"暂无作答"而非报错） | 改动版源码 |
| 课堂数据入仓（FR-01~04） | `CF5-A5 archiveClassroom()` | 生成 7 个脱敏 JSON 文本 | A5-9~A5-12 |
| 轮询可靠性（FR-10，Should） | `CF5-FR10 poll()` | 连续 3 次失败计数 + 降级回调（原件 catch 静默） | FR10-1/FR10-2 |

> 说明：原件已有 `lastDm` 去重与 `startLiveSync()` 开头的 `stopLiveSync()` 防叠加，本期不重复造轮子，仅补失败降级（与 D3 §3.1 结论一致）。

## 五、实测证据（任务 B）

**验证命令**（在 `05-实施成果/` 执行）：

```bash
node --check src/classflow.js
node --check src/classflow-cloud.js
node tests/verify.cjs
```

**真实结果**：

- `node --check` 改动版与原件 4 个文件全部 **OK**；
- `node tests/verify.cjs` → **PASS 23 / FAIL 0**（完整输出见 `evidence/verify-output.txt`）；
- 验证脚本用 `vm` 加载**真实改动源文件**、注入 DOM/localStorage/云端 SDK mock，覆盖 A1 六项、A5 十二项、FR10 两项；
- 入仓产物落盘 `data/classrooms/TEST-20261218-20261218/`，抽检无完整学号与姓名明文。

**发现并修复的真实缺陷**（计入 D6 缺陷报告 DEF-01/DEF-02）：

1. DEF-01：原件 `confirmImport()` 对重复学号静默跳过、无行号提示，不满足 US-1 AC1 —— 已补行号明细。
2. DEF-02：原件 `poll()` 的 `.catch(function(){})` 静默吞错，弱网失败无提示 —— 已补失败计数与降级回调。
3. 验证脚本调试期间修正 3 处测试脚本自身错误（断言正则、教师身份发题、mock 表名前缀），非源文件缺陷，如实记录。

**v1.0 五类功能回归**：改动版保留名单导入、考勤标记、上传、弹幕、练习全部入口与导出 API（`parseText/guessMapping/rosterJson/getRoster`），回归检查项见 D6。

## 六、数据留存与合规声明

- **测试边界**：全部验证使用本地 mock 与测试课堂号 `TEST-20261218`，**未对线上云端生产数据执行任何写入/删除**；原件 `putOnline` 指向 `DSDH-Python/ISAD` 的上传路径本期未触发。
- **凭据**：源码与提交物中**不含任何 PAT / 云端密钥**；原件 `publishableKey` 为公开分发配置（README 明示可随静态站点分发），非私密凭据。
- **隐私**：入仓文本学号统一脱敏（SHA-256 前 8 位 + 后四位），无姓名与联系方式。
- **AI 辅助**：本改动由 AI 辅助生成并经人工核验（含 3 处测试脚本纠错、2 项真实缺陷定位），人机分工与交互记录见 D8 `08-AI交互过程证明.md`。

- [Uploading CHANGEL# CHANGELOG · ISAD 期末上机 ClassFlow 优化

> 记录 Stage 5（Week 15）实施改动。格式遵循「改动文件 / 改动原因 / 验证命令 / 验证结果」四要素（任务书 §4.5-C）。
> 学号：2503408061　选题：课堂数据入仓 + 考核公平性增强（方向 1、2）
> **v2 基线校准**：本版基于教师发放的 v1.0 原件重做，改动以 `05-实施成果/patches/` 的真实 diff 为准。

---

[CHANGELOG.md](https://github.com/user-attachments/files/36541968/CHANGELOG.md)
# CHANGELOG · ISAD 期末上机 ClassFlow 优化

> 记录 Stage 5（Week 15）实施改动。格式遵循「改动文件 / 改动原因 / 验证命令 / 验证结果」四要素（任务书 §4.5-C）。
> 学号：2503408061　选题：课堂数据入仓 + 考核公平性增强（方向 1、2）
> **v2 基线校准**：本版基于教师发放的 v1.0 原件重做，改动以 `05-实施成果/patches/` 的真实 diff 为准。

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
- 详见各文档自评与 `自查报告.md`。

