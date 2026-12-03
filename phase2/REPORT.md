# Free Food at UCR (FFUCR): Phase 2

by Nidheesh Vakharia

## 1. Introduction

FFUCR is a database application for leftover food on the UCR campus. A student posts food that is still out, and other students find it before it expires or runs out.

Phase 1 defined the requirements, ER diagram, relational schema, functional dependencies, and sample data. Phase 2 builds that schema into a working application with a PostgreSQL database, an Express API, and a SvelteKit interface. The relations are the same as in Phase 1. Phase 2 adds two indexes, `post_location_idx` and `likes_post_idx`, after measuring them with `EXPLAIN ANALYZE`.

## 2. Requirements, ER diagram, and rules

### 2.1 What the application does

- A student signs in with a `@ucr.edu` email and a password.
- A student creates, searches, updates, and deletes food posts.
- A post has one author, one place, a status of `active` or `gone`, and an expiration time.
- Students comment, like a post once, report a post gone once, and follow other students.
- Three gone reports mark the post gone.
- Places and tags can be added, renamed, and removed when no post uses them.
- Seven reports answer the Phase 1 questions: a join, an aggregate ranking, a subquery, an outer join, relational division, a building report, and posts from people the current user follows.

### 2.2 ER diagram

The diagram is the one approved in Phase 1.

![FFUCR ER diagram](../phase1/er/er-diagram.png)

Profile, Post, Location, Comment, and Tag are entities. Likes, post tags, gone reports, and follows are relationships. A post is open when `status = 'active'` and `expires_at` is in the future. Queries compute that condition. It is not a stored column.

### 2.3 Business rules

| Rule | Enforced by |
|---|---|
| Email is unique and ends with `@ucr.edu` | Unique and check on `profile.email` |
| A post expires after it is created | Check `expires_at > created_at` |
| Status is `active` or `gone` | Check on `post.status` |
| One like and one gone report per person per post | Primary keys on `likes` and `gone_reports` |
| Three gone reports set status to `gone` | An update after each report in the API |
| A student cannot follow themselves | Check `follower_id <> followee_id` |
| A place or tag in use cannot be deleted | Foreign keys without `ON DELETE CASCADE` |
| Deleting a post or profile deletes its rows | `ON DELETE CASCADE` |
| Only the author edits or deletes a post | The API adds `author_id = $user` to the SQL |
| Comments and gone reports only on open posts | The API checks status and `expires_at` in the SQL |
| The author cannot report their own post | The API; the author edits the status instead |

## 3. Schema, keys, and functional dependencies

`db/init/01-schema.sql` creates the tables. Docker runs it, then `db/init/02-seed.sql`, the first time the database volume is created.

| Table | Keys and constraints |
|---|---|
| profile | `id` primary key. `email` unique. `email`, `password_hash`, and `display_name` not null. Check: email like `%@ucr.edu`. |
| location | `id` primary key. `(building_name, spot_details)` unique. `building_name` not null. |
| tag | `id` primary key. `tag_name` unique and not null. |
| post | `id` primary key. `author_id` references `profile`, on delete cascade. `location_id` references `location`. Status check. `expires_at > created_at`. |
| comment | `id` primary key. `post_id` and `author_id` cascade on delete. |
| post_tags | Primary key `(post_id, tag_id)`. `post_id` cascades. `tag_id` does not. |
| likes | Primary key `(profile_id, post_id)`. Both foreign keys cascade. |
| gone_reports | Primary key `(post_id, profile_id)`. Both foreign keys cascade. |
| follows | Primary key `(follower_id, followee_id)`. Check that the two ids differ. Both foreign keys cascade. |

Functional dependencies, unchanged from Phase 1:

- profile: `id` determines every column; `email` determines `id`
- location: `id` determines every column; `(building_name, spot_details)` determines `id`
- tag: `id` and `tag_name` determine each other
- post: `id` determines every column
- comment: `id` determines every column
- likes, gone_reports, follows: the two id columns determine `created_at`

Every determinant is a candidate key, so each relation is in BCNF. Places, tags, and people are stored once and referenced by id.

Passwords are hashed with PBKDF2-HMAC-SHA256 at 60,000 iterations. The stored value looks like `pbkdf2_sha256$60000$<salt>$<hash>`. Every seeded account uses the password `highlander`.

Sessions are not a table. The API keeps a random bearer token in memory, so restarting the API logs everyone out. I did it this way to avoid changing the approved schema.

## 4. Implementation

### 4.1 Architecture

```
Browser (SvelteKit) --/api--> Express API --SQL--> PostgreSQL 16
```

PostgreSQL runs in Docker (`docker-compose.yml`) with database `ffucr` and user `ffucr`, on port 5434. The server time zone is `America/Los_Angeles`.

The API is one Express file, `backend/server.js`, using the `pg` driver. It connects to `postgresql://ffucr:ffucr@localhost:5434/ffucr` and listens on port 3000 unless `PORT` is set. Each route runs its SQL and returns the rows as JSON.

The interface is SvelteKit with Svelte 5, in `frontend/`. Vite listens on port 5173 and forwards `/api` to the API. If the API runs on another port, start Vite with `FFUCR_API_PORT` set to that port. Icons come from the Reicon package.

The browser never builds SQL. Every route except health, register, and login needs the bearer token.

### 4.2 API routes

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

The report names are `active-by-tag`, `top-hosts`, `reported-gone`, `never-posted`, `all-tags`, `posts-per-building`, and `followed`.

One query loads posts for both the feed and the post page. It joins `post`, `profile`, and `location`, and uses subqueries for the tag list, the like, gone, and comment counts, and whether the viewer liked, reported, or follows the author. The feed adds a `where` clause for search text, building, tag, and view (open, closed, mine, or all).

### 4.3 Parameters and errors

Every query uses node-postgres placeholders (`$1`, `$2`, ...). User text, ids, and timestamps go in the parameter array, never into the SQL string.

Most rules are left to PostgreSQL. When a query fails, the API returns the PostgreSQL message as `{"error": "..."}`. A unique or foreign key violation returns 409. Any other database error returns 400. A few cases are checked in the API and return their own message: a wrong password (401), editing someone else's post or comment (403), commenting on or reporting a closed post (400), and following yourself (400).

Creating a post with a new place runs in one transaction. If `expires_at` is not after `created_at`, the insert fails and the new place is rolled back with it.

After each gone report, one update sets the status to `gone` if the post has at least three reports.

### 4.4 Interface

The pages are Home, a post page, edit post, Profile, and sign in. There is no sign-up page, no places admin page, and no query runner. The seven reports and the place routes are only in the API.

- The feed filters by text, building, tag, and open, closed, mine, or all.
- The post form picks an existing place or takes a new one, and picks tags.
- The post page shows likes, comments, follow, and gone. The author sees "Mark gone". Everyone else sees "Report gone".
- Search, places, and tags are in the right column of Home.
- Profile edits the display name and deletes the account. Errors from the API show as a message on the page.
- Below 800px wide the layout stacks into one column.

### 4.5 Indexes on the application database

`db/init/01-schema.sql` creates:

- `post_expires_at_idx` on `post(expires_at)`
- `post_author_idx` on `post(author_id)`
- `post_tags_tag_idx` on `post_tags(tag_id)`
- `post_location_idx` on `post(location_id)`
- `likes_post_idx` on `likes(post_id)`

The first three were in the Phase 1 schema. I added the location and likes indexes for the feed, which filters by building and counts likes per post. Section 6 measures them on a large copy of the schema.

## 5. Queries and results

These results come from the seeded database, signed in as Maya Patel (`maya.patel@ucr.edu`). Open posts are `active` and expire after the current time. Posts that expire through 31 December 2026 are open. Posts that expired in November are closed.

### 5.1 Active posts with a tag (join)

Question: which free food with this tag is still available?

Joins `post`, `location`, `profile`, `post_tags`, and `tag`. `$1` is the tag name. For `vegan` it returns four rows:

| Title | Building | Host |
|---|---|---|
| Vegan wraps from Bio seminar | Bourns Hall | Jordan Lee |
| Study night snacks | Orbach Science Library | Ethan Nguyen |
| Mediterranean bowls | Bourns Hall | Priya Iyer |
| Fruit cups | Orbach Science Library | Diego Morales |

### 5.2 Top hosts by likes (aggregate and ranking)

Question: who has the most likes on food that has not expired?

Groups likes by author, orders by `count(*)` descending, and keeps 10 rows.

| Host | Likes |
|---|---|
| Maya Patel | 11 |
| Priya Iyer | 8 |
| Ethan Nguyen | 7 |
| Jordan Lee | 7 |
| Aisha Khan | 2 |
| Diego Morales | 2 |
| Sofia Ramirez | 2 |

### 5.3 Posts reported gone (subquery)

Question: which posts have at least three gone reports?

The outer query keeps posts whose id is in a subquery that groups `gone_reports` by post and keeps groups with `HAVING count(*) >= 3`.

| Title | Status | Reports |
|---|---|---|
| Cookies at Rivera | gone | 3 |
| Sandwich platters | gone | 3 |

### 5.4 People who never posted (outer join)

`profile` is left joined to `post`, and only rows where `post.id` is null are kept.

| Name | Email |
|---|---|
| Emma Chen | emma.chen@ucr.edu |
| Liam Garcia | liam.garcia@ucr.edu |
| Owen Brooks | owen.brooks@ucr.edu |
| Zara Ahmed | zara.ahmed@ucr.edu |

### 5.5 Posts with every chosen tag (relational division)

Question: which open posts have both of these tags?

The query joins each open post to its tags, keeps only the two chosen tags, groups by post, and keeps posts where `count(distinct tag_name) = 2`. For `vegan` and `gluten-free`:

| Title | Building | Host |
|---|---|---|
| Fruit cups | Orbach Science Library | Diego Morales |
| Mediterranean bowls | Bourns Hall | Priya Iyer |
| Study night snacks | Orbach Science Library | Ethan Nguyen |

Vegan wraps is vegan but is missing here because it is not tagged gluten-free.

### 5.6 Posts per building (aggregate report)

`location` is left joined to `post`, so a building with no posts still shows up with 0.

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

### 5.7 Food from people you follow (join)

Joins `follows` to the open posts of each followed person. `$1` is the signed-in user, so the same SQL works for whoever is logged in. Maya follows Jordan Lee:

| Title | Building | Host |
|---|---|---|
| Vegan wraps from Bio seminar | Bourns Hall | Jordan Lee |
| Thai curry trays | Bourns Hall | Jordan Lee |

## 6. Indexing

The demo database is small. A sequential scan on it is cheap, so `EXPLAIN ANALYZE` shows no useful difference there. For timing I used a second database, `ffucr_bench`, loaded by `scripts/indexing.sh`. The script creates the tables with no secondary indexes, loads the large data set, records the plans, creates the five secondary indexes, runs `ANALYZE`, and records the plans again. The full plans are in `phase2/indexing-results.txt`.

The bench set has 5,000 profiles, 40 locations, 40 tags, 150,000 posts, 300,000 `post_tags` rows, and 150,000 likes. The like loader draws 250,000 random pairs and skips duplicates with `ON CONFLICT`, which leaves 150,000.

| Query | Before | After | Plan change |
|---|---|---|---|
| Active posts tagged vegan | 28.622 ms | 12.350 ms | Parallel sequential scan of `post_tags` became a bitmap index scan on `post_tags_tag_idx` |
| Open posts in Building 7 | 20.226 ms | 2.280 ms | Sequential scan of `post` became a bitmap index scan on `post_location_idx` |
| Top hosts by likes | 91.745 ms | 82.225 ms | Still a sequential scan of `likes`, then a hash join |

The tag and location indexes help because each filter picks one tag or one building out of 40. The ranking query has to read almost every like to count them, so the index on `likes(post_id)` does not remove the scan. Hashing the whole table is cheaper than an index lookup per post. That index still helps the feed, which counts likes for one post at a time.

Indexes speed up selective reads but cost storage and slow inserts and deletes. On `post_tags(tag_id)` and `post(location_id)` the trade is worth it, since the feed and the tag report filter on them. I kept `likes(post_id)` for the per-post count, knowing from the measurement that it does nothing for the ranking.

## 7. Testing

### 7.1 Constraint tests

I ran `phase1/sql/tests.sql` against the Docker database. The transcript is `phase2/constraint-tests.txt`. PostgreSQL rejected:

- an email that does not end in `@ucr.edu` (check)
- a second `maya.patel@ucr.edu` (unique)
- a post that expires before `created_at` (check)
- `location_id` 999 (foreign key)
- status `eaten` (check)
- a second like of post 1 by profile 2 (primary key)
- a second gone report of post 1 by profile 9 (primary key)
- a follow from profile 3 to profile 3 (check)
- deleting location 3 and the pizza tag while posts use them (foreign key)

The script then deletes post 1 inside a transaction and rolls it back. Post 1 is still there afterward.

### 7.2 API checks

`scripts/smoke.mjs` runs 15 checks against the running API, and all 15 pass:

- health
- a non-UCR email (400)
- a duplicate email (409)
- a wrong password (401)
- a search string that would break concatenated SQL (returns no rows)
- the open feed
- a past expiration with a new place (400, and the place is not saved)
- create, edit, comment on, like, and delete a post, including a second like (409) and an edit by someone who is not the author (403)
- three gone reports set the post to gone, after which a comment is refused
- deleting a place in use (409)
- deleting a tag in use (409)
- adding and deleting an unused tag
- following yourself (400)
- all seven reports return rows

### 7.3 Interface

I opened the app in Chrome and signed in as Maya. The open feed loaded with places and tags in the side column, and a post page showed the Like button. I also checked the feed at a narrow width.

`npx svelte-check` in `frontend/` reports 0 errors and 1 accessibility warning: a `div` with a keydown handler and no ARIA role in `+layout.svelte`.

## 8. Contributions

This is an individual project. I did the Phase 1 design and the Phase 2 database, API, interface, indexing measurements, and this report.

The Phase 1 sample rows were drafted with Claude and then checked against the foreign keys. Phase 2 uses those rows, with real password hashes in place of the Phase 1 placeholders.

## 9. References

- PostgreSQL 16 documentation (constraints, `EXPLAIN`, indexes). https://www.postgresql.org/docs/16/
- Express documentation. https://expressjs.com/
- SvelteKit documentation. https://svelte.dev/docs/kit
- node-postgres. https://node-postgres.com/
- Reicon 1.2.5. https://www.npmjs.com/package/reicon
- The Phase 1 report and SQL in `phase1/`

## 10. Setup

From the project folder:

```sh
docker compose up -d
cd backend && npm install && npm run start:dev
```

In another terminal:

```sh
cd frontend && npm install && npm run dev
```

Open http://localhost:5173 and sign in as `maya.patel@ucr.edu` with password `highlander`. Every seeded account uses the same password.

If port 3000 is taken, start the API with `PORT=3040 npm run start:dev` and the frontend with `FFUCR_API_PORT=3040 npm run dev`.

To reset the database (this deletes the Docker volume and reloads the seed):

```sh
docker compose down -v && docker compose up -d
```

To regenerate the indexing transcript:

```sh
./scripts/indexing.sh
```

To run the API checks while the API is up:

```sh
node scripts/smoke.mjs
```

`FFUCR_API` changes the API address. The default is `http://localhost:3000`.

## 11. Demo outline (about 15 minutes)

1. Show the ER diagram. Point out which rules PostgreSQL enforces and which the API enforces.
2. Sign in as Maya. Show the open feed and a search.
3. Open Jordan's vegan wraps. Like it, comment, and follow Jordan.
4. Open a post Maya wrote and mark it gone. Open Cookies at Rivera, which already has three reports, and show that a new comment is refused.
5. From other accounts, report the leftover pizza gone until the third report sets it to gone. Run `docker compose down -v` afterward to restore the seed.
6. Open `backend/server.js` and walk through the seven report queries.
7. In `server.js`, show the delete-place route. Deleting the HUB returns the foreign key error from PostgreSQL. Following yourself returns 400.
8. Show one `EXPLAIN ANALYZE` pair from `phase2/indexing-results.txt`: Building 7 drops from a sequential scan at 20.226 ms to an index scan at 2.280 ms. Then show that top hosts still scans `likes`, and explain why.
