
(() => {
  const config = window.CASHPLAY_CONFIG || {};

  if (!window.supabase || !config.SUPABASE_URL || !config.SUPABASE_ANON_KEY) {
    console.error('CashPlay Supabase configuration is missing.');
    return;
  }

  const supabase = window.supabase.createClient(
    config.SUPABASE_URL,
    config.SUPABASE_ANON_KEY
  );

  window.CashPlay = {
    supabase,

    async getSession() {
      const { data, error } = await supabase.auth.getSession();
      if (error) throw error;
      return data.session;
    },

    async register(name, email, password) {
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: {
          data: { display_name: name },
          emailRedirectTo: window.location.origin + '/login.html'
        }
      });

      if (error) throw error;
      return data;
    },

    async login(email, password) {
      const { data, error } = await supabase.auth.signInWithPassword({
        email,
        password
      });

      if (error) throw error;
      return data;
    },

    async logout() {
      const { error } = await supabase.auth.signOut();
      if (error) throw error;
      window.location.href = 'login.html';
    },

    async api(url, options = {}) {
      const session = await this.getSession();

      if (!session) {
        window.location.href = 'login.html';
        throw new Error('Please sign in.');
      }

      const response = await fetch(url, {
        ...options,
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${session.access_token}`,
          ...(options.headers || {})
        }
      });

      const result = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(result.error || 'Something went wrong.');
      }

      return result;
    },

    async getProfile() {
      return this.api('/api/me');
    },

    async getSummary() {
      return this.api('/api/summary');
    },

    async getOffers() {
      return this.api('/api/offers');
    },

    async getLeaderboard() {
      return this.api('/api/leaderboard');
    },

    async getTransactions() {
      return this.api('/api/transactions');
    },

    async dailyCheckin() {
      return this.api('/api/check-in', {
        method: 'POST',
        body: JSON.stringify({})
      });
    },

    async submitOffer(id, proof) {
      return this.api(`/api/offers/${encodeURIComponent(id)}/submit`, {
        method: 'POST',
        body: JSON.stringify({ proof })
      });
    },

    async requestWithdrawal(details) {
      return this.api('/api/withdrawals', {
        method: 'POST',
        body: JSON.stringify(details)
      });
    },

    async adminOverview() {
      return this.api('/api/admin/overview');
    },

    async createOffer(details) {
      return this.api('/api/admin/offers', {
        method: 'POST',
        body: JSON.stringify(details)
      });
    },

    async reviewSubmission(id, approve) {
      return this.api(
        `/api/admin/submissions/${encodeURIComponent(id)}/review`,
        {
          method: 'POST',
          body: JSON.stringify({ approve })
        }
      );
    },

    async reviewWithdrawal(id, decision, note = '') {
      return this.api(
        `/api/admin/withdrawals/${encodeURIComponent(id)}/review`,
        {
          method: 'POST',
          body: JSON.stringify({ decision, note })
        }
      );
    }
  };

  // Shared form feedback.
  window.showMessage = function (element, message, isError = false) {
    if (!element) return;

    element.textContent = message;
    element.className = isError
      ? 'message error-message'
      : 'message';

    element.hidden = false;
  };

  // Protect pages that require authentication.
  async function protectPage() {
    const protectedPages = [
      'dashboard.html',
      'account.html',
      'wallet.html',
      'withdraw.html',
      'transactions.html',
      'leaderboard.html',
      'offers.html',
      'admin.html'
    ];

    const currentPage = window.location.pathname.split('/').pop();

    if (!protectedPages.includes(currentPage)) return;

    const session = await window.CashPlay.getSession();

    if (!session) {
      window.location.href = 'login.html';
    }
  }

  protectPage().catch(error => {
    console.error('Page protection error:', error);
  });
})();
