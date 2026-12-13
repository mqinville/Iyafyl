-- Positional percentiles behind the colored stat cells on /rankings.
--
-- For each requested player, every colored stat column of player_rankings
-- (all but fantasy points, which stay neutral as on Sleeper) is placed
-- within the players at the same position over the same period (season or
-- single week, season type), regardless of the page's status, search, ranked
-- or position filters, so a cell's color does not change while paging or
-- searching. The value is a mid-rank percentile in (0, 1): ties share the
-- middle of their span, so a stat most of the position has at 0 reads as
-- average, not worst. 1 means the highest value; the client inverts
-- lower-is-better columns.
--
-- A stat is left out (no color) for a position when fewer than a quarter of
-- that position's players recorded a non-zero value, e.g. passing for RBs.
-- Null values are left out too: unranked Flock rows, and the stat columns of
-- players with no played game in the period.
--
-- The pool matches player_rankings (20261012000000): every player with a
-- played game, plus, for a whole regular season matching the Flock list's
-- season, ranked players who have not played (they only count toward the
-- Flock columns).

create function public.player_stat_percentiles(
  p_season int,
  p_player_ids text[],
  p_week int default null,
  p_season_type text default 'regular',
  p_flock_list text default 'REDRAFT',
  p_flock_creator text default null
)
returns table (player_id text, percentiles jsonb)
language sql
stable
security invoker
set search_path = ''
as $$
  with played as (
    select
      s.player_id,
      sum(coalesce((s.stats ->> 'rush_att')::numeric, 0)) as rush_att,
      sum(coalesce((s.stats ->> 'rush_yd')::numeric, 0)) as rush_yd,
      sum(coalesce((s.stats ->> 'rush_td')::numeric, 0)) as rush_td,
      sum(coalesce((s.stats ->> 'rec')::numeric, 0)) as rec,
      sum(coalesce((s.stats ->> 'rec_tgt')::numeric, 0)) as rec_tgt,
      sum(coalesce((s.stats ->> 'rec_yd')::numeric, 0)) as rec_yd,
      sum(coalesce((s.stats ->> 'rec_td')::numeric, 0)) as rec_td,
      sum(coalesce((s.stats ->> 'pass_cmp')::numeric, 0)) as pass_cmp,
      sum(coalesce((s.stats ->> 'pass_att')::numeric, 0)) as pass_att,
      sum(coalesce((s.stats ->> 'pass_yd')::numeric, 0)) as pass_yd,
      sum(coalesce((s.stats ->> 'pass_td')::numeric, 0)) as pass_td,
      sum(coalesce((s.stats ->> 'pass_int')::numeric, 0)) as pass_int,
      sum(coalesce((s.stats ->> 'fgm')::numeric, 0)) as fgm,
      sum(coalesce((s.stats ->> 'fga')::numeric, 0)) as fga,
      sum(coalesce((s.stats ->> 'xpm')::numeric, 0)) as xpm,
      sum(coalesce((s.stats ->> 'xpa')::numeric, 0)) as xpa,
      sum(coalesce((s.stats ->> 'sack')::numeric, 0)) as sack,
      sum(coalesce((s.stats ->> 'int')::numeric, 0)) as def_int,
      sum(coalesce((s.stats ->> 'fum_rec')::numeric, 0)) as fum_rec,
      sum(coalesce((s.stats ->> 'def_td')::numeric, 0)) as def_td,
      sum(coalesce((s.stats ->> 'pts_allow')::numeric, 0)) as pts_allow
    from public.player_week_stats s
    where s.season = p_season
      and s.season_type = p_season_type
      and s.participation = 'played'
      and (p_week is null or s.week = p_week)
    group by s.player_id
  ),
  pool as (
    select
      p.player_id,
      p."position",
      coalesce(to_jsonb(pl) - 'player_id', '{}'::jsonb)
        || jsonb_build_object(
          'flock_rank', case
            when f.is_special_teams then null
            when p_flock_creator is null then f.average_rank
            else c.overall_rank::numeric end,
          'flock_pos_rank', case when p_flock_creator is null
            then f.average_positional_rank
            else c.positional_rank::numeric end,
          'flock_tier', case
            when f.is_special_teams then null
            when p_flock_creator is null then f.average_tier
            else c.overall_tier::numeric end
        ) as vals
    from public.players p
    left join played pl on pl.player_id = p.player_id
    left join public.flock_rankings f
      on f.list = p_flock_list and f.player_id = p.player_id
    left join public.flock_creator_rankings c
      on c.list = p_flock_list
      and c.creator = p_flock_creator
      and c.player_id = p.player_id
    where pl.player_id is not null
      or (
        f.player_id is not null
        and p_week is null
        and p_season_type = 'regular'
        and exists (
          select 1 from public.flock_ranking_sets fs
          where fs.list = p_flock_list and fs.season = p_season
        )
      )
  ),
  long as (
    select a.player_id, a."position", kv.key, kv.value::numeric as value
    from pool a
    cross join lateral jsonb_each_text(a.vals) as kv
    where kv.value is not null
  ),
  scored as (
    select
      l.player_id,
      l.key,
      (rank() over (partition by l."position", l.key order by l.value) - 1
        + 0.5 * count(*) over (partition by l."position", l.key, l.value))
        / count(*) over (partition by l."position", l.key) as pct,
      count(*) filter (where l.value <> 0)
        over (partition by l."position", l.key)::numeric
        / count(*) over (partition by l."position", l.key) as nonzero_share
    from long l
  )
  select s.player_id, jsonb_object_agg(s.key, round(s.pct, 3))
  from scored s
  where s.player_id = any (p_player_ids)
    and s.nonzero_share >= 0.25
  group by s.player_id
$$;

revoke execute on function public.player_stat_percentiles(
  int, text[], int, text, text, text
) from public, anon;
grant execute on function public.player_stat_percentiles(
  int, text[], int, text, text, text
) to authenticated;
