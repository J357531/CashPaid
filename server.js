
require('dotenv').config();

const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const path = require('path');
const { createClient } = require('@supabase/supabase-js');

const app = express();
const PORT = process.env.PORT || 3000;

const supabaseUrl = process.env.SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!supabaseUrl || !serviceKey) {
  console.warn('Supabase environment variables are missing.');
}

const db = supabaseUrl && serviceKey
  ? createClient(supabaseUrl, serviceKey, {
      auth: { persistSession: false }
    })
  : null;

app.use(helmet({ contentSecurityPolicy: false }));

const origins = (process.env.ALLOWED_ORIGINS || '')
  .split(',')
  .map(x => x.trim())
  .filter(Boolean);

app.use(cors({
  origin: origins.length ? origins : true
}));

app.use(express.json({ limit: '32kb' }));

// Check database configuration.
function ready(req, res, next) {
  if (!db) {
    return res.status(503).json({
      error: 'Server database is not configured.'
    });
  }

  next();
}

// Verify the signed-in user.
async function auth(req, res, next) {
  try {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ')
      ? header.slice(7)
      : '';

    if (!token) {
      return res.status(401).json({
        error: 'Please sign in.'
      });
    }

    const { data, error } = await db.auth.getUser(token);

    if (error || !data.user) {
      return res.status(401).json({
        error: 'Your session is invalid. Please sign in again.'
      });
    }

    req.user = data.user;
    next();

  } catch {
    res.status(401).json({
      error: 'Authentication failed.'
    });
  }
}

// Verify administrator access.
async function admin(req, res, next) {
  try {
    const { data, error } = await db
      .from('profiles')
      .select('is_admin')
      .eq('id', req.user.id)
      .single();

    if (error || !data?.is_admin) {
      return res.status(403).json({
        error: 'Administrator access required.'
      });
    }

    next();

  } catch {
    res.status(500).json({
      error: 'Administrator verification failed.'
    });
  }
}

const fail = (res, error) => {
  res.status(400).json({
    error: error?.message || 'Request could not be completed.'
  });
};

// API health check.
app.get('/api/health', (req, res) => {
  res.json({
    success: true,
    app: 'CashPlay API',
    configured: Boolean(db)
  });
});

// Current user profile.
app.get('/api/me', ready, auth, async (req, res) => {
  const { data, error } = await db
    .from('profiles')
    .select('id,display_name,created_at,is_admin')
    .eq('id', req.user.id)
    .single();

  if (error) return fail(res, error);

  res.json({
    user: {
      id: req.user.id,
      email: req.user.email
    },
    profile: data
  });
});

// Dashboard summary.
app.get('/api/summary', ready, auth, async (req, res) => {
  const [wallet, points, activity, withdrawals] = await Promise.all([
    db.from('wallets')
      .select('available_balance,pending_balance')
      .eq('user_id', req.user.id)
      .maybeSingle(),

    db.from('profiles')
      .select('points')
      .eq('id', req.user.id)
      .single(),

    db.from('activities')
      .select('id,activity_type,points_earned,created_at')
      .eq('user_id', req.user.id)
      .order('created_at', { ascending: false })
      .limit(8),

    db.from('withdrawals')
      .select('id,amount,status,created_at')
      .eq('user_id', req.user.id)
      .order('created_at', { ascending: false })
      .limit(5)
  ]);

  const error =
    wallet.error ||
    points.error ||
    activity.error ||
    withdrawals.error;

  if (error) return fail(res, error);

  res.json({
    wallet: wallet.data || {
      available_balance: 0,
      pending_balance: 0
    },
    points: points.data.points || 0,
    activities: activity.data,
    withdrawals: withdrawals.data
  });
});

// Daily check-in.
app.post('/api/check-in', ready, auth, async (req, res) => {
  const { data, error } = await db.rpc(
    'cashplay_daily_checkin',
    { p_user_id: req.user.id }
  );

  if (error) return fail(res, error);

  res.json({
    success: true,
    result: data
  });
});

// Available offers.
app.get('/api/offers', ready, auth, async (req, res) => {
  const { data, error } = await db
    .from('offers')
    .select('id,title,description,points_reward,real_reward_amount,offer_type,terms,ends_at')
    .eq('active', true)
    .order('created_at', { ascending: false });

  if (error) return fail(res, error);

  res.json({ offers: data });
});

// Submit an offer for review.
app.post('/api/offers/:id/submit', ready, auth, async (req, res) => {
  const proof = String(req.body.proof || '')
    .trim()
    .slice(0, 1000);

  if (!proof) {
    return res.status(400).json({
      error: 'Please provide the requested completion details.'
    });
  }

  const { data: offer, error: offerError } = await db
    .from('offers')
    .select('id,active')
    .eq('id', req.params.id)
    .single();

  if (offerError || !offer?.active) {
    return res.status(404).json({
      error: 'Offer not found or no longer available.'
    });
  }

  const { data, error } = await db
    .from('offer_submissions')
    .insert({
      offer_id: offer.id,
      user_id: req.user.id,
      proof
    })
    .select('id,status')
    .single();

  if (error) return fail(res, error);

  res.status(201).json({
    submission: data,
    message: 'Submitted for administrator review.'
  });
});

// Leaderboard.
app.get('/api/leaderboard', ready, auth, async (req, res) => {
  const { data, error } = await db
    .from('profiles')
    .select('display_name,points')
    .order('points', { ascending: false })
    .limit(50);

  if (error) return fail(res, error);

  res.json({ leaderboard: data });
});

// User transactions.
app.get('/api/transactions', ready, auth, async (req, res) => {
  const { data, error } = await db
    .from('wallet_transactions')
    .select('id,kind,amount,status,note,created_at')
    .eq('user_id', req.user.id)
    .order('created_at', { ascending: false })
    .limit(100);

  if (error) return fail(res, error);

  res.json({ transactions: data });
});

// Request a Mobile Money withdrawal.
app.post('/api/withdrawals', ready, auth, async (req, res) => {
  const amount = Number(req.body.amount);
  const network = String(req.body.network || '').trim().slice(0, 30);
  const momo = String(req.body.momo_number || '').trim().slice(0, 20);
  const name = String(req.body.account_name || '').trim().slice(0, 100);

  if (!Number.isFinite(amount) || amount < 5 || amount > 10000) {
    return res.status(400).json({
      error: 'Enter a withdrawal amount between GH₵5 and GH₵10,000.'
    });
  }

  if (
    !['MTN MoMo', 'Telecel Cash', 'AT Money'].includes(network) ||
    !/^\+?[0-9]{9,15}$/.test(momo) ||
    name.length < 2
  ) {
    return res.status(400).json({
      error: 'Enter valid Mobile Money details.'
    });
  }

  const { data, error } = await db.rpc(
    'cashplay_request_withdrawal',
    {
      p_user_id: req.user.id,
      p_amount: amount,
      p_network: network,
      p_momo_number: momo,
      p_account_name: name
    }
  );

  if (error) return fail(res, error);

  res.status(201).json({
    withdrawal: data,
    message: 'Your request has been submitted for review.'
  });
});

// Administrator overview.
app.get('/api/admin/overview', ready, auth, admin, async (req, res) => {
  const [users, offers, submissions, withdrawals] = await Promise.all([
    db.from('profiles')
      .select('id,display_name,points,created_at')
      .order('created_at', { ascending: false })
      .limit(100),

    db.from('offers')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(100),

    db.from('offer_submissions')
      .select('id,user_id,offer_id,proof,status,created_at')
      .eq('status', 'pending')
      .order('created_at', { ascending: false })
      .limit(100),

    db.from('withdrawals')
      .select('*')
      .in('status', ['pending', 'approved'])
      .order('created_at', { ascending: false })
      .limit(100)
  ]);

  const error =
    users.error ||
    offers.error ||
    submissions.error ||
    withdrawals.error;

  if (error) return fail(res, error);

  res.json({
    users: users.data,
    offers: offers.data,
    submissions: submissions.data,
    withdrawals: withdrawals.data
  });
});

// Create an offer.
app.post('/api/admin/offers', ready, auth, admin, async (req, res) => {
  const title = String(req.body.title || '').trim().slice(0, 100);
  const description = String(req.body.description || '').trim().slice(0, 1000);

  const points = Math.max(
    0,
    Math.min(100000, Math.floor(Number(req.body.points_reward) || 0))
  );

  const cash = Math.max(
    0,
    Math.min(10000, Number(req.body.real_reward_amount) || 0)
  );

  const type = req.body.offer_type === 'cash' ? 'cash' : 'points';

  if (
    !title ||
    !description ||
    (type === 'points' && !points) ||
    (type === 'cash' && !cash)
  ) {
    return res.status(400).json({
      error: 'Complete the offer fields and set a reward.'
    });
  }

  const { data, error } = await db
    .from('offers')
    .insert({
      title,
      description,
      points_reward: type === 'points' ? points : 0,
      real_reward_amount: type === 'cash' ? cash : 0,
      offer_type: type,
      terms: String(req.body.terms || '').slice(0, 1000),
      active: true
    })
    .select()
    .single();

  if (error) return fail(res, error);

  res.status(201).json({ offer: data });
});

// Activate or deactivate an offer.
app.patch('/api/admin/offers/:id', ready, auth, admin, async (req, res) => {
  const { data, error } = await db
    .from('offers')
    .update({ active: Boolean(req.body.active) })
    .eq('id', req.params.id)
    .select()
    .single();

  if (error) return fail(res, error);

  res.json({ offer: data });
});

// Review submitted offers.
app.post('/api/admin/submissions/:id/review', ready, auth, admin, async (req, res) => {
  const approve = req.body.approve === true;

  const { data, error } = await db.rpc(
    'cashplay_review_submission',
    {
      p_submission_id: req.params.id,
      p_admin_id: req.user.id,
      p_approve: approve
    }
  );

  if (error) return fail(res, error);

  res.json({ result: data });
});

// Review withdrawals.
app.post('/api/admin/withdrawals/:id/review', ready, auth, admin, async (req, res) => {
  const decision = req.body.decision;

  if (!['approved', 'rejected', 'paid'].includes(decision)) {
    return res.status(400).json({
      error: 'Invalid withdrawal decision.'
    });
  }

  const { data, error } = await db.rpc(
    'cashplay_review_withdrawal',
    {
      p_withdrawal_id: req.params.id,
      p_admin_id: req.user.id,
      p_decision: decision,
      p_admin_note: String(req.body.note || '').slice(0, 500)
    }
  );

  if (error) return fail(res, error);

  res.json({ result: data });
});

// Delete a customer account.
app.delete('/api/account', ready, auth, async (req, res) => {
  const { data: profile } = await db
    .from('profiles')
    .select('is_admin')
    .eq('id', req.user.id)
    .single();

  if (profile?.is_admin) {
    return res.status(403).json({
      error: 'Admin accounts cannot be deleted through this endpoint.'
    });
  }

  const { error } = await db.auth.admin.deleteUser(req.user.id);

  if (error) return fail(res, error);

  res.json({ success: true });
});

// Protect private project files from being served publicly.
app.use((req, res, next) => {
  const blockedFiles = [
    '/server.js',
    '/package.json',
    '/package-lock.json',
    '/schema.sql',
    '/.env',
    '/.env.example',
    '/README.md'
  ];

  if (blockedFiles.includes(req.path)) {
    return res.sendStatus(404);
  }

  next();
});

// Serve frontend files from the repository root.
app.use(express.static(__dirname, {
  dotfiles: 'deny',
  index: false
}));

// Send homepage for normal page routes.
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});

// Start server.
app.listen(PORT, () => {
  console.log(`CashPlay server running on port ${PORT}`);
});
