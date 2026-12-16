"""Intent: the loader stays within the Wikidata query service's limits by waiting as
long as a 429's Retry-After asks before trying again, and gives up on a wait longer
than MAX_RETRY_AFTER so the run falls back to the catalogue already loaded instead of
stalling."""
import os

# backend.config.db builds an engine at import; these tests never connect
os.environ.setdefault("DATABASE_URL", "postgresql+psycopg://localhost/unused")

import pytest
import requests

from scripts import load_wikidata as loader


class Answer:
    def __init__(self, status, retry_after=None):
        self.status_code = status
        self.headers = {"Retry-After": retry_after} if retry_after else {}

    def raise_for_status(self):
        if self.status_code >= 400:
            raise requests.HTTPError(str(self.status_code))

    def json(self):
        return {"results": {"bindings": [{"sitelinks": {"type": "literal", "value": "147"}}]}}


def serve(monkeypatch, *answers):
    """The query service answers these in turn; returns the waits the loader slept."""
    queue, waits = list(answers), []
    monkeypatch.setattr(loader.requests, "get", lambda *a, **k: queue.pop(0))
    monkeypatch.setattr(loader.time, "sleep", waits.append)
    return waits


def test_waits_as_retry_after_says_then_gets_the_answer(monkeypatch):
    # The sequence the live service sent during this change: a 502, then a 429 with Retry-After: 120.
    waits = serve(monkeypatch, Answer(502), Answer(429, "120"), Answer(200))
    assert loader.sparql("SELECT ?sitelinks WHERE {}") == [{"sitelinks": "147"}]
    assert waits == [2, 120]


def test_gives_up_on_a_retry_after_past_the_cap(monkeypatch):
    waits = serve(monkeypatch, Answer(429, str(loader.MAX_RETRY_AFTER + 1)))
    with pytest.raises(requests.HTTPError):
        loader.sparql("SELECT ?sitelinks WHERE {}")
    assert waits == []
