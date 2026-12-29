/**
 * @file AutonomousHtmlVaultGenerator.ts
 * @module infrastructure/vault/AutonomousHtmlVaultGenerator
 * @description
 * Zero Vendor Lock-In autonomous HTML vault generator.
 * Produces a 100% offline, zero-external-link, XSS-sanitized standalone `.html`
 * archive sealed with a SHA-256 checksum and embedded client-side search filter.
 */

export interface VaultAssetSummary {
  readonly functionalTag: string;
  readonly designation: string;
  readonly zone: string;
  readonly healthScore: number;
  readonly meterHours: number;
  readonly totalCostTco: number;
}

export interface VaultStockSummary {
  readonly skuCode: string;
  readonly nounModifierName: string;
  readonly criticality: 'A' | 'B' | 'C';
  readonly currentBalance: number;
  readonly minThreshold: number;
}

export interface AutonomousVaultPayload {
  readonly factoryName: string;
  readonly exportedBy: string;
  readonly auditChainHeadHash: string;
  readonly assets: readonly VaultAssetSummary[];
  readonly stock: readonly VaultStockSummary[];
}

export class AutonomousHtmlVaultGenerator {
  /** Strictly escapes all HTML special characters to neutralize XSS injection. */
  private static escapeHtml(raw: string | number): string {
    return String(raw)
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;')
      .replaceAll("'", '&#39;');
  }

  public static async buildStandaloneHtml(payload: AutonomousVaultPayload): Promise<{
    readonly htmlContent: string;
    readonly sha256Checksum: string;
    readonly suggestedFileName: string;
  }> {
    const generatedAt = new Date().toISOString();
    const canonicalData = JSON.stringify(payload);
    const hashBuf = await globalThis.crypto.subtle.digest(
      'SHA-256',
      new TextEncoder().encode(canonicalData)
    );
    const sha256Checksum = Array.from(new Uint8Array(hashBuf))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');

    const assetRows = payload.assets
      .map(
        (a) => `<tr>
          <td><code>${this.escapeHtml(a.functionalTag)}</code></td>
          <td>${this.escapeHtml(a.designation)}</td>
          <td>${this.escapeHtml(a.zone)}</td>
          <td><strong>${this.escapeHtml(a.healthScore)}/100</strong></td>
          <td>${this.escapeHtml(a.meterHours)} h</td>
          <td>${this.escapeHtml(a.totalCostTco.toFixed(2))}</td>
        </tr>`
      )
      .join('\n');

    const stockRows = payload.stock
      .map((s) => {
        const alertClass = s.currentBalance <= s.minThreshold ? ' class="low"' : '';
        return `<tr${alertClass}>
          <td><code>${this.escapeHtml(s.skuCode)}</code></td>
          <td>${this.escapeHtml(s.nounModifierName)}</td>
          <td>${this.escapeHtml(s.criticality)}</td>
          <td><strong>${this.escapeHtml(s.currentBalance)}</strong></td>
          <td>${this.escapeHtml(s.minThreshold)}</td>
        </tr>`;
      })
      .join('\n');

    const htmlContent = `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>خزنة السيادة المستقلة — ${this.escapeHtml(payload.factoryName)}</title>
<style>
  :root { --primary: #1e3a8a; --accent: #3c8ce0; --bg: #f8fafc; --border: #cbd5e1; }
  body { font-family: system-ui, -apple-system, sans-serif; background: var(--bg); color: #0f172a; margin: 0; padding: 24px; }
  .header { background: #fff; border: 1px solid var(--border); border-right: 6px solid var(--accent); padding: 20px; border-radius: 8px; margin-bottom: 20px; }
  .meta { font-size: 13px; color: #475569; word-break: break-all; margin-top: 8px; }
  input[type="search"] { width: 100%; max-width: 420px; padding: 10px 14px; border: 1px solid var(--border); border-radius: 6px; margin-bottom: 16px; font-size: 14px; }
  table { width: 100%; border-collapse: collapse; background: #fff; margin-bottom: 28px; font-size: 14px; }
  th, td { border: 1px solid var(--border); padding: 10px 12px; text-align: right; }
  th { background: #e2e8f0; font-weight: 700; }
  tr.low { background: #fef2f2; color: #991b1b; }
  @media print { input[type="search"] { display: none; } body { padding: 0; background: #fff; } }
</style>
</head>
<body>
  <div class="header">
    <h1>خزنة البيانات السيادية المستقلة (Zero Lock-In Archive) — ${this.escapeHtml(payload.factoryName)}</h1>
    <div class="meta">تاريخ الإصدار: <strong>${this.escapeHtml(generatedAt)}</strong> | المصدّر: <strong>${this.escapeHtml(payload.exportedBy)}</strong></div>
    <div class="meta">بصمة سلسلة التدقيق (Audit Tip): <code>${this.escapeHtml(payload.auditChainHeadHash)}</code></div>
    <div class="meta">بصمة نزاهة البيانات (SHA-256): <code>${sha256Checksum}</code></div>
  </div>

  <input type="search" id="vaultFilter" placeholder="ابحث برمز الآلة IEC 81346 أو القطعة SKU أو الورشة..." />

  <h2>1. جواز السفر السيادي للأصول (${payload.assets.length})</h2>
  <table class="filterable">
    <thead><tr><th>الوسم الوظيفي</th><th>التسمية</th><th>المنطقة</th><th>الصحة</th><th>العداد</th><th>التكلفة الكلية TCO</th></tr></thead>
    <tbody>${assetRows}</tbody>
  </table>

  <h2>2. الجرد المرجعي لقطع الغيار PDR (${payload.stock.length})</h2>
  <table class="filterable">
    <thead><tr><th>رمز SKU</th><th>التسمية القياسية ISO 22745</th><th>الحرجية</th><th>الرصيد الفعلي</th><th>حد الأمان</th></tr></thead>
    <tbody>${stockRows}</tbody>
  </table>

  <script>
    document.getElementById('vaultFilter').addEventListener('input', function (e) {
      var q = e.target.value.toLowerCase();
      var rows = document.querySelectorAll('table.filterable tbody tr');
      for (var i = 0; i < rows.length; i++) {
        rows[i].style.display = rows[i].textContent.toLowerCase().indexOf(q) !== -1 ? '' : 'none';
      }
    });
  </script>
</body>
</html>`;

    const dateTag = generatedAt.slice(0, 10);
    return {
      htmlContent,
      sha256Checksum,
      suggestedFileName: `NEXUS_SOVEREIGN_VAULT_${dateTag}.html`,
    };
  }
}
