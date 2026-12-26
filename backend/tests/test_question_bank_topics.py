from types import SimpleNamespace

from app.api.v1.endpoints.question_bank import filter_by_topics

from test_pdf_export import env  # noqa: F401
from test_tenant_isolation import tenant_env  # noqa: F401


def test_filter_by_topics_case_insensitive_exact():
    qs = [SimpleNamespace(topic="Gauss Law"), SimpleNamespace(topic="Integrals"), SimpleNamespace(topic="Gauss")]
    assert [q.topic for q in filter_by_topics(qs, ["gauss law"])] == ["Gauss Law"]
    assert len(filter_by_topics(qs, None)) == 3
    assert len(filter_by_topics(qs, ["  "])) == 3


def test_browse_topic_param_and_isolation(env):
    env.active_user["user"] = env.dpa_teacher
    ok = env.client.get("/api/v1/question-bank?topic=GAUSS LAW")
    assert ok.status_code == 200 and [q["topic"] for q in ok.json()] == ["Gauss Law"]
    assert env.client.get("/api/v1/question-bank?topic=Integrals").json() == []
    both = env.client.get("/api/v1/question-bank?topic=Gauss Law&topic=Integrals")
    assert [q["topic"] for q in both.json()] == ["Gauss Law"]  # no grant: foreign topic stays hidden
