.PHONY: all backend web test test-unit test-integration test-e2e

BACKEND_APP ?= backend.main:app
BACKEND_PORT ?= 8000

# Run backend and web together (in parallel); Ctrl+C stops both
all:
	$(MAKE) -j2 backend web

backend:
	uvicorn $(BACKEND_APP) --reload --port $(BACKEND_PORT)

web:
	npm --prefix frontend run dev

# Unit + integration (e2e excluded: needs the full stack running)
test: test-unit test-integration

test-unit:
	pytest backend/tests/unit jobs/tests/unit shared/tests/unit
	npm --prefix frontend test

test-integration:
	pytest backend/tests/integration jobs/tests/integration

test-e2e:
	cd e2e && npx playwright test
