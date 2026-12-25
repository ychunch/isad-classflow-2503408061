/* ===========================================================
   ClassFlow · 《信息系统分析与设计》课堂悬浮条
   功能：名单导入 / 考勤状态标记 / 选课名单.json 生成 · 弹幕 · 练习入口
   依赖：无（原生 JS）；样式见 style.css 末尾 ClassFlow 段

   【Stage 5 改动版 v2】—— 基于教师发放原件逐行增量修改
   改动点（搜索 "CF5-" 定位）：
     CF5-A1 名单健壮性：confirmImport 增加重复学号/非法学号行号提示、专业缺省、成功/跳过汇总
     CF5-A5 课堂入仓：新增 maskStudentId / randomCall / archiveClassroom（挂载到 window.ClassFlow 供自动化检查）
   【CF6 课堂过程性评价增强】
     CF6-SCORE 弹幕与发送人匹配、正确弹幕 +0.5、签到 +0.5、签退 +0.5、
                迟到 -0.5、早退 -0.5；平时分基础 30 分、满分 60 分（下限 0）。
   未改动：名单解析、考勤标记、上传、弹幕、练习五类 v1.0 功能入口。
   约束：不写线上生产数据；PAT 仅运行期输入，不落在提交物。
   =========================================================== */
(function(){
  "use strict";

  var STORE_KEY  = "isad_classflow_roster_v1";
  var SCORE_KEY  = "isad_classflow_score_v1";
  var SESSION_KEY = "isad_classflow_prompted_v1";
  var ROSTER_URL = "../%E9%80%89%E8%AF%BE%E5%90%8D%E5%8D%95.json";
  var REPO_FILE = "选课名单.json";
  var XLSX_LIB = "../vendor/xlsx.full.min.js";
  var DB_NAME = "isad-classflow";
  var GH_API = "https://api.github.com/repos/DSDH-Python/ISAD";
  var GH_BRANCH = "main";
  var GH_TOKEN_KEY = "isad_classflow_github_token_v1";
  var STATUS = ["正常", "请假", "缺勤", "迟到", "早退", "其他"];
  var STATUS_CODE = {"正常":"normal", "请假":"leave", "缺勤":"absent", "迟到":"late", "早退":"early", "其他":"other"};
  var SEEDS = [
    "欢迎来到《信息系统分析与设计》课堂",
    "ClassFlow 弹幕已开启，请文明发言",
    "有疑问可以课后在课程仓库提 Issue",
    "第 1—9 章实验共用同一项目主线",
    "记得保存学习进度与练习证据"
  ];

  var state = {
    roster: {课程:"信息系统分析与设计", 更新时间:"", 学生:[]},
    modal: null,
    lastFocus: null,
    toastTimer: null,
    danmakuOn: false,
    danmakuTimer: null,
    rosterView: {filter:"全部", keyword:""},
    xlsxPromise: null,
    githubToken: "",
    live: {dmStop:null, qStop:null, lastDm:0, lastQ:0, currentQ:0, dmList:[]},
    score: {records:[]}
  };

  /* ---------------- CF6-SCORE 课堂积分规则与身份匹配 ---------------- */
  var SCORE_BASE = 30, SCORE_CAP = 60, SCORE_FLOOR = 0, SCORE_STEP = 0.5;
  var SCORE_RULES = {
    correct_dm: {delta:  0.5, label: "正确弹幕", desc: "发一条正确弹幕 +0.5"},
    signin:     {delta:  0.5, label: "签到",     desc: "签到 +0.5"},
    signout:    {delta:  0.5, label: "签退",     desc: "签退 +0.5"},
    late:       {delta: -0.5, label: "迟到",     desc: "迟到 -0.5"},
    early:      {delta: -0.5, label: "早退",     desc: "早退 -0.5"}
  };
  function loadScore(){
    try {
      var o = JSON.parse(localStorage.getItem(SCORE_KEY) || "null");
      if(o && Array.isArray(o.records)) return o;
    } catch(e){}
    return {records:[]};
  }
  function saveScore(){
    try { localStorage.setItem(SCORE_KEY, JSON.stringify(state.score)); } catch(e){}
  }
  function scoreRound(v){ return Math.round(v * 10) / 10; }
  function scoreOf(name){
    var total = SCORE_BASE;
    state.score.records.forEach(function(r){
      if(r.student === name) total += Number(r.delta) || 0;
    });
    return scoreRound(Math.max(SCORE_FLOOR, Math.min(SCORE_CAP, total)));
  }
  function scoreRecordsOf(name){
    return state.score.records.filter(function(r){ return r.student === name; });
  }
  function findStudent(name, sid){
    var list = (state.roster && state.roster.学生) || [];
    if(sid){
      for(var i=0;i<list.length;i++) if(String(list[i].学号) === String(sid)) return list[i];
    }
    var n = trim(name);
    if(!n) return null;
    for(var j=0;j<list.length;j++) if(trim(list[j].姓名) === n) return list[j];
    for(var k=0;k<list.length;k++) if(trim(list[k].学号) === n) return list[k];
    return null;
  }
  function senderDisplay(identity){
    if(!identity) return "未知";
    var s = findStudent(identity.nickname, identity.student_id);
    if(s) return s.姓名 + "（" + shortId(s.学号) + "）";
    return identity.nickname + "（未匹配名单）";
  }
  function shortId(id){
    var v = String(id || "");
    return v.length >= 4 ? v.slice(-4) : v;
  }
  function addScore(student, rule, note, ref){
    if(!SCORE_RULES[rule]) return {ok:false, reason:"未知规则"};
    var s = typeof student === "object" ? student : findStudent(student);
    if(!s) return {ok:false, reason:"弹幕发送人未匹配名单，无法计分"};
    var key = String(s.学号 || s.姓名) + "|" + rule + "|" + (ref || "");
    var dup = state.score.records.some(function(r){ return r.key === key; });
    if(dup) return {ok:false, reason:"该项已计分，不重复加分/扣分", score:scoreOf(s.姓名)};
    var ruleObj = SCORE_RULES[rule];
    var rec = {
      key: key, student: s.姓名, sid: String(s.学号 || ""), rule: rule,
      label: ruleObj.label, delta: ruleObj.delta, note: trim(note || ""),
      ts: new Date().toLocaleString("zh-CN")
    };
    state.score.records.push(rec);
    saveScore();
    return {ok:true, record:rec, score:scoreOf(s.姓名)};
  }
  /* 正确弹幕判定：① 教师端一键确认；② 命中当前题正确选项文本/字母自动判定 */
  function gradeCorrectDanmaku(row, question){
    if(!row || !question) return {ok:false, reason:"无弹幕或题目上下文"};
    var key = "dm:" + (row.room || cloud().config.defaultRoom) + ":" + row.id;
    var sender = findStudent(row.nickname, row.student_id || row.sender_id);
    if(!sender) return {ok:false, reason:"发送人未匹配名单"};
    var opts = parseOptions(question.options);
    var ansIdx = parseInt(question.answer_index, 10);
    var correctText = opts[ansIdx] != null ? trim(opts[ansIdx]) : "";
    var letter = "ABCD"[ansIdx] || "";
    var content = trim(row.content);
    var hit = (correctText && content.indexOf(correctText) > -1) ||
      (letter && new RegExp("(^|[^A-Za-z])" + letter + "([^A-Za-z]|$)").test(content));
    if(!hit) return {ok:false, reason:"未命中正确弹幕判定"};
    return addScore(sender, "correct_dm", "弹幕#" + row.id + "：" + content.slice(0, 40), key);
  }
  function attendanceRef(kind){
    var id = liveIdentity();
    var room = (id && id.room) || cloud().config.defaultRoom;
    return "att:" + room + ":" + new Date().toISOString().slice(0, 10) + ":" + kind;
  }
  function hasAttendance(s, rule){
    var ref = attendanceRef(rule);
    return state.score.records.some(function(r){ return r.student === s.姓名 && r.rule === rule && r.key.indexOf(ref) > -1; });
  }
  function signStudent(s, rule){
    var r = addScore(s, rule, rule === "signin" ? "课堂签到" : "课堂签退", attendanceRef(rule));
    if(r.ok) toast(s.姓名 + " " + SCORE_RULES[rule].label + " " + SCORE_RULES[rule].delta + " 分 → 平时分 " + r.score);
    else toast(s.姓名 + "：" + r.reason, "warn");
    return r;
  }
  function dmScoreKey(r){
    return "dm:" + (r.room || (cloud() && cloud().config.defaultRoom) || "TEST-20261218") + ":" + r.id;
  }
  function isDmGraded(r){
    var key = dmScoreKey(r);
    return state.score.records.some(function(x){ return x.key === key; });
  }

  function cloud(){ return window.ClassFlowCloud || null; }

  /* ---------------- 通用工具 ---------------- */
  function esc(v){
    return String(v == null ? "" : v)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }
  function trim(v){ return String(v == null ? "" : v).trim(); }
  function byId(id){ return document.getElementById(id); }
  function baseHref(){
    try { return decodeURIComponent(location.pathname).indexOf("html教材") > -1 ? "" : "../html教材/"; }
    catch(e){ return ""; }
  }
  function isHomepage(){
    return /index\.html$/.test(location.pathname) && decodeURIComponentSafe(location.pathname).indexOf("html教材") > -1;
  }
  function decodeURIComponentSafe(s){
    try { return decodeURIComponent(s); } catch(e){ return s; }
  }
  function toast(msg, type){
    var t = byId("cfToast");
    if(!t){
      t = document.createElement("div");
      t.id = "cfToast";
      t.className = "cf-toast";
      t.setAttribute("role", "status");
      t.setAttribute("aria-live", "polite");
      document.body.appendChild(t);
    }
    t.textContent = msg;
    t.className = "cf-toast show" + (type ? " " + type : "");
    clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(function(){ t.className = "cf-toast"; }, 3200);
  }

  /* CF5-A5：学号脱敏 —— SHA-256 前8位 + 后四位，Node 用 crypto，浏览器无同步SHA则用 FNV-1a 兜底（口径写入 meta.mask_version） */
  var MASK_VERSION = "sha256-8";
  function maskStudentId(id){
    var raw = String(id == null ? "" : id).trim();
    if(!isValidStudentId(raw)) return "INVALID";
    var hex = "";
    try {
      if(typeof require === "function"){ var crypto = require("crypto"); hex = crypto.createHash("sha256").update(raw).digest("hex"); }
    } catch(e){ hex = ""; }
    if(!hex){
      var h = 2166136261 >>> 0;
      for(var i = 0; i < raw.length; i++){ h ^= raw.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
      hex = ("00000000" + h.toString(16)).slice(-8).repeat(4);
      MASK_VERSION = "fnv1a-8";
    } else { MASK_VERSION = "sha256-8"; }
    return hex.slice(0, 8) + "-" + raw.slice(-4);
  }

  /* CF5-A5：可复现随机点名 —— 固定排序 + LCG，同种子同名单结果一致（NFR-06） */
  function randomCall(seed, studentIds, count){
    var arr = studentIds.slice().sort();
    var state2 = (Number(seed) || 0) >>> 0;
    var pool = arr.slice(), picked = [];
    var k = Math.min(count, pool.length);
    for(var j = 0; j < k; j++){
      state2 = (Math.imul(state2, 1664525) + 1013904223) >>> 0;
      var idx = state2 % pool.length;
      picked.push(pool[idx]);
      pool.splice(idx, 1);
    }
    return picked;
  }

  /* CF5-A5：课堂数据归档到仓库文本 —— 生成 7 个 JSON 文本（filename -> text），不写线上 */
  function archiveClassroom(roomId, data){
    data = data || {};
    var ts = new Date().toISOString();
    var roster = data.roster || state.roster.学生 || [];
    function wrap(records){ return {room_id: roomId, archived_at: ts, mask_version: MASK_VERSION, records: records}; }
    function J(o){ return JSON.stringify(o, null, 2) + "\n"; }
    var files = {
      "roster.json": J(wrap(roster.map(function(s){
        return {student_mask: maskStudentId(s.学号), major: s.专业 || "未填写", status: s.状态 || "正常"};
      }))),
      "attendance.json": J(wrap((data.attendance || []).map(function(a){
        return {student_mask: maskStudentId(a.学号), status: a.状态, remark: a.备注 || ""};
      }))),
      "danmaku.json": J(wrap((data.danmaku || []).map(function(d){
        return {id: d.id, student_mask: maskStudentId(d.学号 || d.nickname), content: d.content, ts: d.ts || ts};
      }))),
      "questions.json": J(wrap((data.questions || []).map(function(q){
        return {qid: q.qid || q.id, stem: q.stem, options: q.options, correct_option: q.correct_option != null ? q.correct_option : ""};
      }))),
      "answers.json": J(wrap((data.answers || []).map(function(a){
        return {qid: a.qid || a.question_id, student_mask: maskStudentId(a.学号 || a.display_name), option: a.option != null ? a.option : a.choice, duplicate: !!a.duplicate};
      })))
    };
    if(data.randomCall){
      files["random_call.json"] = J(wrap({
        seed: data.randomCall.seed,
        algorithm: "LCG(1664525,1013904223) + 固定排序",
        picked: data.randomCall.picked.map(function(s){ return maskStudentId(s); })
      }));
    }
    var names = Object.keys(files).sort();
    files["meta.json"] = J({room_id: roomId, archived_at: ts, mask_version: MASK_VERSION, files: names,
      note: "本地/测试仓库归档产物；学号脱敏，未写线上生产数据"});
    return files;
  }

  /* ---------------- 名单解析 ---------------- */
  function detectDelimiter(line){
    var s = String(line || "");
    var tabs = (s.match(/\t/g) || []).length;
    var commas = (s.match(/,/g) || []).length;
    var cn = (s.match(/，/g) || []).length;
    var semi = (s.match(/;/g) || []).length;
    var best = null, max = 0;
    if(tabs > max){ best = "\t"; max = tabs; }
    if(commas > max){ best = ","; max = commas; }
    if(cn > max){ best = "，"; max = cn; }
    if(semi > max){ best = ";"; max = semi; }
    return best;
  }
  function parseCsvLine(line){
    var out = [], cur = "", quoted = false;
    for(var i = 0; i < line.length; i++){
      var c = line.charAt(i);
      if(c === '"'){
        if(quoted && line.charAt(i + 1) === '"'){ cur += '"'; i++; }
        else quoted = !quoted;
      }else if(c === "," && !quoted){
        out.push(cur.trim()); cur = "";
      }else cur += c;
    }
    out.push(cur.trim());
    return out;
  }
  function splitLine(line, delim){
    if(delim === null) return line.trim().split(/\s{2,}/).map(trim);
    if(delim === ",") return parseCsvLine(line);
    return line.split(delim).map(trim);
  }
  function pick(o, keys){
    for(var i = 0; i < keys.length; i++){
      var v = o[keys[i]];
      if(v !== undefined && v !== null && v !== "") return v;
    }
    return "";
  }
  function normalizeData(data){
    var arr = Array.isArray(data) ? data : ((data && (data.学生 || data.students || data.data)) || []);
    if(!Array.isArray(arr)) return [];
    return arr.map(function(o){
      return {
        序号: pick(o, ["序号", "no", "NO", "index", "order"]),
        学号: pick(o, ["学号", "studentId", "student_id", "sid", "id", "ID"]),
        姓名: pick(o, ["姓名", "name", "Name"]),
        专业: pick(o, ["专业", "major", "Major", "院系"]),
        状态: pick(o, ["状态", "status", "statusText"]),
        备注: pick(o, ["备注", "note", "remark"])
      };
    });
  }
  function parseRosterText(text){
    var t = String(text || "").trim();
    if(!t) return {header:[], rows:[], hasHeader:false};
    if(t.charAt(0) === "[" || t.charAt(0) === "{"){
      var data;
      try { data = JSON.parse(t); }
      catch(e){ throw new Error("JSON 解析失败：" + e.message); }
      var arr = normalizeData(data);
      if(!arr.length) throw new Error("JSON 中没有读到学生记录");
      var keys = ["序号", "学号", "姓名", "专业", "状态", "备注"];
      return {
        header: keys,
        rows: arr.map(function(s){ return keys.map(function(k){ return s[k] || ""; }); }),
        hasHeader: true,
        json: true
      };
    }
    var lines = t.split(/\r?\n/).filter(function(l){ return l.trim(); });
    var delim = detectDelimiter(lines[0]);
    var matrix = lines.map(function(l){ return splitLine(l, delim); });
    var width = 0;
    matrix.forEach(function(r){ if(r.length > width) width = r.length; });
    if(width > 12) width = 12;
    matrix.forEach(function(r){ while(r.length < width) r.push(""); });
    var hasHeader = matrix[0].some(function(c){
      return /学号|姓名|专业|序号|student|name|major|^id$|^no\.?$/i.test(trim(c));
    });
    var header = hasHeader ? matrix[0].slice(0, width) : [];
    if(!hasHeader){ for(var i = 0; i < width; i++) header.push("第" + (i + 1) + "列"); }
    var rows = hasHeader ? matrix.slice(1) : matrix;
    return {header:header, rows:rows, hasHeader:hasHeader, delimiter:delim};
  }
  function guessMapping(parsed){
    var g = {};
    var patterns = {
      学号: /学号|student\s*id|^id$|^sno$|^no\./i,
      姓名: /姓名|名字|^name$/i,
      专业: /专业|major|院系/i,
      状态: /状态|考勤|status/i,
      备注: /备注|说明|note|remark/i,
      序号: /序号|^no\.?$|编号|index|序/i
    };
    ["学号", "姓名", "专业", "状态", "备注", "序号"].forEach(function(k){
      for(var i = 0; i < parsed.header.length; i++){
        if(g[k] === undefined && patterns[k].test(trim(parsed.header[i]))) g[k] = i;
      }
    });
    if(!parsed.hasHeader){
      if(parsed.header.length >= 4){ g.序号 = 0; g.学号 = 1; g.姓名 = 2; g.专业 = 3; }
      else if(parsed.header.length === 3){ g.学号 = 0; g.姓名 = 1; g.专业 = 2; }
      else if(parsed.header.length === 2){ g.学号 = 0; g.姓名 = 1; }
    }
    return g;
  }

  /* ---------------- 存取与 JSON ---------------- */
  function loadLocal(){
    try {
      var raw = localStorage.getItem(STORE_KEY);
      var data = raw ? JSON.parse(raw) : null;
      return data && Array.isArray(data.学生) ? data : null;
    } catch(e){ return null; }
  }
  function saveLocal(){
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(state.roster));
      return true;
    } catch(e){
      toast("本机存储不可用，状态可能无法保留", "warn");
      return false;
    }
  }
  function hasRoster(){ return state.roster.学生.length > 0; }
  function rosterJson(){
    return JSON.stringify({
      课程: state.roster.课程 || "信息系统分析与设计",
      更新时间: state.roster.更新时间 || "",
      学生: state.roster.学生.map(function(s){
        return {
          序号: Number(s.序号) || 0,
          学号: String(s.学号 || ""),
          姓名: String(s.姓名 || ""),
          专业: String(s.专业 || ""),
          状态: STATUS.indexOf(s.状态) > -1 ? s.状态 : "正常",
          备注: String(s.备注 || "")
        };
      })
    }, null, 2);
  }
  function downloadJson(text){
    try {
      var blob = new Blob([text], {type:"application/json;charset=utf-8"});
      var url = URL.createObjectURL(blob);
      var a = document.createElement("a");
      a.href = url;
      a.download = "选课名单.json";
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(function(){ URL.revokeObjectURL(url); }, 1500);
      return true;
    } catch(e){ return false; }
  }
  /* ---- 导出到仓库：绑定目录后可一键写入 ---- */
  function openDb(){
    return new Promise(function(resolve, reject){
      if(!window.indexedDB){ reject(new Error("浏览器不支持目录记忆")); return; }
      var req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = function(){ req.result.createObjectStore("settings"); };
      req.onsuccess = function(){ resolve(req.result); };
      req.onerror = function(){ reject(req.error || new Error("数据库打开失败")); };
    });
  }
  function getRepoHandle(){
    return openDb().then(function(db){
      return new Promise(function(resolve, reject){
        var req = db.transaction("settings", "readonly").objectStore("settings").get("repoDir");
        req.onsuccess = function(){ resolve(req.result || null); };
        req.onerror = function(){ reject(req.error); };
      });
    }).catch(function(){ return null; });
  }
  function setRepoHandle(handle){
    return openDb().then(function(db){
      return new Promise(function(resolve, reject){
        var tx = db.transaction("settings", "readwrite");
        tx.objectStore("settings").put(handle, "repoDir");
        tx.oncomplete = function(){ resolve(true); };
        tx.onerror = function(){ reject(tx.error); };
      });
    }).catch(function(){ return false; });
  }
  function canWrite(handle){
    if(!handle || !handle.queryPermission) return Promise.resolve(false);
    return handle.queryPermission({mode:"readwrite"}).then(function(p){ return p === "granted"; }).catch(function(){ return false; });
  }
  function askWrite(handle){
    if(!handle || !handle.requestPermission) return Promise.resolve(false);
    return handle.requestPermission({mode:"readwrite"}).then(function(p){ return p === "granted"; }).catch(function(){ return false; });
  }
  function writeToDir(handle, text){
    return handle.getFileHandle(REPO_FILE, {create:true})
      .then(function(fh){ return fh.createWritable(); })
      .then(function(w){ return w.write(text).then(function(){ return w.close(); }); });
  }
  function updateRepoState(){
    var el = byId("cfRepoState");
    if(!el) return;
    if(!window.showDirectoryPicker){ el.textContent = "本地目录：当前浏览器不支持直接写入，可使用下载方式。"; return; }
    getRepoHandle().then(function(h){
      if(!h){ el.textContent = "本地目录：尚未绑定，点「写入本地目录」时选择 ISAD 仓库根目录。"; return; }
      canWrite(h).then(function(ok){
        el.textContent = ok ? "本地目录：已绑定，可一键写入 " + REPO_FILE + "。" : "本地目录：已绑定，写入时会请求重新授权。";
      });
    });
  }
  function saveToRepo(forcePick){
    var text = rosterJson();
    if(!hasRoster()){ openImport(); return; }
    if(!window.showDirectoryPicker){
      downloadJson(text);
      toast("当前浏览器不支持直接写入目录，已下载 " + REPO_FILE);
      return;
    }
    getRepoHandle().then(function(handle){
      if(forcePick || !handle) return null;
      return canWrite(handle).then(function(ok){
        if(ok) return handle;
        return askWrite(handle).then(function(ok2){ return ok2 ? handle : null; });
      });
    }).then(function(handle){
      if(handle) return handle;
      return window.showDirectoryPicker({id:"isad-repo", mode:"readwrite"}).then(function(picked){
        return setRepoHandle(picked).then(function(){ return picked; });
      });
    }).then(function(handle){
      if(!handle) return;
      return writeToDir(handle, text).then(function(){
        toast("已写入仓库目录：" + REPO_FILE);
        updateRepoState();
      });
    }).catch(function(e){
      if(e && e.name === "AbortError"){ toast("已取消导出", "warn"); return; }
      downloadJson(text);
      toast("直接写入失败，已改为下载 JSON", "warn");
    });
  }
  function loadXlsxLib(){
    if(window.XLSX) return Promise.resolve(window.XLSX);
    if(state.xlsxPromise) return state.xlsxPromise;
    state.xlsxPromise = new Promise(function(resolve, reject){
      var s = document.createElement("script");
      s.src = XLSX_LIB;
      s.onload = function(){ window.XLSX ? resolve(window.XLSX) : reject(new Error("解析库未就绪")); };
      s.onerror = function(){ state.xlsxPromise = null; reject(new Error("解析库加载失败")); };
      document.head.appendChild(s);
    });
    return state.xlsxPromise;
  }
  function loadFromRepo(silent){
    return fetch(ROSTER_URL + "?t=" + Date.now(), {cache:"no-store"})
      .then(function(r){ if(!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
      .then(function(data){
        var arr = normalizeData(data);
        if(!arr.length) throw new Error("仓库名单为空");
        state.roster.学生 = arr.map(function(s, i){
          return {
            序号: s.序号 || (i + 1),
            学号: trim(s.学号),
            姓名: trim(s.姓名),
            专业: trim(s.专业),
            状态: STATUS.indexOf(s.状态) > -1 ? s.状态 : "正常",
            备注: trim(s.备注)
          };
        });
        state.roster.更新时间 = (data && data.更新时间) || new Date().toLocaleString("zh-CN");
        saveLocal();
        refreshRosterRows();
        if(!silent) toast("已从仓库载入 " + arr.length + " 人");
        return arr.length;
      })
      .catch(function(e){
        if(!silent) toast("读取仓库名单失败：" + e.message, "warn");
        throw e;
      });
  }

  /* ---------------- 上传到线上仓库（GitHub Contents API） ---------------- */
  function toBase64(str){
    if(window.TextEncoder){
      var bytes = new TextEncoder().encode(str), bin = "";
      for(var i = 0; i < bytes.length; i += 0x8000){
        bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
      }
      return btoa(bin);
    }
    return btoa(unescape(encodeURIComponent(str)));
  }
  function ghHeaders(token){
    return {
      "Authorization": "Bearer " + token,
      "Accept": "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      "Content-Type": "application/json"
    };
  }
  function ghPath(){ return encodeURIComponent(REPO_FILE); }
  function getOnlineSha(token){
    return fetch(GH_API + "/contents/" + ghPath() + "?ref=" + GH_BRANCH, {headers:ghHeaders(token)})
      .then(function(r){
        if(r.status === 200) return r.json().then(function(j){ return j.sha || null; });
        if(r.status === 404) return null;
        if(r.status === 401) throw new Error("令牌无效或已过期");
        if(r.status === 403) throw new Error("没有访问权限或请求过于频繁");
        throw new Error("HTTP " + r.status);
      });
  }
  function putOnline(token, text, sha){
    var payload = {message:"ClassFlow: 更新选课名单", content:toBase64(text), branch:GH_BRANCH};
    if(sha) payload.sha = sha;
    return fetch(GH_API + "/contents/" + ghPath(), {
      method:"PUT", headers:ghHeaders(token), body:JSON.stringify(payload)
    }).then(function(r){
      return r.json().then(function(j){
        var failed = (typeof r.status === "number") ? (r.status >= 400) : !r.ok;
        if(failed) throw new Error(j.message || ("HTTP " + (r.status || "")));
        return j;
      });
    });
  }
  function getToken(){
    if(state.githubToken) return state.githubToken;
    try { return sessionStorage.getItem(GH_TOKEN_KEY) || ""; } catch(e){ return ""; }
  }
  function openUploadModal(){
    var token = getToken();
    var body =
      '<p class="cf-sub">将当前名单直接提交到线上仓库 <code>DSDH-Python/ISAD</code> → <code>' + REPO_FILE + '</code>（<code>' + GH_BRANCH + '</code> 分支）。</p>' +
      '<label class="cf-field"><span>GitHub Personal Access Token</span>' +
        '<input type="password" id="cfToken" autocomplete="off" spellcheck="false" placeholder="ghp_… 或 github_pat_…" value="' + esc(token) + '">' +
      '</label>' +
      '<label class="cf-check"><input type="checkbox" id="cfRememberToken"' + (token ? " checked" : "") + '> 本次会话记住令牌（只存于浏览器会话，不写入本地文件）</label>' +
      '<p class="cf-sub">令牌需对该仓库有 Contents 写权限：经典 token 勾选 <code>repo</code>；fine-grained token 授予该仓库 <code>Contents: write</code>。' +
        '<a href="https://github.com/settings/tokens/new?scopes=repo&description=ISAD%20ClassFlow" target="_blank" rel="noopener noreferrer">创建令牌 →</a></p>' +
      '<p class="cf-sub" id="cfUploadStatus">令牌只用于调用 GitHub API，不会随名单内容上传。</p>';
    var foot =
      '<button type="button" class="cf-btn ghost" data-cf-modal="close">取消</button>' +
      '<button type="button" class="cf-btn" data-cf-modal="doUpload">上传并提交</button>';
    openModal("上传到线上仓库", body, foot);
  }
  function performUpload(){
    var input = byId("cfToken");
    var token = input ? input.value.trim() : "";
    if(!token){ toast("请输入 GitHub 令牌", "warn"); return; }
    state.githubToken = token;
    try {
      if(byId("cfRememberToken").checked) sessionStorage.setItem(GH_TOKEN_KEY, token);
      else sessionStorage.removeItem(GH_TOKEN_KEY);
    } catch(e){}
    var status = byId("cfUploadStatus");
    status.textContent = "正在检查线上文件…";
    var text = rosterJson();
    getOnlineSha(token).then(function(sha){
      status.textContent = "正在提交到 GitHub…";
      return putOnline(token, text, sha);
    }).then(function(res){
      var url = res.html_url || ("https://github.com/DSDH-Python/ISAD/blob/" + GH_BRANCH + "/" + ghPath());
      status.innerHTML = '✓ 已上传并提交 · <a href="' + esc(url) + '" target="_blank" rel="noopener noreferrer">查看线上文件 →</a>';
      status.className = "cf-sub cf-ok-inline";
      toast("已上传到线上仓库");
    }).catch(function(e){
      var msg = (e && e.message) || "未知错误";
      if(msg.indexOf("fetch") > -1 || msg.indexOf("Failed") > -1) msg = "网络请求失败，请检查网络后重试";
      status.textContent = "上传失败：" + msg;
      status.className = "cf-sub";
      toast("上传失败：" + msg, "warn");
    });
  }

  /* ---------------- 悬浮条 ---------------- */
  function initDock(){
    if(byId("cfDock")) return;
    var dock = document.createElement("aside");
    dock.id = "cfDock";
    dock.className = "cf-dock";
    dock.setAttribute("aria-label", "ClassFlow 课堂工具");
    dock.innerHTML =
      '<div class="cf-tools" id="cfTools" hidden>' +
        '<button type="button" class="cf-tool" data-cf="roster"><span class="cf-ico">名</span><span>名单</span></button>' +
        '<button type="button" class="cf-tool" data-cf="live"><span class="cf-ico">互</span><span>互动</span></button>' +
        '<button type="button" class="cf-tool" data-cf="danmaku" aria-pressed="false"><span class="cf-ico">弹</span><span>弹幕</span></button>' +
        '<button type="button" class="cf-tool" data-cf="practice"><span class="cf-ico">练</span><span>练习</span></button>' +
        '<button type="button" class="cf-tool" data-cf="export" title="上传到线上仓库（GitHub）"><span class="cf-ico">云</span><span>上传</span></button>' +
      '</div>' +
      '<button type="button" class="cf-toggle" id="cfToggle" aria-expanded="false" aria-controls="cfTools" aria-label="展开 ClassFlow 课堂工具">' +
        '<span class="cf-mark">CF</span><span class="cf-name">ClassFlow</span><span class="cf-arrow" aria-hidden="true">›</span>' +
      '</button>';
    document.body.appendChild(dock);

    byId("cfToggle").addEventListener("click", function(){
      var tools = byId("cfTools");
      var open = tools.hidden;
      tools.hidden = !open;
      dock.classList.toggle("open", open);
      this.setAttribute("aria-expanded", String(open));
      this.setAttribute("aria-label", (open ? "收起" : "展开") + " ClassFlow 课堂工具");
      if(open && !hasRoster() && isHomepage()){
        var prompted = false;
        try { prompted = sessionStorage.getItem(SESSION_KEY) === "1"; } catch(e){}
        if(!prompted){
          try { sessionStorage.setItem(SESSION_KEY, "1"); } catch(e){}
          openImport();
        }
      }
    });

    dock.addEventListener("click", function(e){
      var btn = e.target.closest ? e.target.closest(".cf-tool") : null;
      if(!btn) return;
      var action = btn.getAttribute("data-cf");
      if(action === "roster"){ hasRoster() ? openRoster() : openImport(); }
      else if(action === "live") openLiveEntry();
      else if(action === "danmaku") toggleDanmaku(btn);
      else if(action === "practice") openPractice();
      else if(action === "export") openUploadModal();
    });
  }

  /* ---------------- 弹窗 ---------------- */
  function ensureModal(){
    if(state.modal) return state.modal;
    var m = document.createElement("div");
    m.className = "cf-modal";
    m.id = "cfModal";
    m.hidden = true;
    m.setAttribute("role", "dialog");
    m.setAttribute("aria-modal", "true");
    m.setAttribute("aria-labelledby", "cfModalTitle");
    m.innerHTML =
      '<div class="cf-modal-card">' +
        '<header class="cf-modal-head"><h3 class="cf-modal-title" id="cfModalTitle"></h3>' +
        '<button type="button" class="cf-modal-close" data-cf-modal="close" aria-label="关闭弹窗">×</button></header>' +
        '<div class="cf-modal-body"></div><footer class="cf-modal-foot"></footer>' +
      '</div>';
    document.body.appendChild(m);
    state.modal = m;
    m.addEventListener("click", function(e){
      if(e.target === m) closeModal();
    });
    m.querySelector(".cf-modal-close").addEventListener("click", closeModal);
    document.addEventListener("keydown", function(e){
      if(!state.modal || state.modal.hidden) return;
      if(e.key === "Escape"){ closeModal(); return; }
      if(e.key !== "Tab") return;
      var f = state.modal.querySelectorAll('button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href]');
      if(!f.length) return;
      var first = f[0], last = f[f.length - 1];
      if(e.shiftKey && document.activeElement === first){ e.preventDefault(); last.focus(); }
      else if(!e.shiftKey && document.activeElement === last){ e.preventDefault(); first.focus(); }
    });
    return m;
  }
  function wireFoot(){
    var foot = state.modal.querySelector(".cf-modal-foot");
    function handle(e){
      var b = e.target.closest ? e.target.closest("[data-cf-modal]") : null;
      if(!b) return;
      var a = b.getAttribute("data-cf-modal");
      if(a === "close") closeModal();
      else if(a === "liveEnter") enterLive();
      else if(a === "liveSwitch"){ cloud().clearIdentity(); stopLiveSync(); closeModal(); openLiveEntry(); }
      else if(a === "livePublish"){
        var stem = byId("cfQStem"), opts = byId("cfQOpts"), ans = byId("cfQAnswer");
        if(!stem || !stem.value.trim()){ toast("请输入题干", "warn"); return; }
        var list = opts.value.split(/\r?\n/).map(function(x){ return x.trim(); }).filter(Boolean);
        if(list.length < 2){ toast("至少填写两个选项", "warn"); return; }
        cloud().publishQuestion({stem:stem.value, options:list, answer_index:ans.value}).then(function(){
          toast("题目已发布给学生端"); stem.value = ""; opts.value = ""; refreshTeacherList();
        }).catch(function(err){ toast(err.message, "warn"); });
      }
      else if(a === "liveSend") sendLive();
      else if(a === "liveBack") openTeacherPanel(liveIdentity());
      else if(a === "rosterBack") openRoster();
      else if(a === "scoreList") openScorePanel();
      else if(a === "save") openUploadModal();
      else if(a === "doUpload") performUpload();
      else if(a === "localSave") saveToRepo();
      else if(a === "download"){ downloadJson(rosterJson()); toast("已下载 选课名单.json"); }
      else if(a === "roster") openRoster();
      else if(a === "import") openImport();
      else if(a === "reload") loadFromRepo(false).catch(function(){});
      else if(a === "rebind") saveToRepo(true);  /* 本地目录备用路径 */
      else if(a === "send"){
        var input = byId("cfDanmakuText");
        if(input && input.value.trim()){ shoot(input.value.trim()); input.value = ""; input.focus(); }
        else toast("请输入弹幕内容", "warn");
      }
      else if(a === "stop"){
        var dockBtn = document.querySelector('#cfDock [data-cf="danmaku"]');
        closeModal();
        toggleDanmaku(dockBtn);
      }
      else if(a === "clear"){
        if(confirm("确定清空本机名单吗？仓库中的 JSON 文件不会被删除。")){
          state.roster.学生 = [];
          state.roster.更新时间 = "";
          saveLocal();
          closeModal();
          toast("名单已清空");
        }
      }
    }
    foot.onclick = handle;
    var mb = state.modal.querySelector(".cf-modal-body");
    if(mb) mb.addEventListener("click", handle);
  }
  function openModal(title, bodyHtml, footHtml){
    var m = ensureModal();
    state.lastFocus = document.activeElement;
    m.querySelector(".cf-modal-title").textContent = title;
    var oldBody = m.querySelector(".cf-modal-body");
    var freshBody = oldBody.cloneNode(false);
    oldBody.parentNode.replaceChild(freshBody, oldBody);
    freshBody.innerHTML = bodyHtml;
    m.querySelector(".cf-modal-foot").innerHTML = footHtml || "";
    m.hidden = false;
    document.body.classList.add("cf-lock");
    wireFoot();
    var f = m.querySelector(".cf-modal-body button, .cf-modal-body input, .cf-modal-body textarea, .cf-modal-body select");
    if(f) f.focus();
    return m;
  }
  function closeModal(){
    if(!state.modal || state.modal.hidden) return;
    state.modal.hidden = true;
    document.body.classList.remove("cf-lock");
    if(state.lastFocus && typeof state.lastFocus.focus === "function") state.lastFocus.focus();
    state.lastFocus = null;
  }

  /* ---------------- 导入名单 ---------------- */
  function openImport(){
    var body =
      '<p class="cf-sub">支持 Excel 复制粘贴（制表符分隔）、<b>.xls / .xlsx</b> 工作簿、CSV / TSV / TXT / JSON 文件；首行可以是表头。导入后生成 <code>选课名单.json</code>。</p>' +
      '<label class="cf-field"><span>粘贴名单</span><textarea id="cfInput" rows="8" spellcheck="false" placeholder="序号,学号,姓名,专业&#10;1,2503408001,张三,信息资源管理&#10;2,2503408002,李四,图书馆学"></textarea></label>' +
      '<label class="cf-field"><span>或选择文件（.xls / .xlsx / .csv / .tsv / .txt / .json）</span><input type="file" id="cfFile" accept=".xls,.xlsx,.csv,.tsv,.txt,.json,text/csv,application/json,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"></label>' +
      '<p class="cf-sub" id="cfRepoState"></p>' +
      '<div id="cfPreview" class="cf-preview" hidden></div>';
    var foot =
      '<label class="cf-check"><input type="radio" name="cfMode" value="replace" checked> 替换现有名单</label>' +
      '<label class="cf-check"><input type="radio" name="cfMode" value="append"' + (hasRoster() ? "" : " disabled") + '> 追加到现有名单</label>' +
      '<button type="button" class="cf-btn ghost" data-cf-modal="close">取消</button>' +
      '<button type="button" class="cf-btn" id="cfParse">解析并预览</button>';
    var m = openModal("导入选课名单", body, foot);
    updateRepoState();

    byId("cfFile").addEventListener("change", function(e){
      var file = e.target.files && e.target.files[0];
      if(!file) return;
      var name = file.name.toLowerCase();
      var reader = new FileReader();
      if(/\.(xls|xlsx)$/.test(name)){
        reader.onload = function(){
          loadXlsxLib().then(function(XLSX){
            var wb = XLSX.read(new Uint8Array(reader.result), {type:"array"});
            var sheet = wb.SheetNames[0];
            if(!sheet) throw new Error("工作簿中没有工作表");
            var csv = XLSX.utils.sheet_to_csv(wb.Sheets[sheet], {blankrows:false});
            byId("cfInput").value = csv;
            toast("已读取工作表“" + sheet + "”，请点击“解析并预览”");
          }).catch(function(err){
            toast("Excel 读取失败：" + err.message + "；可另存为 CSV 后导入", "warn");
          });
        };
        reader.onerror = function(){ toast("文件读取失败", "warn"); };
        reader.readAsArrayBuffer(file);
        return;
      }
      reader.onload = function(){ byId("cfInput").value = String(reader.result || ""); toast("文件已读入，请点击“解析并预览”"); };
      reader.onerror = function(){ toast("文件读取失败", "warn"); };
      reader.readAsText(file, "UTF-8");
    });
    byId("cfParse").addEventListener("click", function(){
      var text = byId("cfInput").value;
      if(!text.trim()){ toast("请先粘贴名单或选择文件", "warn"); return; }
      var parsed;
      try { parsed = parseRosterText(text); }
      catch(err){ toast(err.message, "warn"); return; }
      if(!parsed.rows.length){ toast("没有读到数据行", "warn"); return; }
      renderPreview(parsed);
    });
  }
  function renderPreview(parsed){
    var box = byId("cfPreview");
    if(!box) return;
    var guess = guessMapping(parsed);
    var keys = ["序号", "学号", "姓名", "专业", "状态", "备注"];
    var selects = parsed.header.map(function(h, i){
      return '<select data-col="' + i + '" aria-label="第' + (i + 1) + '列映射">' +
        '<option value="">不使用</option>' +
        keys.map(function(k){ return '<option value="' + k + '"' + (guess[k] === i ? " selected" : "") + '>' + k + "</option>"; }).join("") +
        "</select>";
    }).join("");
    var head = "<tr>" + selects + "</tr><tr>" + parsed.header.map(function(h){ return "<th>" + esc(h) + "</th>"; }).join("") + "</tr>";
    var body = parsed.rows.slice(0, 8).map(function(row){
      return "<tr>" + row.map(function(c){ return "<td>" + esc(c) + "</td>"; }).join("") + "</tr>";
    }).join("");
    box.innerHTML =
      '<div class="cf-preview-head">识别到 ' + parsed.rows.length + " 行 · 请在第一行下拉框确认列对应关系（下方预览前 8 行）</div>" +
      '<div class="cf-table-scroll"><table class="cf-table cf-preview-table"><thead>' + head + "</thead><tbody>" + body + "</tbody></table></div>" +
      '<button type="button" class="cf-btn" id="cfConfirm">确认导入</button>';
    box.hidden = false;
    byId("cfConfirm").addEventListener("click", function(){ confirmImport(parsed); });
    box.scrollIntoView({behavior:"smooth", block:"nearest"});
  }

  /* CF5-A1：confirmImport 增强 —— 重复学号/非法学号带行号提示、专业缺省、成功/跳过汇总 */
  function confirmImport(parsed){
    var mapping = {};
    var sels = byId("cfPreview").querySelectorAll("select[data-col]");
    Array.prototype.forEach.call(sels, function(s){
      if(s.value) mapping[s.value] = parseInt(s.getAttribute("data-col"), 10);
    });
    if(mapping.学号 === undefined && mapping.姓名 === undefined){
      toast("请至少指定“学号”或“姓名”列", "warn"); return;
    }
    var mode = "replace";
    var checked = document.querySelector('input[name="cfMode"]:checked');
    if(checked) mode = checked.value;
    if(mode === "append" && !hasRoster()) mode = "replace";

    var list = mode === "append" ? state.roster.学生.slice() : [];
    var seen = {};
    list.forEach(function(s){ if(s.学号) seen[String(s.学号)] = true; });
    var added = 0, duplicate = 0, invalid = 0, majorFilled = 0;
    var problems = [];
    parsed.rows.forEach(function(row, idx){
      var lineNo = idx + (parsed.hasHeader ? 2 : 1);
      var sid = mapping.学号 !== undefined ? trim(row[mapping.学号]) : "";
      var name = mapping.姓名 !== undefined ? trim(row[mapping.姓名]) : "";
      if(!sid && !name) return;
      /* 新增：非法学号（8–12 位数字）拦截并带行号 */
      if(sid && !isValidStudentId(sid)){
        invalid++; problems.push("第 " + lineNo + " 行学号格式非法（非 8–12 位数字）"); return;
      }
      /* 新增：重复学号带行号提示，不再静默跳过 */
      if(sid && seen[sid]){
        duplicate++; problems.push("第 " + lineNo + " 行学号重复（" + sid + "）"); return;
      }
      var rawStatus = mapping.状态 !== undefined ? trim(row[mapping.状态]) : "";
      var major = mapping.专业 !== undefined ? trim(row[mapping.专业]) : "";
      var remark = mapping.备注 !== undefined ? trim(row[mapping.备注]) : "";
      var no = mapping.序号 !== undefined ? trim(row[mapping.序号]) : "";
      /* 新增：专业缺省填「未填写」并标注 */
      if(!major){ major = "未填写"; majorFilled++; }
      list.push({
        序号: no || (list.length + 1),
        学号: sid || ("—" + (list.length + 1)),
        姓名: name || "（未填）",
        专业: major,
        专业缺省: !trim(row[mapping.专业]),
        状态: STATUS.indexOf(rawStatus) > -1 ? rawStatus : "正常",
        备注: remark
      });
      if(sid) seen[sid] = true;
      added++;
    });
    if(!added){ toast("没有可导入的有效行，请检查列映射", "warn"); return; }
    list.forEach(function(s, i){ s.序号 = i + 1; });
    state.roster.学生 = list;
    state.roster.更新时间 = new Date().toLocaleString("zh-CN");
    saveLocal();

    /* 新增：导入汇总（成功 N / 跳过 M），问题行号写入结果供渲染 */
    state.roster.导入汇总 = {成功: added, 跳过: duplicate + invalid, 重复: duplicate, 非法: invalid, 专业缺省: majorFilled, 问题明细: problems};
    var json = rosterJson();
    downloadJson(json);
    showImportSuccess(added, json);
  }
  function isValidStudentId(id){ return /^\d{8,12}$/.test(String(id == null ? "" : id).trim()); }

  function showImportSuccess(added, json){
    var m = state.modal;
    var sum = state.roster.导入汇总 || {跳过:0, 问题明细:[]};
    m.querySelector(".cf-modal-title").textContent = "导入完成";
    var problemHtml = sum.问题明细.length
      ? '<p class="cf-sub" style="color:#b26a00">已跳过 ' + sum.跳过 + " 行：" + esc(sum.问题明细.join("；")) + "</p>"
      : "";
    m.querySelector(".cf-modal-body").innerHTML =
      '<div class="cf-ok"><b>✓ 导入完成：成功 ' + sum.成功 + " 行 / 跳过 " + sum.跳过 + " 行</b>" +
      "<p>已生成 <code>选课名单.json</code>，包含序号、学号、姓名、专业（另含状态、备注），并自动下载了一份。</p>" +
      problemHtml +
      '<p class="cf-sub">点击下方「上传到线上仓库」，用有写权限的 GitHub 令牌即可把 <code>选课名单.json</code> 直接提交到线上仓库；也可写入本地目录或下载后手动提交。</p></div>' +
      '<pre class="cf-json-preview">' + esc(json.slice(0, 1200)) + (json.length > 1200 ? "\n…" : "") + "</pre>";
    m.querySelector(".cf-modal-foot").innerHTML =
      '<button type="button" class="cf-btn" data-cf-modal="save">上传到线上仓库</button>' +
      '<button type="button" class="cf-btn ghost" data-cf-modal="localSave">写入本地目录</button>' +
      '<button type="button" class="cf-btn ghost" data-cf-modal="download">重新下载 JSON</button>' +
      '<button type="button" class="cf-btn ghost" data-cf-modal="roster">查看全班名单</button>' +
      '<button type="button" class="cf-btn ghost" data-cf-modal="close">关闭</button>';
    wireFoot();
  }

  /* ---------------- 全班名单与考勤状态 ---------------- */
  function statsHtml(){
    var c = {全部:state.roster.学生.length};
    STATUS.forEach(function(s){ c[s] = 0; });
    state.roster.学生.forEach(function(s){
      var k = STATUS.indexOf(s.状态) > -1 ? s.状态 : "正常";
      c[k]++;
    });
    var keys = ["全部"].concat(STATUS);
    return '<div class="cf-stats">' + keys.map(function(k){
      return '<span class="cf-stat">' + k + " <b>" + c[k] + "</b></span>";
    }).join("") + "</div>";
  }
  function rowsHtml(){
    var kw = state.rosterView.keyword.toLowerCase();
    var filter = state.rosterView.filter;
    var rows = [];
    state.roster.学生.forEach(function(s, i){
      if(filter !== "全部" && (STATUS.indexOf(s.状态) > -1 ? s.状态 : "正常") !== filter) return;
      var hay = [s.序号, s.学号, s.姓名, s.专业, s.备注].join(" ").toLowerCase();
      if(kw && hay.indexOf(kw) < 0) return;
      rows.push({i:i, s:s});
    });
    if(!rows.length) return '<tr><td colspan="8" class="cf-empty">没有符合条件的学生</td></tr>';
    return rows.map(function(r){
      var s = r.s, st = STATUS.indexOf(s.状态) > -1 ? s.状态 : "正常";
      var inDone = hasAttendance(s, "signin"), outDone = hasAttendance(s, "signout");
      return "<tr>" +
        "<td>" + esc(s.序号) + "</td>" +
        "<td>" + esc(s.学号) + "</td>" +
        "<td><b>" + esc(s.姓名) + "</b>" + (s.专业缺省 ? ' <span class="cf-tag-warn">专业缺省</span>' : "") + "</td>" +
        "<td>" + esc(s.专业) + "</td>" +
        '<td><select class="cf-status cf-s-' + STATUS_CODE[st] + '" data-status="' + r.i + '" aria-label="' + esc(s.姓名) + '的考勤状态">' +
          STATUS.map(function(k){ return '<option value="' + k + '"' + (k === st ? " selected" : "") + ">" + k + "</option>"; }).join("") +
        "</select></td>" +
        '<td><input class="cf-remark" data-remark="' + r.i + '" value="' + esc(s.备注) + '" placeholder="备注" aria-label="' + esc(s.姓名) + '的备注"></td>' +
        '<td><button type="button" class="cf-btn ghost cf-mini' + (inDone ? " cf-done" : "") + '" data-in="' + r.i + '" aria-label="' + esc(s.姓名) + '签到">' + (inDone ? "✓ 签到" : "签到") + '</button>' +
        '<button type="button" class="cf-btn ghost cf-mini' + (outDone ? " cf-done" : "") + '" data-out="' + r.i + '" aria-label="' + esc(s.姓名) + '签退">' + (outDone ? "✓ 签退" : "签退") + "</button></td>" +
        '<td><b class="cf-score" data-score="' + r.i + '" title="点击查看积分明细">' + scoreOf(s.姓名) + "</b></td>" +
      "</tr>";
    }).join("");
  }
  function refreshRosterRows(){
    var m = state.modal;
    if(!m || m.hidden) return;
    var body = m.querySelector(".cf-modal-body");
    var tbody = byId("cfRosterRows");
    if(!body || !tbody) return;
    tbody.innerHTML = rowsHtml();
    var stats = byId("cfStats");
    if(stats) stats.innerHTML = statsHtml();
    Array.prototype.forEach.call(body.querySelectorAll(".cf-chip"), function(chip){
      chip.classList.toggle("on", chip.getAttribute("data-filter") === state.rosterView.filter);
    });
  }
  function openRoster(){
    state.rosterView = {filter:"全部", keyword:""};
    var body =
      '<div id="cfStats">' + statsHtml() + "</div>" +
      '<div class="cf-score-rule"><b>平时分规则</b>：基础 <b>30</b> 分，满分 <b>60</b> 分（下限 0）｜正确弹幕 <b>+0.5</b>｜签到 <b>+0.5</b>｜签退 <b>+0.5</b>｜迟到 <b>-0.5</b>｜早退 <b>-0.5</b></div>' +
      '<div class="cf-toolbar"><input id="cfSearch" class="cf-search" type="search" placeholder="搜索学号 / 姓名 / 专业" aria-label="搜索名单">' +
      '<div class="cf-chips">' + ["全部"].concat(STATUS).map(function(k){
        return '<button type="button" class="cf-chip' + (k === "全部" ? " on" : "") + '" data-filter="' + k + '">' + k + "</button>";
      }).join("") + "</div></div>" +
      '<div class="cf-table-scroll"><table class="cf-table"><thead><tr>' +
        "<th>序号</th><th>学号</th><th>姓名</th><th>专业</th><th>状态</th><th>备注</th><th>签到 / 签退</th><th>平时分</th>" +
      "</tr></thead><tbody id=\"cfRosterRows\">" + rowsHtml() + "</tbody></table></div>" +
      '<p class="cf-sub" id="cfRepoState"></p>' +
      '<p class="cf-sub">状态、签到签退与积分明细保存在本机浏览器；点平时分可查看逐条依据。更新时间：' + esc(state.roster.更新时间 || "—") + "</p>";
    var foot =
      '<button type="button" class="cf-btn ghost" data-cf-modal="signAllIn">全班签到</button>' +
      '<button type="button" class="cf-btn ghost" data-cf-modal="signAllOut">全班签退</button>' +
      '<button type="button" class="cf-btn ghost" data-cf-modal="scoreList">积分明细</button>' +
      '<button type="button" class="cf-btn" data-cf-modal="save">上传到线上仓库</button>' +
      '<button type="button" class="cf-btn ghost" data-cf-modal="localSave">写入本地目录</button>' +
      '<button type="button" class="cf-btn ghost" data-cf-modal="download">下载 JSON</button>' +
      '<button type="button" class="cf-btn ghost" data-cf-modal="rebind">换本地目录</button>' +
      '<button type="button" class="cf-btn ghost" data-cf-modal="reload">从仓库载入</button>' +
      '<button type="button" class="cf-btn ghost" data-cf-modal="import">重新导入</button>' +
      '<button type="button" class="cf-btn ghost" data-cf-modal="archive">归档到仓库</button>' +
      '<button type="button" class="cf-btn danger" data-cf-modal="clear">清空名单</button>';
    var m = openModal("全班名单 · 考勤标记", body, foot);
    updateRepoState();
    var mb = m.querySelector(".cf-modal-body");
    mb.addEventListener("input", function(e){
      if(e.target.id === "cfSearch"){
        state.rosterView.keyword = e.target.value.trim();
        refreshRosterRows();
      }
      if(e.target.matches && e.target.matches("[data-remark]")){
        var i = parseInt(e.target.getAttribute("data-remark"), 10);
        if(state.roster.学生[i]){
          state.roster.学生[i].备注 = e.target.value;
          state.roster.更新时间 = new Date().toLocaleString("zh-CN");
          saveLocal();
        }
      }
    });
    mb.addEventListener("change", function(e){
      if(!e.target.matches || !e.target.matches("[data-status]")) return;
      var i = parseInt(e.target.getAttribute("data-status"), 10);
      var s = state.roster.学生[i];
      if(!s) return;
      s.状态 = e.target.value;
      s.备注 = s.备注 || "";
      state.roster.更新时间 = new Date().toLocaleString("zh-CN");
      saveLocal();
      e.target.className = "cf-status cf-s-" + (STATUS_CODE[s.状态] || "other");
      refreshRosterRows();
      toast(s.姓名 + " 已标记为“" + s.状态 + "”");
      /* CF6-SCORE：迟到 / 早退各扣 0.5 分（同日同课堂同状态只扣一次，防反复切换刷扣分） */
      if(s.状态 === "迟到" || s.状态 === "早退"){
        var rule = s.状态 === "迟到" ? "late" : "early";
        var res = addScore(s, rule, "考勤状态：" + s.状态, "status:" + attendanceRef("status-" + s.状态));
        if(res.ok) toast(s.姓名 + " " + SCORE_RULES[rule].label + " " + SCORE_RULES[rule].delta + " 分 → 平时分 " + res.score);
        else if(res.reason && res.reason.indexOf("已计分") < 0) toast(s.姓名 + "：" + res.reason, "warn");
        refreshRosterRows();
      }
    });
    mb.addEventListener("click", function(e){
      var chip = e.target.closest ? e.target.closest("[data-filter]") : null;
      if(chip){
        state.rosterView.filter = chip.getAttribute("data-filter");
        refreshRosterRows();
        return;
      }
      var inBtn = e.target.closest ? e.target.closest("[data-in]") : null;
      if(inBtn){
        var si = state.roster.学生[parseInt(inBtn.getAttribute("data-in"), 10)];
        if(si){ signStudent(si, "signin"); refreshRosterRows(); }
        return;
      }
      var outBtn = e.target.closest ? e.target.closest("[data-out]") : null;
      if(outBtn){
        var so = state.roster.学生[parseInt(outBtn.getAttribute("data-out"), 10)];
        if(so){ signStudent(so, "signout"); refreshRosterRows(); }
        return;
      }
      var scBtn = e.target.closest ? e.target.closest("[data-score]") : null;
      if(scBtn){
        var ss = state.roster.学生[parseInt(scBtn.getAttribute("data-score"), 10)];
        if(ss) openScorePanel(ss.姓名);
      }
    });
    /* CF5-A5 / CF6-SCORE：归档走本地测试课堂号；签到签退与明细在前端处理 */
    foot.onclick = (function(prev){
      return function(e){
        var b = e.target.closest ? e.target.closest("[data-cf-modal]") : null;
        if(!b) { if(prev) prev(e); return; }
        var act = b.getAttribute("data-cf-modal");
        if(act === "archive"){
          var files = archiveClassroom("TEST-20261218", {roster: state.roster.学生});
          var names = Object.keys(files);
          toast("已生成归档文本 " + names.length + " 个文件（测试课堂号，未写线上）");
          return;
        }
        if(act === "signAllIn" || act === "signAllOut"){
          var rule = act === "signAllIn" ? "signin" : "signout";
          var okCount = 0, skipCount = 0;
          state.roster.学生.forEach(function(s){
            if(signStudent(s, rule).ok) okCount++; else skipCount++;
          });
          toast("全班" + SCORE_RULES[rule].label + "完成：新增 " + okCount + " 人，已计分跳过 " + skipCount + " 人");
          refreshRosterRows();
          return;
        }
        if(act === "scoreList"){ openScorePanel(); return; }
        if(prev) prev(e);
      };
    })(foot.onclick);
  }

  /* CF6-SCORE：积分规则与逐条明细 */
  function openScorePanel(filterName){
    var recs = filterName ? scoreRecordsOf(filterName) : state.score.records;
    var body =
      '<div class="cf-score-rule"><b>平时分</b>：基础 <b>' + SCORE_BASE + '</b> 分 ｜ 满分 <b>' + SCORE_CAP + '</b> 分 ｜ 下限 <b>' + SCORE_FLOOR + '</b> 分' +
      '<br>正确弹幕 <b>+0.5</b> · 签到 <b>+0.5</b> · 签退 <b>+0.5</b> · 迟到 <b>-0.5</b> · 早退 <b>-0.5</b></div>' +
      (filterName ? '<p class="cf-sub"><b>' + esc(filterName) + '</b> 当前平时分：<b>' + scoreOf(filterName) + '</b> 分</p>' : '') +
      '<div class="cf-table-scroll"><table class="cf-table"><thead><tr><th>时间</th><th>学生</th><th>项目</th><th>分值</th><th>依据</th></tr></thead><tbody>' +
      (recs.length ? recs.slice().reverse().map(function(r){
        return "<tr><td>" + esc(r.ts) + "</td><td>" + esc(r.student) + "</td><td>" + esc(r.label) +
          '</td><td><b class="' + (r.delta > 0 ? "cf-plus" : "cf-minus") + '">' + (r.delta > 0 ? "+" : "") + r.delta + "</b></td><td>" + esc(r.note) + "</td></tr>";
      }).join("") : '<tr><td colspan="5" class="cf-empty">暂无积分记录</td></tr>') +
      "</tbody></table></div>" +
      (state.roster.学生.length ? '<h4 class="cf-h4">全班平时分</h4><div class="cf-stats">' +
        state.roster.学生.map(function(s){
          return '<span class="cf-stat">' + esc(s.姓名) + " <b>" + scoreOf(s.姓名) + "</b></span>";
        }).join("") + "</div>" : '');
    openModal(filterName ? "积分明细 · " + filterName : "课堂平时分明细", body,
      '<button type="button" class="cf-btn ghost" data-cf-modal="rosterBack">返回名单</button>');
  }

  /* ---------------- 云端师生互动 ---------------- */
  function hasCloud(){ return !!cloud(); }
  function liveIdentity(){ return hasCloud() ? cloud().getIdentity() : null; }

  function openLiveEntry(){
    if(!hasCloud()){ toast("互动模块未加载", "warn"); return; }
    var id = liveIdentity();
    if(id){ openLivePanel(); return; }
    var nameOptions = state.roster.学生.map(function(s){
      return s.姓名 + "（" + String(s.学号 || "").slice(-4) + "）";
    });
    var body =
      '<p class="cf-sub">从已导入名单选择姓名进入课堂，弹幕与发送人自动匹配并计入平时分；同一课堂号内学生弹幕与答题实时汇聚到教师端（约 2 秒同步）。</p>' +
      '<label class="cf-field"><span>身份</span><select id="cfLiveRole">' +
        '<option value="student">学生（发弹幕 / 答题）</option>' +
        '<option value="teacher">教师（发布题目 / 判分 / 管理弹幕）</option>' +
      '</select></label>' +
      '<label class="cf-field"><span>课堂号</span><input id="cfLiveRoom" type="text" maxlength="24" value="' + esc(cloud().config.defaultRoom) + '" placeholder="ISAD"></label>' +
      '<label class="cf-field"><span>姓名（从名单匹配）</span><input id="cfLiveName" type="text" maxlength="40" list="cfLiveNames" placeholder="例如：张三" autocomplete="off"></label>' +
      '<datalist id="cfLiveNames">' + nameOptions.map(function(n){ return '<option value="' + esc(n) + '"></option>'; }).join("") + '</datalist>' +
      (nameOptions.length ? '<p class="cf-sub">已导入 ' + nameOptions.length + ' 人名单；输入姓名或“姓名（学号后四位）”即可绑定身份。</p>' : '<p class="cf-sub">尚未导入名单，请先点「名单」导入；未匹配名单的弹幕不会计分。</p>') +
      '<div id="cfTeacherGate" hidden><label class="cf-field"><span>教师口令</span><input id="cfTeacherCode" type="password" autocomplete="off" placeholder="教师演示口令"></label>' +
      '<p class="cf-sub">教师口令仅用于本机切换演示角色，不写入云端、不作安全鉴权。</p></div>' +
      '<div class="cf-score-rule"><b>平时分</b>：基础 30 分，满分 60 分｜正确弹幕 +0.5｜签到 +0.5｜签退 +0.5｜迟到 -0.5｜早退 -0.5</div>';
    var foot =
      '<button type="button" class="cf-btn ghost" data-cf-modal="close">取消</button>' +
      '<button type="button" class="cf-btn" data-cf-modal="liveEnter">进入课堂</button>';
    openModal("进入课堂互动", body, foot);
    var role = byId("cfLiveRole");
    role.addEventListener("change", function(){ byId("cfTeacherGate").hidden = role.value !== "teacher"; });
  }
  function enterLive(){
    var role = byId("cfLiveRole").value;
    var room = byId("cfLiveRoom").value.trim();
    var name = byId("cfLiveName").value.trim();
    if(!name){ toast("请输入姓名", "warn"); return; }
    if(role === "teacher" && !cloud().checkTeacherCode(byId("cfTeacherCode").value)){
      toast("教师口令不正确", "warn"); return;
    }
    /* CF6-SCORE：从名单精确绑定发送人姓名与学号，未匹配者保留原输入但不计分 */
    var clean = name.replace(/（\d+）|\(\d+\)/g, "").trim();
    var sidMatch = name.match(/[（(](\d{4,})[）)]/);
    var s = findStudent(clean, sidMatch ? sidMatch[1] : "");
    var realName = s ? s.姓名 : clean;
    var sid = s ? String(s.学号 || "") : "";
    cloud().setIdentity(role, room, realName, sid);
    startLiveSync();
    openLivePanel();
    toast(s ? ("已进入课堂：" + s.姓名 + "（" + shortId(sid) + "）· 已绑定名单") : ("已进入课堂：" + realName + "（未匹配名单，不计分）"), s ? "ok" : "warn");
  }
  function stopLiveSync(){
    if(state.live.dmStop){ state.live.dmStop(); state.live.dmStop = null; }
    if(state.live.qStop){ state.live.qStop(); state.live.qStop = null; }
  }
  function startLiveSync(){
    stopLiveSync();
    var id = liveIdentity();
    if(!id || !hasCloud()) return;
    state.live.lastDm = 0;
    state.live.lastQ = 0;
    state.live.dmStop = cloud().poll(function(){
      return cloud().fetchDanmaku(state.live.lastDm).then(function(rows){
        if(!rows.length) return;
        rows.forEach(function(r){
          state.live.lastDm = Math.max(state.live.lastDm, r.id);
          if(r.visible === false) return;
          if(id.role === "student" && state.live.lastQuestion) gradeCorrectDanmaku(r, state.live.lastQuestion);
          if(id.role === "teacher" || r.nickname !== id.nickname) shoot(r.content, senderDisplay(r));
        });
        if(id.role === "teacher") refreshTeacherList();
      });
    });
    state.live.qStop = cloud().poll(function(){
      return cloud().fetchQuestions(state.live.lastQ).then(function(rows){
        if(!rows.length) return;
        rows.forEach(function(r){ state.live.lastQ = Math.max(state.live.lastQ, r.id); });
        state.live.lastQuestion = rows[rows.length - 1];
        if(id.role === "student") showIncomingQuestion(rows[rows.length - 1]);
        else refreshTeacherList();
      });
    });
  }
  function refreshTeacherList(){
    var m = state.modal;
    if(!m || m.hidden) return;
    var box = byId("cfLiveDmList");
    if(box){
      cloud().fetchDanmaku(0, 100).then(function(rows){
        box.innerHTML = rows.length ? rows.slice().reverse().map(function(r){
          var graded = isDmGraded(r), matched = !!findStudent(r.nickname, r.student_id || r.sender_id);
          return '<div class="cf-dm-row"><span class="cf-dm-nick">' + esc(senderDisplay(r)) + "</span>" +
            '<span class="cf-dm-text">' + esc(r.content) + "</span>" +
            (matched ? (graded ? '<span class="cf-dm-ok">✓ 已加 0.5</span>' : '<button type="button" class="cf-dm-grade" data-correct="' + r.id + '">判为正确 +0.5</button>') : '<span class="cf-dm-unmatched">未匹配名单</span>') +
            (r.visible !== false ? '<button type="button" class="cf-dm-hide" data-hide="' + r.id + '">隐藏</button>' : '<span class="cf-dm-hidden">已隐藏</span>') +
            "</div>";
        }).join("") : '<div class="cf-empty">暂无弹幕</div>';
      }).catch(function(){});
    }
    var qbox = byId("cfLiveQuestionList");
    if(qbox){
      cloud().fetchQuestions(0).then(function(rows){
        qbox.innerHTML = rows.length ? rows.slice().reverse().map(function(r){
          var opts = parseOptions(r.options);
          return '<div class="cf-q-row"><b>#' + r.id + " " + esc(r.stem) + "</b>" +
            '<span class="cf-sub">' + opts.map(function(o, i){ return "ABCD"[i] + ". " + esc(o); }).join(" · ") + "</span>" +
            '<button type="button" class="cf-btn ghost" data-stats="' + r.id + '">答题统计</button>' +
            '<button type="button" class="cf-btn ghost" data-withdraw="' + r.id + '">撤回</button></div>';
        }).join("") : '<div class="cf-empty">暂无已发布题目</div>';
      }).catch(function(){});
    }
  }
  function parseOptions(raw){
    if(Array.isArray(raw)) return raw;
    try { var a = JSON.parse(raw || "[]"); return Array.isArray(a) ? a : []; } catch(e){ return []; }
  }
  function openLivePanel(){
    var id = liveIdentity();
    if(!id) return openLiveEntry();
    if(id.role === "teacher") openTeacherPanel(id);
    else openStudentPanel(id);
  }
  function openTeacherPanel(id){
    var body =
      '<div class="cf-live-head"><span class="cf-badge teacher">教师端</span> 课堂 ' + esc(id.room || cloud().config.defaultRoom) + ' · ' + esc(id.nickname) +
      ' <button type="button" class="cf-btn ghost" data-cf-modal="liveSwitch">切换身份</button></div>' +
      '<h4 class="cf-h4">发布随堂题</h4>' +
      '<label class="cf-field"><span>题干</span><textarea id="cfQStem" rows="2" maxlength="500" placeholder="例如：需求分析阶段的核心产出是什么？"></textarea></label>' +
      '<label class="cf-field"><span>选项（每行一个，A/B/C/D）</span><textarea id="cfQOpts" rows="4" placeholder="需求规格说明书&#10;项目计划&#10;测试报告&#10;用户手册"></textarea></label>' +
      '<label class="cf-field"><span>正确答案</span><select id="cfQAnswer"><option value="0">A</option><option value="1">B</option><option value="2">C</option><option value="3">D</option></select></label>' +
      '<button type="button" class="cf-btn" data-cf-modal="livePublish">发布题目</button>' +
      '<div class="cf-score-rule"><b>平时分</b>：基础 30 分，满分 60 分｜正确弹幕 +0.5｜签到 +0.5｜签退 +0.5｜迟到 -0.5｜早退 -0.5<br>弹幕已与名单发送人匹配；命中正确选项文本/字母自动加分，也可点「判为正确 +0.5」人工确认。</div>' +
      '<h4 class="cf-h4">弹幕管理（发送人 · 内容 · 判分）</h4><div id="cfLiveDmList" class="cf-live-list"><div class="cf-empty">加载中…</div></div>' +
      '<h4 class="cf-h4">已发布题目</h4><div id="cfLiveQuestionList" class="cf-live-list"><div class="cf-empty">加载中…</div></div>';
    var foot = '<button type="button" class="cf-btn ghost" data-cf-modal="scoreList">平时分明细</button>' +
      '<button type="button" class="cf-btn ghost" data-cf-modal="close">关闭</button>';
    openModal("课堂互动 · 教师端", body, foot);
    refreshTeacherList();
    var mb = state.modal.querySelector(".cf-modal-body");
    mb.addEventListener("click", function(e){
      var t = e.target;
      if(t.matches && t.matches("[data-hide]")){
        cloud().hideDanmaku(t.getAttribute("data-hide")).then(function(){ toast("已隐藏该弹幕"); refreshTeacherList(); }).catch(function(err){ toast(err.message, "warn"); });
      }
      if(t.matches && t.matches("[data-correct]")){
        var did = parseInt(t.getAttribute("data-correct"), 10);
        cloud().fetchDanmaku(0, 100).then(function(rows){
          var row = rows.filter(function(x){ return x.id === did; })[0];
          if(!row) return;
          var s = findStudent(row.nickname, row.student_id || row.sender_id);
          if(!s){ toast("发送人未匹配名单，无法计分", "warn"); return; }
          var res = addScore(s, "correct_dm", "教师判定弹幕#" + row.id + "：" + trim(row.content).slice(0, 40), dmScoreKey(row));
          if(res.ok) toast(s.姓名 + " 正确弹幕 +0.5 → 平时分 " + res.score);
          else toast(res.reason, "warn");
          refreshTeacherList();
        }).catch(function(err){ toast(err.message, "warn"); });
      }
      if(t.matches && t.matches("[data-withdraw]")){
        cloud().withdrawQuestion(t.getAttribute("data-withdraw")).then(function(){ toast("题目已撤回"); refreshTeacherList(); }).catch(function(err){ toast(err.message, "warn"); });
      }
      if(t.matches && t.matches("[data-stats]")) showStats(t.getAttribute("data-stats"));
    });
  }
  function showStats(qid){
    cloud().fetchAnswers(qid).then(function(rows){
      var counts = [0, 0, 0, 0];
      rows.forEach(function(r){ if(r.choice >= 0 && r.choice < 4) counts[r.choice]++; });
      var total = rows.length;
      var body = '<p class="cf-sub">题目 #' + esc(qid) + " · 共 " + total + " 份作答</p><div class=\"cf-stats\">" +
        ["A", "B", "C", "D"].map(function(k, i){
          return '<span class="cf-stat">' + k + " <b>" + counts[i] + "</b> 人" + (total ? "（" + Math.round(counts[i] * 100 / total) + "%）" : "") + "</span>";
        }).join("") + "</div>" +
        (total ? '<div class="cf-live-list">' + rows.slice(-20).map(function(r){
          return '<div class="cf-dm-row"><span class="cf-dm-nick">' + esc(r.display_name) + "</span><span class=\"cf-dm-text\">" + "ABCD"[r.choice] + "</span></div>";
        }).join("") + "</div>" : '<div class="cf-empty">暂无作答（空状态）</div>');
      openModal("答题统计", body, '<button type="button" class="cf-btn ghost" data-cf-modal="liveBack">返回教师端</button>');
    }).catch(function(err){ toast(err.message, "warn"); });
  }
  function openStudentPanel(id){
    var matched = findStudent(id.nickname, id.student_id);
    var body =
      '<div class="cf-live-head"><span class="cf-badge">学生端</span> 课堂 ' + esc(id.room || cloud().config.defaultRoom) + ' · ' + esc(senderDisplay(id)) +
      (matched ? ' · 平时分 <b>' + scoreOf(matched.姓名) + '</b>' : '') +
      ' <button type="button" class="cf-btn ghost" data-cf-modal="liveSwitch">切换身份</button></div>' +
      '<div class="cf-score-rule"><b>平时分</b>：基础 30 分，满分 60 分｜正确弹幕 +0.5｜签到 +0.5｜签退 +0.5｜迟到 -0.5｜早退 -0.5</div>' +
      '<label class="cf-field"><span>发送弹幕到教师端（自动绑定发送人）</span><input id="cfLiveDmText" type="text" maxlength="200" placeholder="输入弹幕，回车发送"></label>' +
      '<button type="button" class="cf-btn" data-cf-modal="liveSend">发送弹幕</button>' +
      '<h4 class="cf-h4">当前题目</h4><div id="cfLiveQuestion" class="cf-q-card"><div class="cf-empty">等待教师发布题目…</div></div>' +
      '<p class="cf-sub">弹幕与题目每 2 秒自动同步；命中当前题正确选项文本/字母的弹幕自动加 0.5 分，教师也可人工判定。</p>';
    openModal("课堂互动 · 学生端", body, '<button type="button" class="cf-btn ghost" data-cf-modal="close">关闭</button>');
    var f = byId("cfLiveDmText");
    f.addEventListener("keydown", function(e){ if(e.key === "Enter"){ e.preventDefault(); sendLive(); } });
  }
  function sendLive(){
    var f = byId("cfLiveDmText");
    if(!f || !f.value.trim()){ toast("请输入弹幕内容", "warn"); return; }
    var text = f.value.trim(), id = liveIdentity();
    cloud().sendDanmaku(text).then(function(rows){
      f.value = "";
      shoot(text, senderDisplay(id));
      var row = rows && rows[0];
      if(row && state.live.lastQuestion){
        var g = gradeCorrectDanmaku(row, state.live.lastQuestion);
        if(g.ok) toast("正确弹幕 +0.5 → 平时分 " + g.score);
      }
      f.focus();
    }).catch(function(err){ toast(err.message, "warn"); });
  }
  function showIncomingQuestion(q){
    var box = byId("cfLiveQuestion");
    if(!box) return;
    if(state.live.currentQ === q.id) return;
    state.live.currentQ = q.id;
    var opts = parseOptions(q.options);
    box.innerHTML = '<div class="cf-q-stem">#' + q.id + " " + esc(q.stem) + "</div>" +
      opts.map(function(o, i){
        return '<button type="button" class="cf-q-opt" data-answer="' + q.id + ":" + i + '">' + "ABCD"[i] + ". " + esc(o) + "</button>";
      }).join("");
    var mb = state.modal && state.modal.querySelector(".cf-modal-body");
    if(!mb) return;
    mb.onclick = function(e){
      var b = e.target.closest ? e.target.closest("[data-answer]") : null;
      if(!b) return;
      var parts = b.getAttribute("data-answer").split(":");
      cloud().submitAnswer(parts[0], parts[1]).then(function(){
        toast("已提交答案 " + "ABCD"[parseInt(parts[1], 10)]);
        Array.prototype.forEach.call(box.querySelectorAll(".cf-q-opt"), function(x){ x.classList.remove("picked"); });
        b.classList.add("picked");
      }).catch(function(err){ toast(err.message, "warn"); });
    };
  }

  /* ---------------- 弹幕 ---------------- */
  function shoot(text, sender){
    var layer = byId("cfDanmaku");
    if(!layer || layer.hidden || !text) return;
    var item = document.createElement("span");
    item.className = "cf-danmaku-item";
    item.textContent = (sender ? sender + "：" : "") + text;
    item.style.top = (6 + Math.random() * 76) + "%";
    item.style.animationDuration = (10 + Math.random() * 5) + "s";
    layer.appendChild(item);
    item.addEventListener("animationend", function(){ item.remove(); });
  }
  function toggleDanmaku(btn){
    state.danmakuOn = !state.danmakuOn;
    var layer = byId("cfDanmaku");
    if(!layer){
      layer = document.createElement("div");
      layer.id = "cfDanmaku";
      layer.className = "cf-danmaku";
      layer.hidden = true;
      layer.setAttribute("aria-hidden", "true");
      document.body.appendChild(layer);
    }
    layer.hidden = !state.danmakuOn;
    if(btn){
      btn.classList.toggle("on", state.danmakuOn);
      btn.setAttribute("aria-pressed", String(state.danmakuOn));
    }
    if(state.danmakuOn){
      shoot("ClassFlow 弹幕已开启");
      state.danmakuTimer = setInterval(function(){
        shoot(SEEDS[Math.floor(Math.random() * SEEDS.length)]);
      }, 2800);
      openDanmakuInput();
    }else{
      clearInterval(state.danmakuTimer);
      state.danmakuTimer = null;
      layer.innerHTML = "";
      toast("弹幕已关闭");
    }
  }
  function openDanmakuInput(){
    var body =
      '<p class="cf-sub">本机弹幕仅在当前页面显示，不上传、不共享、不计入平时分；需计入平时分的弹幕请在「互动」中绑定名单身份后发送。</p>' +
      '<label class="cf-field"><span>弹幕内容</span><input id="cfDanmakuText" type="text" maxlength="60" placeholder="例如：这道题我选 B，对吗？"></label>';
    var foot =
      '<button type="button" class="cf-btn" data-cf-modal="send">发送弹幕</button>' +
      '<button type="button" class="cf-btn ghost" data-cf-modal="stop">关闭弹幕</button>' +
      '<button type="button" class="cf-btn ghost" data-cf-modal="close">关闭面板</button>';
    openModal("课堂弹幕", body, foot);
    var f = byId("cfDanmakuText");
    f.addEventListener("keydown", function(e){
      if(e.key === "Enter"){
        e.preventDefault();
        if(f.value.trim()){ shoot(f.value.trim()); f.value = ""; f.focus(); }
        else toast("请输入弹幕内容", "warn");
      }
    });
  }

  /* ---------------- 练习入口 ---------------- */
  function openPractice(){
    var titles = [
      "信息系统与智能体概述", "规划与可行性", "需求分析", "总体设计与架构",
      "知识库与提示词", "记忆与多模态", "工作流与多智能体", "低代码与 AI 编程", "实施测试与项目管理"
    ];
    var cards = titles.map(function(t, i){
      var n = i + 1 < 10 ? "0" + (i + 1) : String(i + 1);
      return '<a class="cf-practice-card" href="' + baseHref() + 'ch' + n + '.html"><b>第 ' + n + " 章</b>" + esc(t) + "</a>";
    }).join("");
    var body =
      '<p class="cf-sub">九章练习与实验入口均来自教材现有页面，点击即可打开。</p>' +
      '<div class="cf-practice-grid">' + cards +
        '<a class="cf-practice-card" href="' + baseHref() + 'lab-redesign.html"><b>实验体系</b>抗 AI 代做四机制</a>' +
        '<a class="cf-practice-card" href="' + baseHref() + 'project-packs.html"><b>场景项目包</b>三套贯穿式项目</a>' +
        '<a class="cf-practice-card" href="' + baseHref() + '课程实验环境.html"><b>实验环境</b>平台与工具说明</a>' +
      "</div>";
    openModal("练习入口", body, '<button type="button" class="cf-btn ghost" data-cf-modal="close">关闭</button>');
  }

  /* ---------------- 启动 ---------------- */
  document.addEventListener("DOMContentLoaded", function(){
    var local = loadLocal();
    if(local) state.roster = local;
    else loadFromRepo(true).catch(function(){});
    state.score = loadScore();
    initDock();
    if(cloud() && cloud().getIdentity()){
      cloud().ready().then(startLiveSync).catch(function(){});
    }
  });

  /* 供自动化检查使用（CF5-A5 新增 maskStudentId/randomCall/archiveClassroom/isValidStudentId） */
  window.ClassFlow = {
    parseText: parseRosterText,
    guessMapping: guessMapping,
    rosterJson: rosterJson,
    getRoster: function(){ return state.roster; },
    isValidStudentId: isValidStudentId,
    maskStudentId: maskStudentId,
    randomCall: randomCall,
    archiveClassroom: archiveClassroom,
    /* CF6-SCORE 课堂积分与身份匹配 */
    scoreRules: SCORE_RULES,
    scoreBase: SCORE_BASE,
    scoreCap: SCORE_CAP,
    scoreOf: scoreOf,
    scoreRecordsOf: scoreRecordsOf,
    addScore: addScore,
    findStudent: findStudent,
    senderDisplay: senderDisplay,
    gradeCorrectDanmaku: gradeCorrectDanmaku
  };
})();
