# Фильм «холл → лестница → квартира → кухня»

Процедурная 3D-сцена (three.js), которая снимается покадрово в headless Chromium и кодируется в mp4.
Это исходники для `assets/video/holl-to-kitchen*.mp4` и `assets/img/kitchen/*`; сайту они не нужны.

- `world.js`, `hall.js`, `kitchen.js`, `tex.js`: мир, холл с лестницей, кухня (10 стилей), текстуры
- `path.js`: путь камеры, дверь, свет по пространствам
- `harness.js` + `walk.html`: рендер кадра (`window.frame`) и карта дверей (`window.idmap`)
- `render.js`: все кадры фильма (`node tools/walk/render.js <dir> <worker> <workers>`)
- `stills.js`: 10 финальных кадров кухни и карта дверей
- `encode.sh`: сборка mp4 вперёд и назад (в начале растворение из фото холла)

Запуск: `python3 -m http.server 8801` в корне репозитория, затем скрипты выше (нужны playwright и ffmpeg).
Math.random в walk.html подменён детерминированным генератором, чтобы кадры из разных процессов совпадали.
