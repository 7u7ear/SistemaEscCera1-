-- =======================================================================
-- MIGRACIÓN: Permitir fecha_nacimiento NULL en alumnos e índice no-único en familiares.dni
-- Fecha: 2026-12-08
-- Objetivo:
--   1) Permitir registrar alumnos sin fecha de nacimiento conocida (NULL).
--   2) Permitir que hermanos compartan el mismo DNI de adulto responsable
--      en la tabla familiares (quitando UNIQUE y dejando índice común).
-- =======================================================================

ALTER TABLE `alumnos` MODIFY COLUMN `fecha_nacimiento` date NULL DEFAULT NULL;
ALTER TABLE `familiares` DROP INDEX `familiares_dni_unique`, ADD INDEX `idx_familiares_dni` (`dni`);
