import { pbkdf2Sync, randomBytes, timingSafeEqual } from "node:crypto";
import express from "express";
import pg from "pg";

pg.types.setTypeParser(1114, (value) => value.replace(" ", "T").split(".")[0]);
pg.types.setTypeParser(20, (value) => Number(value));

const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL || "postgresql://ffucr:ffucr@localhost:5434/ffucr",
  options: "-c timezone=America/Los_Angeles",
});

const sessions = new Map();
const app = express();
app.use(express.json());

function requireUser(req, res, next) {
  const token = (req.get("authorization") || "").replace("Bearer ", "");
  if (!sessions.has(token)) return res.status(401).json({ error: "Please log in." });
  req.userId = sessions.get(token);
  req.token = token;
  next();
}

const POST_SQL = `
  select post.*, profile.display_name as author_name, location.building_name, location.spot_details,
         array(select tag.tag_name from post_tags join tag on tag.id = post_tags.tag_id
               where post_tags.post_id = post.id order by tag.tag_name) as tags,
         (select count(*) from likes where post_id = post.id) as like_count,
         (select count(*) from gone_reports where post_id = post.id) as gone_count,
         (select count(*) from comment where post_id = post.id) as comment_count,
         exists(select 1 from likes where post_id = post.id and profile_id = $1) as liked,
         exists(select 1 from gone_reports where post_id = post.id and profile_id = $1) as reported,
         exists(select 1 from follows where follower_id = $1 and followee_id = post.author_id) as following_author,
         post.status = 'active' and post.expires_at > now() as is_open
  from post
  join profile on profile.id = post.author_id
  join location on location.id = post.location_id
`;

async function getPost(postId, userId) {
  const post = (await pool.query(`${POST_SQL} where post.id = $2`, [userId, postId])).rows[0];
  if (!post) return null;
  const comments = await pool.query(
    `select comment.*, profile.display_name as author_name
     from comment join profile on profile.id = comment.author_id
     where comment.post_id = $1 order by comment.created_at`,
    [postId],
  );
  post.comments = comments.rows;
  return post;
}

app.get("/api/health", async (req, res) => {
  await pool.query("select 1");
  res.json({ ok: true });
});

app.post("/api/auth/register", async (req, res) => {
  const { email, password, displayName } = req.body;
  const salt = randomBytes(16);
  const hash = pbkdf2Sync(password, salt, 60000, 32, "sha256");
  const stored = `pbkdf2_sha256$60000$${salt.toString("base64")}$${hash.toString("base64")}`;
  const result = await pool.query(
    "insert into profile (email, password_hash, display_name) values ($1, $2, $3) returning id, email, display_name",
    [email.trim().toLowerCase(), stored, displayName],
  );
  const user = result.rows[0];
  const token = randomBytes(32).toString("base64url");
  sessions.set(token, user.id);
  res.status(201).json({ token, user });
});

app.post("/api/auth/login", async (req, res) => {
  const { email, password } = req.body;
  const result = await pool.query("select * from profile where email = $1", [
    email.trim().toLowerCase(),
  ]);
  const user = result.rows[0];
  if (!user) return res.status(401).json({ error: "Email or password is incorrect." });
  const [, iterations, salt, expected] = user.password_hash.split("$");
  const expectedHash = Buffer.from(expected, "base64");
  const actualHash = pbkdf2Sync(
    password,
    Buffer.from(salt, "base64"),
    Number(iterations),
    expectedHash.length,
    "sha256",
  );
  if (!timingSafeEqual(actualHash, expectedHash)) {
    return res.status(401).json({ error: "Email or password is incorrect." });
  }
  const token = randomBytes(32).toString("base64url");
  sessions.set(token, user.id);
  res.json({ token, user: { id: user.id, email: user.email, display_name: user.display_name } });
});

app.post("/api/auth/logout", requireUser, (req, res) => {
  sessions.delete(req.token);
  res.json({ ok: true });
});

app.get("/api/auth/me", requireUser, async (req, res) => {
  const result = await pool.query("select id, email, display_name from profile where id = $1", [
    req.userId,
  ]);
  res.json(result.rows[0]);
});

app.get("/api/posts", requireUser, async (req, res) => {
  const { q = "", building = "", tag = "", view = "open" } = req.query;
  const result = await pool.query(
    `${POST_SQL}
     where ($2 = '' or post.title ilike '%' || $2 || '%' or profile.display_name ilike '%' || $2 || '%'
            or location.building_name ilike '%' || $2 || '%')
     and ($3 = '' or location.building_name = $3)
     and ($4 = '' or post.id in (select post_tags.post_id from post_tags join tag on tag.id = post_tags.tag_id
                                  where tag.tag_name = lower($4)))
     and case $5
           when 'open' then post.status = 'active' and post.expires_at > now()
           when 'closed' then post.status = 'gone' or post.expires_at <= now()
           when 'mine' then post.author_id = $1
           else true
         end
     order by post.created_at desc
     limit 50`,
    [req.userId, q.trim(), building.trim(), tag.trim(), view],
  );
  res.json(result.rows);
});

app.get("/api/posts/:id", requireUser, async (req, res) => {
  const post = await getPost(req.params.id, req.userId);
  if (!post) return res.status(404).json({ error: "Post not found." });
  res.json(post);
});

app.post("/api/posts", requireUser, async (req, res) => {
  const { title, description, locationId, buildingName, spotDetails, expiresAt } = req.body;
  const tags = (req.body.tags || []).map((tag) => tag.trim().toLowerCase()).filter(Boolean);
  const client = await pool.connect();
  let postId;
  try {
    await client.query("begin");
    let placeId = locationId;
    if (!placeId) {
      const place = await client.query(
        `insert into location (building_name, spot_details) values ($1, $2)
         on conflict (building_name, spot_details) do update set building_name = excluded.building_name
         returning id`,
        [buildingName, spotDetails],
      );
      placeId = place.rows[0].id;
    }
    const post = await client.query(
      "insert into post (author_id, location_id, title, description, expires_at) values ($1, $2, $3, $4, $5) returning id",
      [req.userId, placeId, title, description, expiresAt],
    );
    postId = post.rows[0].id;
    await client.query(
      "insert into tag (tag_name) select unnest($1::text[]) on conflict do nothing",
      [tags],
    );
    await client.query(
      "insert into post_tags (post_id, tag_id) select $1, id from tag where tag_name = any($2)",
      [postId, tags],
    );
    await client.query("commit");
  } catch (error) {
    await client.query("rollback");
    throw error;
  } finally {
    client.release();
  }
  res.status(201).json(await getPost(postId, req.userId));
});

app.put("/api/posts/:id", requireUser, async (req, res) => {
  const { title, description, status, locationId, buildingName, spotDetails, expiresAt } = req.body;
  const tags = (req.body.tags || []).map((tag) => tag.trim().toLowerCase()).filter(Boolean);
  const client = await pool.connect();
  try {
    await client.query("begin");
    let placeId = locationId;
    if (!placeId) {
      const place = await client.query(
        `insert into location (building_name, spot_details) values ($1, $2)
         on conflict (building_name, spot_details) do update set building_name = excluded.building_name
         returning id`,
        [buildingName, spotDetails],
      );
      placeId = place.rows[0].id;
    }
    const updated = await client.query(
      `update post set title = $1, description = $2, status = coalesce($3, status), expires_at = $4, location_id = $5
       where id = $6 and author_id = $7`,
      [title, description, status, expiresAt, placeId, req.params.id, req.userId],
    );
    if (!updated.rowCount) {
      await client.query("rollback");
      return res.status(403).json({ error: "Only the author can edit this post." });
    }
    await client.query("delete from post_tags where post_id = $1", [req.params.id]);
    await client.query(
      "insert into tag (tag_name) select unnest($1::text[]) on conflict do nothing",
      [tags],
    );
    await client.query(
      "insert into post_tags (post_id, tag_id) select $1, id from tag where tag_name = any($2)",
      [req.params.id, tags],
    );
    await client.query("commit");
  } catch (error) {
    await client.query("rollback");
    throw error;
  } finally {
    client.release();
  }
  res.json(await getPost(req.params.id, req.userId));
});

app.delete("/api/posts/:id", requireUser, async (req, res) => {
  const result = await pool.query("delete from post where id = $1 and author_id = $2", [
    req.params.id,
    req.userId,
  ]);
  if (!result.rowCount)
    return res.status(403).json({ error: "Only the author can delete this post." });
  res.json({ message: "Post deleted." });
});

app.post("/api/posts/:id/comments", requireUser, async (req, res) => {
  const result = await pool.query(
    `insert into comment (post_id, author_id, body)
     select id, $2, $3 from post where id = $1 and status = 'active' and expires_at > now()`,
    [req.params.id, req.userId, req.body.body],
  );
  if (!result.rowCount) return res.status(400).json({ error: "This post is closed." });
  res.status(201).json(await getPost(req.params.id, req.userId));
});

app.put("/api/comments/:id", requireUser, async (req, res) => {
  const result = await pool.query(
    "update comment set body = $1 where id = $2 and author_id = $3 returning post_id",
    [req.body.body, req.params.id, req.userId],
  );
  if (!result.rowCount)
    return res.status(403).json({ error: "Only the author can edit this comment." });
  res.json(await getPost(result.rows[0].post_id, req.userId));
});

app.delete("/api/comments/:id", requireUser, async (req, res) => {
  const result = await pool.query(
    "delete from comment where id = $1 and author_id = $2 returning post_id",
    [req.params.id, req.userId],
  );
  if (!result.rowCount)
    return res.status(403).json({ error: "Only the author can delete this comment." });
  res.json(await getPost(result.rows[0].post_id, req.userId));
});

app.post("/api/posts/:id/like", requireUser, async (req, res) => {
  await pool.query("insert into likes (profile_id, post_id) values ($1, $2)", [
    req.userId,
    req.params.id,
  ]);
  res.json(await getPost(req.params.id, req.userId));
});

app.delete("/api/posts/:id/like", requireUser, async (req, res) => {
  await pool.query("delete from likes where profile_id = $1 and post_id = $2", [
    req.userId,
    req.params.id,
  ]);
  res.json(await getPost(req.params.id, req.userId));
});

app.post("/api/posts/:id/gone", requireUser, async (req, res) => {
  const result = await pool.query(
    `insert into gone_reports (post_id, profile_id)
     select id, $2 from post where id = $1 and author_id <> $2 and status = 'active' and expires_at > now()`,
    [req.params.id, req.userId],
  );
  if (!result.rowCount) return res.status(400).json({ error: "You cannot report this post." });
  await pool.query(
    "update post set status = 'gone' where id = $1 and (select count(*) from gone_reports where post_id = $1) >= 3",
    [req.params.id],
  );
  res.json(await getPost(req.params.id, req.userId));
});

app.get("/api/locations", requireUser, async (req, res) => {
  const result = await pool.query(
    `select location.*, count(post.id) as post_count
     from location left join post on post.location_id = location.id
     group by location.id
     order by location.building_name, location.spot_details`,
  );
  res.json(result.rows);
});

app.post("/api/locations", requireUser, async (req, res) => {
  await pool.query("insert into location (building_name, spot_details) values ($1, $2)", [
    req.body.buildingName,
    req.body.spotDetails,
  ]);
  res.json({ message: "Place added." });
});

app.put("/api/locations/:id", requireUser, async (req, res) => {
  await pool.query("update location set building_name = $1, spot_details = $2 where id = $3", [
    req.body.buildingName,
    req.body.spotDetails,
    req.params.id,
  ]);
  res.json({ message: "Place saved." });
});

app.delete("/api/locations/:id", requireUser, async (req, res) => {
  await pool.query("delete from location where id = $1", [req.params.id]);
  res.json({ message: "Place deleted." });
});

app.get("/api/tags", requireUser, async (req, res) => {
  const result = await pool.query(
    `select tag.*, count(post_tags.post_id) as post_count
     from tag left join post_tags on post_tags.tag_id = tag.id
     group by tag.id
     order by tag.tag_name`,
  );
  res.json(result.rows);
});

app.post("/api/tags", requireUser, async (req, res) => {
  await pool.query("insert into tag (tag_name) values (lower($1))", [req.body.tagName]);
  res.json({ message: "Tag added." });
});

app.put("/api/tags/:id", requireUser, async (req, res) => {
  await pool.query("update tag set tag_name = lower($1) where id = $2", [
    req.body.tagName,
    req.params.id,
  ]);
  res.json({ message: "Tag saved." });
});

app.delete("/api/tags/:id", requireUser, async (req, res) => {
  await pool.query("delete from tag where id = $1", [req.params.id]);
  res.json({ message: "Tag deleted." });
});

app.get("/api/me", requireUser, async (req, res) => {
  const result = await pool.query(
    `select id, email, display_name, created_at,
            (select count(*) from post where author_id = profile.id) as post_count,
            (select count(*) from follows where follower_id = profile.id) as following_count,
            (select count(*) from follows where followee_id = profile.id) as follower_count
     from profile
     where id = $1`,
    [req.userId],
  );
  res.json(result.rows[0]);
});

app.patch("/api/me", requireUser, async (req, res) => {
  const result = await pool.query(
    "update profile set display_name = $1 where id = $2 returning id, email, display_name",
    [req.body.displayName, req.userId],
  );
  res.json(result.rows[0]);
});

app.delete("/api/me", requireUser, async (req, res) => {
  await pool.query("delete from profile where id = $1", [req.userId]);
  for (const [token, id] of sessions) {
    if (id === req.userId) sessions.delete(token);
  }
  res.json({ message: "Account deleted." });
});

app.get("/api/following", requireUser, async (req, res) => {
  const result = await pool.query(
    `select profile.id, profile.display_name, profile.email
     from follows join profile on profile.id = follows.followee_id
     where follows.follower_id = $1
     order by profile.display_name`,
    [req.userId],
  );
  res.json(result.rows);
});

app.post("/api/profiles/:id/follow", requireUser, async (req, res) => {
  if (Number(req.params.id) === req.userId) {
    return res.status(400).json({ error: "You cannot follow yourself." });
  }
  await pool.query("insert into follows (follower_id, followee_id) values ($1, $2)", [
    req.userId,
    req.params.id,
  ]);
  res.json({ following: true });
});

app.delete("/api/profiles/:id/follow", requireUser, async (req, res) => {
  await pool.query("delete from follows where follower_id = $1 and followee_id = $2", [
    req.userId,
    req.params.id,
  ]);
  res.json({ following: false });
});

app.get("/api/reports/active-by-tag", requireUser, async (req, res) => {
  const result = await pool.query(
    `select post.id, post.title, location.building_name, profile.display_name as host, post.expires_at
     from post
     join location on location.id = post.location_id
     join profile on profile.id = post.author_id
     join post_tags on post_tags.post_id = post.id
     join tag on tag.id = post_tags.tag_id
     where tag.tag_name = lower($1) and post.status = 'active' and post.expires_at > now()
     order by post.expires_at`,
    [req.query.tag],
  );
  res.json(result.rows);
});

app.get("/api/reports/top-hosts", requireUser, async (req, res) => {
  const result = await pool.query(
    `select profile.display_name, count(*) as total_likes
     from profile
     join post on post.author_id = profile.id
     join likes on likes.post_id = post.id
     where post.expires_at > now()
     group by profile.id
     order by total_likes desc, profile.display_name
     limit 10`,
  );
  res.json(result.rows);
});

app.get("/api/reports/reported-gone", requireUser, async (req, res) => {
  const result = await pool.query(
    `select post.id, post.title, post.status, count(*) as report_count
     from post
     join gone_reports on gone_reports.post_id = post.id
     where post.id in (select post_id from gone_reports group by post_id having count(*) >= 3)
     group by post.id
     order by report_count desc`,
  );
  res.json(result.rows);
});

app.get("/api/reports/never-posted", requireUser, async (req, res) => {
  const result = await pool.query(
    `select profile.id, profile.display_name, profile.email
     from profile
     left join post on post.author_id = profile.id
     where post.id is null
     order by profile.display_name`,
  );
  res.json(result.rows);
});

app.get("/api/reports/all-tags", requireUser, async (req, res) => {
  const result = await pool.query(
    `select post.id, post.title, location.building_name, profile.display_name as host
     from post
     join location on location.id = post.location_id
     join profile on profile.id = post.author_id
     join post_tags on post_tags.post_id = post.id
     join tag on tag.id = post_tags.tag_id
     where post.status = 'active' and post.expires_at > now()
     and tag.tag_name in (lower($1), lower($2))
     group by post.id, location.building_name, profile.display_name
     having count(distinct tag.tag_name) = 2
     order by post.title`,
    [req.query.tag, req.query.tag2],
  );
  res.json(result.rows);
});

app.get("/api/reports/posts-per-building", requireUser, async (req, res) => {
  const result = await pool.query(
    `select location.building_name, count(post.id) as posts
     from location left join post on post.location_id = location.id
     group by location.building_name
     order by posts desc, location.building_name`,
  );
  res.json(result.rows);
});

app.get("/api/reports/followed", requireUser, async (req, res) => {
  const result = await pool.query(
    `select post.id, post.title, location.building_name, profile.display_name as host, post.expires_at
     from follows
     join post on post.author_id = follows.followee_id
     join profile on profile.id = post.author_id
     join location on location.id = post.location_id
     where follows.follower_id = $1 and post.status = 'active' and post.expires_at > now()
     order by post.expires_at`,
    [req.userId],
  );
  res.json(result.rows);
});

app.use((error, req, res, next) => {
  console.error(error.message);
  const conflict = error.code === "23505" || error.code === "23503";
  res.status(conflict ? 409 : 400).json({ error: error.message });
});

const port = Number(process.env.PORT || 3000);
app.listen(port);
