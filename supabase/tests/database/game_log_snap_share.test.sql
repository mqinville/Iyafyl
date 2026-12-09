-- snp_pct peers in player_game_log_percentiles match snapPercent in
-- lib/player-card.ts: with positive team snaps a missing player count is 0;
-- a missing or zero team count has no share. Rolled back after the run.
begin;
create extension if not exists pgtap with schema extensions;
select plan(10);

insert into public.players (player_id, full_name, "position", active, raw)
select id, id, pos, true, '{}'
from (values
  ('zz_q_zero', 'QB'), ('zz_q_missing', 'QB'), ('zz_q_full', 'QB'),
  ('zz_q_team_zero', 'QB'), ('zz_q_team_missing', 'QB'),
  ('zz_k_zero', 'K'), ('zz_k_missing', 'K'), ('zz_k_full', 'K'),
  ('zz_k_team_zero', 'K')
) v(id, pos);

-- A season nobody else plays, so the fixture is the whole peer group.
insert into public.player_week_stats (
  player_id, season, season_type, week, participation, team, stats
) values
  ('zz_q_zero', 2099, 'regular', 1, 'played', 'AAA', '{"off_snp": 0, "tm_off_snp": 60}'),
  ('zz_q_missing', 2099, 'regular', 1, 'played', 'AAA', '{"tm_off_snp": 60}'),
  ('zz_q_full', 2099, 'regular', 1, 'played', 'AAA', '{"off_snp": 60, "tm_off_snp": 60}'),
  ('zz_q_team_zero', 2099, 'regular', 1, 'played', 'AAA', '{"off_snp": 30, "tm_off_snp": 0}'),
  ('zz_q_team_missing', 2099, 'regular', 1, 'played', 'AAA', '{"off_snp": 30}'),
  ('zz_k_zero', 2099, 'regular', 1, 'played', 'AAA', '{"st_snp": 0, "tm_st_snp": 20}'),
  ('zz_k_missing', 2099, 'regular', 1, 'played', 'AAA', '{"tm_st_snp": 20}'),
  ('zz_k_full', 2099, 'regular', 1, 'played', 'AAA', '{"st_snp": 20, "tm_st_snp": 20}'),
  ('zz_k_team_zero', 2099, 'regular', 1, 'played', 'AAA', '{"st_snp": 5, "tm_st_snp": 0}');

create function pg_temp.snp(p text) returns numeric language sql as $$
  select (percentiles ->> 'snp_pct')::numeric
  from public.player_game_log_percentiles(p, array['snp_pct'])
  where season = 2099
$$;

-- Three peers (0, 0, 1): the tied zeros share 1/3, the full share 5/6.
select is(pg_temp.snp('zz_q_missing'), 0.333, 'QB: missing offensive snaps rank as zero');
select is(pg_temp.snp('zz_q_zero'), 0.333, 'QB: explicit zero matches missing');
select is(pg_temp.snp('zz_q_full'), 0.833, 'QB: missing snaps count among peers');
select is(pg_temp.snp('zz_q_team_zero'), null, 'QB: zero team snaps give no share');
select is(pg_temp.snp('zz_q_team_missing'), null, 'QB: missing team snaps give no share');

select is(pg_temp.snp('zz_k_missing'), 0.333, 'K: missing special-teams snaps rank as zero');
select is(pg_temp.snp('zz_k_zero'), 0.333, 'K: explicit zero matches missing');
select is(pg_temp.snp('zz_k_full'), 0.833, 'K: missing snaps count among peers');
select is(pg_temp.snp('zz_k_team_zero'), null, 'K: zero team snaps give no share');

select ok(
  has_function_privilege('authenticated',
    'public.player_game_log_percentiles(text, text[], text[])', 'execute')
  and not has_function_privilege('anon',
    'public.player_game_log_percentiles(text, text[], text[])', 'execute'),
  'permissions are unchanged'
);

select * from finish();
rollback;
