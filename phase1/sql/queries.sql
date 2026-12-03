select p.id, p.title, l.building_name, p.expires_at
from post p
join location l on p.location_id = l.id
join post_tags pt on p.id = pt.post_id
join tag t on pt.tag_id = t.id
where t.tag_name = 'vegan'
and p.status = 'active'
and p.expires_at > now();

select pr.display_name, count(*) as total_likes
from profile pr
join post p on pr.id = p.author_id
join likes l on p.id = l.post_id
where p.expires_at > now()
group by pr.id, pr.display_name
order by total_likes desc
limit 10;

select id, title, status
from post
where id in (
    select post_id
    from gone_reports
    group by post_id
    having count(*) >= 3
);

select pr.id, pr.display_name
from profile pr
left join post p on pr.id = p.author_id
where p.id is null;

select p.id, p.title
from post p
where p.status = 'active'
and p.expires_at > now()
and not exists (
    select * from tag t
    where t.tag_name in ('vegan', 'gluten-free')
    and not exists (
        select * from post_tags pt
        where pt.post_id = p.id and pt.tag_id = t.id
    )
);

select l.building_name, count(p.id) as posts
from location l
left join post p on p.location_id = l.id
group by l.building_name
order by posts desc;

select p.id, p.title, pr.display_name
from follows f
join post p on p.author_id = f.followee_id
join profile pr on pr.id = p.author_id
where f.follower_id = 9
and p.status = 'active'
and p.expires_at > now();
