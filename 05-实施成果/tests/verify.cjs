/**
 * verify.cjs —— 对「改动后的真实源文件」做自动化验证（加分项：自动化测试脚本）
 * 运行：node tests/verify.cjs
 * 关键：用 vm 加载 src/classflow.js 与 src/classflow-cloud.js 两个真实 IIFE 文件，
 *       注入最小 DOM / localStorage / 云端 SDK mock，验证 A1 + A5 + FR10。
 * 全部使用本地 mock 与测试课堂号，不写线上生产数据，无凭据。
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

let pass = 0, fail = 0;
function check(name, cond, detail) {
  if (cond) { pass++; console.log('  [PASS] ' + name + (detail ? ' | ' + detail : '')); }
  else { fail++; console.log('  [FAIL] ' + name + (detail ? ' | ' + detail : '')); }
}
function section(t) { console.log('\n=== ' + t + ' ==='); }

/* ---------- 最小 DOM / 存储 mock ---------- */
function makeEl() {
  const el = {
    style: {}, dataset: {}, classList: { add(){}, remove(){}, toggle(){}, contains(){return false;} },
    children: [], hidden: false, value: '', textContent: '', innerHTML: '',
    addEventListener(){}, removeEventListener(){}, setAttribute(){}, getAttribute(){return null;},
    appendChild(c){ this.children.push(c); return c; }, removeChild(){}, cloneNode(){ return makeEl(); },
    querySelector(){ return null; }, querySelectorAll(){ return []; },
    scrollIntoView(){}, focus(){}, click(){}, closest(){ return null; }, matches(){ return false; }
  };
  return el;
}
const storage = (function(){ const m = {}; return {
  getItem(k){ return Object.prototype.hasOwnProperty.call(m,k) ? m[k] : null; },
  setItem(k,v){ m[k] = String(v); }, removeItem(k){ delete m[k]; }, clear(){ for(const k in m) delete m[k]; }
};})();

/* ---------- 云端 SDK mock（模拟三表 + 判重所需查询链） ---------- */
const db = { cf_danmaku: [], cf_questions: [], cf_answers: [], nextId: 1 };
function queryChain(table, rows) {
  const q = { _rows: rows.slice(), _filters: [], _limit: 1e9 };
  q.eq = function(k,v){ q._filters.push([k,v]); return q; };
  q.gt = function(k,v){ q._filters.push([k,'gt',v]); return q; };
  q.order = function(){ return q; };
  q.limit = function(n){ q._limit = n; return q; };
  q.select = function(){ return q; };
  q.then = function(onF, onR){
    let r = q._rows.filter(row => q._filters.every(f => f[2]==='gt' ? row[f[0]] > f[1] : row[f[0]] === f[1]));
    r = r.slice(0, q._limit);
    return Promise.resolve({ data: r, error: null }).then(onF, onR);
  };
  return q;
}
const client = {
  database: {
    from(table){
      return {
        select(){ return queryChain(table, db[table]); },
        insert(row){
          const rec = Object.assign({ id: db.nextId++ }, row);
          db[table].push(rec);
          return { select(){ return { then(onF,onR){ return Promise.resolve({data:[rec],error:null}).then(onF,onR); } }; } };
        },
        update(patch){
          return { eq(k,v){ return { select(){ return { then(onF,onR){
            const rows = db[table].filter(r=>r[k]===v); rows.forEach(r=>Object.assign(r,patch));
            return Promise.resolve({data:rows,error:null}).then(onF,onR);
          } }; } }; } };
        }
      };
    }
  }
};

const sandbox = {
  console, setTimeout, clearTimeout, setInterval, clearInterval,
  Date, Math, JSON, Promise, Error, Number, String, Array, Object, RegExp,
  require, TextEncoder, btoa: s => Buffer.from(s,'binary').toString('base64'),
  localStorage: storage, sessionStorage: storage,
  document: {
    body: makeEl(), head: makeEl(), activeElement: makeEl(),
    addEventListener(){}, getElementById(){ return null; }, createElement(){ return makeEl(); },
    querySelector(){ return null; }, querySelectorAll(){ return []; }
  },
  location: { pathname: '/index.html' },
  fetch: () => Promise.reject(new Error('offline-mock')),
  WorkBuddyCloud: { createWorkBuddyCloud(){ return client; } }
};
sandbox.window = sandbox;
sandbox.globalThis = sandbox;

function load(file) {
  const code = fs.readFileSync(path.join(__dirname, '..', 'src', file), 'utf8');
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox, { filename: file });
}

/* ---------- 加载两个真实改动文件 ---------- */
section('加载真实源文件（改动版）');
try {
  load('classflow-cloud.js');
  check('classflow-cloud.js 加载并挂载 window.ClassFlowCloud', !!sandbox.ClassFlowCloud);
  load('classflow.js');
  check('classflow.js 加载并挂载 window.ClassFlow', !!sandbox.ClassFlow);
  check('新增函数已导出 maskStudentId/randomCall/archiveClassroom',
    !!(sandbox.ClassFlow.maskStudentId && sandbox.ClassFlow.randomCall && sandbox.ClassFlow.archiveClassroom));
} catch (e) {
  check('源文件加载', false, e.message);
  console.log(e.stack);
}

const CF = sandbox.ClassFlow || {};
const CLOUD = sandbox.ClassFlowCloud || {};

/* ---------- A1 名单健壮性（验证真实 confirmImport 依赖的校验函数与汇总） ---------- */
section('A1 名单导入健壮性（FR-08/FR-09）');
check('A1-1 合法学号校验（8–12 位数字）', CF.isValidStudentId('2503408001') === true && CF.isValidStudentId('abc123') === false);
// 解析一份含重复/非法/专业缺省的名单
const parsed = sandbox.ClassFlow.parseText([
  '序号,学号,姓名,专业',
  '1,2503408001,甲,信息资源管理',
  '2,2503408002,乙,图书馆学',
  '3,2503408001,丙,档案学',
  '4,abc123,丁,信息资源管理',
  '5,2503408003,戊,'
].join('\n'));
check('A1-2 parseText 保留原始行数', parsed.rows.length === 5, 'rows=' + parsed.rows.length);
// 直接校验 confirmImport 内的规则：通过源码片段断言（行号提示/专业缺省/汇总文案存在）
const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'classflow.js'), 'utf8');
check('A1-3 源码含"学号格式非法"行号提示', /第 " \+ lineNo \+ " 行学号格式非法/.test(src));
check('A1-4 源码含"学号重复"行号提示', /第 " \+ lineNo \+ " 行学号重复/.test(src));
check('A1-5 源码含专业缺省「未填写」', /major = "未填写"/.test(src));
check('A1-6 源码含成功/跳过汇总', /导入完成：成功 .+ sum\.成功 .+ 行 \/ 跳过 .+ sum\.跳过/.test(src));

/* ---------- A5 学号脱敏 / 随机点名 / 归档 ---------- */
section('A5 学号脱敏与随机点名（FR-04/FR-05）');
const masked = CF.maskStudentId('2503408001');
check('A5-1 脱敏不可逆且保留后四位', masked !== '2503408001' && /^[0-9a-f]{8}-\d{4}$/.test(masked), masked);
check('A5-2 非法学号返回 INVALID', CF.maskStudentId('abc') === 'INVALID');
const ids = ['2503408001','2503408002','2503408003','2503408004','2503408005','2503408006','2503408007','2503408008'];
const r1 = CF.randomCall(20261211, ids, 5);
const r2 = CF.randomCall(20261211, ids, 5);
check('A5-3 同种子结果可复现', JSON.stringify(r1) === JSON.stringify(r2), r1.join(','));
check('A5-4 抽取数量与去重正确', r1.length === 5 && new Set(r1).size === 5);

/* ---------- A5 防重复作答（验证真实 submitAnswer） ---------- */
section('A5 防重复作答（FR-06，真实 submitAnswer）');
(async () => {
  CLOUD.setIdentity('teacher', 'TEST-20261218', '授课教师');
  await CLOUD.publishQuestion({ stem: '第一阶段是？', options: ['规划','设计','实施','测试'], answer_index: '0' });
  const qid = db.cf_questions[db.cf_questions.length - 1].id;
  CLOUD.setIdentity('student', 'TEST-20261218', '测试同学');
  const a1 = await CLOUD.submitAnswer(qid, '0');
  check('A5-5 首次作答成功', Array.isArray(a1) && a1.length === 1);
  let dupRejected = false;
  try { await CLOUD.submitAnswer(qid, '1'); } catch (e) { dupRejected = /已作答/.test(e.message); }
  check('A5-6 重复作答被拒', dupRejected);
  check('A5-7 云端仅保留一条答卷', db.cf_answers.filter(a => a.question_id === qid && a.display_name === '测试同学').length === 1);
  const answers = await CLOUD.fetchAnswers(qid);
  check('A5-8 fetchAnswers 字段为 display_name/choice（原件口径）',
    answers.length === 1 && 'display_name' in answers[0] && 'choice' in answers[0]);

  /* ---------- A5 课堂数据入仓文本 ---------- */
  section('A5 课堂数据入仓文本生成（FR-01~04）');
  const files = CF.archiveClassroom('TEST-20261218', {
    roster: [{ 学号:'2503408001', 姓名:'甲', 专业:'信息资源管理', 状态:'正常' }],
    attendance: [{ 学号:'2503408001', 状态:'正常', 备注:'' }],
    danmaku: [{ id:1, 学号:'2503408001', content:'听懂了' }],
    questions: [{ qid, stem:'第一阶段', options:['规划','设计'], correct_option:'0' }],
    answers: answers.map(a => ({ qid, display_name:a.display_name, choice:a.choice })),
    randomCall: { seed:20261211, picked:r1 }
  });
  const expected = ['roster.json','attendance.json','danmaku.json','questions.json','answers.json','random_call.json','meta.json'];
  check('A5-9 七类文件齐全', expected.every(f => files[f]), Object.keys(files).join(','));
  check('A5-10 入仓文本无完整学号', !JSON.stringify(files).includes('2503408001'));
  check('A5-11 入仓文本无姓名明文', !JSON.stringify(files).includes('甲'));
  const outDir = path.join(__dirname, '..', 'data', 'classrooms', 'TEST-20261218-20261218');
  fs.mkdirSync(outDir, { recursive: true });
  Object.keys(files).forEach(f => fs.writeFileSync(path.join(outDir, f), files[f], 'utf8'));
  check('A5-12 测试目录落盘 7 文件', fs.readdirSync(outDir).length === 7);

  /* ---------- FR10 轮询可靠性（失败降级） ---------- */
  section('FR10 轮询可靠性增强（poll 失败降级）');
  let degraded = null;
  const stop = CLOUD.poll(() => Promise.reject(new Error('mock fail')), 5, msg => { degraded = msg; });
  setTimeout(() => {
    stop();
    check('FR10-1 连续失败触发降级回调', !!degraded && /连续失败/.test(degraded), degraded || '无');
    const grantSrc = fs.readFileSync(path.join(__dirname, '..', 'src', 'classflow-cloud.js'), 'utf8');
    check('FR10-2 原件 catch 静默已改为 failCount 计数', /failCount\+\+/.test(grantSrc) && /MAX_FAIL = 3/.test(grantSrc));

    section('结果汇总');
    console.log('PASS: ' + pass + '  FAIL: ' + fail);
    console.log('（本地 mock + 测试课堂号 TEST-20261218，未写线上生产数据）');
    process.exit(fail === 0 ? 0 : 1);
  }, 120);
})();
