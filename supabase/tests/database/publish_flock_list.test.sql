-- publish_flock_list replaces one board atomically. Runs in a transaction
-- that is rolled back, so the fixture never touches stored rankings.
begin;
create extension if not exists pgtap with schema extensions;
select plan(9);

insert into public.players (player_id, full_name, active, raw) values
  ('zz_a', 'Fixture A', true, '{}'),
  ('zz_b', 'Fixture B', true, '{}'),
  ('zz_c', 'Fixture C', true, '{}');

-- One string per board: set metadata, consensus ranks, creator ranks.
create function pg_temp.board(p text) returns text language sql as $$
  select concat_ws(' | ',
    (select fetched_at::text || ' ' || array_to_string(creators, ',')
      from public.flock_ranking_sets where list = p),
    (select string_agg(player_id || '=' || average_rank, ',' order by player_id)
      from public.flock_rankings where list = p),
    (select string_agg(creator || '/' || player_id || '=' || overall_rank, ','
        order by creator, player_id)
      from public.flock_creator_rankings where list = p))
$$;

create temp table other_before as select pg_temp.board('REDRAFT_SF') as v;

-- Board A.
select public.publish_flock_list(
  'REDRAFT',
  '{"list": "REDRAFT", "fetched_at": "2001-01-01T00:00:00Z", "creators": ["Alice", "Bob"]}',
  '[{"list": "REDRAFT", "player_id": "zz_a", "flock_player_id": "1", "average_rank": 1, "raw": {}},
    {"list": "REDRAFT", "player_id": "zz_b", "flock_player_id": "2", "average_rank": 2, "raw": {}}]',
  '[{"list": "REDRAFT", "creator": "Alice", "player_id": "zz_a", "overall_rank": 1},
    {"list": "REDRAFT", "creator": "Alice", "player_id": "zz_b", "overall_rank": 2},
    {"list": "REDRAFT", "creator": "Bob", "player_id": "zz_a", "overall_rank": 3}]'
);
create temp table board_a as select pg_temp.board('REDRAFT') as v;
select is(
  (select v from board_a),
  '2001-01-01 00:00:00+00 Alice,Bob | zz_a=1,zz_b=2 | Alice/zz_a=1,Alice/zz_b=2,Bob/zz_a=3',
  'board A is published'
);

-- Fails at the last write (a creator row for a player without a consensus
-- row), after the set, the stale delete and the consensus upsert ran.
select throws_ok(
  $$select public.publish_flock_list(
    'REDRAFT',
    '{"list": "REDRAFT", "fetched_at": "2002-01-01T00:00:00Z", "creators": ["Alice", "Carol"]}',
    '[{"list": "REDRAFT", "player_id": "zz_a", "flock_player_id": "1", "average_rank": 5, "raw": {}}]',
    '[{"list": "REDRAFT", "creator": "Alice", "player_id": "zz_a", "overall_rank": 9},
      {"list": "REDRAFT", "creator": "Carol", "player_id": "zz_c", "overall_rank": 1}]'
  )$$,
  '23503',
  null,
  'a replacement failing mid-write raises'
);
select is(
  pg_temp.board('REDRAFT'),
  (select v from board_a),
  'a failed replacement leaves metadata and both rankings tables at board A'
);

select throws_ok(
  $$select public.publish_flock_list(
    'REDRAFT',
    '{"list": "REDRAFT", "fetched_at": "2002-01-01T00:00:00Z", "creators": []}',
    '[{"list": "REDRAFT_SF", "player_id": "zz_a", "flock_player_id": "1", "average_rank": 5, "raw": {}}]',
    '[]'
  )$$,
  '22023',
  null,
  'rows of another list are refused'
);

select is(
  public.publish_flock_list(
    'REDRAFT',
    '{"list": "REDRAFT", "fetched_at": "2003-01-01T00:00:00Z", "creators": ["Alice", "Carol"]}',
    '[{"list": "REDRAFT", "player_id": "zz_a", "flock_player_id": "1", "average_rank": 5, "raw": {}},
      {"list": "REDRAFT", "player_id": "zz_c", "flock_player_id": "3", "average_rank": 7, "raw": {}}]',
    '[{"list": "REDRAFT", "creator": "Alice", "player_id": "zz_a", "overall_rank": 9},
      {"list": "REDRAFT", "creator": "Carol", "player_id": "zz_c", "overall_rank": 1}]'
  ),
  -- Deleted: zz_b (its Alice row cascades) and Bob/zz_a.
  '{"upserted": 4, "deleted": 2}'::jsonb,
  'a successful replacement reports its writes'
);
select is(
  pg_temp.board('REDRAFT'),
  '2003-01-01 00:00:00+00 Alice,Carol | zz_a=5,zz_c=7 | Alice/zz_a=9,Carol/zz_c=1',
  'a successful replacement changes all three tables and drops stale players and creators'
);
select is(
  pg_temp.board('REDRAFT_SF'),
  (select v from other_before),
  'the other board is untouched'
);

set local role authenticated;
select throws_ok(
  $$select public.publish_flock_list('REDRAFT', '{}', '[]', '[]')$$,
  '42501',
  null,
  'signed-in users cannot publish'
);
reset role;
set local role anon;
select throws_ok(
  $$select public.publish_flock_list('REDRAFT', '{}', '[]', '[]')$$,
  '42501',
  null,
  'anonymous users cannot publish'
);
reset role;

select * from finish();
rollback;
