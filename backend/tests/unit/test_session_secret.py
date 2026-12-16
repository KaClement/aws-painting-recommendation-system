"""Intent: the session key is never empty, since an empty key would let anyone forge a session."""
import pytest

from backend.config import settings


@pytest.fixture
def key_file(tmp_path, monkeypatch):
    monkeypatch.delenv("SESSION_SECRET", raising=False)
    monkeypatch.setattr(settings, "REPO_ROOT", tmp_path)
    return tmp_path / "data" / "session.key"


def test_a_key_is_generated_once_and_reused(key_file):
    first = settings.session_secret()
    assert len(first) >= 32 and key_file.read_text() == first
    assert settings.session_secret() == first
    assert list(key_file.parent.glob("*.tmp")) == []


def test_an_empty_key_file_is_refused(key_file):
    key_file.parent.mkdir()
    key_file.write_text("")
    with pytest.raises(RuntimeError):
        settings.session_secret()


def test_the_environment_wins(key_file, monkeypatch):
    monkeypatch.setenv("SESSION_SECRET", "from-env")
    assert settings.session_secret() == "from-env"
    assert not key_file.exists()
