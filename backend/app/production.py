"""
Production-точка входа: FastAPI API и собранный frontend (SPA) в одном процессе.

Используется в Docker-образе. Каталог сборки frontend задаётся переменной
окружения FRONTEND_DIST; если его нет, приложение не стартует.
"""

import os
from pathlib import Path

from starlette.exceptions import HTTPException as StarletteHTTPException
from starlette.staticfiles import StaticFiles

from app.main import app


class SPAStaticFiles(StaticFiles):
    """
    Статика frontend с fallback на index.html для клиентских маршрутов
    React Router. Запросы под /api/ не получают index.html.
    """

    async def get_response(self, path, scope):
        try:
            return await super().get_response(path, scope)
        except StarletteHTTPException as exc:
            request_path = scope.get('path', '')
            is_api = request_path == '/api' or request_path.startswith('/api/')
            if (
                exc.status_code == 404
                and scope.get('method') in ('GET', 'HEAD')
                and not is_api
            ):
                return await super().get_response('index.html', scope)
            raise


def get_frontend_dist() -> Path:
    """Возвращает каталог собранного frontend из FRONTEND_DIST."""
    return Path(os.environ.get('FRONTEND_DIST', '/app/frontend/dist'))


frontend_dist = get_frontend_dist()

if not frontend_dist.is_dir():
    raise RuntimeError(
        f'Каталог сборки frontend не найден: {frontend_dist}. '
        'Соберите frontend или задайте переменную окружения FRONTEND_DIST.'
    )

app.mount('/', SPAStaticFiles(directory=frontend_dist, html=True), name='frontend')
