-- Biblioteca "Manual": una colección aparte del club, que no pertenece a ningún entrenador.
--  · collection = 'manual'  → ejercicio de la biblioteca del Manual (null = biblioteca normal de equipo/club)
--  · age_group              → mini | infantil | cadete | junior_senior | todas (para filtrar)
--  · source                 → de dónde sale (p. ej. "Manual, Tomo 6, pág. 40")
-- Solo el director puede crear o modificar ejercicios de la colección "manual"; todos pueden verlos
-- (el select ya era abierto) y copiarlos a sus sesiones.
alter table exercise_library add column if not exists collection text;
alter table exercise_library add column if not exists age_group text;
alter table exercise_library add column if not exists source text;

create index if not exists exercise_library_collection_idx on exercise_library (collection);

drop policy if exists "exercise_library_insert" on exercise_library;
create policy "exercise_library_insert" on exercise_library for insert to authenticated
  with check (created_by = auth.uid() and (collection is null or get_my_role() = 'director'));

drop policy if exists "exercise_library_update" on exercise_library;
create policy "exercise_library_update" on exercise_library for update to authenticated
  using (created_by = auth.uid() or get_my_role() = 'director')
  with check (collection is null or get_my_role() = 'director');
