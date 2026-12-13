# Handoff: fix six player rankings PR findings

**Target:** `feature/frontend/player-rankings-page` against `main`. Implement the six fixes below, not a general refactor. The paths and line numbers refer to the reviewed branch; follow the named symbols if lines have moved. Follow the repository's `AGENTS.md`, including the installed Next.js guide for UI changes. Use local Supabase only. Do not reset the populated database or refresh production data to verify a fix.

## 1. P2 — Distinguish a missing board from an unranked player

**Start:** `getTradeRanks` in `lib/server/trade-ranks.ts:39–56`; follow `TradeRankResponse` through the API route to `components/trade-calculator/trade-calculator.tsx`.

`data:flock --list REDRAFT` is a valid import. With no Superflex board, the lookup still returns a successful null Superflex rank for every player. Two null ranks become two values of 1 and a “Fair Trade!” verdict. Carry availability per board from `flock_ranking_sets` through the API and UI. Do not infer board availability from whether this particular player has a ranking row. Preserve the minimum value for a genuinely unranked player on an available board.

**Acceptance:** With only REDRAFT published, 1QB still works and Superflex cannot produce totals or a verdict. With Superflex published, a player absent from it still counts as 1. Cover the no-boards case too.

## 2. P2 — Publish each Flock board atomically

**Start:** `writeList` and `deleteStale` in `data/flock/script/rankings.ts:317–429`; schema in `supabase/migrations/20261011120000_flock_rankings.sql`.

Metadata (`fetched_at` and creators), consensus upserts, creator upserts and stale deletions commit separately today. Readers can see a new timestamp with old or partial ranks after an error. Move the per-list replacement into one database transaction, e.g. a service-role-only Supabase RPC. Keep fetching, mapping and size checks before publication. Preserve dry-run behavior and isolate writes to the selected list. Add a forward migration for installed databases; update generated DB types if the interface changes.

**Acceptance:** In a disposable local fixture, publish board A, then submit an invalid replacement that fails after writes have begun. Metadata and both rankings tables must still match A. A successful replacement changes all three together, removes stale players and creators, and leaves the other board untouched. An authenticated read-only user must not be able to invoke the writer.

## 3. P2 — Do not let fallback IDs replace confirmed player matches

**Start:** `resolvePlayerId`, `mapRows` and `filterToKnownPlayers` in `data/flock/script/rankings.ts:61–112,274–298`.

Flock and Sleeper IDs are distinct namespaces. When `/players` has no entry, the importer guesses the raw ID. Last-row-wins deduplication happens before the position check: a guess can either steal a confirmed player's ranks or cause the confirmed player to disappear when the guess is rejected. Prefer explicit mappings regardless of input order. Skip ambiguous guesses rather than publishing a rank against an unverified identity; a matching position alone does not establish identity.

**Acceptance:** Feed a confirmed mapping and a fallback collision to the mapper in both orders. Only the confirmed player's consensus and creator ranks survive. Exercise same-position and different-position collisions; neither may overwrite or discard the confirmed row.

## 4. P2 — Preserve search drafts and concurrent filter changes

**Start:** `RankingsFilters` in `components/rankings/rankings-filters.tsx:80–106,123–149`.

The 300 ms timer builds its URL from the render that handled the keystroke. A position click or season change before it fires can be undone by that timer. Separately, copying every committed `params.search` into the input can replace newer keystrokes or strip the space while someone is typing a multiword name. Compose search and filter changes against the latest navigation intent, including position links. Distinguish an acknowledgement of the component's own search from an external reset or history navigation. Keep trimming the query for the URL, not the live draft.

**Acceptance (browser):** Type a name and select a position before debounce expires; both filters must survive in URL and results. On a slow navigation, keep typing after the first search is submitted; no keystrokes disappear. Pause after `patrick ` and continue with `mahomes`; the space survives. Back and Reset must still restore the input from the URL without a stale timer reapplying the discarded query.

## 5. P2 — Include zero snaps in game-log percentile peers

**Start:** `player_game_log_percentiles` in `supabase/migrations/20261014000000_player_game_log_percentiles.sql:60–65`; compare `snapPercent` in `lib/player-card.ts`.

With a positive team snap count, the card interprets an omitted player count as zero. SQL currently drops that player from the percentile population. The review found 345 played 2026 QB/RB/WR/TE rows with a missing offensive numerator and positive denominator. In a forward migration, align both offensive and kicker special-teams numerators with the card; leave a missing or zero denominator undefined. Preserve the existing function permissions.

**Acceptance:** For same-position players in the same week, a missing numerator with positive team snaps receives the same percentile as an explicit zero and counts in peers' percentiles. A missing or zero denominator gets no `snp_pct`. Check offensive and kicker paths.

## 6. P3 — Use the historical team for single-week rows

**Start:** `components/rankings/rankings-table.tsx:165–180`. `RankingRow.weekTeam` is already populated; no new query is needed.

For single-week display, prefer `weekTeam`, then current `team`, then the existing FA fallback. Keep season-view labels unchanged. During review the 2019 regular-season week 13 RPC returned Kevin Zeitler with `team=GB`, `week_team=NYG`, `opponent=GB`; the current subtitle makes GB appear to play itself.

**Acceptance (browser):** Open `/rankings?season=2019&week=13&q=Zeitler` signed in. With the reviewed fixture, the row should show NYG against GB. A season view still shows the current team.

## Delivery

Report each finding with its changed paths and the scenario actually exercised. Use focused regression coverage for mapping order, transaction rollback and navigation races. Verify UI outcomes in the browser and SQL outcomes against local fixtures. Distinguish any unverified scenario from one that passed. The review exercised the existing ranking and percentile RPCs; it did not exercise browser timing or import rollback.
