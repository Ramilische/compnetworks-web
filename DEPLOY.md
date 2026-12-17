# Развёртывание на сервере (ramilische.ru/compnetworks)

Проект состоит из static frontend (React/Vite) и backend FastAPI. В production:

- сайт доступен по адресу `https://ramilische.ru/compnetworks/`;
- API — по адресу `https://ramilische.ru/compnetworks/api/...`.

Frontend собирается с базовым путём `/compnetworks/` (`VITE_BASE_PATH` в
`frontend/.env.production`) и обращается к API по `/compnetworks/api/`
(`VITE_API_URL`). `BrowserRouter` получает basename из Vite `BASE_URL`, поэтому
клиентские маршруты (`/new-scheme`, `/choose-scheme`, `/edit-scheme/...`)
работают под `/compnetworks/...`.

Файлы для развёртывания:

- `deploy/nginx/ramilische.ru.conf` — вариант 1: nginx отдаёт статику из `/compnetworks/`
  и проксирует `/compnetworks/api/` на backend;
- `deploy/nginx/ramilische.ru.docker.conf` — вариант 2: nginx проксирует `/compnetworks/`
  на Docker-контейнер;
- `deploy/systemd/compnetworks-web.service` — systemd-юнит backend для варианта 1;
- `Dockerfile` — multi-stage сборка frontend + backend; production-точка входа
  `backend/app/production.py` (`FRONTEND_DIST` обязательна);
- `.dockerignore` — исключает из Docker-контекста `node_modules`, `dist`, `.venv` и данные схем.

Варианты **взаимоисключающие**: одновременно включайте только один nginx-конфиг.
Если для `ramilische.ru` уже настроен основной сайт (особенно с HTTPS), не создавайте
второй `server` с тем же `server_name`: перенесите в существующий `server` только
`location`-блоки из нужного файла. Все они начинаются с `^~ /compnetworks/` и не
конфликтуют с корневыми `location /` основного сайта.

## Общие требования

- DNS-запись `ramilische.ru` (и `www.ramilische.ru`, если нужен поддомен) указывает на IP сервера.
- Открыты порты 80 и 443. Порты backend (1234 и 8000) наружу публиковать не нужно.
- Для HTTPS после проверки HTTP можно получить сертификат, например:
  ```bash
  sudo apt install certbot python3-certbot-nginx
  sudo certbot --nginx -d ramilische.ru -d www.ramilische.ru
  ```
  Если `www` не настроен в DNS, уберите его из команды и из `server_name` в nginx-конфиге.
- Backend хранит схемы в `backend/app/schemes/<IP клиента>/<имя схемы>/nodes.json`.
  При работе через nginx реальный IP передаётся в `X-Forwarded-For`, а uvicorn
  запущен с `--proxy-headers`, поэтому у разных клиентов будут отдельные каталоги схем.
  Для общего хранилища схем нужны изменения в backend.

---

## Вариант 1. Nginx + systemd + uv/npm (без Docker)

Предполагается, что проект развёрнут в `/opt/compnetworks-web`. Если каталог другой,
замените его путь в `deploy/nginx/ramilische.ru.conf` и
`deploy/systemd/compnetworks-web.service`.

### 1. Код и зависимости

```bash
sudo mkdir -p /opt/compnetworks-web
sudo git clone https://github.com/Ramilische/compnetworks-web /opt/compnetworks-web
sudo chown -R "$USER":"$USER" /opt/compnetworks-web
cd /opt/compnetworks-web
```

Node.js должен быть версии `^20.19.0` или `>=22.12.0` (требование Vite 8),
например Node 22 или 24.

### 2. Сборка frontend

```bash
cd /opt/compnetworks-web/frontend
node --version
npm ci
npm run build
```

`frontend/.env.production` содержит:

```dotenv
VITE_BASE_PATH=/compnetworks/
VITE_API_URL=/compnetworks/api/
```

Результат сборки — `frontend/dist`. Ассеты будут подключаться как
`/compnetworks/assets/...`, а запросы к API пойдут на `/compnetworks/api/...`.

### 3. Backend

```bash
cd /opt/compnetworks-web/backend
uv sync --frozen --no-dev
```

Если Python 3.14 ещё не установлен, uv может скачать его сам по `.python-version`;
при необходимости: `uv python install 3.14`.

Production-сервер — `.venv/bin/uvicorn`, без `--reload` (не используйте `uv run app`
на сервере: это dev-режим с автоперезагрузкой).

Создайте каталог для данных схем и выдайте права пользователю, от которого будет
работать systemd-сервис (`www-data` в Debian/Ubuntu):

```bash
sudo mkdir -p /opt/compnetworks-web/backend/app/schemes
sudo chown -R www-data:www-data /opt/compnetworks-web/backend/app/schemes
```

Если nginx/systemd работают под другим пользователем (например, `nginx`),
исправьте `User=`/`Group=` в юните и владельца каталога.

### 4. Systemd-сервис backend

```bash
sudo cp /opt/compnetworks-web/deploy/systemd/compnetworks-web.service /etc/systemd/system/compnetworks-web.service
sudo systemctl daemon-reload
sudo systemctl enable --now compnetworks-web
sudo systemctl status compnetworks-web
```

Логи:

```bash
journalctl -u compnetworks-web -f
```

### 5. Nginx

```bash
sudo cp /opt/compnetworks-web/deploy/nginx/ramilische.ru.conf /etc/nginx/sites-available/ramilische.ru
sudo ln -sf /etc/nginx/sites-available/ramilische.ru /etc/nginx/sites-enabled/ramilische.ru
sudo nginx -t
sudo systemctl reload nginx
```

Если у `ramilische.ru` уже есть свой `server {}` (в том числе HTTPS), не включайте
этот файл целиком — скопируйте в существующий `server` только `location`-блоки из
`deploy/nginx/ramilische.ru.conf` (и редирект `location = /compnetworks`).

Конфиг обслуживает:
- `/compnetworks/` и клиентские маршруты React Router
  (`/compnetworks/new-scheme`, `/compnetworks/choose-scheme`,
  `/compnetworks/edit-scheme/:schemeName`) через `index.html`;
- `/compnetworks/api/` — проксирование на FastAPI (`127.0.0.1:1234/api/`).

Если в системе нет каталогов `sites-available`/`sites-enabled` (не Debian/Ubuntu),
положите конфиг в `conf.d` и перезагрузите nginx.

### 6. Проверка

```bash
curl -I http://ramilische.ru/compnetworks/
```

Откройте `http://ramilische.ru/compnetworks/` в браузере, создайте схему, проверьте,
что запросы к `/compnetworks/api/` проходят, а файл появился в:

```bash
/opt/compnetworks-web/backend/app/schemes/<IP>/<имя схемы>/nodes.json
```

### 7. Обновление после изменений кода

```bash
cd /opt/compnetworks-web
git pull
cd frontend && npm ci && npm run build
cd ../backend && uv sync --frozen --no-dev
sudo systemctl restart compnetworks-web
```

Nginx-конфиг перечитывайте только если он менялся:

```bash
sudo nginx -t && sudo systemctl reload nginx
```

---

## Вариант 2. Docker

Docker-образ сам собирает frontend и содержит backend + статику. В production
используется `backend/app/production.py`: FastAPI раздаёт API и собранный frontend
из `FRONTEND_DIST`, включая SPA-fallback на `index.html`. Внутри контейнера приложение
живёт на `/` и `/api/`; внешний префикс `/compnetworks/` добавляет и снимает nginx.

### 1. Сборка образа

```bash
cd /opt/compnetworks-web
docker build -t compnetworks-web:latest .
```

Сборка выполняется из корня репозитория. В Dockerfile по умолчанию заданы
`VITE_BASE_PATH=/compnetworks/` и `VITE_API_URL=/compnetworks/api/`. При необходимости
их можно переопределить:

```bash
docker build \
  --build-arg VITE_BASE_PATH=/compnetworks/ \
  --build-arg VITE_API_URL=/compnetworks/api/ \
  -t compnetworks-web:latest .
```

В образе используются `node:24-alpine` и `python:3.14-slim`; `uv` ставится внутри.

### 2. Запуск контейнера

```bash
docker volume create compnetworks_schemes

docker run -d \
  --name compnetworks-web \
  --restart unless-stopped \
  -p 127.0.0.1:8000:8000 \
  -v compnetworks_schemes:/app/backend/app/schemes \
  compnetworks-web:latest
```

Именованный volume `compnetworks_schemes` хранит схемы и переживает пересоздание
контейнера. Порт публикуется только на loopback (`127.0.0.1`) — наружу его
открывать не нужно.

Проверка контейнера:

```bash
docker ps --filter name=compnetworks-web
docker logs -f compnetworks-web
curl -I http://127.0.0.1:8000/
```

### 3. Nginx

```bash
sudo cp /opt/compnetworks-web/deploy/nginx/ramilische.ru.docker.conf /etc/nginx/sites-available/ramilische.ru
sudo ln -sf /etc/nginx/sites-available/ramilische.ru /etc/nginx/sites-enabled/ramilische.ru
sudo nginx -t
sudo systemctl reload nginx
```

Если у `ramilische.ru` уже есть свой `server {}`, перенесите в него только
`location`-блоки из `deploy/nginx/ramilische.ru.docker.conf`. Перед этим убедитесь,
что конфиг из варианта 1 не включён одновременно.

Конфиг снимает внешний префикс `/compnetworks/` и проксирует запросы на
`127.0.0.1:8000`, поэтому браузер видит адреса вида
`https://ramilische.ru/compnetworks/...`, а контейнер — `/...` и `/api/...`.

Проверка:

```bash
curl -I http://ramilische.ru/compnetworks/
```

### 4. Обновление

```bash
cd /opt/compnetworks-web
git pull
docker build -t compnetworks-web:latest .
docker rm -f compnetworks-web

docker run -d \
  --name compnetworks-web \
  --restart unless-stopped \
  -p 127.0.0.1:8000:8000 \
  -v compnetworks_schemes:/app/backend/app/schemes \
  compnetworks-web:latest
```

Данные схем сохраняются в volume. Резервная копия (пример):

```bash
docker run --rm \
  -v compnetworks_schemes:/data \
  -v "$PWD":/backup \
  alpine tar czf /backup/compnetworks-schemes-$(date +%F).tar.gz -C /data .
```

### 5. HTTPS

Тот же вариант с certbot, что и для первого способа, только после настройки
nginx-проксирования.

---

## Быстрая проверка production-сборки frontend

После `npm run build`:

- в `frontend/dist/index.html` ассеты должны начинаться с `/compnetworks/assets/`;
- в JS-бандле не должно быть `http://localhost:1234/api/`, должен быть
  `/compnetworks/api/`;
- `npm run dev` при этом по-прежнему работает на `/` и обращается к
  `http://localhost:1234/api/`.
