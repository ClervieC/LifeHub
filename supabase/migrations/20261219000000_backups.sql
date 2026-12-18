-- Life Hub : sauvegardes chiffrées (étape 6).
-- Bucket privé « backups », un dossier par compte : <user_id>/<date>.lifehub
-- Les fichiers sont chiffrés dans le navigateur (clé maître du compte) : le serveur ne voit
-- que leur nom (une date) et leur taille. Pas de fonction Vercel : l'appli lit et écrit
-- directement avec le jeton du compte, et ces règles limitent chacun à son dossier.
-- Pas de règle UPDATE : une sauvegarde n'est jamais modifiée, seulement créée ou supprimée.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('backups', 'backups', false, 52428800, array['application/octet-stream'])
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "backups: lire les siennes" on storage.objects;
create policy "backups: lire les siennes" on storage.objects
  for select to authenticated
  using (bucket_id = 'backups' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "backups: ajouter les siennes" on storage.objects;
create policy "backups: ajouter les siennes" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'backups' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "backups: supprimer les siennes" on storage.objects;
create policy "backups: supprimer les siennes" on storage.objects
  for delete to authenticated
  using (bucket_id = 'backups' and (storage.foldername(name))[1] = (select auth.uid())::text);
