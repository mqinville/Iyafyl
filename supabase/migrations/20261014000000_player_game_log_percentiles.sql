-- Positional percentiles behind the colored cells of the player card game log.
--
-- For every week the player played, each requested stat is placed within the
-- players at the player's position who played that same week (season, season
-- type, week). Same mid-rank percentile as player_stat_percentiles: ties share
-- the middle of their span, 1 means the highest value, and the client inverts
-- lower-is-better columns.
--
-- p_keys are keys of player_week_stats.stats. A missing count stat means 0
-- (Sleeper omits zeros); a key in p_rate_keys (yards per carry and the like)
-- stays null when missing, since the rate is undefined without attempts.
-- 'snp_pct' is derived: offensive snap share, special teams for kickers.

create function public.player_game_log_percentiles(
  p_player_id text,
  p_keys text[],
  p_rate_keys text[] default '{}'
)
returns table (
  season int,
  season_type text,
  week int,
  percentiles jsonb
)
language sql
stable
security invoker
set search_path = ''
as $$
  with target as (
    select p."position"
    from public.players p
    where p.player_id = p_player_id
  ),
  games as (
    select s.season, s.season_type, s.week
    from public.player_week_stats s
    where s.player_id = p_player_id
      and s.participation = 'played'
  ),
  peers as (
    select s.player_id, s.season, s.season_type, s.week, s.stats
    from games g
    join public.player_week_stats s
      on s.season = g.season
      and s.season_type = g.season_type
      and s.week = g.week
    join public.players p on p.player_id = s.player_id
    where s.participation = 'played'
      and p."position" = (select t."position" from target t)
  ),
  long as (
    select
      pe.player_id,
      pe.season,
      pe.season_type,
      pe.week,
      k.key,
      case
        when k.key = 'snp_pct' then
          case when (select t."position" from target t) = 'K'
            then (pe.stats ->> 'st_snp')::numeric
              / nullif((pe.stats ->> 'tm_st_snp')::numeric, 0)
            else (pe.stats ->> 'off_snp')::numeric
              / nullif((pe.stats ->> 'tm_off_snp')::numeric, 0)
          end
        when k.key = any (p_rate_keys) then (pe.stats ->> k.key)::numeric
        else coalesce((pe.stats ->> k.key)::numeric, 0)
      end as value
    from peers pe
    cross join unnest(p_keys) as k(key)
  ),
  scored as (
    select
      l.player_id,
      l.season,
      l.season_type,
      l.week,
      l.key,
      (rank() over w_sorted - 1
        + 0.5 * count(*) over (
          partition by l.season, l.season_type, l.week, l.key, l.value))
        / count(*) over w as pct
    from long l
    where l.value is not null
    window
      w as (partition by l.season, l.season_type, l.week, l.key),
      w_sorted as (w order by l.value)
  )
  select
    s.season,
    s.season_type,
    s.week,
    jsonb_object_agg(s.key, round(s.pct, 3))
  from scored s
  where s.player_id = p_player_id
  group by s.season, s.season_type, s.week
$$;

revoke execute on function public.player_game_log_percentiles(
  text, text[], text[]
) from public, anon;
grant execute on function public.player_game_log_percentiles(
  text, text[], text[]
) to authenticated;
