-- My signatures: a writer's own forged signature glyph fonts (.ttf), kept per
-- account so a signature created once follows them across every book and device.
-- One row per (user, signature_key). The .ttf bytes never sit in this row: they
-- are stored once in the account's `pictures` store (migration 017) under
-- media_type = 'font/ttf' and referenced by SHA-256.
create table user_signatures (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  signature_key text not null,
  name text not null,
  doc jsonb not null,
  revision integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, signature_key)
);

-- Which stored .ttf blobs each signature names, rewritten on every write.
-- The foreign key to pictures prevents GC from dropping a signature font that
-- is still active in the writer's account, and deleting a signature cascades.
create table user_signature_pictures (
  signature_id uuid not null references user_signatures(id) on delete cascade,
  user_id uuid not null,
  sha256 text not null,
  primary key (signature_id, sha256),
  foreign key (user_id, sha256) references pictures (user_id, sha256)
);

create index user_signature_pictures_user_sha_idx on user_signature_pictures (user_id, sha256);
