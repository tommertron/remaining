// remaining - Cash Flow Dashboard

const API = {
  async getSummary() {
    const res = await fetch('/api/summary');
    return res.json();
  },
  async getBills(includePaid = false) {
    const res = await fetch(`/api/bills?include_paid=${includePaid}`);
    return res.json();
  },
  async createBill(bill) {
    const res = await fetch('/api/bills', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(bill)
    });
    return res.json();
  },
  async updateBill(id, bill) {
    const res = await fetch(`/api/bills/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(bill)
    });
    return res.json();
  },
  async deleteBill(id) {
    const res = await fetch(`/api/bills/${id}`, { method: 'DELETE' });
    return res.json();
  },
  async payBill(id) {
    const res = await fetch(`/api/bills/${id}/pay`, { method: 'POST' });
    return res.json();
  },
  async updateBalance(amount) {
    const res = await fetch('/api/balance', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ checking_balance: amount })
    });
    return res.json();
  },
  async getBalance() {
    const res = await fetch('/api/balance');
    return res.json();
  }
};

// State
let currentTab = 'dashboard';
let editingBill = null;

// DOM Elements
const $= (sel) => document.querySelector(sel);
const $$ = (sel) => document.querySelectorAll(sel);

// Format helpers
function formatMoney(amount) {
  return new Intl.NumberFormat('en-CA', {
    style: 'currency',
    currency: 'CAD'
  }).format(amount);
}

function formatDate(dateStr) {
  const date = new Date(dateStr + 'T00:00:00');
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const tomorrow = new Date(today);
  tomorrow.setDate(tomorrow.getDate() + 1);

  if (date.getTime() === today.getTime()) return 'Today';
  if (date.getTime() === tomorrow.getTime()) return 'Tomorrow';

  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

function formatRelativeTime(isoString) {
  if (!isoString) return 'Never';
  const date = new Date(isoString);
  const now = new Date();
  const diffMs = now - date;
  const diffMins = Math.floor(diffMs / 60000);
  const diffHours = Math.floor(diffMs / 3600000);
  const diffDays = Math.floor(diffMs / 86400000);

  if (diffMins < 1) return 'Just now';
  if (diffMins < 60) return `${diffMins}m ago`;
  if (diffHours < 24) return `${diffHours}h ago`;
  if (diffDays === 1) return 'Yesterday';
  return `${diffDays}d ago`;
}

// Toast notification
function showToast(message) {
  const toast = $('#toast');
  toast.textContent = message;
  toast.classList.add('show');
  setTimeout(() => toast.classList.remove('show'), 3000);
}

// Confetti!
function launchConfetti() {
  const canvas = $('#confetti-canvas');
  const ctx = canvas.getContext('2d');
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;

  const pieces = [];
  const colors = ['#059669', '#34d399', '#10b981', '#fbbf24', '#f59e0b', '#d4af37'];

  for (let i = 0; i < 100; i++) {
    pieces.push({
      x: Math.random() * canvas.width,
      y: -20,
      size: Math.random() * 10 + 5,
      color: colors[Math.floor(Math.random() * colors.length)],
      speedY: Math.random() * 3 + 2,
      speedX: (Math.random() - 0.5) * 4,
      rotation: Math.random() * 360,
      rotationSpeed: (Math.random() - 0.5) * 10
    });
  }

  let frame = 0;
  function animate() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    pieces.forEach(p => {
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rotation * Math.PI / 180);
      ctx.fillStyle = p.color;
      ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.6);
      ctx.restore();

      p.y += p.speedY;
      p.x += p.speedX;
      p.rotation += p.rotationSpeed;
      p.speedY += 0.1; // gravity
    });

    frame++;
    if (frame < 150) {
      requestAnimationFrame(animate);
    } else {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
  }

  animate();
}

// Render functions
async function renderDashboard() {
  const summary = await API.getSummary();
  const container = $('#main-content');

  const remaining = summary.spending_money_left;
  const remainingClass = remaining < 0 ? 'negative' : remaining < 100 ? 'neutral' : 'positive';

  // Calculate progress percentage (how much of balance is committed to bills)
  const progressPct = summary.checking_balance > 0
    ? Math.min(100, (summary.total_due / summary.checking_balance) * 100)
    : 0;
  const progressClass = progressPct > 80 ? 'danger' : progressPct > 60 ? 'warning' : '';

  container.innerHTML = `
    <div class="panel slide-in">
      <div class="panel-header">
        <span class="panel-title">Spending Money Left</span>
      </div>
      <div class="panel-body" style="text-align: center;">
        <div class="big-number ${remainingClass}">${formatMoney(remaining)}</div>
        <div class="big-number-label">until ${summary.next_payday ? formatDate(summary.next_payday) : 'payday'}</div>

        <div class="progress-container">
          <div class="progress-bar">
            <div class="progress-fill ${progressClass}" style="width: ${progressPct}%"></div>
          </div>
          <div class="progress-labels">
            <span>Bills: ${formatMoney(summary.total_due)}</span>
            <span>Balance: ${formatMoney(summary.checking_balance)}</span>
          </div>
        </div>

        <div class="vibe-message">${summary.vibe}</div>
      </div>
    </div>

    <div class="panel slide-in" style="animation-delay: 0.1s;">
      <div class="panel-header">
        <span class="panel-title">This Pay Period</span>
        ${summary.days_until_payday !== null ? `<span class="recurrence-badge">${summary.days_until_payday} days left</span>` : ''}
      </div>
      <div class="panel-body">
        ${summary.bills_due_before_payday.length === 0 ? `
          <div class="empty-state">
            <div class="emoji">🎉</div>
            <p>No bills due this pay period!</p>
          </div>
        ` : `
          <ul class="bills-list">
            ${summary.bills_due_before_payday.map(bill => `
              <li class="bill-item" data-id="${bill.id}">
                <button class="bill-check" onclick="payBill(${bill.id})" title="Mark as paid">
                  <svg width="14" height="14" fill="none" stroke="currentColor" stroke-width="2">
                    <polyline points="2,7 6,11 12,3"></polyline>
                  </svg>
                </button>
                <div class="bill-info">
                  <div class="bill-name">${bill.name}</div>
                  <div class="bill-meta">${formatDate(bill.due)} · <span class="recurrence-badge">${bill.recurrence.replace('_', '-')}</span></div>
                </div>
                <div class="bill-amount">${formatMoney(bill.amount)}</div>
              </li>
            `).join('')}
          </ul>
        `}
      </div>
    </div>

    <div class="stats-row slide-in" style="animation-delay: 0.2s;">
      <div class="stat-item">
        <div class="stat-value">${summary.bills_due_before_payday.length}</div>
        <div class="stat-label">Bills Due</div>
      </div>
      <div class="stat-item">
        <div class="stat-value">${summary.days_until_payday ?? '—'}</div>
        <div class="stat-label">Days Left</div>
      </div>
      <div class="stat-item">
        <div class="stat-value">${formatMoney(summary.total_due)}</div>
        <div class="stat-label">Total Due</div>
      </div>
    </div>

    <div class="last-updated">Balance updated ${formatRelativeTime(summary.balance_updated)}</div>
  `;
}

async function renderBills() {
  const bills = await API.getBills();
  const container = $('#main-content');

  // Separate payday from regular bills
  const payday = bills.find(b => b.is_payday);
  const regularBills = bills.filter(b => !b.is_payday);

  container.innerHTML = `
    <div class="panel slide-in">
      <div class="panel-header">
        <span class="panel-title">Payday</span>
      </div>
      <div class="panel-body">
        ${payday ? `
          <div class="bill-item">
            <div class="bill-check payday">
              <svg width="14" height="14" fill="currentColor" viewBox="0 0 20 20">
                <path d="M10 18a8 8 0 100-16 8 8 0 000 16zm1-11a1 1 0 10-2 0v3.586L7.707 9.293a1 1 0 00-1.414 1.414l3 3a1 1 0 001.414 0l3-3a1 1 0 00-1.414-1.414L11 10.586V7z"/>
              </svg>
            </div>
            <div class="bill-info">
              <div class="bill-name">${payday.name} <span class="payday-badge">Payday</span></div>
              <div class="bill-meta">Next: ${formatDate(payday.due_date)} · <span class="recurrence-badge">${payday.recurrence.replace('_', '-')}</span></div>
            </div>
            <div class="bill-actions">
              <button class="btn-icon" onclick="editBill(${payday.id})" title="Edit">
                <svg width="16" height="16" fill="none" stroke="currentColor" stroke-width="2">
                  <path d="M11 4l3 3L6 15H3v-3L11 4z"/>
                </svg>
              </button>
            </div>
          </div>
        ` : `
          <div class="empty-state">
            <p>No payday set. Add a bill and mark it as payday!</p>
          </div>
        `}
      </div>
    </div>

    <div class="panel slide-in" style="animation-delay: 0.1s;">
      <div class="panel-header">
        <span class="panel-title">All Bills</span>
        <span class="recurrence-badge">${regularBills.length} active</span>
      </div>
      <div class="panel-body">
        ${regularBills.length === 0 ? `
          <div class="empty-state">
            <div class="emoji">📝</div>
            <p>No bills yet. Add your first one!</p>
          </div>
        ` : `
          <ul class="bills-list">
            ${regularBills.map(bill => `
              <li class="bill-item">
                <button class="bill-check" onclick="payBill(${bill.id})" title="Mark as paid">
                  <svg width="14" height="14" fill="none" stroke="currentColor" stroke-width="2">
                    <polyline points="2,7 6,11 12,3"></polyline>
                  </svg>
                </button>
                <div class="bill-info">
                  <div class="bill-name">${bill.name}</div>
                  <div class="bill-meta">${formatDate(bill.due_date)} · <span class="recurrence-badge">${bill.recurrence.replace('_', '-')}</span></div>
                </div>
                <div class="bill-amount">${formatMoney(bill.amount)}</div>
                <div class="bill-actions">
                  <button class="btn-icon" onclick="editBill(${bill.id})" title="Edit">
                    <svg width="16" height="16" fill="none" stroke="currentColor" stroke-width="2">
                      <path d="M11 4l3 3L6 15H3v-3L11 4z"/>
                    </svg>
                  </button>
                  <button class="btn-icon danger" onclick="deleteBill(${bill.id})" title="Delete">
                    <svg width="16" height="16" fill="none" stroke="currentColor" stroke-width="2">
                      <path d="M4 6h10M6 6v8a1 1 0 001 1h4a1 1 0 001-1V6M8 6V4a1 1 0 011-1h0a1 1 0 011 1v2"/>
                    </svg>
                  </button>
                </div>
              </li>
            `).join('')}
          </ul>
        `}

        <button class="add-bill-btn" onclick="openBillModal()">
          <svg width="18" height="18" fill="none" stroke="currentColor" stroke-width="2">
            <line x1="9" y1="4" x2="9" y2="14"/>
            <line x1="4" y1="9" x2="14" y2="9"/>
          </svg>
          Add Bill
        </button>
      </div>
    </div>
  `;
}

// Bank link - configurable
const BANK_URL = 'https://www.tangerine.ca/app/#/accounts';
const BANK_NAME = 'Tangerine';

async function renderBalance() {
  const balance = await API.getBalance();
  const container = $('#main-content');

  container.innerHTML = `
    <div class="panel slide-in">
      <div class="panel-header">
        <span class="panel-title">Update Balance</span>
        <a href="${BANK_URL}" target="_blank" rel="noopener" class="bank-link">
          <svg width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
            <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>
            <polyline points="15 3 21 3 21 9"/>
            <line x1="10" y1="14" x2="21" y2="3"/>
          </svg>
          ${BANK_NAME}
        </a>
      </div>
      <div class="panel-body">
        <p style="color: var(--text-secondary); font-size: 0.875rem; margin-bottom: 1rem;">
          Enter your current checking account balance. Quick and easy!
        </p>

        <form id="balance-form" onsubmit="submitBalance(event)">
          <div class="form-group">
            <label>Current Balance</label>
            <div class="balance-input-wrapper">
              <input type="number"
                     id="balance-input"
                     class="balance-input"
                     step="0.01"
                     placeholder="0.00"
                     value="${balance.checking_balance || ''}"
                     inputmode="decimal"
                     required>
            </div>
          </div>

          <button type="submit" class="btn btn-primary btn-block">
            Save Balance
          </button>
        </form>

        <div class="last-updated" style="margin-top: 1rem;">
          Last updated ${formatRelativeTime(balance.last_updated)}
        </div>
      </div>
    </div>

    <div class="panel slide-in" style="animation-delay: 0.1s;">
      <div class="panel-header">
        <span class="panel-title">Quick Tips</span>
      </div>
      <div class="panel-body" style="color: var(--text-secondary); font-size: 0.875rem;">
        <p style="margin-bottom: 0.75rem;">💡 Update your balance after each paycheck or when you check your bank.</p>
        <p style="margin-bottom: 0.75rem;">📱 Bookmark this page for quick mobile access.</p>
        <p>✨ Your spending money updates automatically!</p>
      </div>
    </div>
  `;

  // Focus the input for quick entry
  setTimeout(() => $('#balance-input')?.focus(), 100);
}

// Actions
async function payBill(id) {
  const result = await API.payBill(id);
  launchConfetti();
  showToast(result.message);
  if (result.regenerated) {
    showToast(`Next one due ${result.next_due ? formatDate(result.next_due) : 'later'}`);
  }
  render();
}

async function deleteBill(id) {
  if (!confirm('Delete this bill?')) return;
  await API.deleteBill(id);
  showToast('Bill deleted!');
  render();
}

async function submitBalance(e) {
  e.preventDefault();
  const amount = parseFloat($('#balance-input').value);
  if (isNaN(amount)) return;

  await API.updateBalance(amount);
  showToast('Balance updated!');

  // Switch to dashboard to show the result
  setTab('dashboard');
}

function openBillModal(bill = null) {
  editingBill = bill;
  const modal = $('#bill-modal');
  const form = $('#bill-form');
  const title = $('#modal-title');

  title.textContent = bill ? 'Edit Bill' : 'Add Bill';

  // Set form values
  form.reset();
  if (bill) {
    $('#bill-name').value = bill.name;
    $('#bill-amount').value = bill.amount;
    $('#bill-recurrence').value = bill.recurrence;
    $('#bill-due-date').value = bill.due_date;
    $('#bill-is-payday').checked = bill.is_payday;
  } else {
    // Default to today
    $('#bill-due-date').value = new Date().toISOString().split('T')[0];
  }

  modal.classList.add('show');
}

function closeBillModal() {
  $('#bill-modal').classList.remove('show');
  editingBill = null;
}

async function submitBill(e) {
  e.preventDefault();

  const bill = {
    name: $('#bill-name').value,
    amount: parseFloat($('#bill-amount').value),
    recurrence: $('#bill-recurrence').value,
    due_date: $('#bill-due-date').value,
    is_payday: $('#bill-is-payday').checked
  };

  if (editingBill) {
    await API.updateBill(editingBill.id, bill);
    showToast('Bill updated!');
  } else {
    await API.createBill(bill);
    showToast('Bill added!');
  }

  closeBillModal();
  render();
}

async function editBill(id) {
  const bills = await API.getBills();
  const bill = bills.find(b => b.id === id);
  if (bill) openBillModal(bill);
}

// Tab switching
function setTab(tab) {
  currentTab = tab;
  $$('.tab').forEach(t => t.classList.toggle('active', t.dataset.tab === tab));
  render();
}

// Main render
function render() {
  switch (currentTab) {
    case 'dashboard':
      renderDashboard();
      break;
    case 'bills':
      renderBills();
      break;
    case 'balance':
      renderBalance();
      break;
  }
}

// Init
document.addEventListener('DOMContentLoaded', () => {
  // Tab clicks
  $$('.tab').forEach(tab => {
    tab.addEventListener('click', () => setTab(tab.dataset.tab));
  });

  // Modal close
  $('#bill-modal').addEventListener('click', (e) => {
    if (e.target === e.currentTarget) closeBillModal();
  });

  // Bill form submit
  $('#bill-form').addEventListener('submit', submitBill);

  // Initial render
  render();
});

// Make functions available globally
window.payBill = payBill;
window.deleteBill = deleteBill;
window.editBill = editBill;
window.openBillModal = openBillModal;
window.closeBillModal = closeBillModal;
window.submitBalance = submitBalance;
