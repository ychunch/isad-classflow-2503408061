/* ===========================================================
   ClassFlow 教材界面 · CF6 课堂平时分与弹幕身份匹配验证
   验证对象：05-实施成果/web/html教材/classflow.js + classflow-cloud-mock.js
   运行：node tests/verify_score.cjs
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
const cssSrc = read("style.css");

/* ---------- 构造浏览器最小环境 ---------- */
const store = {};
const localStorage = {
  getItem: (k) => (Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null),
  setItem: (k, v) => { store[k] = String(v); },
  removeItem: (k) => { delete store[k]; }
};
const sessionStorage = {
  getItem: () => null, setItem() {}, removeItem() {}
};
const listeners = {};
const document = {
  addEventListener(t, fn) { (listeners[t] || (listeners[t] = [])).push(fn); },
  getElementById: (id) => (id === "cfDock" ? null : {
    setAttribute() {}, addEventListener() {}, appendChild() {},
    classList: { toggle() {}, add() {}, remove() {} }, style: {}
  }),
  createElement: () => ({ setAttribute() {}, appendChild() {}, addEventListener() {}, style: {} }),
  body: { appendChild() {} }, head: { appendChild() {} }
};
const location = { pathname: "/ISAD/html%E6%95%99%E6%9D%90/index.html" };
const sandbox = {
  window: {}, document, localStorage, sessionStorage, location, console,
  setTimeout, clearTimeout, setInterval, clearInterval,
  Promise, Date, Math, JSON, Array, Object, String, Number, parseInt, RegExp,
  encodeURIComponent, decodeURIComponent
};
sandbox.window = sandbox;
vm.createContext(sandbox);
vm.runInContext(mockSrc, sandbox, { filename: "classflow-cloud-mock.js" });
vm.runInContext(cfSrc, sandbox, { filename: "classflow.js" });

const CLOUD = sandbox.ClassFlowCloud;
const CF = sandbox.ClassFlow;
const MOCK = sandbox.ClassFlowMockDB;

(async function main(){
  console.log("=== CF6 课堂平时分与弹幕身份匹配实测 ===\n");

  /* ---- 0. 规则常量与基础分 ---- */
  check("规则-基础分30分、满分60分", CF.scoreBase === 30 && CF.scoreCap === 60);
  check("规则-五项分值齐全", CF.scoreRules.correct_dm.delta === 0.5 &&
    CF.scoreRules.signin.delta === 0.5 && CF.scoreRules.signout.delta === 0.5 &&
    CF.scoreRules.late.delta === -0.5 && CF.scoreRules.early.delta === -0.5);

  /* ---- 1. 导入名单并建立身份匹配 ---- */
  const csv = "学号,姓名,专业\n2503408001,甲,信息资源管理\n2503408002,乙,档案学\n2503408003,丙,信息资源管理";
  const parsed = CF.parseText(csv);
  const idx = {};
  parsed.header.forEach((h, i) => { idx[h] = i; });
  const roster = { 课程:"信息系统分析与设计", 更新时间:"", 学生: parsed.rows.map((r,i)=>({
    序号:i+1, 学号:r[idx["学号"]], 姓名:r[idx["姓名"]], 专业:r[idx["专业"]] || "", 状态:"正常", 备注:""
  })) };
  localStorage.setItem("isad_classflow_roster_v1", JSON.stringify(roster));
  /* 重新加载并触发 DOMContentLoaded，以读取已导入名单 */
  listeners.DOMContentLoaded = [];
  vm.runInContext(cfSrc, sandbox, { filename: "classflow.js(reload)" });
  (listeners.DOMContentLoaded || []).forEach(fn => fn());
  const CF2 = sandbox.ClassFlow;
  check("名单-已导入3人", CF2.getRoster().学生.length === 3);
  check("匹配-按姓名+学号定位学生", CF2.findStudent("甲", "2503408001").学号 === "2503408001");
  check("匹配-显示姓名与学号后四位", CF2.senderDisplay({nickname:"甲", student_id:"2503408001"}) === "甲（8001）");
  check("匹配-未匹配名单有明确标记", /未匹配名单/.test(CF2.senderDisplay({nickname:"路人"})));

  /* ---- 2. 弹幕与发送人绑定 ---- */
  MOCK.reset();
  CLOUD.clearIdentity();
  CLOUD.setIdentity("student", "TEST-20261218", "甲", "2503408001");
  const sent = await CLOUD.sendDanmaku("这道题选 A，需求规格说明书");
  check("弹幕-记录含发送人学号与姓名", sent[0].student_id === "2503408001" && sent[0].nickname === "甲");
  const dmRows = await CLOUD.fetchDanmaku(0);
  check("弹幕-拉取保留发送人身份", dmRows.length === 1 && dmRows[0].sender_name === "甲");

  /* ---- 3. 正确弹幕 +0.5 ---- */
  CLOUD.setIdentity("teacher", "TEST-20261218", "王老师", "");
  const qs = await CLOUD.publishQuestion({ stem:"需求分析阶段的核心产出？",
    options:["需求规格说明书","项目计划","测试报告","用户手册"], answer_index:0 });
  const q = qs[0];
  const g1 = CF2.gradeCorrectDanmaku(dmRows[0], q);
  check("正确弹幕-命中正确选项文本加0.5", g1.ok === true && g1.score === 30.5, JSON.stringify(g1));
  const g2 = CF2.gradeCorrectDanmaku(dmRows[0], q);
  check("正确弹幕-同一条不重复加分", g2.ok === false && CF2.scoreOf("甲") === 30.5);

  /* 选项字母命中 */
  CLOUD.setIdentity("student", "TEST-20261218", "乙", "2503408002");
  const s2 = await CLOUD.sendDanmaku("我选 A");
  const g3 = CF2.gradeCorrectDanmaku(s2[0], q);
  check("正确弹幕-命中正确选项字母加0.5", g3.ok === true && CF2.scoreOf("乙") === 30.5);

  /* 错误弹幕不计分 + 未匹配名单不计分 */
  CLOUD.setIdentity("student", "TEST-20261218", "丙", "2503408003");
  const s3 = await CLOUD.sendDanmaku("我选 C");
  const g4 = CF2.gradeCorrectDanmaku(s3[0], q);
  check("正确弹幕-错误内容不计分", g4.ok === false && CF2.scoreOf("丙") === 30);
  CLOUD.setIdentity("student", "TEST-20261218", "旁听生", "");
  const s4 = await CLOUD.sendDanmaku("选 A");
  const g5 = CF2.gradeCorrectDanmaku(s4[0], q);
  check("正确弹幕-未匹配名单不计分", g5.ok === false && !/旁听生/.test(localStorage.getItem("isad_classflow_score_v1") || ""));

  /* ---- 4. 签到 +0.5 / 签退 +0.5 ---- */
  const stuA = CF2.getRoster().学生[0], stuB = CF2.getRoster().学生[1];
  const inA = CF2.addScore(stuA, "signin", "课堂签到", "att:TEST-20261218:2026-12-25:signin");
  check("签到-加0.5分", inA.ok === true && CF2.scoreOf("甲") === 31);
  const inA2 = CF2.addScore(stuA, "signin", "课堂签到", "att:TEST-20261218:2026-12-25:signin");
  check("签到-重复签到不重复加分", inA2.ok === false && CF2.scoreOf("甲") === 31);
  const outA = CF2.addScore(stuA, "signout", "课堂签退", "att:TEST-20261218:2026-12-25:signout");
  check("签退-加0.5分", outA.ok === true && CF2.scoreOf("甲") === 31.5);

  /* ---- 5. 迟到 / 早退各扣 0.5 ---- */
  const lateB = CF2.addScore(stuB, "late", "考勤状态：迟到", "status:att:TEST-20261218:2026-12-25:status-迟到");
  check("迟到-扣0.5分", lateB.ok === true && CF2.scoreOf("乙") === 30);
  const earlyB = CF2.addScore(stuB, "early", "考勤状态：早退", "status:att:TEST-20261218:2026-12-25:status-早退");
  check("早退-再扣0.5分", earlyB.ok === true && CF2.scoreOf("乙") === 29.5);
  const lateB2 = CF2.addScore(stuB, "late", "考勤状态：迟到", "status:att:TEST-20261218:2026-12-25:status-迟到");
  check("迟到-同日重复标记不重复扣", lateB2.ok === false && CF2.scoreOf("乙") === 29.5);

  /* ---- 6. 上限 60 / 下限 0 封顶 ---- */
  for(let i=0;i<80;i++){
    CF2.addScore(stuA, "correct_dm", "压测+" + i, "cap:" + i);
  }
  check("满分-加分封顶60分", CF2.scoreOf("甲") === 60, "实际 " + CF2.scoreOf("甲"));
  const stuC = CF2.getRoster().学生[2];
  for(let i=0;i<80;i++){
    CF2.addScore(stuC, "late", "压测-" + i, "floor:" + i);
  }
  check("下限-扣分不低于0分", CF2.scoreOf("丙") === 0, "实际 " + CF2.scoreOf("丙"));

  /* ---- 7. 界面与样式契约 ---- */
  check("界面-名单表含签到签退与平时分列", cfSrc.includes("签到 / 签退") && cfSrc.includes("<th>平时分</th>") &&
    cfSrc.includes('data-in="') && cfSrc.includes('data-out="') && cfSrc.includes('data-score="'));
  check("界面-教师端含判为正确按钮与发送人显示", cfSrc.includes("data-correct=") && cfSrc.includes("senderDisplay(r)") &&
    cfSrc.includes("判为正确 +0.5"));
  check("界面-进入课堂支持从名单选择姓名", cfSrc.includes('list="cfLiveNames"') && cfSrc.includes("cfLiveNames"));
  check("界面-规则说明与积分明细入口齐全", cfSrc.includes("基础 <b>30</b> 分") && cfSrc.includes("满分 <b>60</b> 分") &&
    cfSrc.includes("openScorePanel") && cfSrc.includes("signAllIn") && cfSrc.includes("signAllOut"));
  check("样式-积分专用样式已载入", cssSrc.includes(".cf-score-rule") && cssSrc.includes(".cf-dm-grade") && cssSrc.includes(".cf-mini"));
  check("合规-仍为本地mock零线上写入", CLOUD.config.mode === "local-mock" && CLOUD.config.defaultRoom === "TEST-20261218");

  console.log("\n" + "=".repeat(46));
  console.log("PASS: " + pass + "  FAIL: " + fail);
  console.log("=".repeat(46));
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error("RUN ERROR:", e); process.exit(1); });
