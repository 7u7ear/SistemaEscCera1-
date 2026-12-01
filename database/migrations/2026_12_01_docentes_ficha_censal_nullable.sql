-- =======================================================================
-- MIGRACIÓN: Permitir Ficha Censal NULL (En trámite) en docentes
-- Fecha: 2026-12-01
-- Objetivo:
--   Permitir registrar docentes nuevos cuya Ficha Censal está en trámite
--   guardando NULL. El índice UNIQUE (docentes_fichacensal_unique) sigue
--   impidiendo duplicados de números reales y permite múltiples NULL.
-- =======================================================================

ALTER TABLE `docentes` MODIFY COLUMN `fichaCensal` VARCHAR(191) NULL;
