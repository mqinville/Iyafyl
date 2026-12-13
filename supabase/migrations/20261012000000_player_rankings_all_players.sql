-- player_rankings can list any player, not only those with a played game.
--
-- p_active (boolean, default true) becomes p_status: 'all' (default),
-- 'active' or 'inactive'.
--
-- The pool starts from public.players. A player with no played game in the
-- period is still listed when:
--   * a search term is given (find any player, any season or week), or
--   * the view is a whole regular season matching the Flock list's season and
--     the player is on that list (ranked players who have not played yet).
-- Such rows have gp = 0 and null stat columns.
--
-- The parameter list changes, so the function is dropped and rebuilt.

drop function public.player_rankings(
  int, int, text, text[], boolean, boolean, text, text, text, int, int, text, text, boolean
);

create function public.player_rankings(
  p_season int,
  p_week int default null,
  p_season_type text default 'regular',
  p_positions text[] default null,
  p_exclude_positions boolean default false,
  p_status text default 'all',
  p_search text default null,
  p_sort text default 'pts_ppr',
  p_dir text default 'desc',
  lim int default 50,
  off int default 0,
  p_flock_list text default 'REDRAFT',
  p_flock_creator text default null,
  p_ranked_only boolean default false
)
returns table (
  player_id text,
  full_name text,
  first_name text,
  last_name text,
  "position" text,
  team text,
  active boolean,
  gp int,
  pts_ppr numeric,
  pts_half_ppr numeric,
  pts_std numeric,
  rush_att numeric,
  rush_yd numeric,
  rush_td numeric,
  rec numeric,
  rec_tgt numeric,
  rec_yd numeric,
  rec_td numeric,
  pass_cmp numeric,
  pass_att numeric,
  pass_yd numeric,
  pass_td numeric,
  pass_int numeric,
  fgm numeric,
  fga numeric,
  xpm numeric,
  xpa numeric,
  sack numeric,
  def_int numeric,
  fum_rec numeric,
  def_td numeric,
  pts_allow numeric,
  opponent text,
  is_home boolean,
  week_team text,
  flock_rank numeric,
  flock_pos_rank numeric,
  flock_tier numeric,
  total_count bigint
)
language plpgsql
stable
security invoker
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_term text := public.normalize_player_name(coalesce(p_search, ''));
  v_lim int := least(greatest(coalesce(lim, 50), 1), 100);
  v_off int := greatest(coalesce(off, 0), 0);
  v_with_ranked boolean;
begin
  if p_sort is null or p_sort <> all (array[
    'full_name', 'pts_ppr', 'pts_half_ppr', 'pts_std', 'gp',
    'rush_att', 'rush_yd', 'rush_td',
    'rec', 'rec_tgt', 'rec_yd', 'rec_td',
    'pass_cmp', 'pass_att', 'pass_yd', 'pass_td', 'pass_int',
    'fgm', 'fga', 'xpm', 'xpa',
    'sack', 'def_int', 'fum_rec', 'def_td', 'pts_allow',
    'flock_rank', 'flock_pos_rank', 'flock_tier'
  ]) then
    raise exception 'invalid sort key: %', p_sort using errcode = '22023';
  end if;
  if p_flock_list is null or p_flock_list not in ('REDRAFT', 'REDRAFT_SF') then
    raise exception 'invalid flock list: %', p_flock_list using errcode = '22023';
  end if;
  if p_dir is null or p_dir not in ('asc', 'desc') then
    raise exception 'invalid sort direction: %', p_dir using errcode = '22023';
  end if;
  if p_status is null or p_status not in ('all', 'active', 'inactive') then
    raise exception 'invalid status: %', p_status using errcode = '22023';
  end if;

  v_with_ranked := p_week is null
    and p_season_type = 'regular'
    and exists (
      select 1 from public.flock_ranking_sets fs
      where fs.list = p_flock_list and fs.season = p_season
    );

  return query
  with played as (
    select
      s.player_id,
      count(*)::int as gp,
      sum(s.pts_ppr) as pts_ppr,
      sum(s.pts_half_ppr) as pts_half_ppr,
      sum(s.pts_std) as pts_std,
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
      sum(coalesce((s.stats ->> 'pts_allow')::numeric, 0)) as pts_allow,
      case when p_week is not null then max(s.opponent) end as opponent,
      case when p_week is not null then bool_or(g.home = s.team) end
        as is_home,
      case when p_week is not null then max(s.team) end as week_team
    from public.player_week_stats s
    left join public.nfl_games g on g.game_id = s.game_id
    where s.season = p_season
      and s.season_type = p_season_type
      and s.participation = 'played'
      and (p_week is null or s.week = p_week)
    group by s.player_id
  ),
  pool as (
    select
      p.player_id,
      p.full_name,
      p.first_name,
      p.last_name,
      p."position",
      p.team,
      p.active,
      coalesce(pl.gp, 0) as gp,
      pl.pts_ppr, pl.pts_half_ppr, pl.pts_std,
      pl.rush_att, pl.rush_yd, pl.rush_td,
      pl.rec, pl.rec_tgt, pl.rec_yd, pl.rec_td,
      pl.pass_cmp, pl.pass_att, pl.pass_yd, pl.pass_td, pl.pass_int,
      pl.fgm, pl.fga, pl.xpm, pl.xpa,
      pl.sack, pl.def_int, pl.fum_rec, pl.def_td, pl.pts_allow,
      pl.opponent, pl.is_home, pl.week_team,
      case
        when f.is_special_teams then null
        when p_flock_creator is null then f.average_rank
        else c.overall_rank::numeric
      end as flock_rank,
      case when p_flock_creator is null
        then f.average_positional_rank
        else c.positional_rank::numeric
      end as flock_pos_rank,
      case
        when f.is_special_teams then null
        when p_flock_creator is null then f.average_tier
        else c.overall_tier::numeric
      end as flock_tier
    from public.players p
    left join played pl on pl.player_id = p.player_id
    left join public.flock_rankings f
      on f.list = p_flock_list and f.player_id = p.player_id
    left join public.flock_creator_rankings c
      on c.list = p_flock_list
      and c.creator = p_flock_creator
      and c.player_id = p.player_id
    where (
        pl.player_id is not null
        or length(v_term) >= 2
        or (v_with_ranked and f.player_id is not null)
      )
      and (
        p_status = 'all'
        or p.active = (p_status = 'active')
      )
      and (
        p_positions is null
        or case
          when p_exclude_positions
            then p."position" is null or p."position" <> all (p_positions)
          else p."position" = any (p_positions)
        end
      )
      and (
        length(v_term) < 2
        or public.normalize_player_name(p.full_name) like '%' || v_term || '%'
      )
  ),
  ranked as (
    select a.*, count(*) over () as total_count
    from pool a
    where not p_ranked_only
      or coalesce(a.flock_rank, a.flock_pos_rank) is not null
  )
  select
    r.player_id, r.full_name, r.first_name, r.last_name, r."position",
    r.team, r.active, r.gp, r.pts_ppr, r.pts_half_ppr, r.pts_std,
    r.rush_att, r.rush_yd, r.rush_td, r.rec, r.rec_tgt, r.rec_yd, r.rec_td,
    r.pass_cmp, r.pass_att, r.pass_yd, r.pass_td, r.pass_int,
    r.fgm, r.fga, r.xpm, r.xpa,
    r.sack, r.def_int, r.fum_rec, r.def_td, r.pts_allow,
    r.opponent, r.is_home, r.week_team,
    r.flock_rank, r.flock_pos_rank, r.flock_tier, r.total_count
  from ranked r
  order by
    case when p_sort <> 'full_name' and p_dir = 'asc'
      then (to_jsonb(r) ->> p_sort)::numeric end asc nulls last,
    case when p_sort <> 'full_name' and p_dir = 'desc'
      then (to_jsonb(r) ->> p_sort)::numeric end desc nulls last,
    case when p_sort = 'full_name' and p_dir = 'asc'
      then r.full_name end asc nulls last,
    case when p_sort = 'full_name' and p_dir = 'desc'
      then r.full_name end desc nulls last,
    r.full_name asc nulls last,
    r.player_id
  limit v_lim offset v_off;
end
$$;

revoke execute on function public.player_rankings(
  int, int, text, text[], boolean, text, text, text, text, int, int, text, text, boolean
) from public, anon;
grant execute on function public.player_rankings(
  int, int, text, text[], boolean, text, text, text, text, int, int, text, text, boolean
) to authenticated;
