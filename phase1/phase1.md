# Free Food at UCR (FFUCR): Phase 1

by Nidheesh Vakharia

## 1. Requirements

### 1.1 Domain and Users

FFUCR lets UCR students post leftover food from campus events and find free food nearby.

- **Event Hosts:** post leftover food.
- **Students:** find active food posts.

### 1.2 Entities and Attributes

1. **Profile:** id, email, password_hash, display_name, created_at
2. **Post:** id, title, description, status, created_at, expires_at
3. **Location:** id, building_name, spot_details
4. **Comment:** id, body, created_at
5. **Tag:** id, tag_name

### 1.3 Relationships

| Relationship | Entities | Cardinality | Participation |
|---|---|---|---|
| Authors | Profile, Post | 1 : N | Post total |
| LocatedAt | Post, Location | N : 1 | Post total |
| Writes | Profile, Comment | 1 : N | Comment total |
| AttachedTo | Comment, Post | N : 1 | Comment total |
| Likes | Profile, Post | M : N | Partial |
| TaggedWith | Post, Tag | M : N | Partial |
| ReportsGone | Profile, Post | M : N | Partial |
| Follows | Profile, Profile | M : N | Partial |

### 1.4 Business Rules

1. Email must be unique and end in @ucr.edu.
2. A post must expire after it is created.
3. A post is active if its status is active and it has not expired.
4. A user can like a post once and report it gone once.
5. 3 gone reports mean the post is gone.
6. Users cannot follow themselves.
7. Locations and tags in use cannot be deleted.
8. Deleting a post or profile deletes everything attached to it.

### 1.5 Operations

- Register and log in.
- Create, edit, and delete posts.
- Browse active posts by building or tag.
- Comment, like, report gone, and follow.

### 1.6 Queries

1. Active posts with a tag (join).
2. Top 10 hosts by likes (aggregate, ranking).
3. Posts reported gone by 3 or more users (subquery).
4. Profiles that never posted (outer join).
5. Active posts with all chosen tags (NOT EXISTS).
6. Number of posts per building (report).
7. Active posts from followed hosts (join).

### 1.7 Assumptions

- All posts are at UCR.
- Each post has one author and one location.
- Passwords are hashed in the app.

## 2. ER Diagram

![FFUCR ER diagram](er/er-diagram.png)

- Location and Tag are separate entities so they are stored once and shared.
- Comment has its own id because a user can comment more than once on a post.
- Likes, ReportsGone, and Follows are M:N relationships.
- Expired is not stored. It is checked with expires_at.

## 3. Relational Schema

- **profile**
  - id: PK
  - email: unique, ends in @ucr.edu
  - password_hash, display_name, created_at: not null
- **location**
  - id: PK
  - building_name: not null
  - spot_details
  - (building_name, spot_details): unique
- **tag**
  - id: PK
  - tag_name: unique
- **post**
  - id: PK
  - author_id: FK references profile
  - location_id: FK references location
  - title: not null
  - description
  - status: active or gone
  - created_at, expires_at: expires_at after created_at
- **comment**
  - id: PK
  - post_id: FK references post
  - author_id: FK references profile
  - body: not null
  - created_at
- **post_tags**
  - (post_id, tag_id): PK
- **likes**
  - (profile_id, post_id): PK
  - created_at
- **gone_reports**
  - (post_id, profile_id): PK
  - created_at
- **follows**
  - (follower_id, followee_id): PK
  - follower_id and followee_id must be different
  - created_at

### 3.1 Functional Dependencies

- profile: id -> all; email -> id
- location: id -> all; (building_name, spot_details) -> id
- tag: id -> tag_name; tag_name -> id
- post: id -> all
- comment: id -> all
- likes, gone_reports, follows: (both ids) -> created_at

### 3.2 Normalization

Every determinant is a key, so all tables are in BCNF (and 3NF). Locations, tags, and users are stored once and referenced by id, so there is no repeated data.

### 3.3 Rules Handled by the App

- Marking a post gone after 3 reports.
- No comments or reports on expired posts.
- Only the author can edit or delete a post.

## 4. Database Creation Script

**create_db.sql**

```sql
drop database if exists ffucr;
create database ffucr;
```

**schema.sql**

```sql
create table profile (
    id serial primary key,
    email text not null unique check (email like '%@ucr.edu'),
    password_hash text not null,
    display_name text not null,
    created_at timestamp not null default now()
);

create table location (
    id serial primary key,
    building_name text not null,
    spot_details text,
    unique (building_name, spot_details)
);

create table tag (
    id serial primary key,
    tag_name text not null unique
);

create table post (
    id serial primary key,
    author_id int not null references profile(id) on delete cascade,
    location_id int not null references location(id),
    title text not null,
    description text,
    status text not null default 'active' check (status in ('active', 'gone')),
    created_at timestamp not null default now(),
    expires_at timestamp not null,
    check (expires_at > created_at)
);

create table comment (
    id serial primary key,
    post_id int not null references post(id) on delete cascade,
    author_id int not null references profile(id) on delete cascade,
    body text not null,
    created_at timestamp not null default now()
);

create table post_tags (
    post_id int references post(id) on delete cascade,
    tag_id int references tag(id),
    primary key (post_id, tag_id)
);

create table likes (
    profile_id int references profile(id) on delete cascade,
    post_id int references post(id) on delete cascade,
    created_at timestamp not null default now(),
    primary key (profile_id, post_id)
);

create table gone_reports (
    post_id int references post(id) on delete cascade,
    profile_id int references profile(id) on delete cascade,
    created_at timestamp not null default now(),
    primary key (post_id, profile_id)
);

create table follows (
    follower_id int references profile(id) on delete cascade,
    followee_id int references profile(id) on delete cascade,
    created_at timestamp not null default now(),
    primary key (follower_id, followee_id),
    check (follower_id <> followee_id)
);

create index post_expires_at_idx on post (expires_at);
create index post_author_idx on post (author_id);
create index post_tags_tag_idx on post_tags (tag_id);
```

## 5. Sample Data

Sample data generated with Claude Opus 5.5 and loaded with COPY.

**load.sql**

```sql
copy profile (email, password_hash, display_name, created_at) from 'data/profile.csv' delimiter ',' csv header;
copy location (building_name, spot_details) from 'data/location.csv' delimiter ',' csv header;
copy tag (tag_name) from 'data/tag.csv' delimiter ',' csv header;
copy post (author_id, location_id, title, description, status, created_at, expires_at) from 'data/post.csv' delimiter ',' csv header;
copy post_tags from 'data/post_tags.csv' delimiter ',' csv header;
copy likes from 'data/likes.csv' delimiter ',' csv header;
copy follows from 'data/follows.csv' delimiter ',' csv header;
copy comment (post_id, author_id, body, created_at) from 'data/comment.csv' delimiter ',' csv header;
copy gone_reports from 'data/gone_reports.csv' delimiter ',' csv header;
```

**profile.csv**

```csv
email,password_hash,display_name,created_at
maya.patel@ucr.edu,pbkdf2_sha256$placeholder,Maya Patel,2026-09-22 10:00:00
jordan.lee@ucr.edu,pbkdf2_sha256$placeholder,Jordan Lee,2026-09-23 14:30:00
sofia.ramirez@ucr.edu,pbkdf2_sha256$placeholder,Sofia Ramirez,2026-09-25 09:15:00
ethan.nguyen@ucr.edu,pbkdf2_sha256$placeholder,Ethan Nguyen,2026-09-28 18:40:00
aisha.khan@ucr.edu,pbkdf2_sha256$placeholder,Aisha Khan,2026-10-01 11:05:00
diego.morales@ucr.edu,pbkdf2_sha256$placeholder,Diego Morales,2026-10-03 16:20:00
priya.iyer@ucr.edu,pbkdf2_sha256$placeholder,Priya Iyer,2026-10-07 08:50:00
noah.kim@ucr.edu,pbkdf2_sha256$placeholder,Noah Kim,2026-10-12 13:10:00
emma.chen@ucr.edu,pbkdf2_sha256$placeholder,Emma Chen,2026-10-15 19:45:00
liam.garcia@ucr.edu,pbkdf2_sha256$placeholder,Liam Garcia,2026-10-20 12:00:00
zara.ahmed@ucr.edu,pbkdf2_sha256$placeholder,Zara Ahmed,2026-10-27 15:35:00
owen.brooks@ucr.edu,pbkdf2_sha256$placeholder,Owen Brooks,2026-11-02 10:25:00
```

**location.csv**

```csv
building_name,spot_details
Bourns Hall,Room A265
Winston Chung Hall,2nd floor lobby
Highlander Union Building (HUB),Room 302
Rivera Library,1st floor entrance
Orbach Science Library,Group study room 2
CHASS Interdisciplinary South,Courtyard
Materials Science and Engineering,Room 116
Student Recreation Center,Front desk
Glen Mor,Community center
Pierce Hall,Room 1000
Bourns Hall,Room B118
```

**tag.csv**

```csv
tag_name
pizza
vegan
vegetarian
halal
kosher
gluten-free
dessert
snacks
drinks
sandwiches
asian
mexican
```

**post.csv**

```csv
author_id,location_id,title,description,status,created_at,expires_at
1,3,Leftover pizza from ACM meeting,"About 6 boxes of cheese and veggie pizza, help yourself.",active,2026-11-15 11:30:00,2026-12-31 23:59:00
2,1,Vegan wraps from Bio seminar,Hummus and veggie wraps on the table by the window.,active,2026-11-15 11:00:00,2026-12-31 23:59:00
1,2,Halal biryani from IEEE workshop,Chicken biryani and raita. Bring a plate if you can.,active,2026-11-15 11:45:00,2026-12-31 23:59:00
3,6,Pan dulce and coffee,Leftovers from the Latinx Student Union breakfast.,active,2026-11-15 10:30:00,2026-12-31 23:59:00
4,5,Study night snacks,"Chips, granola bars and fruit for anyone studying.",active,2026-11-15 09:00:00,2026-12-31 23:59:00
2,4,Cookies at Rivera,A tray of chocolate chip cookies.,gone,2026-11-15 11:50:00,2026-12-31 23:59:00
5,9,Taco night leftovers,Beans and rice and some tortillas.,active,2026-11-14 19:00:00,2026-11-14 21:00:00
1,3,Pizza from hackathon,Pepperoni and cheese.,gone,2026-11-14 18:00:00,2026-11-14 20:00:00
6,7,Sandwich platters,Turkey and veggie sandwiches from the MSE seminar.,gone,2026-11-14 13:00:00,2026-11-14 15:00:00
3,8,Smoothies after yoga,Berry and mango smoothies.,active,2026-11-13 08:00:00,2026-11-13 10:00:00
4,2,Sushi from Japanese Student Association,California rolls and veggie rolls.,active,2026-11-13 18:30:00,2026-11-13 20:00:00
2,11,Kosher bagels,Bagels with cream cheese from Hillel.,active,2026-11-12 08:00:00,2026-11-12 10:30:00
7,1,Mediterranean bowls,"Rice, falafel and salad. No dairy, no gluten.",active,2026-11-15 11:15:00,2026-12-31 23:59:00
5,6,Churros,A box of churros from the club fair.,active,2026-11-15 11:40:00,2026-12-31 23:59:00
1,3,CS club social pizza,Mostly veggie pizza left.,active,2026-11-10 17:00:00,2026-11-10 19:00:00
6,5,Fruit cups,Pre-packed fruit cups from the wellness table.,active,2026-11-15 08:00:00,2026-12-31 23:59:00
8,4,Boba from finals stress-buster,Milk tea and fruit tea.,active,2026-11-11 14:00:00,2026-11-11 16:00:00
2,1,Thai curry trays,Green curry and jasmine rice.,active,2026-11-15 11:55:00,2026-12-31 23:59:00
```

**post_tags.csv**

```csv
post_id,tag_id
1,1
1,3
2,2
2,3
2,10
3,4
3,11
4,7
4,9
4,3
5,8
5,2
5,6
5,9
6,7
7,12
8,1
9,10
10,9
10,2
10,6
11,11
12,5
12,3
13,4
13,2
13,3
13,6
14,7
14,3
14,12
15,1
15,3
16,2
16,6
16,8
17,9
```

**likes.csv**

```csv
profile_id,post_id,created_at
2,1,2026-11-15 11:35:00
3,1,2026-11-15 11:36:00
4,1,2026-11-15 11:40:00
5,1,2026-11-15 11:41:00
9,1,2026-11-15 11:45:00
10,1,2026-11-15 11:47:00
11,1,2026-11-15 11:52:00
1,2,2026-11-15 11:05:00
3,2,2026-11-15 11:10:00
6,2,2026-11-15 11:12:00
9,2,2026-11-15 11:30:00
2,3,2026-11-15 11:46:00
4,3,2026-11-15 11:48:00
5,3,2026-11-15 11:50:00
12,3,2026-11-15 11:55:00
1,4,2026-11-15 10:35:00
9,4,2026-11-15 10:50:00
1,5,2026-11-15 09:10:00
2,5,2026-11-15 09:20:00
3,5,2026-11-15 09:45:00
6,5,2026-11-15 10:00:00
7,5,2026-11-15 10:30:00
8,5,2026-11-15 11:00:00
10,5,2026-11-15 11:20:00
1,6,2026-11-15 11:51:00
9,6,2026-11-15 11:52:00
10,6,2026-11-15 11:53:00
1,7,2026-11-14 19:10:00
2,7,2026-11-14 19:20:00
2,8,2026-11-14 18:05:00
3,8,2026-11-14 18:10:00
4,8,2026-11-14 18:15:00
5,8,2026-11-14 18:20:00
6,8,2026-11-14 18:30:00
1,11,2026-11-13 18:40:00
5,11,2026-11-13 18:45:00
9,11,2026-11-13 19:00:00
1,13,2026-11-15 11:20:00
2,13,2026-11-15 11:21:00
3,13,2026-11-15 11:25:00
4,13,2026-11-15 11:30:00
9,13,2026-11-15 11:33:00
10,13,2026-11-15 11:38:00
11,13,2026-11-15 11:42:00
12,13,2026-11-15 11:50:00
2,14,2026-11-15 11:45:00
11,14,2026-11-15 11:50:00
3,16,2026-11-15 08:30:00
12,16,2026-11-15 09:00:00
```

**follows.csv**

```csv
follower_id,followee_id,created_at
9,1,2026-10-16 10:00:00
9,2,2026-10-16 10:05:00
10,1,2026-10-21 09:00:00
11,1,2026-10-28 12:00:00
11,7,2026-10-28 12:05:00
12,2,2026-11-03 08:00:00
3,1,2026-10-01 17:00:00
4,2,2026-10-02 18:00:00
2,1,2026-09-24 09:00:00
1,2,2026-09-24 09:30:00
5,4,2026-10-05 14:00:00
6,4,2026-10-06 15:00:00
```

**data/comment.csv**

```csv
post_id,author_id,body,created_at
1,1,"Pizza is in room 302, door on the left.",2026-11-15 11:35:00
1,9,Only 2 slices left!,2026-11-15 11:50:00
3,5,Is there still raita?,2026-11-15 11:55:00
3,1,"Yes, plenty.",2026-11-15 11:58:00
6,3,"All gone, sorry.",2026-11-15 11:59:00
9,2,Last platter just got taken.,2026-11-14 14:05:00
13,10,Heading over now.,2026-11-15 11:40:00
5,7,Restocked at 11.,2026-11-15 11:00:00
7,6,Great tacos.,2026-11-14 19:30:00
2,6,Wraps are on the table by the window.,2026-11-15 11:20:00
```

**gone_reports.csv**

```csv
post_id,profile_id,created_at
6,3,2026-11-15 11:52:00
6,4,2026-11-15 11:55:00
6,7,2026-11-15 11:58:00
9,1,2026-11-14 13:30:00
9,2,2026-11-14 14:00:00
9,5,2026-11-14 14:10:00
1,9,2026-11-15 11:55:00
1,10,2026-11-15 11:58:00
3,11,2026-11-15 11:59:00
```

## 6. Testing Notes

The schema and data load with no errors.

| Test | Result |
|---|---|
| Non-UCR email | Rejected |
| Duplicate email | Rejected |
| expires_at before created_at | Rejected |
| Post at a location that does not exist | Rejected |
| Status other than active or gone | Rejected |
| Duplicate like | Rejected |
| Duplicate gone report | Rejected |
| Follow yourself | Rejected |
| Delete location with posts | Rejected |
| Delete tag in use | Rejected |
| Delete post | Its likes and comments are deleted |

**tests.sql**

```sql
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
```

## 7. Queries

**queries.sql**

```sql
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
```

## 8. AI Notice

The sample CSV files were generated with Claude Opus 5.5 
