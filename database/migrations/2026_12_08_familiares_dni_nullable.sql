-- =======================================================================
-- MIGRACIÓN: Permitir DNI NULL en familiares / adultos responsables
-- Fecha: 2026-12-08
-- Objetivo:
--   Permitir registrar familiares o adultos responsables sin DNI (NULL).
--   El índice UNIQUE (familiares_dni_unique) sigue impidiendo duplicados
--   de DNIs reales y permite múltiples valores NULL en MySQL.
-- =======================================================================

ALTER TABLE `familiares` MODIFY COLUMN `dni` VARCHAR(191) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL DEFAULT NULL;
