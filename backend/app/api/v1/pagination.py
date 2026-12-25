"""limit/offset paging for list endpoints that must keep returning a plain JSON array.

The row count goes in the ``X-Total-Count`` header, so existing screens keep working and new
ones can page. Both the page and the count are cached under the endpoint's own tag, so every
existing invalidation clears them too.
"""

from dataclasses import dataclass

from fastapi import Query

from app.core import cache, cache_policy as cp

DEFAULT_LIMIT = 500
MAX_LIMIT = 1000


@dataclass(frozen=True)
class Page:
    limit: int
    offset: int

    @property
    def params(self) -> dict[str, int]:
        return {"limit": self.limit, "offset": self.offset}


def page_params(
    limit: int = Query(default=DEFAULT_LIMIT, ge=1, le=MAX_LIMIT),
    offset: int = Query(default=0, ge=0),
) -> Page:
    return Page(limit=limit, offset=offset)


def sliced(load_all, page: Page):
    """Page and count loaders over one full load, which runs at most once per request."""
    memo: dict[str, list] = {}

    async def full() -> list:
        if "rows" not in memo:
            memo["rows"] = await load_all()
        return memo["rows"]

    async def load():
        return (await full())[page.offset : page.offset + page.limit]

    async def count() -> int:
        return len(await full())

    return load, count


async def serve_paged(
    request, scope: str, resource: str, load, count, page: Page, *, params: dict | None = None, response_type=None
):
    all_params = {**(params or {}), **page.params}
    response = await cp.serve(
        request, scope, resource, load, response_type=response_type, params=all_params
    )
    total, _ = await cache.fetch(
        cache.make_key(scope, resource, {**all_params, "total": 1}),
        cp.ttl(resource),
        [(scope, resource)],
        count,
    )
    response.headers["X-Total-Count"] = total
    return response
