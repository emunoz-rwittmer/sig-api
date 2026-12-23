-- Migración: permite habilitar/deshabilitar documentos del personal sin
-- borrarlos. Ejecutar ANTES de desplegar la API (el modelo lee la columna).
--
-- No destructiva: todos los documentos existentes quedan habilitados.

ALTER TABLE documentation ADD COLUMN active TINYINT(1) NOT NULL DEFAULT 1;
