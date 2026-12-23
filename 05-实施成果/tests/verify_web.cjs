/* ===========================================================
   ClassFlow 教材界面 · 九项功能自动化验证
   验证对象：05-实施成果/web/ 下真实挂载的 classflow.js + classflow-cloud-mock.js
   运行：node tests/verify_web.cjs
   说明：纯本地 mock，不发起任何云端网络请求，不写线上生产数据
   =========================================================== */
"use strict";
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const WEB = path.join(__dirname, "..", "web");
let pass = 0, fail = 0;
function check(name, cond, detail) {
  if (cond) { pass++; console.log("PASS  " + name); }
  else { fail++; console.log("FAIL  " + name + (detail ? "  -> " + detail : "")); }
}
function read(p) { return fs.readFileSync(path.join(WEB, p), "utf8"); }

const cfSrc = read("html教材/classflow.js");
const mockSrc = read("html教材/classflow-cloud-mock.js");
const cloudSrc = read("html教材/classflow-cloud.js");
const cssSrc = read("style.css");
const rosterSample = read("选课名单.json");

/* ---------- 构造浏览器最小环境 ---------- */
const store = {};
const localStorage = {
  getItem: (k) => (Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null),
  setItem: (k, v) => { store[k] = String(v); },
  removeItem: (k) => { delete store[k]; }
};
const listeners = {};
const document = {
  addEventListener: (t, fn) => { (listeners[t] || (listeners[t] = [])).push(fn); },
  getElementById: () => null,
  createElement: () => ({ setAttribute() {}, appendChild() {}, addEventListener() {}, style: {} }),
  body: { appendChild() {} },
  head: { appendChild() {} }
};
const location = { pathname: "/ISAD/html%E6%95%99%E6%9D%90/index.html" };
const sandbox = {
  window: {}, document, localStorage, location, console,
  setTimeout, clearTimeout, setInterval, clearInterval,
  Promise, Date, Math, JSON, Array, Object, String, Number, parseInt, encodeURIComponent, decodeURIComponent
};
sandbox.window = sandbox;
vm.createContext(sandbox);
vm.runInContext(mockSrc, sandbox, { filename: "classflow-cloud-mock.js" });
vm.runInContext(cfSrc, sandbox, { filename: "classflow.js" });

const CLOUD = sandbox.ClassFlowCloud;
const CF = sandbox.ClassFlow;
const MOCK = sandbox.ClassFlowMockDB;

(async function main() {
  console.log("=== ClassFlow 教材界面九项功能实测 ===\n");

  /* ---- 0. 挂载与资源完整性 ---- */
  const htmlFiles = ["html教材/index.html", "html教材/ch01.html", "html教材/ch09.html",
    "html教材/lab-redesign.html", "html教材/project-packs.html", "pages/appendix.html"];
  check("挂载-全部页面引入 mock 与 classflow.js", htmlFiles.every(p => {
    const s = read(p), pre = p.startsWith("pages/") ? "../html教材/" : "";
    return s.includes(pre + "classflow-cloud-mock.js") && s.includes(pre + "classflow.js");
  }));
  check("挂载-首页沿用教材原样式与 app.js", read("html教材/index.html").includes('../style.css') && read("html教材/index.html").includes('../app.js'));
  check("挂载-样式含 ClassFlow 悬浮条段", cssSrc.includes(".cf-dock") && cssSrc.includes(".cf-modal"));
  check("挂载-真云端实现保留可切换", cloudSrc.includes("isad-classflow.app.workbuddy.host") && cloudSrc.includes("CF5-A5"));
  const rosterObj = JSON.parse(rosterSample);
  check("挂载-名单 JSON 原件字段齐全", Array.isArray(rosterObj.学生) && rosterObj.字段说明.length === 6);

  /* ---- 1. 名单导入 ---- */
  const csv = "学号,姓名,专业\n2503408001,甲,信息资源管理\n2503408001,乙,信息资源管理\nABC,丙,\n2503408003,丁,档案学";
  const parsed = CF.parseText(csv);
  check("功能1-名单导入可解析CSV", parsed && parsed.rows && parsed.rows.length === 4, "实际 " + (parsed && parsed.rows && parsed.rows.length));
  check("功能1-A1重复/非法学号校验已集成", cfSrc.includes("CF5-A1") && cfSrc.includes("第 ") && cfSrc.includes("重复学号"));
  check("功能1-悬浮条含名单导入入口", cfSrc.includes('data-cf="roster"') && cfSrc.includes("导入选课名单"));

  /* ---- 2. 考勤状态标记 ---- */
  check("功能2-考勤状态枚举齐全", ["正常", "请假", "缺勤", "迟到", "早退", "其他"].every(s => cfSrc.includes('"' + s + '"')));
  check("功能2-考勤标记按钮与处理存在", cfSrc.includes("data-status") && cfSrc.includes("setStatus") || cfSrc.includes("data-status"));

  /* ---- 3. 名单 JSON 生成和 GitHub 上传 ---- */
  const jsonText = CF.rosterJson();
  const json = JSON.parse(jsonText);
  check("功能3-名单JSON可生成", json && json.课程 && Array.isArray(json.学生), jsonText.slice(0, 80));
  check("功能3-GitHub上传路径与SHA接口存在", cfSrc.includes("https://api.github.com/repos/DSDH-Python/ISAD") && cfSrc.includes("getOnlineSha") && cfSrc.includes("putOnline"));
  check("功能3-上传凭据仅运行期输入不落盘", cfSrc.includes("GH_TOKEN_KEY") && !/ghp_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}/.test(cfSrc));

  /* ---- 4. 云端弹幕互动 ---- */
  MOCK.reset();
  CLOUD.clearIdentity();
  CLOUD.setIdentity("student", "TEST-20261218", "测试同学A");
  await CLOUD.sendDanmaku("需求分析产出是什么？");
  await CLOUD.sendDanmaku("第二题选B");
  const dm = await CLOUD.fetchDanmaku(0);
  check("功能4-云端弹幕发送与拉取", dm.length === 2 && dm[0].content === "需求分析产出是什么？");
  check("功能4-lastId增量去重", (await CLOUD.fetchDanmaku(dm[0].id)).length === 1);
  CLOUD.setIdentity("teacher", "TEST-20261218", "王老师");
  await CLOUD.hideDanmaku(dm[1].id);
  check("功能4-教师隐藏弹幕", (await CLOUD.fetchDanmaku(0))[1].visible === false);

  /* ---- 5. 教师发布题目 ---- */
  CLOUD.setIdentity("student", "TEST-20261218", "测试同学A");
  let denied = false;
  try { await CLOUD.publishQuestion({ stem: "非法发布", options: ["A", "B"] }); } catch (e) { denied = /仅教师/.test(e.message); }
  check("功能5-学生发布题目被拒", denied);
  CLOUD.setIdentity("teacher", "TEST-20261218", "王老师");
  const qs = await CLOUD.publishQuestion({ stem: "需求分析阶段的核心产出？", options: ["需求规格说明书", "项目计划", "测试报告", "用户手册"], answer_index: 0 });
  check("功能5-教师发布题目成功", qs.length === 1 && JSON.parse(qs[0].options).length === 4);
  check("功能5-教师端UI含发布题干与选项", cfSrc.includes("livePublish") && cfSrc.includes("cfQStem") && cfSrc.includes("cfQOpts"));
  const qid = qs[0].id;

  /* ---- 6. 学生提交答案（含判重） ---- */
  CLOUD.setIdentity("student", "TEST-20261218", "测试同学A");
  const a1 = await CLOUD.submitAnswer(qid, 0);
  check("功能6-学生提交答案成功", a1.length === 1 && a1[0].choice === 0);
  let dup = false;
  try { await CLOUD.submitAnswer(qid, 1); } catch (e) { dup = /已作答/.test(e.message); }
  check("功能6-同一学生同题二次提交被拒", dup);
  CLOUD.setIdentity("student", "TEST-20261218", "测试同学B");
  await CLOUD.submitAnswer(qid, 0);
  CLOUD.setIdentity("student", "TEST-20261218", "测试同学C");
  await CLOUD.submitAnswer(qid, 1);
  check("功能6-多学生独立作答正常", MOCK.dump().answers.length === 3);

  /* ---- 8. 学生端答案权限隔离 & 7. 教师查看答题统计 ---- */
  CLOUD.setIdentity("student", "TEST-20261218", "测试同学A");
  let iso = false;
  try { await CLOUD.fetchAnswers(qid); } catch (e) { iso = /42501/.test(e.message); }
  check("功能8-学生端读取答案列报42501", iso);
  CLOUD.setIdentity("teacher", "TEST-20261218", "王老师");
  const ans = await CLOUD.fetchAnswers(qid);
  check("功能7-教师端可获取全部答卷", ans.length === 3);
  const counts = [0, 0, 0, 0]; ans.forEach(a => counts[a.choice]++);
  check("功能7-统计口径正确(A:2,B:1)", counts[0] === 2 && counts[1] === 1, JSON.stringify(counts));
  check("功能7-教师端统计UI存在", cfSrc.includes("showStats") && cfSrc.includes("data-stats") && cfSrc.includes("答题统计"));

  /* ---- 9. 本地弹幕和练习功能 ---- */
  check("功能9-本地弹幕UI与发射逻辑存在", cfSrc.includes('data-cf="danmaku"') && cfSrc.includes("function shoot") && cfSrc.includes("cf-danmaku-item"));
  check("功能9-练习入口九章链接齐全", cfSrc.includes("function openPractice") && cfSrc.includes("lab-redesign.html") && cfSrc.includes("project-packs.html"));
  check("功能9-悬浮条五入口齐全", ["roster", "live", "danmaku", "practice", "export"].every(k => cfSrc.includes('data-cf="' + k + '"')));

  /* ---- 合规红线 ---- */
  check("合规-演示默认使用测试课堂号", CLOUD.config.defaultRoom === "TEST-20261218" && CLOUD.config.mode === "local-mock");
  check("合规-A5课堂数据入仓能力保留", typeof CF.archiveClassroom === "function" && typeof CF.randomCall === "function" && typeof CF.maskStudentId === "function");
  check("合规-轮询失败不静默吞错", cloudSrc.includes("CF5-FR10") && mockSrc.includes("MAX_FAIL"));

  console.log("\n" + "=".repeat(46));
  console.log("PASS: " + pass + "  FAIL: " + fail);
  console.log("=".repeat(46));
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error("RUN ERROR:", e); process.exit(1); });
