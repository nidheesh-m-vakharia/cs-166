\pset pager off

select 'profiles' as relation, count(*) from profile
union all select 'posts', count(*) from post
union all select 'post_tags', count(*) from post_tags
union all select 'likes', count(*) from likes;

\echo
\echo ===== Q1 BEFORE: active posts tagged vegan =====
explain (analyze, buffers)
select p.id, p.title, l.building_name, p.expires_at
from post p
join location l on p.location_id = l.id
join post_tags pt on p.id = pt.post_id
join tag t on pt.tag_id = t.id
where t.tag_name = 'vegan'
  and p.status = 'active'
  and p.expires_at > now();

\echo
\echo ===== Q2 BEFORE: open posts in one building =====
explain (analyze, buffers)
select p.id, p.title, p.expires_at
from post p
join location l on p.location_id = l.id
where l.building_name = 'Building 7'
  and p.status = 'active'
  and p.expires_at > now();

\echo
\echo ===== Q3 BEFORE: top hosts by likes =====
explain (analyze, buffers)
select pr.display_name, count(*) as total_likes
from profile pr
join post p on pr.id = p.author_id
join likes l on p.id = l.post_id
where p.expires_at > now()
group by pr.id, pr.display_name
order by total_likes desc
limit 10;

create index post_tags_tag_idx on post_tags (tag_id);
create index post_location_idx on post (location_id);
create index post_author_idx on post (author_id);
create index post_expires_at_idx on post (expires_at);
create index likes_post_idx on likes (post_id);
analyze;

\echo
\echo ===== Q1 AFTER =====
explain (analyze, buffers)
select p.id, p.title, l.building_name, p.expires_at
from post p
join location l on p.location_id = l.id
join post_tags pt on p.id = pt.post_id
join tag t on pt.tag_id = t.id
where t.tag_name = 'vegan'
  and p.status = 'active'
  and p.expires_at > now();

\echo
\echo ===== Q2 AFTER =====
explain (analyze, buffers)
select p.id, p.title, p.expires_at
from post p
join location l on p.location_id = l.id
where l.building_name = 'Building 7'
  and p.status = 'active'
  and p.expires_at > now();

\echo
\echo ===== Q3 AFTER =====
explain (analyze, buffers)
select pr.display_name, count(*) as total_likes
from profile pr
join post p on pr.id = p.author_id
join likes l on p.id = l.post_id
where p.expires_at > now()
group by pr.id, pr.display_name
order by total_likes desc
limit 10;
