// Exam-rush load test: N students log in, start, autosave and then submit at (almost) the same instant.
//
// STAGING ONLY. This WRITES (attempts, autosave state, submissions). Never point it at the shared dev
// database or production. See scripts/LOAD_TEST.md for prerequisites.
//
//   k6 run -e API_BASE_URL=https://staging.example.org -e EXAM_ID=<uuid> \
//          -e STUDENTS_FILE=./students.json scripts/k6_exam_submit.js
//
// Env: API_BASE_URL (required), EXAM_ID (required, a Live exam in the staging school),
//      STUDENTS_FILE (required, JSON [{"email":"...","password":"..."}], >= TARGET_VUS entries),
//      TARGET_VUS (default 100), RAMP_SECONDS (default 60), BARRIER_GRACE_SECONDS (default 20),
//      AUTOSAVES (default 3), P95_MS (default 1500), CONFIRM_STAGING=yes (required safety latch).
import http from 'k6/http';
import { check, fail, sleep } from 'k6';
import { SharedArray } from 'k6/data';
import { Counter, Rate, Trend } from 'k6/metrics';

const TARGET_VUS = parseInt(__ENV.TARGET_VUS || '100', 10);
const RAMP_SECONDS = parseInt(__ENV.RAMP_SECONDS || '60', 10);
const BARRIER_GRACE = parseInt(__ENV.BARRIER_GRACE_SECONDS || '20', 10);
const AUTOSAVES = parseInt(__ENV.AUTOSAVES || '3', 10);
const P95_MS = parseInt(__ENV.P95_MS || '1500', 10);

const students = new SharedArray('students', () => {
  if (!__ENV.STUDENTS_FILE) return [];
  return JSON.parse(open(__ENV.STUDENTS_FILE));
});

const submitOk = new Rate('submit_ok');                    // first submit returned 200 + Submitted
const retrySameAttempt = new Rate('submit_retry_same');    // retry returned 200 and the same attempt id
const submitLatency = new Trend('submit_latency', true);
const flowErrors = new Counter('flow_errors');

export const options = {
  scenarios: {
    exam_rush: {
      executor: 'ramping-vus',
      startVUs: 0,
      stages: [
        { duration: `${RAMP_SECONDS}s`, target: TARGET_VUS },          // login + start + autosave
        { duration: `${BARRIER_GRACE + 30}s`, target: TARGET_VUS },    // hold through the submit barrier
        { duration: '10s', target: 0 },
      ],
      gracefulRampDown: '30s',
    },
  },
  thresholds: {
    http_req_failed: ['rate<0.01'],
    http_req_duration: [`p(95)<${P95_MS}`],
    'http_req_duration{name:submit}': [`p(95)<${P95_MS * 2}`],
    submit_ok: ['rate==1'],
    submit_retry_same: ['rate==1'],
    flow_errors: ['count==0'],
  },
};

export function setup() {
  if (__ENV.CONFIRM_STAGING !== 'yes') fail('Set -e CONFIRM_STAGING=yes: this test writes data and must only target staging.');
  for (const key of ['API_BASE_URL', 'EXAM_ID', 'STUDENTS_FILE']) {
    if (!__ENV[key]) fail(`Missing required env var ${key}`);
  }
  if (students.length < TARGET_VUS) fail(`STUDENTS_FILE has ${students.length} entries; need >= ${TARGET_VUS}`);
  const host = __ENV.API_BASE_URL.toLowerCase();
  if (host.includes('aiven') || (host.includes('onrender') && !host.includes('staging'))) {
    fail('API_BASE_URL looks like the shared/production backend. Refusing to run.');
  }
  // Simultaneous-submit barrier: every VU waits until this wall-clock second before submitting.
  return { submitAt: Date.now() / 1000 + RAMP_SECONDS + BARRIER_GRACE };
}

function json(res) {
  try { return res.json(); } catch (_e) { return null; }
}

export default function (data) {
  if (__ITER > 0) { sleep(5); return; }   // one exam attempt per student; spare iterations idle

  const base = __ENV.API_BASE_URL.replace(/\/$/, '');
  const api = `${base}/api/v1`;
  const examId = __ENV.EXAM_ID;
  const cred = students[(__VU - 1) % students.length];
  const jsonHeaders = { 'Content-Type': 'application/json' };

  const login = http.post(`${api}/auth/login`, JSON.stringify({ email: cred.email, password: cred.password }), { headers: jsonHeaders, tags: { name: 'login' } });
  if (!check(login, { 'login 200': (r) => r.status === 200 })) { flowErrors.add(1); return; }
  const auth = { headers: { ...jsonHeaders, Authorization: `Bearer ${json(login).access_token}` } };

  const start = http.post(`${api}/student/exams/${examId}/start`, null, { ...auth, tags: { name: 'start' } });
  const started = json(start);
  if (!check(start, { 'start 200': (r) => r.status === 200 }) || !started) { flowErrors.add(1); return; }
  const attemptId = started.attempt_id;
  const questions = started.questions || [];

  const answers = {};
  for (let i = 1; i <= AUTOSAVES; i++) {
    for (const q of questions.slice(0, Math.ceil((questions.length * i) / AUTOSAVES))) answers[q.id] = `vu${__VU} answer to ${q.id}`;
    const save = http.put(`${api}/student/exams/${examId}/autosave`, JSON.stringify({ attempt_id: attemptId, answers, marked_ids: [] }), { ...auth, tags: { name: 'autosave' } });
    if (!check(save, { 'autosave 200': (r) => r.status === 200 })) flowErrors.add(1);
    sleep(1 + Math.random() * 2);
  }

  // Barrier: wait until the common submit instant.
  const wait = data.submitAt - Date.now() / 1000;
  if (wait > 0) sleep(wait);

  const key = `k6-${__VU}-${attemptId}`;
  const body = JSON.stringify({ attempt_id: attemptId, idempotency_key: key, answers });
  const first = http.post(`${api}/student/exams/${examId}/submit`, body, { ...auth, tags: { name: 'submit' } });
  submitLatency.add(first.timings.duration);
  const firstBody = json(first);
  submitOk.add(first.status === 200 && !!firstBody && firstBody.status === 'Submitted');

  // Idempotency: the identical retry must succeed and refer to the SAME attempt.
  const retry = http.post(`${api}/student/exams/${examId}/submit`, body, { ...auth, tags: { name: 'submit_retry' } });
  const retryBody = json(retry);
  retrySameAttempt.add(retry.status === 200 && !!retryBody && !!firstBody && retryBody.id === firstBody.id && retryBody.id === attemptId);
}
