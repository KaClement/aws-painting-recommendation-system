.PHONY: backend test test-unit test-integration

BACKEND_APP ?= backend.main:app
BACKEND_PORT ?= 8000

backend:
	uvicorn $(BACKEND_APP) --reload --port $(BACKEND_PORT)

test: test-unit test-integration

test-unit:
	pytest backend/tests/unit

test-integration:
	pytest backend/tests/integration
