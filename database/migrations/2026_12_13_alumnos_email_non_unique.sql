-- =======================================================================
-- MIGRACIÓN: Permitir emails compartidos entre alumnos (índice no-único)
-- Fecha: 2026-12-13
-- Objetivo:
--   Permitir que hermanos o alumnos que comparten correo electrónico
--   puedan registrar el mismo email sin error de clave duplicada.
-- =======================================================================

ALTER TABLE `alumnos` DROP INDEX `alumnos_email_unique`, ADD INDEX `idx_alumnos_email` (`email`);
