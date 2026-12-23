"""What is cached, for how long, and which writes clear it. Mirrored in docs/architecture/CACHING.md.

Writes call the ``*_changed`` helpers right after they commit, so a write path cannot forget:
the helpers live next to the repositories' commits, not in the endpoints.
"""

from uuid import UUID

from app.core import cache

# Scopes that are not a school id.
ADMIN = "admin"
PUBLIC = "public"


def user_scope(user_id: str | UUID) -> str:
    return f"u-{user_id}"


# Resource names.
PAPERS = "papers"  # teacher paper lists, HOD queue, pending question edits
BANK = "bank"  # approved question bank, HOD reports
DUPLICATES = "duplicates"
EXAMS = "exams"
GRANTS_TARGET = "grants-target"  # active grants received by a school
STUDENT = "student"  # one student's results, performance, recommendations
SCHOOLS = "schools"
USERS = "users"
GRANTS = "grants"
CONTENT = "content"
TAKEDOWNS = "takedowns"
AUDIT = "audit"
TELEMETRY = "telemetry"
REGISTRATION = "registration-options"

# Seconds an entry may live if nothing clears it earlier.
TTL = {
    PAPERS: 30,
    BANK: 300,
    DUPLICATES: 60,
    EXAMS: 60,
    GRANTS_TARGET: 300,
    STUDENT: 120,
    SCHOOLS: 300,
    USERS: 60,
    GRANTS: 300,
    CONTENT: 120,
    TAKEDOWNS: 60,
    AUDIT: 20,
    TELEMETRY: 15,
    REGISTRATION: 300,
}

# Browser max-age, only for data that is the same for everyone. Everything else revalidates.
BROWSER_MAX_AGE = {REGISTRATION: 300}


def ttl(resource: str) -> int:
    return TTL[resource]


async def papers_changed(school_id: str | UUID) -> None:
    """A paper or one of its questions was created, edited, submitted, approved or removed."""
    s = str(school_id)
    await cache.invalidate_many(
        [(s, PAPERS), (s, BANK), (s, DUPLICATES), (ADMIN, CONTENT)]
    )


async def duplicates_changed(school_id: str | UUID) -> None:
    s = str(school_id)
    await cache.invalidate_many([(s, DUPLICATES), (s, BANK)])


async def exams_changed(school_id: str | UUID) -> None:
    await cache.invalidate(str(school_id), EXAMS)


async def student_changed(student_id: str | UUID) -> None:
    """An attempt was started, saved or graded."""
    await cache.invalidate(user_scope(student_id), STUDENT)


async def bank_changed(*school_ids: str | UUID) -> None:
    await cache.invalidate_many([(str(s), BANK) for s in school_ids])


async def grants_changed(source_school: str | UUID, target_school: str | UUID) -> None:
    await cache.invalidate_many(
        [
            (ADMIN, GRANTS),
            (str(target_school), GRANTS_TARGET),
            (str(target_school), BANK),
            (str(source_school), BANK),
        ]
    )


async def takedowns_changed(source_school: str | UUID | None = None) -> None:
    tags = [(ADMIN, TAKEDOWNS), (ADMIN, CONTENT)]
    if source_school:
        tags.append((str(source_school), BANK))
    await cache.invalidate_many(tags)


async def content_changed(school_id: str | UUID) -> None:
    await cache.invalidate_many([(ADMIN, CONTENT), (str(school_id), BANK)])


async def audit_changed() -> None:
    await cache.invalidate(ADMIN, AUDIT)


async def users_changed() -> None:
    await cache.invalidate_many(
        [(ADMIN, USERS), (ADMIN, CONTENT), (PUBLIC, REGISTRATION)]
    )


async def schools_changed() -> None:
    await cache.invalidate_many(
        [(ADMIN, SCHOOLS), (ADMIN, CONTENT), (ADMIN, USERS), (PUBLIC, REGISTRATION)]
    )


async def serve(
    request,
    scope: str,
    resource: str,
    load,
    *,
    response_type=None,
    params: dict | None = None,
    tags: list[tuple[str, str]] | None = None,
    ttl: int | None = None,
):
    """Answer a GET from the cache, calling ``load`` (the original endpoint body) on a miss."""
    return await cache.cached_json(
        request,
        scope=scope,
        resource=resource,
        ttl=ttl or TTL[resource],
        browser_max_age=BROWSER_MAX_AGE.get(resource, 0),
        load=load,
        params=params,
        tags=tags,
        response_type=response_type,
    )
