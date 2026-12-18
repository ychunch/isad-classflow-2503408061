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
