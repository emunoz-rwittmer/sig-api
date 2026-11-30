-- Migración: valor configurable por opción de respuesta en evaluaciones.
--
-- form_questions.opciones pasa de ["texto", ...] a [{ "text": "...", "score": 5 }, ...]
-- y form_answers guarda el valor de cada respuesta al responder (score), en
-- lugar de deducirlo del texto con asignarPuntaje (eliminada).
--
-- Orden de despliegue:
--   1. Respaldo:  mysqldump rwinternaldb form_questions form_answers > ~/backups/...
--   2. Esta columna (no destructiva, NULLABLE).
--   3. npm run migrate:option-scores -- --dry-run   (revisar el reporte)
--   4. npm run migrate:option-scores                (convierte opciones + llena score)
--   5. Desplegar API y frontend juntos.
-- Entre 4 y 5 la API vieja recibe opciones como objetos: hacer 4 y 5 seguidos.
-- El paso 4 es idempotente; se puede repetir justo antes de desplegar.

ALTER TABLE form_answers ADD COLUMN score FLOAT NULL AFTER respuesta;
