.DEFAULT_GOAL := help

.PHONY: help deploy-ci

deploy-ci:
	@test -f .env || { echo "Missing .env in $$(pwd)"; exit 1; }
	@mkdir -p data
	@echo "Pulling latest code from main..."
	git pull --ff-only origin main
	docker compose config --quiet
	@echo "Building and starting AI Reset..."
	@docker compose up -d --build --remove-orphans --wait --wait-timeout 180 || { \
		echo "Deploy failed; collecting diagnostics..."; \
		docker compose ps || true; \
		docker compose logs --tail=200 ai-reset || true; \
		exit 1; \
	}
	docker compose ps
	@echo "Pruning unused Docker build data..."
	docker image prune -f || true
	docker builder prune -f || true

help:
	@echo "Available targets:"
	@echo "  make deploy-ci  Pull main, rebuild the container, wait for health, and clean up"
