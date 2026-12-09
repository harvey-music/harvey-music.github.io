-- ============================================================
-- Arthur 工作室 · 下载归属 + 时间轴统计
-- 文件 14 / 14（在 01_schema ~ 13_guest_cleanup 之后执行）
--
-- 用途：给下载记录加上「是谁下载的」归属，并提供两个新查询：
--   · dl_timeline()        站长查看：最近 N 条下载流水（含用户名）
--   · dl_user_downloads()  站长查看：某个用户的下载记录 + 总数
--
-- 说明：
--   · downloads 表加 user_id（uuid，不加外键）：游客被清理后，
--     历史下载记录仍保留，只是关联不到 profiles 时显示「未知」。
--   · dl_record 里用 auth.uid() 记录下载人：下载前必须持号
--     （正式账号或游客通行证），所以每次下载都能拿到 uid。
--   · 两个查询都走 security definer，函数内部判 private.is_admin()，
--     匿名 / 普通用户一律拒绝。
-- ============================================================

-- ---------- 1. downloads 表加 user_id ----------
alter table public.downloads
  add column if not exists user_id uuid;

create index if not exists downloads_user_ts_idx
  on public.downloads (user_id, ts desc);

-- ---------- 2. 下载埋点：记录当前用户 ----------
create or replace function public.dl_record(p_key text, p_kind text)
returns void
language plpgsql
security definer
set search_path = ''
as $fn$
begin
  if p_key is null or btrim(p_key) = '' then
    return;  -- 无标识的记录直接丢弃，不留垃圾行
  end if;

  insert into public.downloads (key, kind, user_id)
  values (
    left(btrim(p_key), 120),
    left(coalesce(nullif(btrim(p_kind), ''), 'download'), 40),
    auth.uid()
  );
end;
$fn$;

-- ---------- 3. 下载时间轴（仅站长）：最近 N 条，含用户名 ----------
create or replace function public.dl_timeline(p_limit int default 100)
returns json
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_rows json;
begin
  if not private.is_admin() then
    raise exception '仅站长可以执行该操作';
  end if;

  select coalesce(json_agg(t order by t.ts desc), '[]'::json)
  into v_rows
  from (
    select d.key, d.kind, d.ts, coalesce(p.username, '未知') as username
    from public.downloads d
    left join public.profiles p on p.id = d.user_id
    order by d.ts desc
    limit p_limit
  ) t;

  return v_rows;
end;
$fn$;

-- ---------- 4. 单个用户下载统计（仅站长）：总数 + 最近 N 条 ----------
create or replace function public.dl_user_downloads(p_user uuid, p_limit int default 30)
returns json
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_total bigint;
  v_rows json;
begin
  if not private.is_admin() then
    raise exception '仅站长可以执行该操作';
  end if;

  select count(*) into v_total
  from public.downloads
  where user_id = p_user;

  select coalesce(json_agg(t order by t.ts desc), '[]'::json)
  into v_rows
  from (
    select key, kind, ts
    from public.downloads
    where user_id = p_user
    order by ts desc
    limit p_limit
  ) t;

  return json_build_object('total', v_total, 'rows', v_rows);
end;
$fn$;

-- ---------- 5. 执行权 ----------
revoke all on function public.dl_timeline(int) from public, anon;
revoke all on function public.dl_user_downloads(uuid, int) from public, anon;

grant execute on function public.dl_timeline(int) to authenticated;
grant execute on function public.dl_user_downloads(uuid, int) to authenticated;

notify pgrst, 'reload schema';

-- ============================================================
-- 执行完本文件后：
--   1) 之后的新下载都会带上归属（用户名）；
--   2) 后台「下载统计」会出现「下载时间轴」；
--   3) 后台「用户管理」每个用户多一个「下载统计」按钮。
-- 历史下载（执行本文件之前产生的）没有 user_id，会显示为「未知」。
-- ============================================================
