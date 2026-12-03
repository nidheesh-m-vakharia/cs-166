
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
create index post_location_idx on post (location_id);
create index likes_post_idx on likes (post_id);
