# Дневник бильярда: frontend

React + TypeScript + Vite frontend для веб-приложения тренировок по русскому бильярду.

## Локальный запуск

```bash
npm install
npm run dev

```

По умолчанию frontend обращается к backend по адресу:

```env
VITE_API_URL=http://localhost:3000
```

Для локальной настройки можно создать `.env` по примеру `.env.example`.

## Docker

Сборка образа:

```bash
docker build --build-arg VITE_API_URL=http://localhost:3000 -t billiard-frontend .
```

Запуск:

```bash
docker run --rm -p 5173:80 billiard-frontend
```

После запуска frontend будет доступен по адресу:

```text
http://localhost:5173
```

Если backend запущен на другом адресе, передайте его при сборке:

```bash
docker build --build-arg VITE_API_URL=http://192.168.1.10:3000 -t billiard-frontend .
```

Важно: `VITE_API_URL` должен быть доступен из браузера пользователя, а не только изнутри Docker-контейнера.

## Проверка перед отправкой в GitHub

```bash
npm run lint
npm run build
```
