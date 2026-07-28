SHELL := /bin/bash
.SHELLFLAGS := -eu -o pipefail -c
.ONESHELL:
.DEFAULT_GOAL := help

IMAGE_NAME ?= ai-reset
CONTAINER_NAME ?= ai-reset

.PHONY: help deploy-ci ingest

deploy-ci:
	test -f .env || { echo "Missing .env in $$(pwd)"; exit 1; }
	echo "Pulling latest code from main..."
	git pull --ff-only origin main

	SITE_URL="$$(sed -n 's/^AI_RESET_SITE_URL=//p' .env | tail -n 1)"
	SITE_URL="$${SITE_URL%\"}"
	SITE_URL="$${SITE_URL#\"}"
	SITE_URL="$${SITE_URL%\'}"
	SITE_URL="$${SITE_URL#\'}"
	test -n "$$SITE_URL" || { echo "AI_RESET_SITE_URL is missing from .env"; exit 1; }
	DEPLOY_PORT="$$(sed -n 's/^AI_RESET_PORT=//p' .env | tail -n 1)"
	DEPLOY_PORT="$${DEPLOY_PORT%\"}"
	DEPLOY_PORT="$${DEPLOY_PORT#\"}"
	DEPLOY_PORT="$${DEPLOY_PORT%\'}"
	DEPLOY_PORT="$${DEPLOY_PORT#\'}"
	DEPLOY_PORT="$${DEPLOY_PORT:-30040}"
	if ! [[ "$$DEPLOY_PORT" =~ ^[0-9]+$$ ]] \
		|| [ "$$DEPLOY_PORT" -lt 1 ] \
		|| [ "$$DEPLOY_PORT" -gt 65535 ]; then
		echo "AI_RESET_PORT must be an integer between 1 and 65535"
		exit 1
	fi

	echo "Building $(IMAGE_NAME):latest..."
	docker build \
		--build-arg AI_RESET_SITE_URL="$$SITE_URL" \
		-t "$(IMAGE_NAME):latest" .

	mkdir -p data
	# The production image runs as UID/GID 1001. Prepare the bind mount with
	# matching ownership so SQLite can create its database and WAL files.
	docker run --rm --user root \
		-v "$$(pwd)/data:/data" \
		"$(IMAGE_NAME):latest" \
		chown -R 1001:1001 /data

	PREVIOUS_CONTAINER="$(CONTAINER_NAME)-previous"
	HAD_PREVIOUS=0
	docker rm -f "$$PREVIOUS_CONTAINER" >/dev/null 2>&1 || true
	if docker container inspect "$(CONTAINER_NAME)" >/dev/null 2>&1; then
		docker stop "$(CONTAINER_NAME)"
		docker rename "$(CONTAINER_NAME)" "$$PREVIOUS_CONTAINER"
		HAD_PREVIOUS=1
	fi

	rollback() {
		echo "Deploy failed; collecting logs and restoring the previous container..."
		docker logs --tail=200 "$(CONTAINER_NAME)" || true
		docker rm -f "$(CONTAINER_NAME)" >/dev/null 2>&1 || true
		if [ "$$HAD_PREVIOUS" -eq 1 ]; then
			docker rename "$$PREVIOUS_CONTAINER" "$(CONTAINER_NAME)"
			docker start "$(CONTAINER_NAME)"
		fi
	}

	if ! docker run -d \
		--name "$(CONTAINER_NAME)" \
		--restart unless-stopped \
		--env-file .env \
		-e AI_RESET_DATABASE_PATH=/data/ai-reset.db \
		-p "$$DEPLOY_PORT:3000" \
		-v "$$(pwd)/data:/data" \
		"$(IMAGE_NAME):latest"; then
		rollback
		exit 1
	fi

	HEALTHY=0
	for attempt in $$(seq 1 36); do
		STATUS="$$(docker inspect \
			--format '{{if .State.Health}}{{.State.Health.Status}}{{else}}{{.State.Status}}{{end}}' \
			"$(CONTAINER_NAME)" 2>/dev/null || echo missing)"
		case "$$STATUS" in
			healthy)
				HEALTHY=1
				break
				;;
			unhealthy|exited|dead|missing)
				rollback
				exit 1
				;;
		esac
		sleep 5
	done

	if [ "$$HEALTHY" -ne 1 ]; then
		echo "Container did not become healthy within 180 seconds."
		rollback
		exit 1
	fi

	if [ "$$HAD_PREVIOUS" -eq 1 ]; then
		docker rm -f "$$PREVIOUS_CONTAINER"
	fi
	docker ps --filter "name=^/$(CONTAINER_NAME)$$"
	echo "Pruning unused Docker images and build data..."
	docker image prune -f || true
	docker builder prune -f || true

ingest:
	test -f .env || { echo "Missing .env in $$(pwd)"; exit 1; }
	SECRET="$$(sed -n 's/^AI_RESET_INGEST_SECRET=//p' .env | tail -n 1)"
	SECRET="$${SECRET%\"}"
	SECRET="$${SECRET#\"}"
	SECRET="$${SECRET%\'}"
	SECRET="$${SECRET#\'}"
	test -n "$$SECRET" || { echo "AI_RESET_INGEST_SECRET is missing from .env"; exit 1; }
	PORT="$$(sed -n 's/^AI_RESET_PORT=//p' .env | tail -n 1)"
	PORT="$${PORT:-30040}"
	curl -fsS -X POST "http://127.0.0.1:$$PORT/api/ingest" \
		-H "Authorization: Bearer $$SECRET"
	echo

help:
	echo "Available targets:"
	echo "  make deploy-ci  Pull main, replace the Docker container, verify health, and roll back on failure"
	echo "  make ingest     Run one discovery + verification pass against the running container"
