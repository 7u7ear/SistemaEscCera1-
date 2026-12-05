-- =======================================================================
-- MIGRACIÓN: Limpiar espacios sobrantes al inicio/final en materias.nombre
-- Fecha: 2026-12-05
-- =======================================================================

UPDATE `materias`
SET `nombre` = TRIM(`nombre`), `updated_at` = NOW()
WHERE `nombre` != TRIM(`nombre`);
