
insert into profile (email, password_hash, display_name)
select 'bench' || i || '@ucr.edu', 'x', 'Bench ' || i
from generate_series(1, 5000) as i;

insert into location (building_name, spot_details)
select 'Building ' || i, 'Lobby'
from generate_series(1, 40) as i;

insert into tag (tag_name)
select 'tag' || i
from generate_series(1, 40) as i;

update tag set tag_name = 'vegan' where id = 1;

insert into post (author_id, location_id, title, description, status, created_at, expires_at)
select
    ((i - 1) % 5000) + 1,
    ((i - 1) % 40) + 1,
    'Leftover food ' || i,
    'Benchmark row',
    case when i % 8 = 0 then 'gone' else 'active' end,
    timestamp '2026-11-01 12:00:00',
    case when i % 6 = 0 then timestamp '2026-11-02 12:00:00' else timestamp '2026-12-31 18:00:00' end
from generate_series(1, 150000) as i;

insert into post_tags (post_id, tag_id)
select i, ((i - 1) % 40) + 1
from generate_series(1, 150000) as i;

insert into post_tags (post_id, tag_id)
select i, ((i + 6) % 40) + 1
from generate_series(1, 150000) as i
where ((i - 1) % 40) + 1 <> ((i + 6) % 40) + 1;

insert into likes (profile_id, post_id)
select ((i * 3) % 5000) + 1, ((i * 7) % 150000) + 1
from generate_series(1, 250000) as i
on conflict do nothing;

analyze;
