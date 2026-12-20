const DEFAULT_ADMIN_ALERT_EMAILS = [
  'visasratechnologies@gmail.com',
  'hareharannagula@gmail.com',
];

function getAdminAlertRecipients(): string[] {
  const raw = process.env.ADMIN_ALERT_EMAILS;
  if (!raw || !raw.trim()) return DEFAULT_ADMIN_ALERT_EMAILS;
  const parsed = raw
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  return parsed.length > 0 ? parsed : DEFAULT_ADMIN_ALERT_EMAILS;
}

function escapeHtml(val: unknown): string {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

async function sendResendAdminEmail(subject: string, html: string): Promise<void> {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    console.warn('[Order Email] RESEND_API_KEY not configured; skipping alert.');
    return;
  }

  const recipients = getAdminAlertRecipients();
  const primaryFrom = process.env.RESEND_FROM_EMAIL || 'Visasra Orders <no-reply@visasra.com>';
  const fallbackFrom = 'Visasra Concierge <auth@visasra.com>';

  const dispatch = async (from: string) => {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from,
        to: recipients,
        subject,
        html,
      }),
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(`Resend HTTP ${res.status}: ${errText}`);
    }
  };

  try {
    await dispatch(primaryFrom);
  } catch (err) {
    console.warn('[Order Email] Primary sender failed, retrying fallback:', err);
    try {
      await dispatch(fallbackFrom);
    } catch (fallbackErr) {
      console.error('[Order Email] Fallback sender also failed:', fallbackErr);
    }
  }
}

export interface OrderEmailPayload {
  orderNumber: string;
  customerName?: string | null;
  customerEmail?: string | null;
  customerPhone?: string | null;
  slotLabel?: string | null;
  orderType?: string | null;
  totalAmount?: number | null;
  slotFee?: number | null;
  deliveryAddress?: string | null;
  customerNotes?: string | null;
  items: Array<{
    name: string;
    qty: number;
    estMin?: number;
    estMax?: number;
    sourceType?: string | null;
    sourceUrl?: string | null;
  }>;
}

export async function notifyAdminNewOrder(payload: OrderEmailPayload): Promise<void> {
  const itemRows = payload.items
    .map(
      (it, idx) => `
      <tr>
        <td style="padding:8px 10px;border-bottom:1px solid #E2E8F0;font-size:13px;color:#0B192E;">
          <strong>${idx + 1}. ${escapeHtml(it.name)}</strong>
          ${it.sourceUrl ? `<div style="font-size:11.5px;color:#1E60B5;margin-top:2px;">${escapeHtml(it.sourceUrl)}</div>` : ''}
        </td>
        <td style="padding:8px 10px;border-bottom:1px solid #E2E8F0;font-size:13px;text-align:center;">${Number(it.qty || 1)}</td>
        <td style="padding:8px 10px;border-bottom:1px solid #E2E8F0;font-size:13px;text-align:right;">
          ₹${Number(it.estMin || 0).toLocaleString('en-IN')} – ₹${Number(it.estMax || 0).toLocaleString('en-IN')}
        </td>
      </tr>`
    )
    .join('');

  const subject = `New Visasra Order Placed · #${payload.orderNumber}`;
  const html = `
  <!DOCTYPE html>
  <html>
    <body style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;background:#F8F9FB;margin:0;padding:24px 14px;">
      <div style="max-width:600px;margin:0 auto;background:#FFFFFF;border:1px solid #E2E8F0;border-radius:14px;overflow:hidden;">
        <div style="background:#0A3A6B;padding:20px 24px;color:#FFFFFF;">
          <div style="font-size:11px;letter-spacing:0.1em;text-transform:uppercase;color:#BAE6FD;font-weight:700;">Visasra Order Alert</div>
          <h1 style="margin:4px 0 0;font-size:21px;font-weight:800;">New Order #${escapeHtml(payload.orderNumber)}</h1>
        </div>
        <div style="padding:22px 24px;">
          <table style="width:100%;border-collapse:collapse;font-size:13.5px;margin-bottom:16px;">
            <tr><td style="padding:4px 0;color:#64748B;">Customer</td><td style="padding:4px 0;font-weight:700;color:#0B192E;">${escapeHtml(payload.customerName || 'Customer')} (${escapeHtml(payload.customerEmail || '')})</td></tr>
            <tr><td style="padding:4px 0;color:#64748B;">Phone</td><td style="padding:4px 0;font-weight:700;color:#0B192E;">${escapeHtml(payload.customerPhone || '—')}</td></tr>
            <tr><td style="padding:4px 0;color:#64748B;">Slot Window</td><td style="padding:4px 0;font-weight:700;color:#0B192E;">${escapeHtml(payload.slotLabel || '—')}</td></tr>
            <tr><td style="padding:4px 0;color:#64748B;">Slot Fee Paid</td><td style="padding:4px 0;font-weight:700;color:#059669;">₹${Number(payload.slotFee || 0).toLocaleString('en-IN')}</td></tr>
            <tr><td style="padding:4px 0;color:#64748B;">Est. Budget</td><td style="padding:4px 0;font-weight:700;color:#0B192E;">₹${Number(payload.totalAmount || 0).toLocaleString('en-IN')}</td></tr>
            <tr><td style="padding:4px 0;color:#64748B;">Delivery To</td><td style="padding:4px 0;color:#0B192E;">${escapeHtml(payload.deliveryAddress || '—')}</td></tr>
            ${payload.customerNotes ? `<tr><td style="padding:4px 0;color:#64748B;">Notes</td><td style="padding:4px 0;color:#0B192E;">${escapeHtml(payload.customerNotes)}</td></tr>` : ''}
          </table>

          <h3 style="margin:14px 0 8px;font-size:14px;color:#0A3A6B;">Requested Items (${payload.items.length})</h3>
          <table style="width:100%;border-collapse:collapse;border:1px solid #E2E8F0;border-radius:8px;overflow:hidden;">
            <thead>
              <tr style="background:#F8FAFC;font-size:12px;color:#475569;text-align:left;">
                <th style="padding:8px 10px;">Item</th>
                <th style="padding:8px 10px;text-align:center;">Qty</th>
                <th style="padding:8px 10px;text-align:right;">Estimate</th>
              </tr>
            </thead>
            <tbody>${itemRows}</tbody>
          </table>

          <div style="margin-top:20px;text-align:center;">
            <a href="https://www.visasra.com/admin" style="display:inline-block;padding:11px 22px;background:#0A3A6B;color:#FFFFFF;font-weight:700;font-size:13.5px;border-radius:10px;text-decoration:none;">
              Open Admin Dashboard
            </a>
          </div>
        </div>
      </div>
    </body>
  </html>`;

  await sendResendAdminEmail(subject, html);
}

export interface CustomOrderEmailPayload {
  orderNumber: string;
  eventType: 'quote_requested' | 'paid_confirmed';
  customerName?: string | null;
  customerEmail?: string | null;
  contactNumber?: string | null;
  cityArea?: string | null;
  requiredDeliveryDate?: string | null;
  preferredDeliveryTime?: string | null;
  totalQuotedAmount?: number | null;
  items: Array<{
    productName: string;
    quantity: number;
    vendorName?: string | null;
    shopLocation?: string | null;
    vendorMode?: string | null;
  }>;
}

export async function notifyAdminCustomOrder(payload: CustomOrderEmailPayload): Promise<void> {
  const isPaid = payload.eventType === 'paid_confirmed';
  const subject = isPaid
    ? `Custom Order 100% Paid · #${payload.orderNumber}`
    : `New Custom Product Request · #${payload.orderNumber}`;

  const itemRows = payload.items
    .map(
      (it, idx) => `
      <tr>
        <td style="padding:8px 10px;border-bottom:1px solid #E2E8F0;font-size:13px;color:#0B192E;">
          <strong>${idx + 1}. ${escapeHtml(it.productName)}</strong>
        </td>
        <td style="padding:8px 10px;border-bottom:1px solid #E2E8F0;font-size:13px;text-align:center;">${Number(it.quantity || 1)}</td>
        <td style="padding:8px 10px;border-bottom:1px solid #E2E8F0;font-size:12.5px;color:#475569;">
          ${it.vendorMode === 'find_for_me' ? 'Visasra to find shop' : escapeHtml(`${it.vendorName || 'Specified'} ${it.shopLocation ? `(${it.shopLocation})` : ''}`)}
        </td>
      </tr>`
    )
    .join('');

  const html = `
  <!DOCTYPE html>
  <html>
    <body style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;background:#F8F9FB;margin:0;padding:24px 14px;">
      <div style="max-width:600px;margin:0 auto;background:#FFFFFF;border:1px solid #E2E8F0;border-radius:14px;overflow:hidden;">
        <div style="background:${isPaid ? '#065F46' : '#0A3A6B'};padding:20px 24px;color:#FFFFFF;">
          <div style="font-size:11px;letter-spacing:0.1em;text-transform:uppercase;color:#BAE6FD;font-weight:700;">
            ${isPaid ? 'Custom Order Paid 100% · Ready to Buy & Pack' : 'New Custom Request · PDF Quote Needed'}
          </div>
          <h1 style="margin:4px 0 0;font-size:21px;font-weight:800;">Custom Order #${escapeHtml(payload.orderNumber)}</h1>
        </div>
        <div style="padding:22px 24px;">
          <table style="width:100%;border-collapse:collapse;font-size:13.5px;margin-bottom:16px;">
            <tr><td style="padding:4px 0;color:#64748B;">Customer</td><td style="padding:4px 0;font-weight:700;color:#0B192E;">${escapeHtml(payload.customerName || 'Customer')} (${escapeHtml(payload.customerEmail || '')})</td></tr>
            <tr><td style="padding:4px 0;color:#64748B;">Phone</td><td style="padding:4px 0;font-weight:700;color:#0B192E;">${escapeHtml(payload.contactNumber || '—')}</td></tr>
            <tr><td style="padding:4px 0;color:#64748B;">Needed By</td><td style="padding:4px 0;font-weight:700;color:#0B192E;">${escapeHtml(payload.requiredDeliveryDate || '—')} (${escapeHtml(payload.preferredDeliveryTime || 'Any')})</td></tr>
            <tr><td style="padding:4px 0;color:#64748B;">City / Area</td><td style="padding:4px 0;color:#0B192E;">${escapeHtml(payload.cityArea || '—')}</td></tr>
            ${isPaid ? `<tr><td style="padding:4px 0;color:#64748B;">Paid (100%)</td><td style="padding:4px 0;font-weight:800;color:#059669;">₹${Number(payload.totalQuotedAmount || 0).toLocaleString('en-IN')}</td></tr>` : ''}
          </table>

          <h3 style="margin:14px 0 8px;font-size:14px;color:#0A3A6B;">Products (${payload.items.length})</h3>
          <table style="width:100%;border-collapse:collapse;border:1px solid #E2E8F0;">
            <thead>
              <tr style="background:#F8FAFC;font-size:12px;color:#475569;text-align:left;">
                <th style="padding:8px 10px;">Product</th>
                <th style="padding:8px 10px;text-align:center;">Qty</th>
                <th style="padding:8px 10px;">Shop</th>
              </tr>
            </thead>
            <tbody>${itemRows}</tbody>
          </table>

          <div style="margin-top:20px;text-align:center;">
            <a href="https://www.visasra.com/admin" style="display:inline-block;padding:11px 22px;background:#0A3A6B;color:#FFFFFF;font-weight:700;font-size:13.5px;border-radius:10px;text-decoration:none;">
              ${isPaid ? 'Start Sourcing in Admin' : 'Upload Quotation PDF in Admin'}
            </a>
          </div>
        </div>
      </div>
    </body>
  </html>`;

  await sendResendAdminEmail(subject, html);
}
