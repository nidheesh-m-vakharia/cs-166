# Free Food at UCR (FFUCR): Phase 2

by Nidheesh Vakharia

## 1. Introduction

FFUCR lets UCR students post leftover food and find it before it expires. Phase 2 is the application on the Phase 1 schema.

- **Database:** PostgreSQL 16 in Docker, database `ffucr`, port 5434, time zone `America/Los_Angeles`.
- **API:** one Express file, `backend/server.js`, using `pg`. Port 3000 unless `PORT` is set.
- **Site:** SvelteKit in `frontend/`. Vite on port 5173 forwards `/api` to the API.
- **Same relations as Phase 1.** No new tables.
- **New indexes:** `post_location_idx` and `likes_post_idx`, added after `EXPLAIN ANALYZE`.

```
Browser (SvelteKit) --/api--> Express API --SQL--> PostgreSQL 16
```

## 2. What the application does

- **Sign in:** `@ucr.edu` email and a password.
- **Posts:** create, search, update, and delete.
- **A post:** one author, one place, status `active` or `gone`, and an expiration time.
- **On a post:** comment, like once, report gone once, follow the author.
- **Three gone reports** set the post to gone.
- **Places and tags:** add, rename, and remove when no post uses them.
- **Seven reports** from Phase 1: join, aggregate ranking, subquery, outer join, relational division, posts per building, posts from people you follow.

### 2.1 ER diagram

Same diagram approved in Phase 1.

![FFUCR ER diagram](../phase1/er/er-diagram.png)

- Profile, Post, Location, Comment, and Tag are entities.
- Likes, post tags, gone reports, and follows are relationships.
- Open is not stored. A post is open when `status = 'active'` and `expires_at` is in the future.

### 2.2 Business rules

1. **Email:** unique and ends in @ucr.edu. Unique and check on `profile.email`.
2. **Expiration:** `expires_at > created_at`.
3. **Status:** `active` or `gone`. Check on `post.status`.
4. **One like and one gone report** per person per post. Primary keys on `likes` and `gone_reports`.
5. **3 gone reports** set status to `gone`. The API updates the post after each report.
6. **No self-follow.** Check `follower_id <> followee_id`.
7. **Places and tags in use** cannot be deleted. Foreign keys without `ON DELETE CASCADE`.
8. **Deleting a post or profile** deletes the rows attached to it. `ON DELETE CASCADE`.
9. **Only the author** edits or deletes a post. The API adds `author_id = $user` to the SQL.
10. **Comments and gone reports** only on open posts. The API checks status and `expires_at`.
11. **The author cannot report their own post.** They edit the status instead.

## 3. Schema, keys, and functional dependencies

`db/init/01-schema.sql` creates the tables. Docker then runs `db/init/02-seed.sql` the first time the volume is created.

- **profile**
  - id: PK
  - email: unique, ends in @ucr.edu
  - password_hash, display_name: not null
- **location**
  - id: PK
  - building_name: not null
  - spot_details
  - (building_name, spot_details): unique
- **tag**
  - id: PK
  - tag_name: unique, not null
- **post**
  - id: PK
  - author_id: FK references profile, on delete cascade
  - location_id: FK references location
  - title: not null
  - description
  - status: active or gone
  - created_at, expires_at: expires_at after created_at
- **comment**
  - id: PK
  - post_id: FK references post, on delete cascade
  - author_id: FK references profile, on delete cascade
  - body: not null
  - created_at
- **post_tags**
  - (post_id, tag_id): PK
  - post_id cascades, tag_id does not
- **likes**
  - (profile_id, post_id): PK
  - both foreign keys cascade
  - created_at
- **gone_reports**
  - (post_id, profile_id): PK
  - both foreign keys cascade
  - created_at
- **follows**
  - (follower_id, followee_id): PK
  - follower_id and followee_id must be different
  - both foreign keys cascade
  - created_at

### 3.1 Functional dependencies

Same as Phase 1.

- profile: id -> all; email -> id
- location: id -> all; (building_name, spot_details) -> id
- tag: id -> tag_name; tag_name -> id
- post: id -> all
- comment: id -> all
- likes, gone_reports, follows: (both ids) -> created_at

### 3.2 Normalization

Every determinant is a key, so all tables are in BCNF. Locations, tags, and users are stored once and referenced by id.

### 3.3 Rules handled by the app

- Marking a post gone after 3 reports.
- No comments or gone reports on a closed post.
- Only the author can edit or delete a post or comment.
- The author cannot report their own post.
- Wrong password is rejected before any query uses it.

### 3.4 Passwords and sessions

- **Passwords:** PBKDF2, 60,000 iterations. Stored as `pbkdf2_sha256$60000$<salt>$<hash>`.
- **Seed password:** `highlander` for every seeded account.
- **Sessions:** not a table. A random bearer token stays in memory. Restarting the API logs everyone out. I did not add a table that was not in the approved schema.

### 3.5 Indexes

- `post_expires_at_idx` on `post(expires_at)` (Phase 1)
- `post_author_idx` on `post(author_id)` (Phase 1)
- `post_tags_tag_idx` on `post_tags(tag_id)` (Phase 1)
- `post_location_idx` on `post(location_id)` (new, feed filters by building)
- `likes_post_idx` on `likes(post_id)` (new, feed counts likes on one post)

Section 6 times these on a large copy. The seed database is too small for that.

## 4. Implementation

### 4.1 API routes

| Method and path | Action |
|---|---|
| `POST /api/auth/register`, `/api/auth/login`, `/api/auth/logout` | Accounts |
| `GET /api/auth/me` | Current user |
| `GET, POST /api/posts`; `GET, PUT, DELETE /api/posts/:id` | Posts |
| `POST /api/posts/:id/comments`; `PUT, DELETE /api/comments/:id` | Comments |
| `POST, DELETE /api/posts/:id/like` | Like and unlike |
| `POST /api/posts/:id/gone` | Gone report |
| `GET, POST /api/locations`; `PUT, DELETE /api/locations/:id` | Places |
| `GET, POST /api/tags`; `PUT, DELETE /api/tags/:id` | Tags |
| `GET, PATCH, DELETE /api/me` | Own account |
| `GET /api/following`; `POST, DELETE /api/profiles/:id/follow` | Follows |
| `GET /api/reports/<name>` | The seven reports |

Report names: `active-by-tag`, `top-hosts`, `reported-gone`, `never-posted`, `all-tags`, `posts-per-building`, `followed`.

- **Login:** health, register, and login are open. Every other route needs the bearer token.
- **Parameters:** node-postgres placeholders (`$1`, `$2`, ...). Text, ids, and timestamps go in the parameter array, not in the SQL string.
- **Errors:** a failed query returns the PostgreSQL message as `{"error": "..."}`. Unique violation, or a foreign key violation on delete, is 409. Any other database error is 400.
- **Checked in the API:** wrong password (401), editing someone else's post or comment (403), comment or gone report on a closed post (400), following yourself (400).
- **New post and new place:** one transaction. If `expires_at` is not after `created_at`, the insert fails and the new place rolls back with it.
- **Gone reports:** one update sets `status` to `gone` once the post has at least 3 reports.
- **Feed query:** joins `post`, `profile`, and `location`. Subqueries add the tag list, the like, gone, and comment counts, and whether this user liked the post, reported it, or follows the author. The feed adds a `where` for search text, building, tag, and view (open, closed, mine, or all).

### 4.2 Interface

Pages: Home, a post, edit post, Profile, and sign in. No sign-up page, no places admin page, and no screen for the seven reports. Those stay in the API.

- **Feed:** filter by text, building, tag, and open, closed, mine, or all.
- **Post form:** pick an existing place or type a new one, and pick tags.
- **Post page:** likes, comments, follow, and gone. The author sees "Mark gone". Everyone else sees "Report gone".
- **Home:** search, places, and tags in the right column.
- **Profile:** edit the display name, delete the account. API errors show on the page.
- **Narrow:** below 800px the layout stacks into one column.

## 5. Queries and results

Signed in as Maya Patel (`maya.patel@ucr.edu`) on the seeded database. Open means `active` and `expires_at` after now. Posts that expire through 31 December 2026 are open. November expirations are closed.

### 5.1 Active posts with a tag (join)

Which free food with this tag is still available? Joins `post`, `location`, `profile`, `post_tags`, and `tag`. `$1` is the tag. For `vegan`:

| Title | Building | Host |
|---|---|---|
| Vegan wraps from Bio seminar | Bourns Hall | Jordan Lee |
| Study night snacks | Orbach Science Library | Ethan Nguyen |
| Mediterranean bowls | Bourns Hall | Priya Iyer |
| Fruit cups | Orbach Science Library | Diego Morales |

### 5.2 Top hosts by likes (aggregate, ranking)

Who has the most likes on food that has not expired? Group by author, order by `count(*)` desc, limit 10. Maya has 11. The next person has 8.

| Host | Likes |
|---|---|
| Maya Patel | 11 |
| Priya Iyer | 8 |
| Ethan Nguyen | 7 |
| Jordan Lee | 7 |
| Aisha Khan | 2 |
| Diego Morales | 2 |
| Sofia Ramirez | 2 |

### 5.3 Posts reported gone by 3 or more users (subquery)

The outer query keeps a post whose id is in a subquery on `gone_reports` with `HAVING count(*) >= 3`. Both rows are already `gone`.

| Title | Status | Reports |
|---|---|---|
| Cookies at Rivera | gone | 3 |
| Sandwich platters | gone | 3 |

### 5.4 Profiles that never posted (outer join)

`profile` left join `post`. A null `post.id` means that person never posted.

| Name | Email |
|---|---|
| Emma Chen | emma.chen@ucr.edu |
| Liam Garcia | liam.garcia@ucr.edu |
| Owen Brooks | owen.brooks@ucr.edu |
| Zara Ahmed | zara.ahmed@ucr.edu |

### 5.5 Active posts with all chosen tags (relational division)

Joins each open post to its tags, keeps the two chosen tags, groups by post, and keeps a post when `count(distinct tag_name) = 2`. For `vegan` and `gluten-free`:

| Title | Building | Host |
|---|---|---|
| Fruit cups | Orbach Science Library | Diego Morales |
| Mediterranean bowls | Bourns Hall | Priya Iyer |
| Study night snacks | Orbach Science Library | Ethan Nguyen |

Vegan wraps is vegan and is missing, because it is not tagged gluten-free. An "either tag" query would have included it.

### 5.6 Number of posts per building (report)

`location` left join `post`, so a building with no posts still shows up with 0. Pierce Hall is that row.

| Building | Posts |
|---|---|
| Bourns Hall | 4 |
| Highlander Union Building (HUB) | 3 |
| CHASS Interdisciplinary South | 2 |
| Orbach Science Library | 2 |
| Rivera Library | 2 |
| Winston Chung Hall | 2 |
| Glen Mor | 1 |
| Materials Science and Engineering | 1 |
| Student Recreation Center | 1 |
| Pierce Hall | 0 |

### 5.7 Active posts from followed hosts (join)

Joins `follows` to the open posts of each person you follow. `$1` is the signed-in user. Maya follows Jordan Lee.

| Title | Building | Host |
|---|---|---|
| Vegan wraps from Bio seminar | Bourns Hall | Jordan Lee |
| Thai curry trays | Bourns Hall | Jordan Lee |

## 6. Indexing

The demo database is too small. A sequential scan there is cheap, so `EXPLAIN ANALYZE` shows no useful difference. Timing used a second database, `ffucr_bench`, loaded by `scripts/indexing.sh`.

- **Before:** tables with no secondary indexes, plans recorded.
- **Then:** the five secondary indexes, `ANALYZE`, plans recorded again.
- **Transcript:** `phase2/indexing-results.txt`.
- **Size:** 5,000 profiles, 40 locations, 40 tags, 150,000 posts, 300,000 `post_tags` rows, 150,000 likes.
- **Likes load:** 250,000 random pairs, duplicates skipped with `ON CONFLICT`, which leaves 150,000 rows.

| Query | Before | After | Plan change |
|---|---|---|---|
| Active posts tagged vegan | 28.622 ms | 12.350 ms | Parallel sequential scan of `post_tags` became a bitmap index scan on `post_tags_tag_idx` |
| Open posts in Building 7 | 20.226 ms | 2.280 ms | Sequential scan of `post` became a bitmap index scan on `post_location_idx` |
| Top hosts by likes | 91.745 ms | 82.225 ms | Still a sequential scan of `likes`, then a hash join |

- **Tag and location indexes** help because the filter picks 1 tag or 1 building out of 40.
- **`likes(post_id)`** does not help the ranking. That query reads almost every like. Hashing the table is cheaper than an index lookup per post.
- The likes index still helps the feed, which counts likes for one post.
- Indexes cost space and slow inserts and deletes. The tag and location indexes are worth it. I kept `likes(post_id)` for the per-post count anyway.

## 7. Testing

### 7.1 Constraint tests

`phase1/sql/tests.sql` against the Docker database. Transcript: `phase2/constraint-tests.txt`.

| Test | Result |
|---|---|
| Non-UCR email | Rejected (check) |
| Duplicate email | Rejected (unique) |
| expires_at before created_at | Rejected (check) |
| location_id 999 | Rejected (foreign key) |
| Status `eaten` | Rejected (check) |
| Second like of post 1 by profile 2 | Rejected (primary key) |
| Second gone report of post 1 by profile 9 | Rejected (primary key) |
| Follow from profile 3 to profile 3 | Rejected (check) |
| Delete location 3 while posts use it | Rejected (foreign key) |
| Delete the pizza tag while posts use it | Rejected (foreign key) |
| Delete post 1, then rollback | Post 1 is still there |

### 7.2 API checks

`scripts/smoke.mjs`, 15 checks, all passed.

| Test | Result |
|---|---|
| Health | 200 |
| Non-UCR email | 400 |
| Duplicate email | 409 |
| Wrong password | 401 |
| Search string that would break concatenated SQL | No rows |
| Open feed | Rows |
| Past expiration with a new place | 400, place not saved |
| Edit by someone who is not the author | 403 |
| Second like | 409 |
| Three gone reports, then a comment | Post is gone, comment refused |
| Delete a place in use | 409 |
| Delete a tag in use | 409 |
| Add and delete an unused tag | Ok |
| Follow yourself | 400 |
| All seven reports | Rows |

### 7.3 Interface

Opened in Chrome, signed in as Maya.

| Test | Result |
|---|---|
| Open feed | Places and tags in the side column |
| Post page | Like button |
| Window under 800px | One column |
| `npx svelte-check` | 0 errors, 1 warning: the search box `div` in `+layout.svelte` listens for Escape and has no ARIA role |

## 8. Contributions

Individual project. I did the Phase 1 design and the Phase 2 database, API, interface, indexing measurements, and this report.

The Phase 1 sample rows were drafted with Claude and then checked against the foreign keys. Phase 2 uses those rows, with real password hashes in place of the Phase 1 placeholders.

## 9. References

- **PostgreSQL 16** (constraints, `EXPLAIN`, indexes). https://www.postgresql.org/docs/16/
- **Express.** https://expressjs.com/
- **SvelteKit.** https://svelte.dev/docs/kit
- **node-postgres.** https://node-postgres.com/
- **Reicon 1.2.5.** https://www.npmjs.com/package/reicon
- **Phase 1** report and SQL in `phase1/`.

## 10. Setup

**Database and API**

```sh
docker compose up -d
cd backend && npm install && npm run start:dev
```

**Site**

```sh
cd frontend && npm install && npm run dev
```

Open http://localhost:5173. Sign in as `maya.patel@ucr.edu` / `highlander`. Every seeded account uses that password.

- **Port 3000 taken:** `PORT=3040 npm run start:dev` in `backend/`, and `FFUCR_API_PORT=3040 npm run dev` in `frontend/`.
- **API address:** `FFUCR_API`, default `http://localhost:3000`.

**Reset the database** (deletes the Docker volume and reloads the seed)

```sh
docker compose down -v && docker compose up -d
```

**Indexing transcript**

```sh
./scripts/indexing.sh
```

**API checks** (API must be running)

```sh
node scripts/smoke.mjs
```

## 11. Demo outline (about 15 minutes)

1. Show the ER diagram. Say which rules PostgreSQL enforces and which the API checks.
2. Sign in as Maya. Show the open feed and a search.
3. Open Jordan's vegan wraps. Like it, comment, and follow Jordan.
4. Open a post Maya wrote and mark it gone. Open Cookies at Rivera (already 3 reports) and show that a new comment is refused.
5. From other accounts, report the leftover pizza gone until the third report sets it to gone. `docker compose down -v` afterward if the seed should be restored.
6. Open `backend/server.js` and walk through the seven report queries.
7. Show the delete-place route. Deleting the HUB returns the foreign key error from PostgreSQL. Following yourself returns 400.
8. Show one `EXPLAIN ANALYZE` pair from `phase2/indexing-results.txt`. Building 7 goes from a sequential scan at 20.226 ms to an index scan at 2.280 ms. Top hosts still scans `likes`.
