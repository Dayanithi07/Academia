# Caching

How Academia caches data, where each cache lives, how long it lasts, and what clears it.
Source of truth in code: `backend/app/core/cache.py`, `backend/app/core/cache_policy.py`,
`frontend/src/lib/cachePolicy.ts`, `frontend/src/services/apiCache.ts`, `frontend/public/_headers`.
If you change a lifetime or add a cached endpoint, change it in the code **and** in this file.

## 1. The layers

| # | Layer | Holds | Where | Longest life |
| :-- | :--- | :--- | :--- | :--- |
| 1 | **Static assets** (JS, CSS, images) | The app itself | Browser HTTP cache, set by `frontend/public/_headers` | 1 year (`immutable`) |
| 2 | **App shell** (`index.html`) | Pointer to the newest assets | Browser, always revalidated | 0 (`no-cache`) |
| 3 | **Server response cache** | JSON of read endpoints | Valkey, shared by all API workers | 5 min |
| 4 | **HTTP revalidation** | Nothing stored; `ETag` → `304 Not Modified` | Browser ↔ API | per request |
| 5 | **Browser data cache** | JSON of read endpoints | Memory + `sessionStorage` (`apiCache.ts`) | 10 min (review), usually 30 s – 2 min |
| 6 | **Screen cache** | What a mounted screen shows | react-query (`lib/queryClient.ts`) | 30 s fresh, 10 min kept |
| 7 | **In-process user lookup** | Account status/role for the token's user | API worker memory (`dependencies/auth.py`) | 60 s |

Layers 1–2 answer "the initial loading page": the code is downloaded once and reused for a year;
only the tiny `index.html` is checked on each visit.

## 2. Where user-specific data lives

| Data | Server (Valkey) key scope | Browser | Never |
| :--- | :--- | :--- | :--- |
| A student's results, performance, recommendations, answer review | `u-<user id>` | memory + `sessionStorage`, cleared on sign-in/out | shared HTTP caches (`Cache-Control: private`) |
| A school's papers, bank, exams, duplicates, reports | `<school id>` | same | another school's scope |
| Admin lists (schools, users, grants, takedowns, content, audit, telemetry) | `admin` | same | non-Admin roles (the route checks the role before the cache is read) |
| Sign-up school / teacher options | `public` | same, plus `max-age=300` | anything personal |

Rules that keep tenants apart:

- Every key starts `v1:<scope>:<resource>`; the scope comes from the verified token, never from the request.
- Role checks (`require_roles`) run before the cache is read.
- Students get the question bank with `correct_option` removed, and the key includes `student: true`.
- Signing in or out, or a session ending, empties the browser data cache and react-query.

## 3. Server response cache (Valkey)

Key: `v1:{scope}:{resource}[:{hash of query params}]`.
Every entry is also added to a **tag** set `v1:tag:{scope}:{resource}`. A write deletes the whole tag.
A tag set lives 2 h, longer than any entry.

### What is cached

| Resource | Endpoints (GET) | Scope | TTL | Cleared when |
| :--- | :--- | :--- | :--- | :--- |
| `papers` | `/teacher/papers`, `/hod/submissions`, `/hod/question-edits` | school | 30 s | any paper or question create / edit / delete / submit / approve / reject |
| `bank` | `/question-bank` (filters in key), `/hod/reports` | school | 5 min (60 s if the result includes another school's questions) | paper or question change, takedown resolved, content status change, grant created or revoked |
| `duplicates` | `/hod/duplicates` | school | 60 s | paper change, duplicate resolved |
| `exams` | `/teacher/exams`, `/student/exams` | school | 60 s | exam created or saved |
| `grants-target` | grant lookup inside `/question-bank` | school | 5 min | grant created or revoked |
| `student` | `/student/results`, `/student/performance`, `/student/recommendations`, `/student/results/{id}/review` | `u-<user id>` | 2 min | that student's attempt started, saved, submitted or graded. Recommendations are also tagged with the school's `bank`. |
| `schools` | `/admin/schools` | `admin` | 5 min | school created or edited |
| `users` | `/admin/users` (limit/offset in key) | `admin` | 60 s | user created, edited, bulk-imported, or approved from a registration request |
| `grants` | `/admin/grants` | `admin` | 5 min | grant created or revoked |
| `takedowns` | `/admin/takedowns` | `admin` | 60 s | takedown filed or resolved |
| `content` | `/admin/content` | `admin` | 2 min | paper change, content status change, school or user change |
| `audit` | `/admin/audit-logs` (JSON only, not the CSV export) | `admin` | 20 s | any audit entry written |
| `telemetry` | `/admin/telemetry` | `admin` | 15 s | TTL only |
| `registration-options` | `/auth/registration-options` | `public` | 5 min | school or user change |

### Never cached

Login, refresh, logout, OTP and registration POSTs; exam start, autosave, submit; grading; every
write; `/teacher/papers/{id}/questions`, question versions, exam scripts (a teacher edits these
constantly); the CSV exports.

### Where invalidation happens

Right after the database commit, inside the **repositories** and services, so a new write path
cannot forget it:

- `PaperRepository`: create/save paper, create/save question, resolve duplicate
- `ExamRepository`: create/save exam, create/save attempt
- `GovernanceRepository`: create/revoke grant, resolve takedown, append audit, update content status
- `AdminService`: create/update school, create/update/bulk-import users
- `registration.py` (approve → user created), `teacher_papers.py` (upload, delete question), `question_bank.py` (takedown filed)

The helpers are in `cache_policy.py` (`papers_changed`, `exams_changed`, `student_changed`, `grants_changed`, ...).
Logging in does **not** invalidate (it would slow every sign-in); the admin user list can show a
last-login time up to 60 s old.

### Behaviour when Valkey is unavailable

- Client timeouts are short (connect 1.5 s, read 1 s). On the first error the cache steps aside for 30 s.
- During that time reads are answered by a 10-second in-process copy, or the database. Nothing errors.
- Invalidation never raises. Entries written to Valkey before an outage may outlive a write that
  could not clear them; their TTL is the upper bound on that staleness.
- `session_store.py` (login limits, revocation) has its own client and cooldown and is unaffected.

### Other protections

- **Single flight:** concurrent misses for one key in a worker share one database load.
- **No caching of failures:** if the loader raises (404, 403, 409 ...), nothing is stored.
- **Size cap:** entries over 2 MB are not stored.
- **Lazy database session:** the RLS school is set on a session's first query, so a request answered from
  cache never opens a database connection (`db/database.py`).

## 4. HTTP headers on cached GETs

| Header | Value | Meaning |
| :--- | :--- | :--- |
| `Cache-Control` | `private, no-cache` | The browser keeps a copy but must revalidate it every time. A write is never hidden by a stale browser copy. |
| `Cache-Control` | `private, max-age=300` | Only for `registration-options`, which is the same for everyone. |
| `ETag` | `W/"<hash of body>"` | Revalidation: `If-None-Match` matching → `304` with no body. |
| `Vary` | `Authorization` | A copy is tied to the sender's token. |
| `X-Cache` | `HIT`, `MISS` or `BYPASS` | For debugging and load tests. |

## 5. Browser data cache (`apiCache.ts`, `cachePolicy.ts`)

Every call goes through `apiRequest`. Listed GETs are served from the cache while fresh;
concurrent identical GETs share one request; the value is stored as JSON text and parsed fresh
on every hit, so a screen that sorts its array cannot corrupt the cache.

| Group | Paths | Fresh for |
| :--- | :--- | :--- |
| `public` | `/auth/registration-options` | 5 min |
| `admin` | `/admin/schools`, `/users`, `/grants`, `/content`, `/takedowns` | 2 min |
| `admin` | `/admin/telemetry`, `/admin/audit-logs` | 15 s |
| `bank` | `/question-bank`, `/hod/reports` | 2 min |
| `papers` | `/teacher/papers`, `/hod/submissions`, `/hod/duplicates`, `/hod/question-edits` | 30 s |
| `exams` | `/teacher/exams`, `/student/exams` | 30 s |
| `student` | `/student/results`, `/performance`, `/recommendations` | 2 min |
| `student` | `/student/results/{id}/review` | 10 min (a finished attempt does not change) |

A successful write drops the groups it can change (`WRITE_RULES`); a write with no rule drops everything.
A read that was in flight when a write happened is not stored (epoch check).
`sessionStorage` copies let a reload paint from cache; they die with the tab and are removed on sign-in/out.

## 6. Initial load

1. `/assets/*` is `immutable` for a year; `index.html` is `no-cache` (`frontend/public/_headers`).
2. If the user is signed in, the app shell chunk starts downloading as soon as the script runs; on the
   login page it is fetched while the user types.
3. Reopening the app does not call the server to renew the session unless the token has under 2 minutes
   left (`resumeSession`); the role comes from the signed token.
4. The app renders immediately with empty data; a student's data fills in behind skeletons instead of
   holding the whole app on "Loading Academia Console...".
5. The student snapshot reads the same cached endpoints, so reloads and the per-attempt review calls
   come from cache.

## 7. Operating it

| Task | How |
| :--- | :--- |
| Turn the server cache off | set `CACHE_ENABLED=false` in the API environment and restart. Requests then always load from the database (`X-Cache: BYPASS`). |
| Drop every server entry | bump `CACHE_VERSION` in `core/cache.py`, or `FLUSHDB` on a Valkey dedicated to the cache. |
| See hits and misses | the `X-Cache` response header; `GET /admin/telemetry` → `cache` (hit / miss / bypass / error counts for that worker since start). |
| Valkey memory | use an `allkeys-lru` eviction policy so a full cache evicts instead of failing writes. |
| Frontend headers | `frontend/public/_headers` is read by Cloudflare Pages and Netlify. Any other host needs the same rules (nginx: `location /assets/ { expires 1y; add_header Cache-Control "public, immutable"; }` and `no-cache` for `index.html`). |

## 8. Adding a cached endpoint

1. Add the resource name and a TTL in `backend/app/core/cache_policy.py` (`test_every_resource_has_a_ttl` checks this).
2. Wrap the endpoint body in `async def load()` and return `await cp.serve(request, scope, resource, load, response_type=..., params={...})`.
   Put every query parameter that changes the result in `params`. Use the school id or `user_scope(...)` as the scope.
3. In the repository or service that writes this data, call the matching `*_changed` helper after the commit.
4. Add the path to `READ_RULES` and the writes that affect it to `WRITE_RULES` in `frontend/src/lib/cachePolicy.ts`.
5. Add a row to the tables above.

## 9. Known limits

- **Race on write:** a read that loaded old data just before a write can store it just after the write cleared the key.
  The TTL bounds it (30 s – 5 min).
- **Writes outside the API** (the extraction worker marking a paper "Extracted") do not clear anything;
  teachers see the change within the 30 s `papers` TTL.
- **Grants that expire by date** raise no event, so entries that include a granted school's questions live at most 60 s.
- **Telemetry** hides a database outage for up to 15 s.
- **Multi-worker fallback:** during a Valkey outage each worker keeps its own 10-second copy; a write clears only its own worker's copy.
- **Not implemented:** an IndexedDB or service-worker offline cache. A service worker that serves old builds is
  a bigger risk than the gain while the immutable assets and `no-cache` `index.html` already make repeat loads fast.

## 10. Tests

- `backend/tests/test_response_cache.py`: scope isolation, tag invalidation, ETag / 304, fail-open, single flight,
  failed loads not cached, size cap, disabled mode, every resource has a TTL.
- `backend/tests/conftest.py` switches the cache off for every other test so no test talks to Valkey.
