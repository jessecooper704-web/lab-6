// script.js

// ---------- Helper & Mock Fetch Functions ----------

// Simple retry helper: attempts fn once more on failure
async function retryOnce(fn, ...args) {
  try {
    return await fn(...args);
  } catch (err) {
    console.warn('Retrying once after failure:', err.message);
    return await fn(...args);
  }
}

// Task A
function fetchUserProfile(userId) {
  return new Promise((resolve, reject) => {
    setTimeout(() => {
      const user = {
        id: userId,
        name: `User ${userId} Name`,
        email: `user${userId}@example.com`,
        username: `user${userId}`
      };
      console.log(`fetchUserProfile(${userId}) resolved`);
      resolve(user);
    }, 1000); // 1 second
  });
}

// Task B
function fetchUserPosts(userId) {
  return new Promise((resolve, reject) => {
    setTimeout(() => {
      const posts = [
        { postId: 1, userId, title: `First post by user ${userId}`, content: 'Content of post 1' },
        { postId: 2, userId, title: `Second post by user ${userId}`, content: 'Content of post 2' },
        { postId: 3, userId, title: `Third post by user ${userId}`, content: 'Content of post 3' },
      ];
      console.log(`fetchUserPosts(${userId}) resolved`);
      resolve(posts);
    }, 1500); // 1.5 seconds
  });
}

// Task C (and F: make unreliable with 30% chance of failure)
function fetchPostComments(postId) {
  return new Promise((resolve, reject) => {
    setTimeout(() => {
      // 30% random failure
      if (Math.random() < 0.3) {
        reject(new Error(`Failed to fetch comments for post ${postId}`));
        return;
      }

      const comments = [
        { commentId: 1, postId, username: `commenterA`, comment: `Nice post ${postId}!` },
        { commentId: 2, postId, username: `commenterB`, comment: `I agree with post ${postId}.` },
        // optionally a third for some posts
      ];
      console.log(`fetchPostComments(${postId}) resolved`);
      resolve(comments);
    }, 2000); // 2 seconds
  });
}

// ---------- Part 3: Sequential Fetching ----------
async function fetchDataSequentially(userId) {
  console.log('Starting sequential fetch...');
  const startTime = Date.now();
  const result = { user: null, posts: [] };

  try {
    // Step 1
    const user = await fetchUserProfile(userId);
    console.log('User profile retrieved');
    result.user = user;

    // Step 2
    const posts = await fetchUserPosts(userId);
    console.log('Posts retrieved');
    result.posts = posts.map(p => ({ ...p, comments: [], commentsError: null }));

    // Step 3 - loop through posts and fetch comments sequentially
    for (let i = 0; i < result.posts.length; i++) {
      const post = result.posts[i];
      try {
        // use retryOnce to demonstrate retry logic (bonus)
        const comments = await retryOnce(fetchPostComments, post.postId);
        post.comments = comments;
        console.log(`Comments retrieved for post ${post.postId}`);
      } catch (err) {
        post.commentsError = err.message;
        console.warn(`Error retrieving comments for post ${post.postId}:`, err.message);
      }
    }

    const endTime = Date.now();
    console.log(`Sequential fetch took ${endTime - startTime}ms`);
    return result;

  } catch (error) {
    console.error('Error in sequential fetch:', error.message);
    // return what we have so far (partial)
    return result;
  }
}

// ---------- Part 3: Parallel Fetching ----------
async function fetchDataInParallel(userId) {
  console.log('Starting parallel fetch...');
  const startTime = Date.now();
  const result = { user: null, posts: [] };

  try {
    // Fetch user and posts simultaneously
    const [user, posts] = await Promise.all([fetchUserProfile(userId), fetchUserPosts(userId)]);
    console.log('User and posts retrieved simultaneously');
    result.user = user;
    result.posts = posts.map(p => ({ ...p, comments: [], commentsError: null }));

    // Fetch all comments for all posts in parallel; handle individual failures
    const commentPromises = result.posts.map(p =>
      // wrap in retryOnce to attempt a single retry on failure
      retryOnce(fetchPostComments, p.postId)
    );

    // Use Promise.allSettled to avoid whole rejection if one fails
    const settled = await Promise.allSettled(commentPromises);

    settled.forEach((r, idx) => {
      if (r.status === 'fulfilled') {
        result.posts[idx].comments = r.value;
        console.log(`Comments retrieved for post ${result.posts[idx].postId}`);
      } else {
        result.posts[idx].commentsError = r.reason?.message || 'Unknown error';
        console.warn(`Failed to get comments for post ${result.posts[idx].postId}:`, result.posts[idx].commentsError);
      }
    });

    const endTime = Date.now();
    console.log(`Parallel fetch took ${endTime - startTime}ms`);
    return result;

  } catch (error) {
    console.error('Error in parallel fetch:', error.message);
    return result; // partial
  }
}

// ---------- Part 4: wrapper to show handling and return partials ----------
async function fetchDataWithErrorHandling(userId, mode = 'sequential') {
  try {
    if (mode === 'sequential') {
      return await fetchDataSequentially(userId);
    } else {
      return await fetchDataInParallel(userId);
    }
  } catch (err) {
    console.error('fetchDataWithErrorHandling caught:', err.message);
    // fallback partial empty object
    return { user: null, posts: [] };
  }
}

// ---------- Part 5: Master function ----------
async function getUserContent(userId) {
  console.log('=== Fetching all user content ===');

  try {
    const user = await fetchUserProfile(userId);
    console.log('Step 1: User profile retrieved -', user.name);

    const posts = await fetchUserPosts(userId);
    console.log('Step 2: Posts retrieved -', posts.length);

    // fetch comments in parallel for all posts and allow partial success
    const commentPromises = posts.map(p => retryOnce(fetchPostComments, p.postId));
    const settled = await Promise.allSettled(commentPromises);

    const postsWithComments = posts.map((p, idx) => {
      const r = settled[idx];
      if (r.status === 'fulfilled') {
        return { ...p, comments: r.value };
      } else {
        return { ...p, comments: [], commentsError: r.reason?.message || 'Unknown error' };
      }
    });

    console.log('Step 3: Comments retrieved (partial if errors)');

    const allContent = {
      fetchedAt: new Date().toISOString(),
      user,
      posts: postsWithComments
    };

    return allContent;

  } catch (error) {
    console.error('Failed to fetch user content:', error.message);
    throw error;
  }
}

// ---------- Part 6: DOM / UI ----------

const sequentialBtn = document.getElementById('sequentialBtn');
const parallelBtn = document.getElementById('parallelBtn');
const masterBtn = document.getElementById('masterBtn');
const statusEl = document.getElementById('status');
const resultsEl = document.getElementById('results');

function setLoading(isLoading, message = '') {
  sequentialBtn.disabled = isLoading;
  parallelBtn.disabled = isLoading;
  masterBtn.disabled = isLoading;
  statusEl.textContent = isLoading ? `Loading... ${message}` : 'Ready.';
  if (isLoading) { statusEl.classList.add('loading'); } else { statusEl.classList.remove('loading'); }
}

function clearResults() {
  resultsEl.innerHTML = '';
}

function displayResults(data, container = resultsEl) {
  clearResults();
  if (!data || !data.user) {
    container.innerHTML = `<div class="error">No user data available.</div>`;
    return;
  }

  // User
  const userDiv = document.createElement('div');
  userDiv.className = 'user';
  userDiv.innerHTML = `<strong>${data.user.name}</strong> (<span class="small">${data.user.username}</span>) — ${data.user.email}`;
  container.appendChild(userDiv);

  // Posts
  if (!data.posts || data.posts.length === 0) {
    const p = document.createElement('div');
    p.textContent = 'No posts found.';
    container.appendChild(p);
    return;
  }

  data.posts.forEach(post => {
    const postEl = document.createElement('div');
    postEl.className = 'post';
    postEl.innerHTML = `<div class="small"><strong>${post.title}</strong></div>
                        <div class="small">${post.content}</div>`;

    const commentsWrapper = document.createElement('div');
    commentsWrapper.className = 'comments';

    if (post.commentsError) {
      const err = document.createElement('div');
      err.className = 'error';
      err.textContent = `Comments error: ${post.commentsError}`;
      commentsWrapper.appendChild(err);
    }

    if (post.comments && post.comments.length > 0) {
      post.comments.forEach(c => {
        const cEl = document.createElement('div');
        cEl.className = 'small';
        cEl.textContent = `${c.username}: ${c.comment}`;
        commentsWrapper.appendChild(cEl);
      });
    } else if (!post.commentsError) {
      const none = document.createElement('div');
      none.className = 'small';
      none.textContent = 'No comments.';
      commentsWrapper.appendChild(none);
    }

    postEl.appendChild(commentsWrapper);
    container.appendChild(postEl);
  });
}

// Event handlers
sequentialBtn.addEventListener('click', async () => {
  setLoading(true, 'sequential');
  clearResults();
  try {
    const data = await fetchDataWithErrorHandling(42, 'sequential');
    displayResults(data);
  } catch (err) {
    resultsEl.innerHTML = `<div class="error">Error: ${err.message}</div>`;
  } finally {
    setLoading(false);
  }
});

parallelBtn.addEventListener('click', async () => {
  setLoading(true, 'parallel');
  clearResults();
  try {
    const data = await fetchDataWithErrorHandling(42, 'parallel');
    displayResults(data);
  } catch (err) {
    resultsEl.innerHTML = `<div class="error">Error: ${err.message}</div>`;
  } finally {
    setLoading(false);
  }
});

masterBtn.addEventListener('click', async () => {
  setLoading(true, 'master');
  clearResults();
  try {
    const allContent = await getUserContent(42);
    displayResults(allContent);
  } catch (err) {
    resultsEl.innerHTML = `<div class="error">Error fetching user content: ${err.message}</div>`;
  } finally {
    setLoading(false);
  }
});