-- Core schema shared by collector, worker and web. See CLAUDE.md §5.

create table repos (
  id text primary key,                 -- GitHub node id
  full_name text unique not null,      -- owner/name
  description text,
  topics text[] default '{}',
  language text,
  homepage text,
  created_at timestamptz,
  readme_sha text,
  first_seen_at timestamptz default now(),
  is_tracked boolean default true
);

create table star_snapshots (
  repo_id text references repos(id),
  date date not null,
  stars int not null,
  forks int,
  primary key (repo_id, date)
);

create table trending_entries (
  date date not null,
  period text check (period in ('daily','weekly','monthly')),
  source text check (source in ('github_trending','computed')),
  rank int not null,
  repo_id text references repos(id),
  stars_gained int,
  hot_score double precision,
  primary key (date, period, source, repo_id)
);

create table skills (
  id text primary key,                 -- repo_id + ':' + path
  repo_id text references repos(id),
  path text not null,                  -- SKILL.md path
  name text,
  description text,
  kind text check (kind in ('skill','plugin','mcp','subagent'))
);

create table classifications (
  repo_id text primary key references repos(id),
  is_agent_related boolean not null,
  category text,                       -- slug from packages/shared/categories.json
  tags text[] default '{}',
  confidence real,
  reason text,
  method text check (method in ('rule','llm','manual')),
  model text,
  classified_at timestamptz default now()
);

create table summaries (
  target_type text check (target_type in ('repo','skill')),
  target_id text,
  lang text default 'ko',
  tagline text, what text, why_trending text,
  install text, usage text[], example text,
  before_after jsonb,                  -- {scenario, before, after, try_prompt}
  claude_code_prompt text,             -- assembled from template, see CLAUDE.md §7.1
  source_sha text, model text,
  generated_at timestamptz default now(),
  primary key (target_type, target_id, lang)
);

create table ai_jobs (
  id bigserial primary key,
  kind text check (kind in ('classify','summarize')),
  target_type text check (target_type in ('repo','skill')),
  target_id text not null,
  source_sha text,
  status text check (status in ('pending','running','done','failed','skipped')) default 'pending',
  attempts int default 0,
  locked_at timestamptz,
  error text,
  created_at timestamptz default now(),
  finished_at timestamptz,
  unique (kind, target_type, target_id, source_sha)
);

create index trending_entries_period_date_idx on trending_entries (period, date desc);
create index trending_entries_repo_idx on trending_entries (repo_id, period, date);
create index skills_repo_idx on skills (repo_id);
create index ai_jobs_pending_idx on ai_jobs (status, created_at) where status = 'pending';

-- Card view: agent-related trending entries joined with repo, summary and derived stats.
create view v_trending_cards
with (security_invoker = true) as
with daily_days as (
  select distinct repo_id, date from trending_entries where period = 'daily'
),
daily_islands as (
  select repo_id, date,
         date - (row_number() over (partition by repo_id order by date))::int as grp
  from daily_days
),
daily_streaks as (
  select repo_id, date,
         row_number() over (partition by repo_id, grp order by date) as streak_days
  from daily_islands
),
latest_stars as (
  select distinct on (repo_id) repo_id, stars, date
  from star_snapshots
  order by repo_id, date desc
),
skill_counts as (
  select repo_id, count(*)::int as skill_count from skills group by repo_id
)
select
  te.date,
  te.period,
  te.source,
  te.rank,
  te.repo_id,
  te.stars_gained,
  te.hot_score,
  prev.rank as prev_rank,
  coalesce(ds.streak_days, 0)::int as streak_days,
  r.full_name,
  r.description,
  r.topics,
  r.language,
  r.homepage,
  ls.stars as total_stars,
  coalesce(sc.skill_count, 0) as skill_count,
  c.category,
  c.tags,
  s.tagline,
  s.what,
  s.why_trending,
  s.install,
  s.usage,
  s.example,
  s.before_after,
  s.claude_code_prompt,
  s.generated_at
from trending_entries te
join repos r on r.id = te.repo_id
join classifications c on c.repo_id = te.repo_id and c.is_agent_related = true
left join summaries s
  on s.target_type = 'repo' and s.target_id = te.repo_id and s.lang = 'ko'
-- prev_rank: rank on the previous collected date for the same period/source (null = new entry)
left join lateral (
  select max(d.date) as date from trending_entries d
  where d.period = te.period and d.source = te.source and d.date < te.date
) prev_day on true
left join trending_entries prev
  on prev.date = prev_day.date and prev.period = te.period
  and prev.source = te.source and prev.repo_id = te.repo_id
left join daily_streaks ds on ds.repo_id = te.repo_id and ds.date = te.date
left join latest_stars ls on ls.repo_id = te.repo_id
left join skill_counts sc on sc.repo_id = te.repo_id;

-- RLS: web reads with the anon key; collector/worker write with the service role (bypasses RLS).
alter table repos enable row level security;
alter table star_snapshots enable row level security;
alter table trending_entries enable row level security;
alter table skills enable row level security;
alter table classifications enable row level security;
alter table summaries enable row level security;
alter table ai_jobs enable row level security;

create policy anon_read on repos for select to anon using (true);
create policy anon_read on star_snapshots for select to anon using (true);
create policy anon_read on trending_entries for select to anon using (true);
create policy anon_read on skills for select to anon using (true);
create policy anon_read on classifications for select to anon using (true);
create policy anon_read on summaries for select to anon using (true);
-- ai_jobs: no anon policy (internal only).

grant select on v_trending_cards to anon;
