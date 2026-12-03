const base = process.env.FFUCR_API ?? 'http://localhost:3000';

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function call(path, { method = 'GET', token, body } = {}) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;
  const response = await fetch(`${base}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await response.text();
  const data = text ? JSON.parse(text) : null;
  return { status: response.status, data };
}

async function login(email) {
  const result = await call('/api/auth/login', {
    method: 'POST',
    body: { email, password: 'highlander' },
  });
  assert(result.status === 201 || result.status === 200, `login ${email} failed: ${JSON.stringify(result.data)}`);
  return result.data;
}

const failures = [];
async function check(name, fn) {
  try {
    await fn();
    console.log(`ok  ${name}`);
  } catch (error) {
    failures.push(`${name}: ${error.message}`);
    console.error(`FAIL ${name}: ${error.message}`);
  }
}

await check('health', async () => {
  const result = await call('/api/health');
  assert(result.status === 200 && result.data.ok === true, JSON.stringify(result.data));
});

await check('reject non-ucr email', async () => {
  const result = await call('/api/auth/register', {
    method: 'POST',
    body: { email: 'someone@gmail.com', password: 'highlander', displayName: 'Nope' },
  });
  assert(result.status === 400, JSON.stringify(result.data));
});

await check('reject duplicate email', async () => {
  const result = await call('/api/auth/register', {
    method: 'POST',
    body: { email: 'maya.patel@ucr.edu', password: 'highlander', displayName: 'Maya Again' },
  });
  assert(result.status === 409, JSON.stringify(result.data));
});

await check('reject bad password', async () => {
  const result = await call('/api/auth/login', {
    method: 'POST',
    body: { email: 'maya.patel@ucr.edu', password: 'wrong-password' },
  });
  assert(result.status === 401, JSON.stringify(result.data));
});

const maya = await login('maya.patel@ucr.edu');
const jordan = await login('jordan.lee@ucr.edu');
const sofia = await login('sofia.ramirez@ucr.edu');
const aisha = await login('aisha.khan@ucr.edu');

await check('search does not interpolate SQL', async () => {
  const result = await call(`/api/posts?q=${encodeURIComponent("' OR 1=1 --")}&view=all`, { token: maya.token });
  assert(result.status === 200 && Array.isArray(result.data) && result.data.length === 0, JSON.stringify(result.data).slice(0, 200));
});

await check('open feed returns posts', async () => {
  const result = await call('/api/posts?view=open', { token: maya.token });
  assert(result.status === 200 && result.data.length > 0, 'expected open posts');
});

let createdId;
await check('rollback when a new place is paired with a past expiration', async () => {
  const before = await call('/api/locations', { token: maya.token });
  const result = await call('/api/posts', {
    method: 'POST',
    token: maya.token,
    body: {
      title: 'Should not save',
      description: 'past',
      buildingName: 'Should Not Exist Hall',
      spotDetails: 'Nowhere',
      tags: ['snacks'],
      expiresAt: '2020-01-01T12:00',
    },
  });
  assert(result.status === 400, JSON.stringify(result.data));
  const after = await call('/api/locations', { token: maya.token });
  assert(!after.data.some((place) => place.building_name === 'Should Not Exist Hall'), 'rolled-back place was saved');
  assert(after.data.length === before.data.length, 'location count changed');
});

await check('create, update, comment, like, and delete a post', async () => {
  const created = await call('/api/posts', {
    method: 'POST',
    token: maya.token,
    body: {
      title: 'Smoke test sandwiches',
      description: 'On the table.',
      locationId: 1,
      tags: ['sandwiches', 'smoke test'],
      expiresAt: '2026-12-20T18:00',
    },
  });
  assert(created.status === 201, JSON.stringify(created.data));
  createdId = created.data.id;
  const updated = await call(`/api/posts/${createdId}`, {
    method: 'PUT',
    token: maya.token,
    body: {
      title: 'Smoke test sandwiches updated',
      description: 'Still there.',
      locationId: 1,
      tags: ['sandwiches'],
      expiresAt: '2026-12-20T19:00',
      status: 'active',
    },
  });
  assert(updated.status === 200 && updated.data.title.includes('updated'), JSON.stringify(updated.data));
  const forbidden = await call(`/api/posts/${createdId}`, {
    method: 'PUT',
    token: jordan.token,
    body: updated.data && {
      title: 'Hijack',
      locationId: 1,
      tags: ['sandwiches'],
      expiresAt: '2026-12-20T19:00',
      status: 'active',
    },
  });
  assert(forbidden.status === 403, JSON.stringify(forbidden.data));
  const comment = await call(`/api/posts/${createdId}/comments`, {
    method: 'POST',
    token: jordan.token,
    body: { body: 'Saving a plate.' },
  });
  assert(comment.status === 201, JSON.stringify(comment.data));
  const liked = await call(`/api/posts/${createdId}/like`, { method: 'POST', token: jordan.token });
  assert(liked.status === 200 || liked.status === 201, JSON.stringify(liked.data));
  const again = await call(`/api/posts/${createdId}/like`, { method: 'POST', token: jordan.token });
  assert(again.status === 409, JSON.stringify(again.data));
  const unliked = await call(`/api/posts/${createdId}/like`, { method: 'DELETE', token: jordan.token });
  assert(unliked.status === 200, JSON.stringify(unliked.data));
});

await check('three gone reports mark the post gone in one transaction', async () => {
  for (const session of [jordan, sofia, aisha]) {
    const result = await call(`/api/posts/${createdId}/gone`, { method: 'POST', token: session.token });
    assert(result.status === 200 || result.status === 201, JSON.stringify(result.data));
  }
  const post = await call(`/api/posts/${createdId}`, { token: maya.token });
  assert(post.data.status === 'gone', `expected gone, got ${post.data.status}`);
  const closed = await call(`/api/posts/${createdId}/comments`, {
    method: 'POST',
    token: jordan.token,
    body: { body: 'Too late.' },
  });
  assert(closed.status === 400, JSON.stringify(closed.data));
});

await check('delete the smoke post', async () => {
  const result = await call(`/api/posts/${createdId}`, { method: 'DELETE', token: maya.token });
  assert(result.status === 200, JSON.stringify(result.data));
});

await check('cannot delete a place that still has posts', async () => {
  const result = await call('/api/locations/3', { method: 'DELETE', token: maya.token });
  assert(result.status === 409, JSON.stringify(result.data));
});

await check('cannot delete a tag that is in use', async () => {
  const tags = await call('/api/tags', { token: maya.token });
  const pizza = tags.data.find((tag) => tag.tag_name === 'pizza');
  const result = await call(`/api/tags/${pizza.id}`, { method: 'DELETE', token: maya.token });
  assert(result.status === 409, JSON.stringify(result.data));
});

await check('add and delete an unused tag', async () => {
  const created = await call('/api/tags', {
    method: 'POST',
    token: maya.token,
    body: { tagName: 'smoke-only' },
  });
  assert(created.status === 201 || created.status === 200, JSON.stringify(created.data));
  const tags = await call('/api/tags', { token: maya.token });
  const tag = tags.data.find((item) => item.tag_name === 'smoke-only');
  const removed = await call(`/api/tags/${tag.id}`, { method: 'DELETE', token: maya.token });
  assert(removed.status === 200, JSON.stringify(removed.data));
});

await check('database rejects following yourself', async () => {
  const result = await call(`/api/profiles/${maya.user.id}/follow`, { method: 'POST', token: maya.token });
  assert(result.status === 400, JSON.stringify(result.data));
  assert(String(result.data.error).toLowerCase().includes('yourself'), JSON.stringify(result.data));
});

await check('reports return rows', async () => {
  const vegan = await call('/api/reports/active-by-tag?tag=vegan', { token: maya.token });
  assert(vegan.status === 200 && vegan.data.length > 0, JSON.stringify(vegan.data).slice(0, 200));
  const hosts = await call('/api/reports/top-hosts', { token: maya.token });
  assert(hosts.status === 200 && hosts.data.length > 0, 'expected hosts');
  const gone = await call('/api/reports/reported-gone', { token: maya.token });
  assert(gone.status === 200 && gone.data.length > 0, 'expected gone posts');
  const never = await call('/api/reports/never-posted', { token: maya.token });
  assert(never.status === 200 && never.data.length > 0, 'never posted failed');
  const both = await call('/api/reports/all-tags?tag=vegan&tag2=gluten-free', { token: maya.token });
  assert(both.status === 200 && both.data.length > 0, JSON.stringify(both.data).slice(0, 200));
  const buildings = await call('/api/reports/posts-per-building', { token: maya.token });
  assert(buildings.status === 200 && buildings.data.length > 0, 'expected buildings');
  const followed = await call('/api/reports/followed', { token: maya.token });
  assert(followed.status === 200 && followed.data.length > 0, JSON.stringify(followed.data).slice(0, 300));
});

if (failures.length) {
  console.error(`\n${failures.length} failed`);
  process.exit(1);
}
console.log('\nall checks passed');
