-- Publishes one Flock list in a single transaction. The importer used to
-- write metadata, consensus rows, creator rows and stale deletions as separate
-- requests, so a failure part way left a new fetched_at over old or partial
-- ranks. A function call is one transaction: either the whole replacement
-- lands or none of it does.
--
-- p_set is the flock_ranking_sets row; p_rankings and p_creators are arrays of
-- flock_rankings and flock_creator_rankings rows. Every row must belong to
-- p_list, and only p_list is touched. Rows of p_list missing from the input
-- are deleted (creator rows of a deleted player cascade). Returns
-- {upserted, deleted}: consensus plus creator rows written, and rows deleted
-- directly. Only the service role (data/flock/script) may call it.

create function public.publish_flock_list(
  p_list text,
  p_set jsonb,
  p_rankings jsonb,
  p_creators jsonb
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_upserted int := 0;
  v_deleted int := 0;
  v_count int;
begin
  if p_list is null or p_list not in ('REDRAFT', 'REDRAFT_SF') then
    raise exception 'invalid flock list: %', p_list using errcode = '22023';
  end if;
  if jsonb_typeof(p_rankings) is distinct from 'array'
    or jsonb_typeof(p_creators) is distinct from 'array' then
    raise exception 'rankings and creators must be arrays'
      using errcode = '22023';
  end if;
  if p_set ->> 'list' is distinct from p_list
    or exists (
      select 1 from jsonb_array_elements(p_rankings) r
      where r ->> 'list' is distinct from p_list
    )
    or exists (
      select 1 from jsonb_array_elements(p_creators) c
      where c ->> 'list' is distinct from p_list
    ) then
    raise exception 'every row must belong to list %', p_list
      using errcode = '22023';
  end if;

  insert into public.flock_ranking_sets (
    list, subformat, season, fetched_at, creator_updated_at, creators,
    expert_creators
  )
  select
    s.list, s.subformat, s.season, s.fetched_at, s.creator_updated_at,
    s.creators, s.expert_creators
  from jsonb_populate_record(null::public.flock_ranking_sets, p_set) s
  on conflict (list) do update set
    subformat = excluded.subformat,
    season = excluded.season,
    fetched_at = excluded.fetched_at,
    creator_updated_at = excluded.creator_updated_at,
    creators = excluded.creators,
    expert_creators = excluded.expert_creators;

  -- Stale consensus rows first; their creator rows cascade.
  delete from public.flock_rankings f
  where f.list = p_list
    and not exists (
      select 1 from jsonb_array_elements(p_rankings) r
      where r ->> 'player_id' = f.player_id
    );
  get diagnostics v_count = row_count;
  v_deleted := v_deleted + v_count;

  insert into public.flock_rankings (
    list, player_id, flock_player_id, average_rank, initial_rank,
    final_rank, rank_delta, average_positional_rank, average_tier,
    average_positional_tier, average_weekly_positional_rank, bye_week,
    is_special_teams, raw
  )
  select
    r.list, r.player_id, r.flock_player_id, r.average_rank, r.initial_rank,
    r.final_rank, r.rank_delta, r.average_positional_rank, r.average_tier,
    r.average_positional_tier, r.average_weekly_positional_rank, r.bye_week,
    coalesce(r.is_special_teams, false), r.raw
  from jsonb_populate_recordset(null::public.flock_rankings, p_rankings) r
  on conflict (list, player_id) do update set
    flock_player_id = excluded.flock_player_id,
    average_rank = excluded.average_rank,
    initial_rank = excluded.initial_rank,
    final_rank = excluded.final_rank,
    rank_delta = excluded.rank_delta,
    average_positional_rank = excluded.average_positional_rank,
    average_tier = excluded.average_tier,
    average_positional_tier = excluded.average_positional_tier,
    average_weekly_positional_rank = excluded.average_weekly_positional_rank,
    bye_week = excluded.bye_week,
    is_special_teams = excluded.is_special_teams,
    raw = excluded.raw;
  get diagnostics v_count = row_count;
  v_upserted := v_upserted + v_count;

  delete from public.flock_creator_rankings c
  where c.list = p_list
    and not exists (
      select 1 from jsonb_array_elements(p_creators) n
      where n ->> 'creator' = c.creator
        and n ->> 'player_id' = c.player_id
    );
  get diagnostics v_count = row_count;
  v_deleted := v_deleted + v_count;

  insert into public.flock_creator_rankings (
    list, creator, player_id, overall_rank, overall_tier, positional_rank,
    positional_tier, weekly_overall_rank, weekly_positional_rank
  )
  select
    c.list, c.creator, c.player_id, c.overall_rank, c.overall_tier,
    c.positional_rank, c.positional_tier, c.weekly_overall_rank,
    c.weekly_positional_rank
  from jsonb_populate_recordset(
    null::public.flock_creator_rankings, p_creators
  ) c
  on conflict (list, creator, player_id) do update set
    overall_rank = excluded.overall_rank,
    overall_tier = excluded.overall_tier,
    positional_rank = excluded.positional_rank,
    positional_tier = excluded.positional_tier,
    weekly_overall_rank = excluded.weekly_overall_rank,
    weekly_positional_rank = excluded.weekly_positional_rank;
  get diagnostics v_count = row_count;
  v_upserted := v_upserted + v_count;

  return jsonb_build_object('upserted', v_upserted, 'deleted', v_deleted);
end
$$;

revoke execute on function public.publish_flock_list(text, jsonb, jsonb, jsonb)
  from public, anon, authenticated;
grant execute on function public.publish_flock_list(text, jsonb, jsonb, jsonb)
  to service_role;
