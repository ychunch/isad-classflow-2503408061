/* ===========================================================
   ClassFlow Cloud · 本地演示数据层（Local Mock）
   用途：在教材站静态页面本地演示 9 项功能，零云端写入，严格遵守考试红线
         "禁止对线上云端生产数据写入/删除，验证只用测试课堂号或本地 mock"。
   契约：与 classflow-cloud.js 暴露完全相同的 window.ClassFlowCloud API，
         因此 classflow.js 无需任何分支改动；切换真云端只需在 HTML 中
         把本文件替换为 classflow-cloud.js。
   数据：localStorage 模拟 cf_danmaku / cf_questions / cf_answers 三表，
         含按 (room, question_id, display_name) 作答判重与学生端答案列 42501 隔离。
   =========================================================== */
(function () {
  "use strict";

  var DB_KEY = "isad_classflow_mock_db_v1";
  var ID_KEY = "isad_classflow_live_identity_v1";

  var CFG = {
    mode: "local-mock",
    endpoint: "local://isad-classflow-mock",
    publishableKey: "LOCAL-DEMO-ONLY",
    sdkLocal: "",
    sdkCdn: "",
    teacherCode: "isad-teacher-2026",
    defaultRoom: "TEST-20261218",
    pollMs: 2000
  };

  var state = { identity: null };

  function trim(v) { return String(v == null ? "" : v).trim(); }
  function now() { return new Date().toISOString(); }
  function loadDB() {
    try {
      var o = JSON.parse(localStorage.getItem(DB_KEY) || "null");
      if (o && o.seq && Array.isArray(o.danmaku) && Array.isArray(o.questions) && Array.isArray(o.answers)) return o;
    } catch (e) {}
    return { seq: { dm: 0, q: 0, a: 0 }, danmaku: [], questions: [], answers: [] };
  }
  function saveDB(db) {
    try { localStorage.setItem(DB_KEY, JSON.stringify(db)); } catch (e) {}
    return db;
  }
  function loadIdentity() {
    try {
      var o = JSON.parse(localStorage.getItem(ID_KEY) || "null");
      return o && o.role && o.nickname ? o : null;
    } catch (e) { return null; }
  }
  function roomOf() { return (state.identity && state.identity.room) || CFG.defaultRoom; }
  function reject(msg) { return Promise.reject(new Error(msg)); }

  /* CF6-SCORE：第 4 参 student_id 可选，真云端 setIdentity 忽略该参，契约保持兼容 */
  function setIdentity(role, room, nickname, studentId) {
    state.identity = {
      role: role === "teacher" ? "teacher" : "student",
      room: trim(room) || CFG.defaultRoom,
      nickname: trim(nickname) || "同学",
      student_id: trim(studentId || "")
    };
    try { localStorage.setItem(ID_KEY, JSON.stringify(state.identity)); } catch (e) {}
    return state.identity;
  }
  function clearIdentity() {
    state.identity = null;
    try { localStorage.removeItem(ID_KEY); } catch (e) {}
  }

  /* ---------------- 弹幕 ---------------- */
  function sendDanmaku(text) {
    if (!state.identity) return reject("请先进入课堂");
    var content = trim(text).slice(0, 200);
    if (!content) return reject("弹幕内容不能为空");
    var db = loadDB();
    var row = {
      id: ++db.seq.dm, room: roomOf(), content: content,
      nickname: state.identity.nickname,
      student_id: state.identity.student_id || "",
      sender_name: state.identity.nickname,
      visible: true, created_at: now()
    };
    db.danmaku.push(row);
    saveDB(db);
    return Promise.resolve([row]);
  }
  function fetchDanmaku(sinceId, limit) {
    var n = parseInt(sinceId, 10) || 0;
    var cap = Math.min(parseInt(limit, 10) || 50, 100);
    var rows = loadDB().danmaku.filter(function (r) {
      return r.room === roomOf() && r.id > n;
    }).sort(function (a, b) { return a.id - b.id; }).slice(0, cap);
    return Promise.resolve(rows);
  }
  function hideDanmaku(id) {
    if (!state.identity || state.identity.role !== "teacher") return reject("仅教师可隐藏弹幕");
    var db = loadDB();
    var row = db.danmaku.filter(function (r) { return r.id === parseInt(id, 10); })[0];
    if (!row) return reject("弹幕不存在");
    row.visible = false;
    saveDB(db);
    return Promise.resolve([row]);
  }

  /* ---------------- 题目 ---------------- */
  function publishQuestion(q) {
    if (!state.identity || state.identity.role !== "teacher") return reject("仅教师可发布题目");
    var stem = trim(q.stem).slice(0, 500);
    if (!stem) return reject("题干不能为空");
    var opts = (q.options || []).map(function (o) { return trim(o).slice(0, 120); }).filter(Boolean);
    if (opts.length < 2) return reject("至少需要两个选项");
    var db = loadDB();
    var row = {
      id: ++db.seq.q, room: roomOf(), stem: stem,
      options: JSON.stringify(opts),
      answer_index: parseInt(q.answer_index, 10) >= 0 ? parseInt(q.answer_index, 10) : 0,
      explanation: trim(q.explanation || "").slice(0, 500),
      published: true, created_at: now(), updated_at: now()
    };
    db.questions.push(row);
    saveDB(db);
    return Promise.resolve([row]);
  }
  function fetchQuestions(sinceId) {
    var n = parseInt(sinceId, 10) || 0;
    var rows = loadDB().questions.filter(function (r) {
      return r.room === roomOf() && r.published !== false && r.id > n;
    }).sort(function (a, b) { return a.id - b.id; }).slice(0, 100);
    return Promise.resolve(rows);
  }
  function withdrawQuestion(id) {
    if (!state.identity || state.identity.role !== "teacher") return reject("仅教师可撤回题目");
    var db = loadDB();
    var row = db.questions.filter(function (r) { return r.id === parseInt(id, 10); })[0];
    if (!row) return reject("题目不存在");
    row.published = false;
    row.updated_at = now();
    saveDB(db);
    return Promise.resolve([row]);
  }

  /* ---------------- 答卷（判重 + 学生端答案列隔离） ---------------- */
  function submitAnswer(questionId, choice) {
    if (!state.identity) return reject("请先进入课堂");
    var qid = parseInt(questionId, 10);
    var idx = parseInt(choice, 10);
    if (!qid || idx < 0) return reject("作答无效");
    var db = loadDB();
    var who = state.identity.nickname;
    var dup = db.answers.filter(function (a) {
      return a.room === roomOf() && a.question_id === qid && a.display_name === who;
    });
    if (dup.length) return reject("该题已作答，请勿重复提交");
    var row = {
      id: ++db.seq.a, room: roomOf(), question_id: qid,
      display_name: who, choice: idx, created_at: now()
    };
    db.answers.push(row);
    saveDB(db);
    return Promise.resolve([row]);
  }
  function fetchAnswers(questionId) {
    /* 对应云端列级 REVOKE：学生端读取答案列报 42501，只有教师端能看统计 */
    if (!state.identity) return reject("请先进入课堂");
    if (state.identity.role !== "teacher") {
      return reject("42501: permission denied for table cf_answers（学生端答案列已隔离）");
    }
    var rows = loadDB().answers.filter(function (a) {
      return a.room === roomOf() && a.question_id === parseInt(questionId, 10);
    }).sort(function (a, b) { return a.id - b.id; }).slice(0, 500);
    return Promise.resolve(rows);
  }

  /* ---------------- 轮询调度（与改动版一致，失败计数不静默吞错） ---------------- */
  function poll(task, ms, onFail) {
    var timer = null, stopped = false, failCount = 0, MAX_FAIL = 3;
    function run() {
      if (stopped) return;
      Promise.resolve().then(task).then(function () {
        failCount = 0;
      }).catch(function (err) {
        failCount++;
        if (failCount >= MAX_FAIL && !stopped) {
          stopped = true;
          if (timer) { clearInterval(timer); timer = null; }
          if (typeof onFail === "function") onFail("连接异常，已连续失败 " + failCount + " 次");
        }
      });
    }
    run();
    timer = setInterval(run, ms || CFG.pollMs);
    return function () { stopped = true; if (timer) clearInterval(timer); };
  }

  state.identity = loadIdentity();

  window.ClassFlowCloud = {
    config: CFG,
    ready: function () { return Promise.resolve(true); },
    getIdentity: function () { return state.identity; },
    setIdentity: setIdentity,
    clearIdentity: clearIdentity,
    checkTeacherCode: function (code) { return trim(code) === CFG.teacherCode; },
    sendDanmaku: sendDanmaku,
    fetchDanmaku: fetchDanmaku,
    hideDanmaku: hideDanmaku,
    publishQuestion: publishQuestion,
    fetchQuestions: fetchQuestions,
    withdrawQuestion: withdrawQuestion,
    submitAnswer: submitAnswer,
    fetchAnswers: fetchAnswers,
    poll: poll
  };
  /* 供自动化测试核验本地数据层状态 */
  window.ClassFlowMockDB = {
    reset: function () { return saveDB({ seq: { dm: 0, q: 0, a: 0 }, danmaku: [], questions: [], answers: [] }); },
    dump: loadDB,
    key: DB_KEY
  };
})();
