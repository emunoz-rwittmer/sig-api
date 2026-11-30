-- Migración: guarda quién registró cada memo / incumplimiento de reglamento
-- (bonus_incidents), para mostrarlo en la pantalla de Capitanes.
--
-- No destructiva: columna NULLABLE, sin backfill. Los registros anteriores
-- quedan con created_by en NULL y el frontend muestra "No registrado".
--
-- IMPORTANTE: correr ANTES de desplegar la API — el modelo ya incluye la
-- columna y sin ella cualquier consulta a bonus_incidents falla
-- (incluida la pantalla de Cumplimiento bono).

ALTER TABLE bonus_incidents ADD COLUMN created_by VARCHAR(255) NULL;
