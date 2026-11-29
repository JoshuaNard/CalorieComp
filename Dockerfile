FROM ghcr.io/astral-sh/uv:0.12.0 AS uv
FROM python:3.12-slim

COPY --from=uv /uv /uvx /bin/

WORKDIR /app
ENV UV_COMPILE_BYTECODE=1 \
    UV_LINK_MODE=copy \
    PATH="/app/.venv/bin:$PATH"

COPY pyproject.toml uv.lock ./
RUN uv sync --frozen --no-install-project

COPY backend ./backend

EXPOSE 8000
CMD ["sh", "-c", "uv run python backend/manage.py migrate && uv run python backend/manage.py runserver 0.0.0.0:8000"]
