insert into profile (email, password_hash, display_name)
values ('someone@gmail.com', 'x', 'Someone');

insert into profile (email, password_hash, display_name)
values ('maya.patel@ucr.edu', 'x', 'Maya Again');

insert into post (author_id, location_id, title, created_at, expires_at)
values (1, 1, 'Bad times', now(), now() - interval '1 hour');

insert into post (author_id, location_id, title, expires_at)
values (1, 999, 'Nowhere', now() + interval '1 hour');

insert into post (author_id, location_id, title, status, expires_at)
values (1, 1, 'Bad status', 'eaten', now() + interval '1 hour');

insert into likes (profile_id, post_id) values (2, 1);

insert into gone_reports (post_id, profile_id) values (1, 9);

insert into follows (follower_id, followee_id) values (3, 3);

delete from location where id = 3;

delete from tag where tag_name = 'pizza';

begin;
delete from post where id = 1;
select count(*) from likes where post_id = 1;
select count(*) from comment where post_id = 1;
rollback;
